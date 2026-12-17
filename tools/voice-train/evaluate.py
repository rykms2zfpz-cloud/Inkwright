"""Inkwright Voice Lab evaluation (ADR 060, PR C6): the writer (with or without a trained adapter) writes every
held-out scene from its card, and the original scene's perplexity under the model is measured (lower = closer).

One JSON object per stdout line:
  {"event": "start", "total": n}
  {"event": "sample", "index": i, "text": generated, "ppl": perplexity_of_original, "tokens": generated_tokens}
  {"event": "done"}
  {"event": "error", "code": "OOM" | "FAILED", "message": text}
Usage: python -I evaluate.py --dataset DIR --base DIR [--adapter DIR] [--limit N] [--max-new-tokens N] [--seed N]
Nothing here downloads anything.
"""
import argparse
import json
import math
import os
import sys


def emit(**kw):
    print(json.dumps(kw), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", required=True)
    ap.add_argument("--base", required=True)
    ap.add_argument("--adapter", default="")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--max-new-tokens", type=int, default=3000)
    ap.add_argument("--seq-len", type=int, default=8192)
    ap.add_argument("--seed", type=int, default=4242)
    a = ap.parse_args()
    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
    os.environ.setdefault("UNSLOTH_DISABLE_STATISTICS", "1")

    from unsloth import FastLanguageModel
    import torch

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=a.adapter or a.base, max_seq_length=a.seq_len, load_in_4bit=True, dtype=None, local_files_only=True)
    FastLanguageModel.for_inference(model)

    with open(os.path.join(a.dataset, "eval.jsonl"), encoding="utf-8") as f:
        rows = [json.loads(l)["messages"] for l in f if l.strip()]
    if a.limit:
        rows = rows[: a.limit]
    emit(event="start", total=len(rows))

    def template(messages, gen):
        try:
            return tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=gen)
        except Exception:
            sys_text = "\n\n".join(m["content"] for m in messages if m["role"] == "system")
            rest = [dict(m) for m in messages if m["role"] != "system"]
            if sys_text and rest:
                rest[0]["content"] = sys_text + "\n\n" + rest[0]["content"]
            return tokenizer.apply_chat_template(rest, tokenize=False, add_generation_prompt=gen)

    dev = model.device
    for i, msgs in enumerate(rows):
        prompt_msgs = [m for m in msgs if m["role"] != "assistant"]
        original = next(m["content"] for m in msgs if m["role"] == "assistant")
        prompt = template(prompt_msgs, True)
        p_ids = tokenizer(prompt, return_tensors="pt", add_special_tokens=False).input_ids.to(dev)
        # perplexity of the original scene, given its card
        full = tokenizer(prompt + original, return_tensors="pt", add_special_tokens=False).input_ids[:, : a.seq_len].to(dev)
        labels = full.clone()
        labels[:, : p_ids.shape[1]] = -100
        with torch.no_grad():
            loss = model(input_ids=full, labels=labels).loss.item()
        ppl = round(math.exp(min(loss, 20)), 3)
        # the scene as this model writes it (the writer's sampler: temperature 0.9, min_p 0.05)
        want = min(a.max_new_tokens, int(len(original.split()) * 1.6) + 64)
        torch.manual_seed(a.seed + i)
        with torch.no_grad():
            out = model.generate(input_ids=p_ids, attention_mask=torch.ones_like(p_ids), max_new_tokens=want, do_sample=True,
                                 temperature=0.9, min_p=0.05, top_p=1.0, top_k=0, repetition_penalty=1.03,
                                 pad_token_id=tokenizer.pad_token_id or tokenizer.eos_token_id)
        gen = out[0, p_ids.shape[1]:]
        text = tokenizer.decode(gen, skip_special_tokens=True).strip()
        emit(event="sample", index=i, text=text, ppl=ppl, tokens=int(gen.shape[0]))
    emit(event="done")


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        import traceback
        traceback.print_exc()
        oom = type(e).__name__ == "OutOfMemoryError" or "out of memory" in str(e).lower()
        emit(event="error", code="OOM" if oom else "FAILED", message=str(e)[:500])
        sys.exit(2)
