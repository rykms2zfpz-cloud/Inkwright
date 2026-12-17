# ADR 060: Voice Lab: learn an author's voice from EPUBs, locally

- Date: 2026-12-17
- Status: accepted (Part C of docs/HANDOFF-BUILDERS.md; author answers of 16–17 Dec 2026)

## Context
The author wants the local writer to sound like the books of one author: import EPUBs, mine scenes of every kind,
fine-tune the writer with a LoRA adapter, compare side by side, and save the result as a preset voice.

## Decision
- **Local only.** Book text never leaves the PC. Every AI call that carries book text uses the purpose `voice-lab`,
  which claudeGuard refuses for Claude outright; only numbers (stylometric scores) and the author's own text may go
  to Claude.
- **Private use** (author, E-C1): imported books and adapters live in `<userData>/voice-lab/`, never in a novel
  folder, the repo or an export. The UI says the author must own the books; exports written with a preset voice show
  a reminder; generated text is checked for verbatim copying.
- **Import (C1)**: `electron/voice/epub.cjs` reads an EPUB with bounded unpacking (file size, entry count, bytes
  counted while unpacking, total), resolves package links inside the archive only, decodes by BOM, XML declaration,
  UTF-8, then Windows-1252, keeps paragraphs and turns `<hr>` and ornament lines into one `* * *` marker. Front and
  back matter is dropped by the package's labels (guide, `epub:type`, `linear="no"`) and then by headings and file
  names; author's-note and Patreon lines inside chapters are removed. `electron/voice/books.cjs` stores one JSON per
  book keyed by the EPUB's SHA-256. Several books form one corpus; different authors warn, not refuse.
- **Scenes (C2)**: `electron/voice/scenes.cjs` splits chapters at the book's scene breaks (short pieces join a
  neighbour, long ones are cut at paragraph ends, 400–3,000 words) and labels each scene with the local helper model
  (Settings' helper, else the writer): one to three kinds from `resources/voice/scene-types.json` (34 kinds), point of
  view, tense. A cliffhanger must end a chapter and a hook open one. An `intimate` label is kept only when the minor
  gate's word scan is clean and the helper answers minorRisk "none"; otherwise the scene is left out of training.
  Labels are stored in `<userData>/voice-lab/scenes/<sha256>.json` with a tally per kind.
- **Stylometry and the Voice Lab view (C3)**: `electron/voice/stylo.cjs`: Burrows' Delta on the books' 150 most frequent
  words (z-scores from ~2,000-word chunks of the books; the books' own leave-one-out range gives "same author"),
  sentence and paragraph histograms, dialogue share, -ly adverbs, first-person narration, past vs present tense in
  narration, and the verbatim-overlap check (a shared run of 12+ words or more than 2 % of 8-grams fails). The "Learn a
  voice from books" section (lazy, in Style & voice) imports books, labels scenes, and compares the open novel's
  chapters or pasted text with the chosen books. It states that the author must own the books and that they stay local.
- **Training data and setup check (C4)**: `electron/voice/pairs.cjs` picks up to 20 scenes per kind (3 needed),
  round-robin over books and early/middle/late chapters, deterministic, about 10 % held out ("eval"). The local helper
  writes each scene's card in the director's format; a pair is the director's writer rules + the card + the scene kind
  → the original scene, as chat messages (`train.jsonl`, `eval.jsonl`, `meta.json` in
  `<userData>/voice-lab/datasets/<id>/`). Pairs over 4,096 estimated tokens are left out and reported. Optional stand-in
  names swap the cast in card and scene alike. `electron/voice/trainSetup.cjs` only looks: Python in `venv/`, PyTorch
  with CUDA and the GPU, Unsloth, llama.cpp's converter, and the base weights in `models/`, which must be the writer's
  own model (names compared without vendor prefix and quantisation suffix) and complete (each safetensors shard as
  long as its header says). Settings `voiceLabRoot` names the tools folder.
- **Training runs (C5)**: `tools/voice-train/train.py` (Unsloth QLoRA, 4-bit base, rank 16 by default, 2 passes,
  lr 2e-4, training length 4,096, loss on the scene only, checkpoints every 10 steps, offline: `HF_HUB_OFFLINE`,
  `local_files_only`) prints one JSON event per line. `electron/voice/train.cjs` runs it as a child process: state in
  `<userData>/voice-lab/runs/<id>/run.json`, other output in `train.log`. Pause = a PAUSE file (checkpoint, stop); Stop
  kills the process and keeps the last checkpoint; both resume with `--resume`. Out of memory → one retry from the
  checkpoint with half the training length. The GPU queue has a `train` phase that unloads Ollama, frees ComfyUI and
  stops KoboldCpp first. The script ships next to the app (`extraResources`), because Python cannot read inside asar.
- **Evaluation and review (C6)**: `tools/voice-train/evaluate.py` has the writer (4-bit base, with or without the
  adapter) write every held-out scene from its card with the writer's sampler, and measures the perplexity of the
  original under the model. `electron/voice/evaluate.cjs` scores the result: mean Burrows' Delta, the traits, verbatim
  overlap, and a blind local judge (three reference passages, original and generated in random order). The baseline is
  measured once per dataset (`baseline.json`); the voice per run (`eval.json`). The verdict applies the plan's bar
  (Delta ≥ 30 % closer, perplexity lower, judge ≥ 40 %, no copying) and explains it per trait and per scene kind. When
  the bar is missed, up to three other settings are offered (higher rank, one more pass, half the learning rate), never
  repeating one tried; the author starts each, so no hours of GPU time are spent unasked. The side-by-side review shows
  the book and the voice (or the writer without it) per scene kind; good / not yet per scene and accept / reject are
  stored in the run's `review.json`.
- **Preset voices (C7)**: an accepted run is converted with llama.cpp's `convert_lora_to_gguf.py` (run with `-s`, not
  `-I`: it imports modules from its own folder) to `<userData>/voice-lab/voices/<slug>/adapter.gguf` (f16) and saved
  as `voices/<slug>.json` (HANDOFF C.2 step 10, plus `koboldModel` and `runId`). **KoboldCpp** loads it with `--lora`
  next to the writer's GGUF (checked on the author's PC: loads and writes). **Ollama**: the plan's `FROM` + `ADAPTER`
  route is refused by Ollama 0.40 ("LoRA adapters are no longer supported", checked 2026-12-17 on a temporary Ollama),
  so saving a preset no longer tries it. Deleting a preset removes its adapter, and its Ollama model only if the name
  starts with `inkwright-voice-`.
- **Ollama voices** (after C8, author: "Yes, add Ollama voices"): "Make an Ollama version" on a preset runs
  `electron/voice/ollamaVoice.cjs`: `tools/voice-train/merge.py` folds the adapter into the base safetensors one shard
  at a time (W += alpha/r · B·A; about one shard of memory) → `convert_hf_to_gguf.py` → one f16 GGUF →
  `llama-quantize` to Q5_K_M (the writer's size) → uploaded and created as `inkwright-voice-<slug>` with the template
  and parameters of the writer's Ollama model → work folder deleted. No install: llama-quantize ships with Ollama
  (`lib/ollama`); a copy in the tools' llama.cpp folder is preferred. Checked 2026-12-17 on Ollama 0.40.22: create-time
  `quantize` refuses GGUF imports, and for safetensors imports offers only MLX types that don't run
  MistralForCausalLM; Ollama also kept unreferenced uploads after a restart, so only the final file is uploaded.
- **Training base** (author, 17 Dec, E-C3 by "start the downloads"): the writer the author uses,
  TheDrummer/Rocinante-X-12B-v1 (Mistral Nemo 12B), its original safetensors as the base.
- **Using a voice (C8)**: Story Bible › Voice has a "Preset voice" picker (plus a strength, 30–100 %). The choice is
  `.margin/inkwright/voice.json` (`{schemaVersion: 1, preset, strength, used}`); "Preset voice: <name>" goes into
  `style.voice` only when it is empty. `novelVoice.resolve` decides per draft: KoboldCpp started by Inkwright loads the
  writer with `--lora <adapter.gguf>` (and `--loramult` below 100 %); an Ollama writer uses the preset's own Ollama model
  when one exists. Otherwise (adapter missing, preset not on this PC, another base model = "needs retraining", an Ollama
  writer with no voice model, a KoboldCpp the author runs themselves) the plain writer writes and the job says why.
  "preset voice: no" in a scene card or the chapter note writes that scene (or chapter) without the voice — KoboldCpp
  restarts without `--lora` for it. After a voiced draft, the copying check (`stylo.overlap`) runs against the source
  books and warns on a hit, and the use is recorded; the Book page then shows a reminder naming the voice, its books and
  the drafts, before export. The staged draft keeps `voice`.

## Consequences
- Imported books are untrusted data and are fuzz-tested (random bytes, damaged archives, zip bombs).
- A preset voice is tied to its base model; switching the writer's base marks presets "needs retraining".
