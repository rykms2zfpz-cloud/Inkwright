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

## Blind comparison
**Blind comparison: does a setting help?** (Settings › AI) lets you find out by reading. You see two texts for the same scene or question and pick the better one (keys **A**, **B**, **T** for about the same). Which setting made which shows only at the end. Three things can be compared:

- **Word choice**: Fresh against Classic, written by KoboldCpp.
- **Ideas** with or without the scene notes from your reference books. Your local model writes them, or Claude if you tick it.
- **Finding passages** in your reference books: rare words count more, or all words count the same.

The result says whether the score could just be luck. Under 10 decided pairs it says nothing, so read about 20. Several rounds add up. You can close Inkwright and go on later. Everything stays on your PC; passages from your books are deleted from the comparison after your last answer.

## KoboldCpp (optional)
KoboldCpp is a second program that runs a model on your graphics card, like Ollama. With the same model it writes better prose, because it can stop repeated phrases (DRY), make the wording less predictable (XTC) and ban typical AI phrases while it writes. Ollama still runs the helper that checks scenes.

How to use it (Settings › AI, *Write with KoboldCpp instead*):
1. Tick **KoboldCpp writes the prose**.
2. **Get KoboldCpp**: press **Download for NVIDIA** (about 660 MB; for GeForce/RTX cards) or **Other graphics card** (about 90 MB). Inkwright asks first, downloads it from KoboldCpp's own GitHub page into its own folder and checks the file. If KoboldCpp is already on your PC (for example in a `KoboldCpp` folder at the top of a drive, in Downloads or on the Desktop), Inkwright finds it by itself and shows **✓ Found**; somewhere else, pick it with **I already have koboldcpp.exe…**.
3. **Pick its model**: the list shows the `.gguf` files next to koboldcpp.exe and in its `models` folder, and the models you already downloaded in Ollama; KoboldCpp can run the same files, so there is nothing more to download. Or pick any other `.gguf` file. The chat template is set from the model's name (change it under *More settings* if the prose looks wrong).
4. That's all. When the local writer starts (a draft, or the overnight run), Inkwright starts KoboldCpp with that model, waits until it has loaded (a minute or two the first time), and stops it again whenever Ollama needs the graphics card (the helper's checks, or a director on this PC). **Start it now to test** tries it once.

*More settings*: the address (`http://127.0.0.1:5001`), context size (16,384 tokens suits 12B models on a 12 GB card), and the graphics card type.

Prefer to start KoboldCpp yourself? Pick **I start KoboldCpp myself** as the model, start koboldcpp.exe, pick your .gguf in its window and press **Launch**. Inkwright then uses it and never stops it.

**Less AI-sounding prose.** KoboldCpp bans about 450 phrases that models overuse ("her voice barely above a whisper", "dust motes danced") and backs up to try other words when one starts. It also learns: a four-word phrase your writer model uses in two or more drafts, and that you never write yourself, is banned for that model from then on. Names in your novel are never banned. With KoboldCpp 1.105.2 or later it also uses **Adaptive-P**, a way of picking words that avoids the most predictable ones. Under *More settings › Word choice* you can switch back to **Classic** if your model writes worse with it, or if it is too slow on a Vulkan card.

Explicit scenes only go to a KoboldCpp on this PC.

## Which one?
- Planning, checks and notes: Claude is best.
- Explicit scenes: only Ollama on your PC (see [Privacy](privacy.md)).

See also: [Settings](settings.md).
