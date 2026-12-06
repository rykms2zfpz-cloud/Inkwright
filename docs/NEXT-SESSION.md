# Next session: finish M7, then M8–M11 (written 2026-12-06, evening)

## Read this first
- Rules: `AGENTS.md`, `CLAUDE.md`, `docs/HANDOFF.md` (Part 0 is binding; build order in Part 7.2).
- Small commits, a failing test before every fix, `npm run check` green before every push. Plain English to the author.
- **Never touch the "TBD" novel. Nothing may be created or changed in `C:\Users\timlu\Documents\Novels`**: use temp
  copies only. Don't launch the dev app with the real profile; use E2E with temp profiles and the sample novel.
- Ask before anything that changes the author's novel folders or publishes anything.
- Standing approvals (author, 2026-12-06):
  - Push each step, open a PR, and merge it yourself (`gh pr merge N --merge --match-head-commit <sha>`) only when
    all three checks (ubuntu, windows, e2e) are green.
  - HANDOFF Part 14 defaults: RAM detected at runtime, Royal Road + Patreon first, painterly fantasy, monetization
    yes (hide non-commercial models), public + MIT, Ollama first with KoboldCpp optional.
  - New npm packages are OK with a one-line reason in the PR.
- Account items (SignPath, releases) stay on the author's to-do list.
- **No more building with fakes only (author, evening of 2026-12-06):** use what is installed on this PC (Ollama,
  ComfyUI, KoboldCpp if present, Claude Code) to build and check features for real. **Ask for approval each time**
  before installing anything, downloading a model, or changing anything outside the repo. Unit tests and CI still use
  fake servers (CI has no GPU and none of these programs), so keep them deterministic.
- Wait for CI with `gh event listen --resource <PR url> --event com.github.pull_request.check_suite.status.changed.v1
  --timeout 20m` (run it in the background), then `gh pr checks N`.
- Tooling trap: Bash heredocs mangle backslashes (`\n` in JS strings). Use the Edit/Write tools, or write a small
  node script to the scratchpad and run it. Some files have CRLF line endings: normalize (`sed -i 's/\r$//'`) before
  a node string replace.

## Where things stand
| What | State |
|---|---|
| M0–M6 | merged into `main` (PRs #1–#13). M6 = recommender, KoboldCpp, prose-eval (`npm run prose-eval` in CI), bake-off |
| M7 parts 1–2 | branch `m7-continuity`, pushed; open a PR from it if none exists yet, merge when green |
| Tests | 284 unit tests, 31 E2E, `npm run check` green |

**M7 done so far** (ADR numbers reserved: 013 continuity, 014 codex + Context Inspector; the ADR files are not
written yet):
- `electron/core/continuity.cjs`: typed ledger v2 in `.margin/inkwright/continuity.json` (entities with
  aliases/status/fields, snapshots, days, issues), diffs `{entityId, field, from, to, evidenceQuote, chapter}` waiting
  for approval, `afterChapter`, `decideAndSync` (also corrects the v1 `ledger.json`), `updateEntity`, `setMain`, and
  validators: arithmetic, rule bounds, status window vs ledger, near-miss names, day order, dead/absent acting.
  Fixture: `test/fixtures/continuity/` (an errors chapter and a clean twin that must raise nothing).
- Hooked into `pipeline.save` (BOOK_SCHEMA ledger items now have `quote`; deaths are `stat: "status"`) and
  `staging.land`.
- `electron/core/codex.cjs`: entries with aliases, activation, priority, tokenBudget, progressions; Aho–Corasick
  `scan`, `select` with reasons; the store is `.margin/inkwright/codex.json`, seeded from the roadmap and plan. The
  director uses it and reports every beat call through `onContext` (saved to `.margin/inkwright/context-log.json`).
- UI (`src/components/ContinuityPanels.jsx`): ContinuityBox in Write next (data-tour `continuity`), Codex tab
  (`codex`), Context tab (`context-inspector`). E2E: `test/e2e/continuity.e2e.mjs`.

## Next steps
1. **Finish M7:**
   - Summaries: a non-explicit local summary per chapter ("plot events and character state changes in 3–6
     sentences, no sexual detail", HANDOFF Part 4 P0 / line ~328) via the local helper, stored in the chapter log
     with `summarySource: 'local'`. Use it for explicit chapters instead of anything Claude would see. Test with a
     fake chat.
   - Tour chapter "Keep the story straight" (steps: continuity, codex, context-inspector; add Write.jsx `tour:reveal`
     cases, already done for these 3 targets) + a tour E2E like the M6 one.
   - Help (`write.md`: Continuity, Codex, Context Inspector), What's new 0.7.0, package 0.7.0, ADRs 013 and 014,
     HANDOFF 0.5 "M7 done", update this file. Then the PR and merge.
2. **M8 ComfyUI** (HANDOFF Part 5 and line ~421): detect, install, portraits, moments, gallery; GPU queue that
   unloads Ollama first. Done when the fake-ComfyUI end-to-end test passes. Develop against the real ComfyUI on this PC (find where it is
   installed first); tests use a fake ComfyUI server. Ask the author before installs and model downloads (check licenses: FLUX.1-dev is non-commercial, so it is hidden when monetizing).
3. **M9** cover studio + KDP export (scenario 13: size calculator against KDP examples, license block).
4. **M10** publishing v2 (release planner, Stub Planner, compliance), video clips, overnight mode that survives a
   forced restart.
5. **M11** accessibility audit (axe), perf budgets (1M-word fixture), opt-in crash reports. Signing (SignPath)
   stays a to-do for the author.
Every milestone needs tour steps, help pages and What's new (HANDOFF Part 16.4).

## The author's to-do list (account and real-world items)
- Check the Royal Road / Scribble Hub AI rules by hand (their pages returned 403 to the tools).
- Try draft, brainstorm, reconcile and the bake-off with real Claude + Ollama; run `npm run prose-eval -- --ollama
  <model> --save` once models are installed, and keep good outputs as reference samples.
- Check the licenses of the community fine-tunes in `resources/models.json` before publishing with them.
- The "Check for a newer list" catalog URL only works once the GitHub repo is public.
- SignPath signing, the first release, auto-merge if wanted, and deleting old merged branches (m2-*, m3-*, m4-*,
  m5-*, m6-models).

---

## Older notes

**Update (end of M6):** M6 is complete (HANDOFF 0.5; ADRs 011–012): model catalog and recommender, KoboldCpp writer,
prose-eval harness in CI (`npm run prose-eval`), chapter Prose check, voice bake-off, tour chapter "Pick and compare
models", What's new 0.6.0. Next is M7 (HANDOFF Part 7.2): continuity v2, codex, Context Inspector.

**Update (end of M5):** M5 is complete (PRs #11–#12; HANDOFF 0.5). Next is M6 (HANDOFF Part 7.2): model
recommender on a 12 GB fixture, bake-off, prose-eval harness in CI, KoboldCpp backend.

**Update (end of M4):** M4 is complete and merged (PRs #6–#10; see HANDOFF 0.5). The sections below about M4 are
kept for reference. Next is M5 (HANDOFF Part 7.2): 8-card brainstorm, merge with `keptFrom`/`droppedDetails`,
decision history, blind mode.

## Where things stand
| Branch | What | State |
|---|---|---|
| `main` | M0 + M1 (storage v2) + M2 (PR #3) + M3 part 1 (PR #4) | merged |
| `m3-shell-2` | rest of M3 (from `main`): M3 is complete here | pushed only if the author said yes; otherwise local |
| `m2-providers`, `m3-shell` | old branches, already merged | can be deleted |
| Margin `history-v2` | Margin side of history v2 | PR rykms2zfpz-cloud/margin#1; its own session, see `docs/MARGIN-FOLLOWUPS.md` |

`npm run check` is green on `m3-shell-2`: 128 unit tests, 0 lint errors (20 old react-hooks warnings), start-up JS
262 kB of a 600 kB budget. `npm run e2e`: 21 tests pass locally. The new CI `e2e` job (windows-latest) has not run on
GitHub yet; check it on the first push.

## M3 is done (details in HANDOFF 0.5 and Parts 16–17)
Dark mode, layouts from 980 to 3440 px plus the portrait monitor, Ultrawide Writer's desk, status bar, text size,
command palette, title bar, resizable side panel, job dock, focus mode, keyboard-only use, first-run wizard,
tutorial engine (sample novel *The Keeper's Light* + replay provider, tour "Find your way around"), help pages
(F1, What's new), lazy-loaded views with a size budget, reload restore, Ollama info in Settings › AI, E2E in CI.

## Small open points
- `package.json` is now 0.4.0, matching What's new. Nothing is released yet.
- The test novel `C:\Users\timlu\Documents\Novels\Untitled novel` no longer exists (only "TBD" is in the recent
  list). Ask the author which test novel to use; until then use temp copies or the bundled sample novel. Never
  create or change anything in the Novels folder without asking.

## Next: M4 (HANDOFF Part 7.2 row M4)
"Claude directs, local writes" pipeline + diff review + provenance v1 + minor gate.
Done when: a full chapter is produced offline with stubs, and provenance shows the AI share.
Binding details: HANDOFF Part 4 (P0 items 1–5), Part 2 (provenance, mature scenes).
**Done in M4 part 1 (PR from `m4-pipeline`):** steps 1 and 2 below (ADR 005, ADR 006). Continue with step 3.

Suggested order (a failing test first each time):
1. **`minorGate`** (Part 4, P0 item 2): fails closed, three layers (bible ages ≥ 18 with aliases, English + German
   regex, helper `minorRisk`), runs before and after generation and at export, logs the event but never the text.
2. **Scene card → beats pipeline** (Part 4, P0 item 3): Claude writes the scene card (through `claudeGuard`), the
   local writer continues prose beat by beat in raw mode, `num_ctx` 16384, context filled in the given priority
   order. Stub providers so the whole chapter runs offline in tests.
3. **Model residency** (P0 item 4): unload/pre-warm between helper and writer phases, show the swap time.
4. **Diff review:** the author accepts or rejects each generated beat/scene before it lands in the chapter.
5. **Provenance v1:** per span `human | ai-generated | ai-edited | human-edited-ai` + model name, stored under
   `.margin/inkwright/`; "AI share" per chapter; Royal Road / KDP / Scribble Hub hints (Part 2).
6. **Tour steps and help pages** for the new features (from M4 on, every milestone ships them; Part 16.4).

## How to work (same rules)
- Follow `AGENTS.md`: a failing test before each fix; small commits; `npm run check` green before every push; no new
  dependency without a reason; check the official docs for external APIs (Ollama API for raw mode and keep_alive).
- **Ask before anything that changes the author's novel folders, or publishes anything (push, PR).** Never touch "TBD".
- Running the dev app: `npm run dev`. Stopping the background task does not stop Vite. Before restarting, end the
  leftover dev processes with this PowerShell line:
  `Get-CimInstance Win32_Process | ? { ($_.Name -in 'node.exe','electron.exe') -and $_.CommandLine -like '*Test Programs*Inkwright*' } | % { Stop-Process -Id $_.ProcessId -Force }`
- Monitors: main 3440×1440 (ultrawide) at x 0; portrait 1080×1920 at x −1080, y −480.
- Explain in simple English.

## Prompt for the next chat
> Continue Inkwright (`E:\Test Programs\Inkwright`). Read `AGENTS.md`, `docs/HANDOFF.md` (Part 0 is binding) and
> `docs/NEXT-SESSION.md`. Start M4 from `main` (merge `m3-shell-2` first if it is merged on GitHub) on a new branch
> `m4-pipeline`, beginning with the minor gate. Follow AGENTS.md: small commits, a failing test before every fix,
> `npm run check` green before push. Explain in simple English. Ask me before anything that would change my novel
> folders or publish anything. Never touch the "TBD" novel; ask me which test novel to use.
