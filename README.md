# Inkwright

A Windows desktop app for planning, writing, illustrating and publishing long web novels.

**Claude directs, a local model writes.** Claude (through your own Claude plan) plans the story, breaks each chapter
into beats, and reviews and checks continuity. A writer model on your own graphics card (Ollama or KoboldCpp) writes
the prose, beat by beat. You accept or reject every AI change before it lands. Explicit scenes never leave your PC.

## What it does

- **Plan**: a brainstorming partner asks one decision at a time (with options and a recommendation) and fills your
  Story Bible, Style Guide and Series Planning. Brainstorm ideas are checked against your rules afterwards, and every
  conflict offers two fixes. Works for new novels and novels you have already started.
- **Write**: a rich or plain Markdown editor with style and canon highlights, notes on passages, full version history,
  a muse, "rewrite selection", and a Claude agent for changes across many files. The agent works on a copy, and you
  accept or reject each changed file.
- **Write the next chapter**: Claude plans the chapter and its beats, the local writer drafts each beat, and you review
  the draft beat by beat. Only the parts you accept become the chapter. A continuity pass keeps a chapter log and a
  progression ledger (levels, XP, gold, or whatever your story tracks). **Auto-write** and an **overnight run** keep going
  until you stop them.
- **Roadmap and story graph**: a timeline and node graph of events, setups and payoffs, characters, places and lore,
  with continuity checks. The story graph can also be saved as linked notes you open in Obsidian.
- **Style and voice**: about 20 editing checks that learn from what you fix, your own rules, and a voice lab that scores
  chapters against a profile built from your own writing. A **bake-off** compares writer models blind on your story.
- **Pictures** (ComfyUI on your PC): character portraits, story moments, reference-picture scenes, an image bake-off,
  covers with a series look, A+ content for KDP, and short clips. Every picture keeps the prompt, seed and model it was
  made with.
- **Publish**: chapters formatted for Royal Road, Scribble Hub, Wattpad or AO3, a release schedule with a buffer, the
  AI share of every chapter (who wrote what) with each platform's disclosure hints, and the reader comments in a
  built-in browser.
- **Book**: an EPUB and a print-ready PDF (6×9, 5×8, A5 and others), or one manuscript file.

Your novel is a plain folder of Markdown files you own. Inkwright's data lives in a hidden `.margin` folder in the same
format as Margin on the Mac, so a novel opens in both apps.

## Inkwright for Mac

The same code also builds a Mac app (Apple silicon) that works with Claude only: planning, writing, book and publishing, without
local models, ComfyUI or Unreal. Both open the same novel folder. `npm ci && npm run dist:mac` on a Mac makes
`release-mac/Inkwright-<version>-arm64.dmg`; the "Mac build" workflow does the same on GitHub. See [ADR 172](docs/adr/172-inkwright-for-mac.md).

## The AI: your own Claude plus models on your PC

Inkwright uses no API key and sends no telemetry.

- **Claude**: Inkwright runs *Claude Code*, which comes with the [Claude desktop app](https://claude.ai/download),
  signed in to **your own** Claude Pro or Max plan. Usage counts against your plan, with nothing billed on top. Claude plans, reviews
  and checks; chapters marked as explicit are never sent to it.
- **A local writer**: [Ollama](https://ollama.com/download) (or KoboldCpp) runs an open writing model on your graphics
  card. Fine-tuned prose models write well, cost nothing, and keep the text on your PC. Settings recommends models that
  fit your card, and the bake-off lets you pick the best for your story. Inkwright also works with Ollama alone.
- **ComfyUI** (optional) paints the pictures, also on your PC.

On first start, a setup check shows which of these programs are installed and can install the missing ones (through
winget, only when you click).

## Install

Download `Inkwright-Setup-x.y.z.exe` from [Releases](https://github.com/rykms2zfpz-cloud/Inkwright/releases) and run
it. The installer isn't code-signed yet, so Windows may warn once: choose *More info → Run anyway*. Inkwright updates
itself from the same page.

## Build from source

Needs [Node.js](https://nodejs.org) 22.12 or newer on Windows.

```powershell
npm install
npm run dev      # the app with hot reload
npm run check    # lint, type check, unit tests, build and size budget (must pass before a push)
npm run e2e      # end-to-end tests of the real app (throwaway profile and sample novel)
npm run dist     # builds release\Inkwright-Setup-<version>.exe
```

Rules for contributors (and AI coding agents) are in [AGENTS.md](AGENTS.md); the design decisions are in
[docs/adr](docs/adr).

### Releasing an update

Installed copies look for the latest GitHub Release on startup. To ship a version, bump `version` in `package.json`,
merge it, and push a tag. CI (`.github/workflows/release.yml`) builds and tests the installer and puts it in a
**draft** release. Then sign `latest.yml` (see [ADR 034](docs/adr/034-update-signature.md)), upload the signature
and publish the draft:

```powershell
git tag v1.0.2; git push origin v1.0.2
gh release download v1.0.2 --pattern latest.yml --dir signing
node scripts/update-key.mjs sign <path-to-your-secret-key> signing\latest.yml
gh release upload v1.0.2 signing\latest.yml.minisig
gh release edit v1.0.2 --draft=false
```

## Layout of a novel folder

```
My Novel/
  Chapters/Chapter 001 - Title.md …
  Story Bible.md  Style Guide.md  Series Planning.md  Progression Ledger.md
  Reference Material/…   Art/…   Story Notes/ (optional, for Obsidian)
  .margin/   setup.json · roadmap.json · chapter-log.json · ledger.json · history/ (every version of every file) …
             inkwright/ (Inkwright-only data: provenance, drafts, reviews, brainstorm …)
```

## License

MIT. The style word lists include lists from [proselint](https://github.com/amperser/proselint) (BSD).
