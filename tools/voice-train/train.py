"""Inkwright Voice Lab trainer (ADR 060, PR C5): a QLoRA adapter for the writer model, trained with Unsloth.

Inkwright runs this as a child process and reads one JSON object per stdout line:
  {"event": "start", "total": steps, "resumed": bool}
  {"event": "progress", "step": n, "total": steps, "epoch": e, "loss": x}
  {"event": "eval", "step": n, "loss": x}
  {"event": "checkpoint", "step": n}
  {"event": "paused", "step": n}            (a PAUSE file appeared in --out; the last checkpoint is saved)
  {"event": "done", "adapter": path, "step": n}
  {"event": "error", "code": "OOM" | "FAILED", "message": text}
Anything else on stdout or stderr is log text. Nothing here downloads anything: the base weights are a local folder.
Usage: python -I train.py --dataset DIR --base DIR --out DIR [--rank 16] [--epochs 2] [--lr 2e-4]
       [--seq-len 4096] [--resume] [--max-steps N]
"""
import argparse
import json
import os
import sys


def emit(**kw):
    print(json.dumps(kw), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", required=True)
    ap.add_argument("--base", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--rank", type=int, default=16)
    ap.add_argument("--epochs", type=float, default=2)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--seq-len", type=int, default=4096)
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--max-steps", type=int, default=-1)
    a = ap.parse_args()
    os.environ.setdefault("HF_HUB_OFFLINE", "1")          # never fetch anything
    os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
    os.environ.setdefault("UNSLOTH_DISABLE_STATISTICS", "1")
    ckpt_dir = os.path.join(a.out, "checkpoints")
    pause_file = os.path.join(a.out, "PAUSE")
    if os.path.exists(pause_file):
        os.remove(pause_file)

    from unsloth import FastLanguageModel
    from unsloth.chat_templates import train_on_responses_only
    import torch
    from datasets import load_dataset
    from transformers import TrainerCallback
    from trl import SFTConfig, SFTTrainer

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=a.base, max_seq_length=a.seq_len, load_in_4bit=True, dtype=None, local_files_only=True)
    model = FastLanguageModel.get_peft_model(
        model, r=a.rank, lora_alpha=a.rank, lora_dropout=0, bias="none",
        target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
        use_gradient_checkpointing="unsloth", random_state=3407)

    files = {"train": os.path.join(a.dataset, "train.jsonl")}
    has_eval = os.path.getsize(os.path.join(a.dataset, "eval.jsonl")) > 2
    if has_eval:
        files["eval"] = os.path.join(a.dataset, "eval.jsonl")
    ds = load_dataset("json", data_files=files)

    def render(messages):
        try:
            return tokenizer.apply_chat_template(messages, tokenize=False)
        except Exception:   # a template without a system role: fold it into the first user turn
            sys_text = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
            rest = [dict(m) for m in messages if m["role"] != "system"]
            if sys_text and rest:
                rest[0]["content"] = sys_text + "\n\n" + rest[0]["content"]
            return tokenizer.apply_chat_template(rest, tokenize=False)

    ds = ds.map(lambda b: {"text": [render(m) for m in b["messages"]]}, batched=True, remove_columns=["messages"])
    sample = ds["train"][0]["text"]

    class Report(TrainerCallback):
        def on_train_begin(self, args, state, control, **kw):
            emit(event="start", total=state.max_steps, resumed=bool(a.resume))

        def on_log(self, args, state, control, logs=None, **kw):
            logs = logs or {}
            if "loss" in logs:
                emit(event="progress", step=state.global_step, total=state.max_steps, epoch=round(state.epoch or 0, 3), loss=round(float(logs["loss"]), 4))
            if "eval_loss" in logs:
                emit(event="eval", step=state.global_step, loss=round(float(logs["eval_loss"]), 4))

        def on_save(self, args, state, control, **kw):
            emit(event="checkpoint", step=state.global_step)

        def on_step_end(self, args, state, control, **kw):
            if os.path.exists(pause_file):
                control.should_save = True
                control.should_training_stop = True
                self.paused = True

    report = Report()
    report.paused = False
    trainer = SFTTrainer(
        model=model, processing_class=tokenizer, train_dataset=ds["train"], eval_dataset=ds.get("eval"),
        callbacks=[report],
        args=SFTConfig(
            output_dir=ckpt_dir, dataset_text_field="text", max_length=a.seq_len, packing=False,
            per_device_train_batch_size=1, gradient_accumulation_steps=8,
            num_train_epochs=a.epochs, max_steps=a.max_steps, learning_rate=a.lr,
            warmup_ratio=0.05, lr_scheduler_type="cosine", optim="adamw_8bit", weight_decay=0.01,
            logging_steps=1, save_strategy="steps", save_steps=10, save_total_limit=2,
            eval_strategy="epoch" if has_eval else "no", per_device_eval_batch_size=1,
            seed=3407, report_to="none", dataloader_num_workers=0))
    # learn only the scene (the assistant turn), not the prompt
    if "[/INST]" in sample:
        trainer = train_on_responses_only(trainer, instruction_part="[INST]", response_part="[/INST]")
    elif "<|im_start|>assistant" in sample:
        trainer = train_on_responses_only(trainer, instruction_part="<|im_start|>user\n", response_part="<|im_start|>assistant\n")

    resume = a.resume and os.path.isdir(ckpt_dir) and any(d.startswith("checkpoint-") for d in os.listdir(ckpt_dir))
    trainer.train(resume_from_checkpoint=True if resume else None)
    if report.paused:
        os.remove(pause_file)
        emit(event="paused", step=trainer.state.global_step)
        return
    adapter = os.path.join(a.out, "adapter")
    model.save_pretrained(adapter)
    tokenizer.save_pretrained(adapter)
    emit(event="done", adapter=adapter, step=trainer.state.global_step)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:   # one machine-readable line; the traceback goes to the log
        import traceback
        traceback.print_exc()
        oom = type(e).__name__ == "OutOfMemoryError" or "out of memory" in str(e).lower()
        emit(event="error", code="OOM" if oom else "FAILED", message=str(e)[:500])
        sys.exit(2)
