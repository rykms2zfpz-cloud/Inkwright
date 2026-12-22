# ADR 071: ComfyUI add-ons are named, never installed

- Date: 2026-12-22
- Status: accepted (step 3.5 of `docs/PLAN-OPEN-NOTES.md`)

## Context
HANDOFF Part 5.2 wants no custom node installed silently, and allowed installing them through ComfyUI-Manager after consent. Checked:
nothing in the app installs one. The only installers are winget with a fixed list, Ollama's pull and hash-checked model files. One
workflow of five needs an add-on, `UnetLoaderGGUF` from ComfyUI-GGUF. Without it that model was still offered as a download of
several GB, could not be used afterwards, and nothing said why.

## Decision
1. **Inkwright does not install add-ons, also not after a question.** One model does not justify an installer for programs of others.
   The author adds them in ComfyUI, which has its own manager.
2. The model list says "Needs an add-on", names it, links to its page and says that it is a program that runs on the PC. The download is
   not offered, and refused, until ComfyUI has the add-on.
3. `ADD_ONS` in `art.cjs` is the allow-list: a test fails when a workflow asks for an add-on that is not on it.
