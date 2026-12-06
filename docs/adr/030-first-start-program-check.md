# ADR 030: First-start program check with one-click installs

- Date: 2026-12-06
- Status: accepted

## Context
The author asked for a check on first start: is everything installed that Inkwright needs to run at its best, and if
not, offer to download and install it. Before this, the wizard showed the graphics card and offered one Ollama model;
Ollama, Claude Code and ComfyUI had to be found and installed by hand.

## Decision
- `electron/core/setupCheck.cjs` reads (never changes) five parts: Ollama, a writer model, Claude Code (installed and
  signed in), ComfyUI, an image model. `check()` is pure and tested: with an NVIDIA card of 8 GB or more every part is
  recommended; with less, only Claude is, and the local parts are optional.
- Installs, only on the author's click and a confirmation that names the license and size:
  - programs with the **Windows Package Manager** (winget, built into Windows 10/11) and an exact id from a fixed list
    (`Ollama.Ollama`, `Anthropic.ClaudeCode`, `Comfy.ComfyUI-Desktop`, checked with `winget show` on 2026-12-06),
    silent, with winget's own installer hash check. No other id can be passed in.
  - the writer model with Ollama's own download, the image model (Z-Image Turbo) with Inkwright's SHA-256 checked
    download (ADR 016).
  - without winget (or not on Windows) the button opens the program's download page.
- "Install all recommended" runs the installs one after another, after one confirmation.
- It is the first wizard step ("Your PC", replacing the separate PC and model steps) and a Settings section.
- Tests never probe the real PC: E2E passes the facts in `INKWRIGHT_SETUP_FACTS` and replaces winget with a stand-in.

## Consequences
- winget may show a Windows prompt (UAC) for programs that install for all users; the author answers it.
- Claude Code still needs the author's own sign-in; Inkwright opens it, it never handles the login.
- KoboldCpp is not offered (no winget package; it is optional anyway).
