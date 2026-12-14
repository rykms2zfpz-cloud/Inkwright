# ADR 036: Inkwright installs, starts and stops KoboldCpp itself

- Date: 2026-12-14
- Status: accepted

## Context
The author's list: KoboldCpp could not be installed from Inkwright, nothing explained how to use it, and it only
worked for some writing paths. Before, the author had to download KoboldCpp, start it with a GGUF file and keep it
running; meanwhile Ollama's helper could be loaded on the same card (KoboldCpp keeps its model in VRAM from launch).

## Decision
- `electron/ai/koboldRun.cjs`: downloads the Windows build (`koboldcpp.exe` for NVIDIA, `koboldcpp-nocuda.exe` for
  other cards) from the latest GitHub release of LostRuins/koboldcpp into `<userData>/koboldcpp/koboldcpp.exe`,
  only from `github.com/LostRuins/koboldcpp/releases/download/`, checked against the SHA-256 GitHub publishes for the
  asset (`digest`); no SHA-256, no download. Not on winget (checked 2026-12-14).
- Models: the GGUF blobs Ollama already has (`OLLAMA_MODELS` or `~/.ollama/models`, manifests → `blobs/sha256-…`) are
  offered by their Ollama names, or any `.gguf` file.
- Start: `--model --port --contextsize --gpulayers -1 (autofit) --usecuda|--usevulkan --skiplauncher --quiet`
  (KoboldCpp wiki/README, 1.126). Inkwright waits up to 5 minutes for `/api/extra/version`; if the process exits,
  its last lines are shown.
- Stop: KoboldCpp has no documented unload call (admin mode relaunches with another config), so freeing the card
  means ending the process tree. Only a KoboldCpp Inkwright started is ever stopped; one the author started by hand is
  used as it is (`koboldModel` empty).
- GPU phases (`director.realDeps`): writer → unload Ollama, start KoboldCpp; helper → stop KoboldCpp, load the
  helper; a new `director` phase before the scene cards stops KoboldCpp when the director runs on this PC's Ollama.
  KoboldCpp is stopped when the app quits.

## Consequences
- Switching between the helper and the KoboldCpp writer costs a KoboldCpp restart (model load) instead of two models
  sharing the card. The helper only runs around explicit scenes, so most chapters load KoboldCpp once.
- "Write chapter" (one AI writes everything) still doesn't use KoboldCpp; the writing-flow change (next PR) routes
  local writing through the director path.
