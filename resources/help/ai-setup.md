# Setting up the AI

Inkwright can use two kinds of AI. You can use either, or both.

## Programs on this PC
The first step of the setup, and **Settings › Programs**, show which programs Inkwright works best with are
installed, for your PC:

- **Ollama** and **a writer model**: write the prose on your own graphics card.
- **Claude Code**: Claude plans, reviews and checks continuity with your Claude plan. **Sign in** opens Claude’s own
  sign-in.
- **ComfyUI** and **an image model**: paint portraits, story moments and covers.

Downloads and installs run in the background: you can plan, write and paint while a model downloads. The status bar shows each running task; click one to see it or cancel it.

With an NVIDIA graphics card of 8 GB or more, all of them are recommended; with a smaller card the local ones are
optional. **Install** uses the Windows Package Manager (winget), which checks the installer; Windows may ask you to
allow it. Models are downloaded by Ollama or by Inkwright (checked with SHA-256). **Install all recommended**
installs the missing ones one after another. Nothing is installed without your click, and Inkwright works without
any of them.

## Claude
Uses your own Claude subscription through Claude Code, the program that comes with the Claude desktop app. Sign in once; Inkwright then uses your plan's usage. No API key and no extra cost.

## Ollama (on your PC)
A free program that runs open models on your own graphics card. Private and free: in Inkwright's design Claude directs and a local model writes the prose. A model fine-tuned for fiction writes well; the bake-off helps you pick one. Install Ollama, then pick or download a model in Settings › AI. With a 12 GB graphics card a 12B writing model fits well.

## Local writer next to Claude
Even with Claude as your main AI, a local model can write drafts (**Draft with the local writer** in Write next). Settings › AI › **Local writer** shows whether Ollama is running and lets you pick:

- **Writer model:** writes the prose.
- **Helper model:** runs the safety and continuity checks. "Same as the writer" means no switching. A different helper is usually better at checks, but only one model fits on the graphics card at a time, so each switch takes a few seconds; the job shows how long.

## Recommend models for my PC
Settings › AI › **Recommend models for my PC** reads your graphics card and memory and suggests a writer and a helper that fit, with room for the story so far. Models that only fit partly in system memory are marked **slow**. **Download** gets a model with its suggested settings; models that need you to accept terms on their website get **Open page** instead. If you earn money with your book (Patreon, KDP), models with a non-commercial license are hidden. Community models often don't state a license: check the model's page before you publish. **Check for a newer list** fetches an updated model list from Inkwright's GitHub page.

## Voice bake-off
**Voice bake-off** compares 2–4 models on this PC. Each writes the same scene twice with the same settings. You read the samples in pairs without knowing which model wrote which (keys **A**, **B**, **T** for a tie). At the end the names show, with a rating that builds up over all your bake-offs and the prose-check numbers. **Use … as the writer** switches to the winner. Everything stays on your PC.

## KoboldCpp (optional)
If you run KoboldCpp, tick **KoboldCpp writes the prose** under *Write with KoboldCpp instead*. Start KoboldCpp with your model file first (address `http://127.0.0.1:5001`) and pick the chat template that matches the model. KoboldCpp stops repeated phrases (DRY), makes the wording less predictable (XTC) and bans typical AI phrases while it writes. Ollama still runs the helper and is emptied while KoboldCpp writes. Explicit scenes only go to a KoboldCpp on this PC.

## Which one?
- Planning, checks and notes: Claude is best.
- Explicit scenes: only Ollama on your PC (see [Privacy](privacy.md)).

See also: [Settings](settings.md).
