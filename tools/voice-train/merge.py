"""Inkwright Voice Lab merge (ADR 060): folds a LoRA voice adapter into the writer's base weights, for Ollama.

Ollama 0.40 no longer loads adapters, so an Ollama voice is a whole model: base + adapter, merged here one
safetensors shard at a time (W += alpha / r * B @ A, or alpha / sqrt(r) with rsLoRA), so memory stays about one
shard. The result is a plain Hugging Face folder that llama.cpp's convert_hf_to_gguf.py turns into a GGUF.

Inkwright runs this as a child process and reads one JSON object per stdout line:
  {"event": "start", "shards": n, "pairs": m}
  {"event": "progress", "shard": i, "shards": n, "merged": k}
  {"event": "done", "out": path, "merged": m}
  {"event": "error", "code": "FAILED" | "UNSUPPORTED" | "SPACE", "message": text}
Nothing here downloads anything. Usage: python -I merge.py --base DIR --adapter DIR --out DIR
"""
import argparse
import json
import math
import os
import shutil
import sys

COPY = ("config.json", "generation_config.json", "tokenizer.json", "tokenizer_config.json", "special_tokens_map.json",
        "tokenizer.model", "chat_template.jinja")


def emit(**kw):
    print(json.dumps(kw), flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--adapter", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    try:
        import torch
        from safetensors import safe_open
        from safetensors.torch import save_file

        cfg = json.load(open(os.path.join(a.adapter, "adapter_config.json"), encoding="utf-8"))
        if cfg.get("peft_type") != "LORA" or cfg.get("use_dora") or cfg.get("modules_to_save"):
            emit(event="error", code="UNSUPPORTED", message="Only a plain LoRA adapter can be merged (no DoRA, no extra saved modules).")
            return 2
        r, alpha = int(cfg["r"]), float(cfg["lora_alpha"])
        scale = alpha / math.sqrt(r) if cfg.get("use_rslora") else alpha / r
        if cfg.get("rank_pattern") or cfg.get("alpha_pattern"):
            emit(event="error", code="UNSUPPORTED", message="Per-layer ranks are not supported here.")
            return 2

        # adapter pairs by base weight name: base_model.model.<name>.lora_A.weight -> <name>.weight
        ad = safe_open(os.path.join(a.adapter, "adapter_model.safetensors"), "pt")
        pairs = {}
        for k in ad.keys():
            if ".lora_A." not in k and ".lora_B." not in k:
                emit(event="error", code="UNSUPPORTED", message=f"Unexpected tensor in the adapter: {k}")
                return 2
            name = k.removeprefix("base_model.model.").replace(".lora_A.weight", ".weight").replace(".lora_B.weight", ".weight")
            pairs.setdefault(name, {})["A" if ".lora_A." in k else "B"] = k

        index_file = os.path.join(a.base, "model.safetensors.index.json")
        if os.path.exists(index_file):
            index = json.load(open(index_file, encoding="utf-8"))
            shards = sorted(set(index["weight_map"].values()))
        else:
            index, shards = None, ["model.safetensors"]
        need = sum(os.path.getsize(os.path.join(a.base, s)) for s in shards)
        os.makedirs(a.out, exist_ok=True)
        if shutil.disk_usage(a.out).free < need * 1.05:
            emit(event="error", code="SPACE", message=f"Merging needs about {need / 1e9:.0f} GB free next to the voice.")
            return 2
        emit(event="start", shards=len(shards), pairs=len(pairs))

        done = set()
        for i, shard in enumerate(shards, 1):
            out = {}
            with safe_open(os.path.join(a.base, shard), "pt") as f:
                meta = f.metadata() or {}
                for k in f.keys():
                    t = f.get_tensor(k)
                    p = pairs.get(k)
                    if p:
                        A = ad.get_tensor(p["A"]).to(torch.float32)
                        B = ad.get_tensor(p["B"]).to(torch.float32)
                        t = (t.to(torch.float32) + scale * (B @ A)).to(t.dtype)
                        done.add(k)
                    out[k] = t.contiguous()
            save_file(out, os.path.join(a.out, shard), metadata={"format": meta.get("format", "pt")})
            del out
            emit(event="progress", shard=i, shards=len(shards), merged=len(done))

        missing = set(pairs) - done
        if missing:
            emit(event="error", code="FAILED", message=f"{len(missing)} adapter weights have no match in the base, e.g. {sorted(missing)[0]}")
            return 1
        if index:
            json.dump(index, open(os.path.join(a.out, "model.safetensors.index.json"), "w", encoding="utf-8"))
        for name in COPY:
            if os.path.exists(os.path.join(a.base, name)):
                shutil.copyfile(os.path.join(a.base, name), os.path.join(a.out, name))
        emit(event="done", out=a.out, merged=len(done))
        return 0
    except Exception as e:  # noqa: BLE001 - reported to the app in plain words
        emit(event="error", code="FAILED", message=f"{type(e).__name__}: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
