# Inkwright

A Windows desktop app for planning, writing, revising and publishing web novels with AI. It brings together the
Mac apps **Margin** and **Lorewright** and the **Webnovel Writer** web app:

- **Plan** – a brainstorming partner asks one decision at a time (with options and a recommendation), fills your
  Story Bible, Style Guide and Series Planning as you go, checks the plan for contradictions, and finally tests it
  against a fantasy writer's craft reference. Works for new novels and for novels you have already started.
- **Write** – a rich editor (or plain Markdown), with style and canon highlights, notes on passages, full version
  history, a muse to brainstorm with, "rewrite selection", and a Claude agent that can make changes across files.
- **Write the next chapter** – plan → draft scene by scene → anti-AI style revision → length fix → continuity pass.
  The continuity pass keeps a chapter log and a progression ledger (levels, XP, gold… whatever your story tracks),
  and turns what happened into roadmap proposals and "please confirm" flags. **Auto-write** keeps going until you stop it.
- **Roadmap** – a node graph and timeline of events, setups/payoffs, characters, places, items and lore, with
  continuity checks (a dead character acting, a payoff before its setup, setups left open too long…).
- **Style & voice** – ~20 editing checks that learn from what you fix and ignore, your own rules, standing lessons,
  and a voice lab: build a profile from your chapters or from books (EPUB/TXT/MD/HTML), score chapters 0–100 against it.
- **Notes desk** – general notes ("arc 2 drags") get an answer and concrete change cards you apply or skip.
- **Publish** – copy chapters formatted for Royal Road, Scribble Hub, Wattpad or AO3, a release schedule with buffer,
  author's notes, daily word goal and streak, and a built-in browser for reader comments.
- **Book** – export an EPUB e-book and a print-ready PDF (6×9, 5×8, A5…), or a single manuscript file.

Your novel is a plain folder of Markdown files you own. Inkwright's data lives in a hidden `.margin` folder in the
same format as Margin on the Mac, so a novel opens on both.

## AI: your own Claude, or free local models

Inkwright does **not** use an API key. Each person uses their own AI:

- **Claude (recommended)** – Inkwright runs *Claude Code*, which comes with the [Claude desktop app](https://claude.ai/download),
  signed in to **your own** Claude Pro/Max plan. Usage counts against your plan, nothing extra is billed.
  On first start, choose Claude and press **Sign in with Claude**: a small window opens and your browser asks you
  to sign in. Inkwright never sees your password.
  (If you installed Claude Code separately, that works too; set its path in Settings if it isn't found.)
- **Ollama (free, local)** – install [Ollama](https://ollama.com/download), pick or download a model in Settings.
  Private and free, but slower and with weaker prose than Claude.

## Install

Download `Inkwright-Setup-x.y.z.exe` from the [Releases](https://github.com/rykms2zfpz-cloud/inkwright/releases) page
and run it. (Windows may warn that the installer isn't signed: choose *More info → Run anyway*.)

## Build from source

Needs [Node.js](https://nodejs.org) 22.12 or newer.

```powershell
npm install
npm run dev      # development (hot reload)
npm test         # core tests (no AI calls)
npm run dist     # builds release\Inkwright-Setup-<version>.exe
```

### Releasing an update

Installed copies check this repository's latest GitHub Release on startup and update themselves. To ship a version:
bump `version` in `package.json`, run `npm run dist`, then upload the three files from `release\`:

```powershell
gh release create v0.3.0 release\Inkwright-Setup-0.3.0.exe release\Inkwright-Setup-0.3.0.exe.blockmap release\latest.yml --title "Inkwright 0.3.0" --notes "What changed"
```

`npm run snap` starts the app on a throwaway profile with a sample novel and saves screenshots of every screen.

## Layout of a novel folder

```
My Novel/
  Chapters/Chapter 001 - Title.md …
  Story Bible.md  Style Guide.md  Series Planning.md  Negative Prompt Sheet.md  Progression Ledger.md
  Reference Material/…
  .margin/   setup.json (planning) · roadmap.json · brief.md · lessons.md · chapter-log.json · ledger.json
             history/ (every version of every file) · notes-desk.json · voice-profiles.json · schedule.json …
```

## License

MIT. The style word lists include lists from [proselint](https://github.com/amperser/proselint) (BSD).
