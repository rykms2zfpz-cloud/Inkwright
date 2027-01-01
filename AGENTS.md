# AGENTS.md — rules for AI coding agents working on Inkwright

Read `docs/NEXT-SESSION.md` (where things stand) first, and `docs/HANDOFF.md` (the full plan) before larger work. **Part 0** of it holds the binding decisions; Part 7.2 is the
milestone order (one milestone per branch/PR). This file is the short version you must always follow.

## What Inkwright is
A Windows Electron + React app for planning, writing and publishing long web novels. A novel is a plain folder of
Markdown files plus a hidden `.margin/` folder of JSON that the author's Mac app (Margin) also reads.
Claude (through the user's own Claude Code CLI) plans and reviews; a local model (Ollama/KoboldCpp) writes prose.

## Commands
| Command | What it does |
|---|---|
| `npm install` | installs dependencies and the git hooks (lefthook) |
| `npm test` | all tests (`test/**/*.test.mjs`, Vitest; `npx vitest` watches) |
| `npm run lint` | ESLint (no errors and no warnings allowed) |
| `npm run typecheck` | TypeScript checks the JavaScript: `tsconfig.json` the main process, `scripts/strict.mjs` the same strictly (every file passes; `scripts/strict-open.json` stays empty, and the map generators have `tsconfig.grids.json`), `tsconfig.src.json` the pages and their calls (ADR 181) |
| `npm run check` | lint + typecheck + tests + production build + start-up size budget (`scripts/budget.mjs`): must be green before any push |
| `npm run e2e` | end-to-end tests of the real Electron app (Playwright, `test/e2e/`); throwaway profile and novels, never the author's folders (each run has its own temp folder, `test/ownTemp.mjs`, and deletes it). The windows are invisible; `INKWRIGHT_E2E_SHOW=1` shows them. Also runs in CI on Windows. Never run it next to `npm run check` or a build: they rebuild `dist/` under the running app |
| `npm run dev` | app with hot reload |
| `npm run dist` | Windows installer in `release/` |

## Where things are (today; the target layout is in HANDOFF Part 7.1)
- `electron/main.cjs` — window, menus, updater, opening and closing a novel, and the IPC `api` object
- `electron/ipc/*.cjs` — the calls from the window by area (writing, planning, universe, pictures …); what they share with `main.cjs` comes in as `ctx`. `test/fixtures/calls.txt` lists all call names
- `electron/core/novel.cjs` — **the only place that reads/writes novel files** (chapters, `.margin` stores, path moves)
- `electron/storage/` — what `novel.cjs` builds on: `atomic.cjs` (atomic write, careful read, JSON + backups),
  `history.cjs` (history v2, ADR 003), `lock.cjs`, `conflicts.cjs` (sync conflict copies), `io.cjs` (the fs calls,
  swappable for fault-injection tests)
- `electron/core/*.cjs` — planner, pipeline (write next chapter), roadmap, style, voice, notes, publish, book
- `electron/ai/` — `llm.cjs` (one entry point; every call declares `guard: { purpose, sceneIds? }`),
  `providers/claude.cjs` (Claude Code CLI: `once`, `agent`), `providers/ollama.cjs`, `residency.cjs` (one local model
  in memory, discovery), `guard.cjs` (claudeGuard, ADR 004: explicit chapters never reach Claude),
  `providers/replay.cjs` (recorded answers while the tour's sample novel is open)
- `electron/builders/` — character sheets, stat rules, the template library, psychology checks (ADR 047–049, 055, 059)
- `electron/library/` — reference books: passages, scene notes, ratings (ADR 063). Book text never reaches Claude.
  `bibles.cjs`: the author's shelf of story bibles (ADR 172), only shown, never part of a prompt
- `electron/voice/` — Voice Lab: EPUB import, training runs, preset voices (ADR 060); its Python scripts are in `tools/voice-train/`
- `electron/comfy/` — pictures and clips through the local ComfyUI, and the one GPU queue (`gpuQueue.cjs`, ADR 015–017, 022)
- `electron/studio/` — the bridge to Inkwright Studio in Unreal (ADR 050, 056, 061)
- `types/` — the types of the calls between window and main process, read from `Api` in `main.cjs` (ADR 181)
- `studio/` — copy of the Unreal project's own scripts and config; the real project is outside the repo
- `src/` — React renderer (`views/` loaded on demand with `React.lazy`, `components/`), talks to main only via
  `window.inkwright.call(name, ...args)`. Tours are data in `src/tour/tours.js` (steps point at `data-tour` attributes).
- `resources/` — shipped files: `sample-novel/` (the tour's novel + `recorded.json`), `help/` (help pages, What's new)
- `test/` — Vitest tests (ES modules that `require()` the CommonJS app code); `test/storage*.test.mjs` cover the file-safety rules below

## Non-negotiable rules
1. **No data loss.** Every write goes through `Novel.write` / `writeRaw` / `store` / `writeData` (atomic, retried,
   history step). Never call `fs.writeFileSync` on novel files directly. AI output is never saved without a diff the
   author can reject.
2. **Folder format stays Margin-compatible.** Changing the shape of a `.margin` file needs a migration, a backup and a
   test. Inkwright-only data goes under `.margin/inkwright/`. Anything keyed by a chapter path must be added to
   `Novel.movePathEverywhere` so rename/delete keep it.
3. **Safety gates fail closed** (content firewall for Claude, minor-protection gate, no cloud models for mature
   content; HANDOFF Part 4). Never weaken them; they need tests.
4. **Test first for bugs.** Every bug fix starts with a failing test that reproduces it. Never delete, skip or loosen
   a test without a written reason in the PR.
5. **Green before push.** `npm run check` must pass. lefthook runs it on `git push`; the Claude Code hooks in
   `.claude/settings.json` run tests after each edit and before you finish.
6. **Small changes.** One milestone or one fix per PR; keep PRs reviewable (aim for < 400 changed lines).
7. **No new dependency** without a one-line reason in the PR. Prefer Node/Electron/browser built-ins.
8. **Check the docs.** For Electron, Claude Code CLI flags, Ollama, KoboldCpp, ComfyUI, electron-updater and KDP specs,
   read the current official docs before using an API. Note any difference from HANDOFF in the PR.
9. **Privacy.** No telemetry. Never log manuscript text, prompts or file names unless the author enabled verbose
   local diagnostics.
10. **Windows first.** Paths can be long, locked by antivirus/OneDrive, case-insensitive and contain Unicode;
    use `safeName` for any file name built from user text. Kill child processes with their whole tree.

## Conventions
- CommonJS (`.cjs`) in `electron/`, ESM + JSX in `src/` (types in comments, checked by TypeScript; no `.ts` files and no build step, ADR 181).
- Errors shown to the author are plain sentences that say what happened and what to do; no stack traces.
- An empty `catch {}` needs a comment saying why ignoring the error is safe.
- Comments explain *why*, not what.

## When unsure
Ask the author if it touches the folder format, safety gates or anything that gets published. Otherwise pick the
simplest option that meets the milestone's "done when", and record the decision in `docs/adr/`.
