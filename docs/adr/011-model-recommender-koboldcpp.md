# ADR 011: model catalog, recommender and KoboldCpp

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF 2.2b and Part 4 P2 #13: the author should get models that fit the PC (acceptance scenario 10: a 12 GB card
with 1.2 GB in use gets a Q5_K_M 12B writer; a 24B is only offered as "offload (slow)"). Part 14 answers: RAM is
detected at runtime, monetization is planned (hide non-commercial models), Ollama first, KoboldCpp optional.

## Decision
- `resources/models.json` (version 1) lists writer and helper models with size, quant, pull reference, repo,
  license, gated/non-commercial/mature flags, context and KV-cache cost per token, chat template and sampler
  preset. Values were read from the Hugging Face API and ollama.com; community fine-tunes that state no license get
  `licenseUnclear` and a "license not stated" tag. Links only: Inkwright never mirrors weights.
- `electron/core/recommender.cjs`: need = weights + KV (q8_0 = half of f16) + 0.8 GB; fits when need ≤ free VRAM
  (nvidia-smi MiB converted to decimal GB). Offload when RAM ≥ the model's `minRamGB` (default 16) and need ≤ free
  VRAM + RAM − 8 GB. The writer pick prefers mature-capable models; the helper pick a different family.
- A newer catalog can be fetched from the repo's `main` branch; it is validated (https links, safe pull refs,
  numbers, booleans) and only cached when newer than the bundled one.
- "Download" pulls through Ollama and applies the model's preset (writer) or sets the helper.
- `electron/ai/providers/koboldcpp.cjs`: `/api/extra/generate/stream` (SSE), abort by `genkey`, Ollama-style
  options mapped to KoboldCpp names, plus DRY, XTC and `banned_strings` from `electron/ai/slop.cjs`. With
  `writerBackend: 'koboldcpp'` the director writes through it; Ollama runs only the helper and is emptied in the
  writer phase. Explicit beats only go to a KoboldCpp on this PC.

## Consequences
- The fit check is an estimate; the bake-off (ADR 012) is where speed and quality are judged.
- The remote catalog URL only works once the GitHub repo is public.
- KoboldCpp is started by the author; Inkwright does not download or launch it.
