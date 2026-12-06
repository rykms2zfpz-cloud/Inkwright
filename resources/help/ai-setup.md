# Setting up the AI

Inkwright can use two kinds of AI. You can use either, or both.

## Claude
Uses your own Claude subscription through Claude Code, the program that comes with the Claude desktop app. Sign in once; Inkwright then uses your plan's usage. No API key and no extra cost.

## Ollama (on your PC)
A free program that runs open models on your own graphics card. Private and free, but slower and the prose is weaker than Claude's. Install Ollama, then pick or download a model in Settings › AI. With a 12 GB graphics card a 12B writing model fits well.

## Local writer next to Claude
Even with Claude as your main AI, a local model can write drafts (**Draft with the local writer** in Write next). Settings › AI › **Local writer** shows whether Ollama is running and lets you pick:

- **Writer model:** writes the prose.
- **Helper model:** runs the safety and continuity checks. "Same as the writer" means no switching. A different helper is usually better at checks, but only one model fits on the graphics card at a time, so each switch takes a few seconds; the job shows how long.

## Which one?
- Planning, checks and notes: Claude is best.
- Explicit scenes: only Ollama on your PC (see [Privacy](privacy.md)).

See also: [Settings](settings.md).
