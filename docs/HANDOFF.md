# Inkwright — Handoff for a coding agent

> **State on 22 Dec 2026:** version 1.7.0. M0–M11 are done except signing, Part 1 is fixed except item 9, tests run on Vitest and
> Playwright, CI runs on Ubuntu and Windows. Current state: `docs/NEXT-SESSION.md`; open work: `docs/PLAN-OPEN-NOTES.md`; map of the
> code: `AGENTS.md`. The two lines below describe the repo **when this plan was written** (v0.2.0).

Repo: https://github.com/rykms2zfpz-cloud/Inkwright (v0.2.0, Electron 45 + React 19 + Vite 8 + TipTap 3 + @xyflow/react, plain JS/CJS, ~5.8k lines, node:test only, no CI).
Main files then: `electron/main.cjs` (all IPC handlers in one `api` object), `electron/ai/{claude,ollama,llm}.cjs`, `electron/core/*.cjs` (novel storage, planner, pipeline, roadmap, style, voice, publish, book), `src/views/*.jsx`, `src/components/*.jsx`, `test/core.test.cjs`.
Author: one person (cybersecurity student, Germany), Windows desktop with **RTX 3080 Ti 12 GB**, also a MacBook (the Mac app "Margin" shares the novel folder format). Writes long progression-fantasy/LitRPG web serials (1M+ words) for Royal Road, Patreon and later Kindle.

---

## 0. Read this first

### 0.1 How to use this file
- This is the **single source of truth** for the plan. It was written in several rounds, so later parts refine earlier ones. **Precedence when two parts disagree: Part 0 > Part 4 > Parts 9–11 > Part 2 > Part 3 > everything else.** Part 0.3 already resolves every conflict that is known.
- Work in the **milestone order of Part 7.2** (M0 → M11), one milestone per branch/PR, tests in the same PR. Part 11.7 says which test infrastructure must exist before which milestone.
- Before writing code that uses an external tool's API or flags (Electron, Claude Code CLI, Ollama, KoboldCpp, ComfyUI, electron-updater, KDP specs), **check the current official docs**. Model names, CLI flags and platform rules in this file are from December 2026 and change often; where this file and the docs disagree, the docs win, and you note it in the PR.
- When something is unclear and it affects the novel folder format, safety gates or what gets published, **ask the author** instead of guessing. Everything else: choose the simplest option that meets the "done when" criteria and write it down in an ADR (Part 10.6).
- First thing to create in the repo: `AGENTS.md` (+ `CLAUDE.md` pointing to it) containing Part 0, the architecture map (Part 7.1), the commands, and the rules in Part 10.6. Keep this handoff file in the repo as `docs/HANDOFF.md`.

### 0.2 Map of this file
| Part | Topic | Type |
|---|---|---|
| 1 | Confirmed bugs in today's code (with repro) | fix first (M0) |
| 2 | The author's core design: local writer + Claude director, 8-card brainstorm, model recommender, mature scenes, provenance | features (M2–M6) |
| 3 | Research roadmap: storage, Claude runner, signing, continuity engine, codex, linter, publishing, editor perf | features + engineering |
| 4 | Research addendum to Part 2 (overrides it): Claude firewall, minor gate, beat-sized generation, VRAM residency, samplers, antislop, brainstorm diversity, quality harness, model table | **binding details** |
| 5 | ComfyUI: detection, model install, portraits, story moments, short clips, GPU sharing, image safety | feature (M8) |
| 6 | Cover studio for Kindle/print, series branding | feature (M9) |
| 7 | Target architecture and milestone order | **plan** |
| 8 | App shell UI, look and feel, performance budget | feature (M3) |
| 9 | Risk register with precautions | **checklist** |
| 10 | Engineering practices for cheap fixes | **rules** |
| 11 | Testing strategy, git hooks, CI, agent hooks, release safety | **rules** |
| 12 | Canonical data layout and core types | **reference** |
| 13 | Acceptance scenarios (what "it works" means) | **tests** |
| 14 | Open questions for the author | ask before the related milestone |
| 15 | Glossary | reference |
| 16 | First-run setup, interactive tutorial and built-in help | feature (engine in M3, one tour chapter per later milestone) |
| 17 | Ultrawide mode for the 34" 3440×1440 monitor (toggle on/off) | feature (M3) |

### 0.3 Canonical decisions (resolves every known conflict in this file)
| Topic | Decision |
|---|---|
| Who writes prose | Default mode **"Claude directs, local writes"**. Modes: `local-only` (templates, no Claude), `claude-directs` (default), `claude-writes` (legacy). Claude never writes prose in `claude-directs`. |
| Who assembles the local writer prompt | **The app** (`promptBuilder`), from Claude's scene card + codex + summary + exemplars + recent prose, within the token budget of Part 4, item 3. Claude does not paste whole prompts. |
| Generation unit | **Beats of 400–700 words**, 2–4 per scene, raw/text-completion mode. Never a whole chapter in one call. |
| Writer context | `num_ctx = 16384` for Nemo-class writers (12K "safe"); KV cache q8_0 with flash attention. |
| Writer quant on 12 GB | **Q5_K_M** default, Q4_K_M if VRAM is tight. Not Q6_K. |
| Writer sampler | temp 0.85–1.0, min_p 0.05, top_p 1, top_k 0, repeat penalty 1.0–1.05, DRY 0.8/1.75/2 where supported, XTC opt-in. |
| Banned phrases | Enforced at **generation time** (KoboldCpp `banned_strings` or client-side antislop) + linter. **Never listed inside prompts.** |
| Local backends | Ollama = default (onboarding, helper). KoboldCpp = optional "quality backend" for the writer. llama-server optional. LM Studio basic only. |
| Model residency | One local model loaded at a time (`OLLAMA_MAX_LOADED_MODELS=1`), phase-based swapping, one global GPU queue shared with ComfyUI. |
| Review of sexual scenes | **Local reviewer only.** Claude never receives explicit text in any call (claudeGuard). Continuity uses a non-explicit local summary. |
| Minor protection | **Fail closed:** numeric age ≥ 18 for every cast member of a `sexual` scene, no override; checks before/after generation and at export; also for images and covers. |
| Mature images | Off in v1. Covers always SFW. |
| Brainstorm | 4 Claude cards (verbalized sampling) + 4 helper cards (persona + temperature ladder), multi-select, Claude merges with `keptFrom` / `droppedDetails`. **Creativity first:** card generation is never constrained by the Story Bible rules; conflicts are labelled, not filtered, and fixed **at the end** in a separate reconciliation step the author approves (Part 2.2c). |
| Data location | Inkwright-only data under **`.margin/inkwright/`** (brainstorm, covers, ledger v2, summaries, provenance, usage, queue). Files Margin already uses stay where they are. |
| Language | TypeScript, migrated gradually (`allowJs` + `checkJs` first). |
| Unit test runner | **Vitest** (existing node:test tests get ported in M0/M1). |
| Dependency updates | **Renovate** (not Dependabot), weekly, grouped, `minimumReleaseAge` 3 days; Electron pinned exactly. |
| Git hooks | **lefthook**. |
| Code layout | Part 7.1 (`electron/…` for main, `src/…` for renderer). Paths like `src/main/...` in research quotes mean the Part 7.1 equivalent. |
| Updater | Pin electron-updater 6.x / electron-builder 26.x until signing works; minisign check on `latest.yml` meanwhile. |
| Auto-posting to platforms | **Never.** Paste-ready exports and checklists only. |
| Tutorial | First-run setup wizard + interactive tour on a bundled sample novel with recorded AI answers (works offline, uses no Claude usage). Every feature milestone ships its own tour chapter + help page. |
| Ultrawide | A toggleable **Ultrawide mode** (auto-suggested at ≥ 2560 px wide and aspect ≥ 2.1). **The whole screen is used, no empty areas:** extra width goes to bigger text and to useful context panels; text lines stay ≤ ~75 characters (bigger font, not longer lines) (Part 17.6). |
| Text size | **Nothing to squint at.** Minimum UI text 14 px (at 100% scaling), body UI 15–16 px, editor 20 px default (22 px in Ultrawide mode), brainstorm card text 17–18 px; one "UI size" setting scales everything (Part 17.7). |

### 0.4 Non-negotiable rules (also go into AGENTS.md)
1. No data loss: every write goes through `storage/` (atomic, backed up, history step). Nothing AI-made is written without a staging diff the author can reject.
2. The novel folder stays plain Markdown + `.margin/` JSON, readable by Margin; schema changes need a migration + backup + test.
3. Safety gates (claudeGuard, minorGate, cloud refusal for mature content) fail closed and have tests; never weaken them.
4. Every bug fix starts with a failing test. Never delete, skip or loosen a test without a written reason in the PR.
5. `npm run check` must be green before a commit is pushed (lefthook + Claude Code Stop hook enforce it).
6. No new dependency without a one-line reason in the PR; prefer the platform (Node/Electron/browser) first.
7. Privacy: no telemetry by default; no manuscript text, prompts or file names in logs or reports unless the author opts in locally.

### 0.5 Status: M0 was started on 2026-12-05 (branch `m0-safety-net`, delivered as a patch)
A first part of M0 was already done and delivered as `inkwright-m0-safety-net.patch` (apply it as described in
`APPLY-PATCH.md`). It contains:
- **Fixed with regression tests** (`test/storage.test.cjs`, 10 new tests, all 22 tests green): Part 1 bugs 1–4,
  Windows-safe `safeName` (reserved names, trailing dots, control characters, NFC), atomic writes with EPERM/EBUSY
  retry for *all* `.margin` and chapter writes, `.recovered-` copy when a lock never clears, damaged JSON moved aside
  as `.corrupt-` (never silently reset), history index rebuilt from version files, `Novel.movePathEverywhere`
  (rename/delete now also move annotations, chapter log, author's notes, schedule and roadmap), deleting writes a
  history step and never overwrites an earlier deleted chapter.
- **Hardening:** webview lockdown (`will-attach-webview`), permission denial for the feedback browser, single-instance
  lock, renderer-crash reload, child-process registry with whole-tree kill on cancel/quit/update, agent with
  `--disallowedTools Bash,WebFetch,WebSearch,Task` and `--max-turns`.
- **Tooling:** fixed `npm test`, new `npm run check`, exact pins for electron / electron-builder / electron-updater,
  lefthook (tests on commit, check on push), GitHub Actions CI on Windows + Ubuntu (actions pinned to commit SHAs),
  `.gitattributes` (LF), `AGENTS.md`, `CLAUDE.md`, Claude Code hooks (`.claude/settings.json` +
  `.claude/hooks/check.cjs`: tests after each edit, full check before stopping, loop guard), ADR template + ADRs 001–002.
- **Not verified here** (no Windows/Electron runtime in the cloud workspace): launching the app. The author must run
  `npm run dev` once and click through: open a novel, rename and delete a chapter, open the reader-comments browser,
  write with Claude. CI will run the tests on Windows.
- **M1 (branch `m1-storage-v2`, 2026-12-05):** ESLint, Vitest, checkJs (strict for `electron/storage/`), storage v2
  (`electron/storage/`: atomic IO with fault injection, readText that never turns an unreadable file into an empty
  chapter, JSON backups, history v2 per ADR 003, locks, sync conflict copies, save conflicts with `baseHash`).
  Margin's v2 support is branch `history-v2` in the Margin repo (PR rykms2zfpz-cloud/margin#1), not yet tested on a
  Mac. Everything Margin still needs is in `docs/MARGIN-FOLLOWUPS.md` (done in separate Margin sessions).
- **M2 (branch `m2-providers`, on top of `m1-storage-v2`, 2026-12-05):** provider layer (`electron/ai/providers/`,
  capability flags), Claude runner rewrite (stdin prompt, deny rules, watchdog), claudeGuard (ADR 004) with the
  chapter-list lock button, Ollama discovery and residency (one model loaded, `OLLAMA_NO_CLOUD=1`, local-only for
  explicit text). Tests: `test/ai.test.mjs` (fake claude, fake Ollama server, guard). Ollama discovery/residency
  shows in Settings › AI (done in M3). Still to come: automatic marks from the M5 mature-scene flow.
- **M3 (PR #4 part 1 merged; part 2 on branch `m3-shell-2`, 2026-12-06):** the new shell (Part 8) and Parts 16/17.
  Part 1: dark mode (System default), a layout from 980 px to the 1080 px portrait monitor, Ultrawide mode with the
  Writer's desk, status bar, UI size, text never below 14 px, command palette (Ctrl+K). Part 2: custom title bar
  (Mica, window position per monitor), resizable side panel, job dock with taskbar progress, focus mode, keyboard-only
  use (F6), first-run wizard, tutorial engine with a sample novel and recorded AI answers (replay provider), help
  pages (F1) and What's new, views loaded on demand (start-up JS 1161 → 262 kB, budget in `npm run check`), reload
  keeps the open novel, Ollama models in Settings. Tests: 128 unit, 21 E2E (`npm run e2e`, also in CI on Windows),
  including tour chapter 1 end to end and the ultrawide checks of acceptance scenario 18. Next: M4 (`docs/NEXT-SESSION.md`).
- **M4 part 1 (branch `m4-pipeline`, 2026-12-06):** minor gate (ADR 005: Story Bible ages with aliases, English +
  German word scan, local helper; before/after each beat and at every export; log without text), a fail-closed fix for
  a damaged `mature.json`, promptBuilder + director + `ollama.generate` raw mode (ADR 006): a whole chapter is drafted
  offline with stubs and nothing is saved.
- **M4 done (PRs #6–#10, 2026-12-06):** model residency between helper and writer phases with the swap time shown,
  draft review (ADR 007: every beat accepted or rejected, only accepted parts land as a new chapter), provenance v1
  (ADR 008: character spans per chapter, AI share, Royal Road / KDP / Scribble Hub hints in Publish › AI disclosure),
  the local writer and helper pickers in Settings › AI also next to Claude, tour chapter "Write with your local
  model" (the sample novel ships a draft to review), help sections and What's new 0.4.0 (package.json 0.4.0).
  Next: M5.
- **M5 done (PRs #11–#12, 2026-12-06):** brainstorm with 8 cards (ADR 009: Claude's 4 by verbalized sampling, the
  helper's 4 by persona slots on a Wildness ladder, fallbacks both ways, near-duplicates dropped, "breaks: …" labels
  after generation, number keys and Enter, star/edit/comment, 8 more with rejected-premise memory, You decide, blind
  mode with pick statistics, a merge that keeps every name or lists it as dropped, decision files per topic, "Use
  this" saves the value word for word). Reconciliation (ADR 010): "Check against my rules" and "Check the whole
  bible", two fixes per conflict or an exception with a note, nothing applied without a pick, one History step per
  fix, a reminder in Write next. Tour chapter "Brainstorm with 8 cards" (the sample novel ships a plan in progress
  and recorded answers), help, What's new 0.5.0. Next: M6.
- **M6 done (2026-12-06):** model catalog `resources/models.json` (sizes and gated flags read from Hugging Face and
  ollama.com) and "Recommend models for my PC" (ADR 011: weights + q8 KV cache + 0.8 GB in the free VRAM, offload
  when RAM ≥ 32 GB, non-commercial hidden when monetizing, one-click pull with the sampler preset, catalog update
  from the repo). KoboldCpp as an optional writer (ADR 011: SSE, abort by genkey, DRY/XTC/banned phrases; Ollama
  keeps the helper). Prose-eval harness (ADR 012: `npm run prose-eval` in CI, 12 golden cards with seeds, live mode
  for Ollama/KoboldCpp) and the chapter Prose check. Voice bake-off (blind pairs, local Elo, winner preset). Tour
  chapter "Pick and compare models", help, What's new 0.6.0. Next: M7.
- **M7 done (PRs #14–#15, 2026-12-06):** continuity engine v2 (ADR 013: typed ledger in
  `.margin/inkwright/continuity.json`, diffs with evidence quotes waiting for approval, deterministic validators for
  arithmetic, rule bounds, status windows, near-miss names, day order and dead/absent characters acting), private
  chapter summaries by the local helper (`summarySource: 'local'`; explicit chapters reach Claude only through them,
  checked live with mistral-nemo:12b), codex v2 with aliases, activation, priority, budgets and progressions, and the
  Context Inspector (ADR 014). Tour chapter "Keep the story straight", help, What's new 0.7.0. Next: M8 (ComfyUI).
- **M8 done (PRs #16–#19, 2026-12-06):** ComfyUI client (ADR 015: detect venv/portable/Desktop installs, probe,
  model lists from the loader nodes, `/prompt` + WebSocket, start hidden on 127.0.0.1, refuse remote, flag
  `--listen` on the network) and one GPU queue (Ollama unloaded before, `/free` after). Portraits and story moments
  (ADR 016/017: templates in `resources/comfy-workflows/`, `resources/image-models.json`, adults-only / SFW / no real
  people, names never in prompts, `Art/` with sidecars, reference picture linked from the codex), downloads into
  ComfyUI with resume + SHA-256, the Images view, tour chapter "Make pictures of your story", What's new 0.8.0.
  Checked live with ComfyUI 0.44.0 on the RTX 3080 Ti. Not yet: scenes that use the reference image (edit/IP-Adapter
  model), clips (M10). Next: M9 (cover studio + KDP export).
- **M9 done (PRs #20–#21, 2026-12-06):** KDP size calculator and license block (ADR 018: spine per paper, bleed,
  page ranges, spine text above 79 pages, eBook 1600 × 2560; KDP's 6 × 9 / 500 cream example gives 13.5 × 9.25 in),
  cover layout with the shipped SIL OFL fonts, Cover studio in the Book view (ADR 019): text-free cover art into
  `Art/Covers/<book>/`, 4× ESRGAN upscale as a separate time-limited ComfyUI job, eBook JPEG captured at full size
  through device emulation, paperback wrap via printToPDF, both measured after export into `Upload/Covers/`;
  thumbnail size/contrast and print DPI warnings; ComfyUI log file and a "stopped answering" check. Tour chapter
  "Make a cover", What's new 0.9.0. Checked live (Z-Image Turbo GGUF + 4x-UltraSharp, 3 of 3 runs in ~45 s).
  Next: M10.
- **M10 part 1, overnight runs (PR m10-overnight, 2026-12-06):** ADR 020. Draft N chapters in a row, each staged for
  review; a beat-level checkpoint in `.margin/inkwright/overnight-chapter.json` (resume asks for no new plan and
  writes at most the cut-off beat again); chapters of the night count as context for the next; auto-resume on the
  next start (`settings.overnightNovel`); GPU temperature guard (nvidia-smi, 83 °C, 5 °C hysteresis, 30 s checks);
  3 failures in a row stop the run. E2E kills the app mid-chapter and checks the resume (scenario 14). Checked live
  with Ollama mistral-nemo:12b (1 chapter, 4 beats, 33 s). Tour step "Draft overnight", Write help, What's new 0.10.0.
  Merged as PR #22.
- **M10 part 2, publishing v2 (PR m10-publish, 2026-12-06):** ADR 021. `release.cjs`: Patreon tier offsets with
  "due now" and per-date lists, buffer health (ok / low under 2 weeks / broken), Stub Planner for KDP Select
  (Kindle+; KDP's help read live: exclusive, 90-day auto-renewing terms, no stated free-sample allowance, so the
  planner warns), stats CSV import against the release log, compliance card from `resources/platform-rules.json`
  (checked date + verify links). Golden-file tests for paste-ready HTML per platform; they caught fenced ``` blocks
  leaking into pastes (fixed in `md.toHTML`). Publish tabs "Patreon & buffer", "Kindle exclusivity", "AI disclosure &
  rules"; tour chapter "Plan your releases"; Publish help; What's new 0.10.0.
  Merged as PR #23 (with a tour fix: a lazy view is asked again to reveal its tab; checked with the CPU slowed 6×).
- **M10 part 3, clips (PR m10-clips, 2026-12-06):** ADR 022. Wan 2.2 14B image-to-video (lightx2v 4 steps) from
  Inkwright's own pictures, template from the author's tested ComfyUI workflow; names become "the person"; clip queue,
  optionally made by the overnight run after its chapters (temperature guard per clip). The E2E found that
  undressing wording passed the image safety words: fixed for pictures and clips. Live: 5 s clip in 113 s.
  **M10 is complete.** M11 accessibility audit done (ADR 023, axe in light/sepia/dark); perf budgets on a generated
  1M-word novel pass (ADR 024, `npm run perf`, nightly CI); crash reports kept on the PC, redacted, shared by hand
  (ADR 025). **M11 is complete except signing (SignPath), which needs the author's account.**
- **M0 has nothing open.** Its leftovers (Part 1 bugs 5, 7 and 10) were done later; see the status table in Part 1.

---

## Part 1 — Confirmed bugs (all reproduced)

> **Status, checked against the code on 22 Dec 2026.** The texts below describe v0.2.0 and are kept as history.
>
> | # | Bug | Status |
> |---|---|---|
> | 1 | `npm test` fails | fixed: Vitest (`npm test`) |
> | 2 | Deleting destroys an earlier deleted chapter | fixed: `Novel.removeChapter`; `test/storage.test.mjs` |
> | 3 | Rename loses notes and links | fixed: `Novel.movePathEverywhere`; `test/storage.test.mjs` |
> | 4 | A corrupt history index wipes history | fixed: `electron/storage/`; `test/storage.test.mjs`, `storage-v2.test.mjs` |
> | 5 | Every autosave rewrites the whole history index | fixed: history v2, append-only logs (ADR 003) |
> | 6 | `<webview>` without a guard | fixed: `will-attach-webview` and denied permissions in `main.cjs`; the `WebContentsView` idea was not done |
> | 7 | The agent edits the novel folder directly | fixed: works on a copy, each change reviewed (ADR 033) |
> | 8 | Claude CLI hardening | fixed: prompts over stdin, lean flags kept and tested (`test/ai.test.mjs`) |
> | 9 | Unsigned auto-update | **open**: versions are pinned and a signature check is built (ADR 034), but it is off until `resources/update-key.pub` exists |
> | 10 | No accessibility attributes | fixed: audit with axe in every theme (ADR 023); a try with a real screen reader is the author's |

1. **`npm test` fails.** `"test": "node --test test/"` makes Node 22 treat `test/` as a module path ("Cannot find module .../test"). Fix: `"test": "node --test \"test/**/*.test.cjs\""`. The 12 tests pass when run directly.
2. **Deleting a chapter can destroy an earlier deleted chapter.** `Novel.removeChapter` writes to `Reference Material/Deleted/<basename>` with `writeRaw`, which overwrites. Repro: create "Chapter 001 - A", delete it, create a new "Chapter 001 - A" (the number is reused because the folder is empty), delete it. The first draft is gone. Fix: if the target exists, add a timestamp suffix. Also record a history step, and clean up or move `schedule.json`, `roadmap.json` and `annotations.json` entries for the deleted path.
3. **Rename loses notes, chapter-log links and author's notes.** `Novel.renameChapter` migrates history, `schedule.json` and `roadmap.json`, but not `annotations.json`, `chapter-log.json` or `author-notes.json` (per-chapter author's notes are keyed by path too; found while fixing). `ledger.json` perChapter is keyed by chapter label, not path, so it is fine. Fix: migrate every path-keyed store. Better: one helper `movePathEverywhere(old, new)`, also used by delete.
4. **A corrupt history index silently wipes history.** `Novel.store()` writes JSON in place (no temp file and rename, unlike `writeRaw`). `Novel.load()` returns the fallback on any parse error. A crash mid-write leaves a truncated `history/index.json`; the next save reads `[]` and overwrites the index. Repro: truncate the index, then save, and only 2 versions remain while the old version files are orphaned. Fix: atomic `store()` (temp file, fsync, rename, with EPERM/EBUSY retry on Windows). On parse error, copy the bad file to `*.corrupt-<stamp>` and throw or alert, never silently reset. Add a rebuild-index-from-history-folder recovery.
5. **Performance:** every autosave reads and rewrites the whole `history/index.json` (O(total versions)). Move history to per-file JSONL or SQLite later (see Part 3).
6. **Electron:** `webviewTag: true` with no `will-attach-webview` guard. Add a handler that strips `preload`, forces `nodeIntegration: false` and `contextIsolation: true`, and allows only https URLs. Better: replace `<webview>` with an isolated `WebContentsView` (own session partition, all permission requests denied).
7. **Agent:** the Claude agent runs with `--permission-mode acceptEdits` and `Read,Edit,MultiEdit,Write,Glob,Grep` in the novel folder. "Don't edit .margin" is only a prompt instruction. Snapshot the files before the run and show a diff to accept or revert afterwards. Add `--disallowedTools "Bash,WebFetch,WebSearch"` and `--max-turns`.
8. **Claude CLI hardening:** *(correction after reading `claude.cjs` closely: every call already passes `--setting-sources ''` and `--strict-mcp-config`, so a novel folder's `.claude/settings.json` hooks and `.mcp.json` servers are **not** loaded. Keep these flags in the runner rewrite and add a test that asserts them.)* Remaining items: Pass prompts over stdin (not argv), never `shell: true` with user text (the `.cmd` shim path), and cancel with SIGINT before kill. Do not use `--bare`, because it ignores the subscription login.
9. **Auto-update:** the installer is unsigned, so integrity rests only on `latest.yml` from the same GitHub release. Pin `electron-updater` 6.x / `electron-builder` 26.x for now: v7/v27 reject unsigned updates and would silently break updating. See Part 3, item 6.
10. **Accessibility:** zero `aria-*` or `role` attributes in `src/`.

---

## Part 2 — The author's new design (highest priority feature work)

### 2.1 Local AI writes the prose, Claude only directs

The author wants the **actual prose to be written by a local Ollama model the author picks**. **Claude acts as director/prompt engineer.** It never writes the chapter text itself; it decides *what* to write and writes the prompts for the local writer.

**Ollama discovery (Settings + first-run):**
- Find the Ollama install automatically on Windows: `%LOCALAPPDATA%\Programs\Ollama\ollama.exe`, `ollama` on PATH, a running server at `OLLAMA_HOST` or `http://127.0.0.1:11434` (`GET /api/version`, `GET /api/tags`). If it is installed but not running, start `ollama serve` (hidden window). If it is not installed, show a download link.
- List installed models (`/api/tags`) with size, plus a VRAM hint (`nvidia-smi` if present). The author has an RTX 3080 Ti, which has 12 GB VRAM. Mark models that fit.
- Model picker: separate "Writer model" (prose) and "Helper model" (summaries, brainstorm options, lint) selections.
- "Voice bake-off" screen: the same scene prompt runs on 2–4 installed models side by side, and the author picks by reading.
- Always set `num_ctx` explicitly (the Ollama default is small and silently truncates); 16384 for Nemo-class writers (Part 4, item 3). Turn thinking off for prose. Temperatures: see Part 4, item 7 (prose) and 0.2–0.4 for JSON. Use the `format` JSON schema for structured steps.

**Pipeline per chapter (replace the current Claude-writes-everything path when "Local writer" mode is on):**
1. **Claude: chapter plan** (JSON schema): beats, scenes, POV, goal/conflict/turn per scene, target words per scene, ledger changes expected, setups and payoffs to touch.
2. **Claude: writer prompt per scene.** It builds a self-contained prompt for the local model: the scene card, needed canon (codex entries matched by alias), the last ~1.5–3k words of prose, 3–5 voice exemplar passages from the author's own human-written chapters, the style rules and the length target. Banned phrases are **not** listed in the prompt (small models treat them as suggestions); they are enforced by the sampler/antislop layer (Part 4, item 8). The app, not Claude, assembles the final prompt within the token budget from Part 4, item 3; Claude supplies the scene card and per-scene guidance.
3. **Local writer (Ollama or KoboldCpp, see Part 4, item 6) writes the scene beat by beat** (Part 4, item 3), streamed into a staging buffer (never directly into the file).
4. **Local checks, no AI:** slop/style linter, length and voice score, canon names.
5. **Review.** Claude (or, for `sexual` scenes, the local reviewer; Part 4, item 1) reads the scene and the check results and returns JSON: `{ok: bool, problems: [{quote, category, note}], revisionPrompt}`. If not ok, only the flagged beats go back to the local writer (max 2 rounds). Claude never writes prose.
6. **Continuity pass** (Claude, JSON): chapter log, ledger diff, roadmap proposals, as today.
7. **Diff/approve screen**, then save with a history step tagged `ai:local:<model>`.

**"Fixed prompts" vs "Claude prompts"** (the author asked about Python automation): no Python is needed, because the app is already Node and can fill templates.
- Build **prompt templates** in code (`electron/ai/prompts/*.md` with `{{placeholders}}`): scene-writer, revise, expand, tighten. They work with **no Claude at all** ("Template mode", free, fully local, also the fallback when the Claude usage limit is reached).
- **Claude mode** = Claude fills or adjusts those same templates per scene (better results, uses some of the plan). The setting has three modes: `Local only (templates)` / `Claude directs, local writes` (default) / `Claude writes` (the current behaviour).
- Show the final prompt sent to Ollama in a "Prompt inspector" panel, so the author can edit and re-run it and save good ones as new templates.

Why this design is good: the prose comes from the author's own machine (free, private), Claude's usage drops a lot (plans and reviews are short), and Claude's strength (structure, continuity, judgement) is used where it matters.

### 2.2 Brainstorming with ~8 option cards (Claude + local AI), merged by Claude into the Story Bible

The current planner asks one decision at a time with options and a recommendation (`electron/core/planner.cjs`). Change it to:

1. For each planning question (e.g. "What is the magic system's cost?"), ask **both** models in parallel:
   - **Claude → 4 options**, **Ollama helper model → 4 options**. Same JSON schema: `{options:[{title, pitch (1–3 sentences), implications, risks}]}`.
   - Give both the same context: current Story Bible values, earlier decisions and the author's "spark".
2. Show **~8 option cards as popups/cards** in a grid. Each card has a small source badge (Claude / local model name) so the author can learn which model brainstorms better. Hide or show the badges with a toggle (optional blind mode).
3. The author can:
   - pick **one or several** cards (multi-select),
   - star or edit any card's text,
   - add a free-text comment ("combine 2 and 5 but darker"),
   - ask for **"8 more"** (more variety: tell both models which options were rejected),
   - or say "You decide" (Claude picks with a reason).
4. **Claude unifies** the selected cards plus the comment into **one coherent canonical entry** (JSON: `{field, value, rationale, contradictions:[]}`), checks it against the existing bible and flags contradictions. It then writes it into `setup.json` → `Story Bible.md` / `Style Guide.md` / `Series Planning.md` through the existing `planner.writeDocs`.
5. Store the history of each decision in `.margin/inkwright/brainstorm/<topic>.json`: all 8 options, which were picked, the comment and the merged result. That lets the author re-open a decision later and pick differently.
6. **These merged bible entries are what later prompts use:** they feed the codex/context for the chapter plan (2.1, step 1) and the writer prompts (2.1, step 2).
7. Fallbacks: if Claude is unavailable, show 8 local options and use the local model to merge, with a warning. If Ollama is unavailable, Claude makes all 8.

UI notes: a card grid of 2×4 on wide screens and 1 column on narrow ones. Keyboard: number keys 1–8 toggle a card, Enter merges. Show a loading skeleton per source, since the two models finish at different times.

### 2.2c Creativity first, rules last (author's rule for brainstorming)
The author wants brainstorming to be as creative as possible. **The rules must not limit the ideas; anything that
breaks the rules gets fixed at the end.**
- **While generating cards,** neither Claude nor the helper gets the Story Bible rules, the style guide or the system
  rules as constraints. They get the question, the premise and the decisions so far as *inspiration* ("you may break
  or twist any of these if the idea is better"). No "must fit" wording, no filtering of cards for consistency.
- Temperatures and personas from Part 4, item 10 stay high. Add a **"Wildness" slider** (Grounded / Bold / Wild)
  that shifts the temperature ladder and persona mix. Default: Bold.
- A card that conflicts with existing canon is **shown, never hidden**, with a small badge "breaks: <rule>" so the
  author can choose it on purpose. A rule break can be the best idea.
- **Merging keeps the idea's edge.** The merge (Part 4, item 10) may not soften or "fix" the picked ideas; it only
  combines them. Contradictions are listed, not resolved.
- **Reconciliation at the end** (a separate step, run when the author clicks "Check against my rules", at the end of
  a planning session, or before "Write next chapter" uses a new entry):
  1. Claude checks all new or changed Story Bible entries against the rules (Story Bible rules, LitRPG system rules,
     style guide, roadmap facts) and lists every conflict with its evidence.
  2. For each conflict it offers **two fixes**: (a) adjust the new idea as little as possible while keeping its core,
     or (b) change the old rule to fit the new idea, plus the knock-on effects (which chapters or entries that touches).
  3. The author picks a fix per conflict (or "keep as intentional exception", stored with a note). Nothing is applied
     without approval; every change gets a history step.
- The same **"Bible conformance pass"** can be run any time over the whole Story Bible, so older entries are fixed
  too.

### 2.2b Model recommender for the author's own PC (helper + writer)

**Build a "Recommend models for my PC" button** (Settings → Local AI, and on first run). It should:
1. Detect hardware: GPU name and VRAM (`nvidia-smi --query-gpu=name,memory.total --format=csv`), system RAM (`os.totalmem()`) and free disk space. The author's desktop has an **RTX 3080 Ti (12 GB VRAM)**; RAM isn't known yet, so detect it.
2. Keep a **model catalog** in `resources/models.json` (name, Ollama tag or `hf.co/<repo>:<quant>` GGUF tag, size per quantization, context length, role = helper/writer, and flags `creative`, `lowSlop`, `matureCapable`, license, notes). Make it updatable without a new release by fetching an optional JSON from the GitHub repo.
3. Recommend models that fully fit in VRAM, leaving room for the context (KV cache). Show an "offload to RAM" option for bigger models, with a warning that this is 3–10× slower.
4. One-click `ollama pull`, then automatically run the **voice bake-off** (same scene, 2–4 models) so the author picks by reading, not by benchmarks.
5. **Verify every catalog entry before shipping it.** Local model names change monthly. The list below is a starting point from December 2026 web guides, not tested by me.

**Author's goals:**
- **Helper:** maximum creativity for fantasy Story Bible brainstorming (the 4 local options per question in 2.2, plus summaries).
- **Writer:** the same creativity, **the least "AI writing" (slop) possible**, and it **must be able to write gore and explicit erotic scenes** (adult fiction). Stock instruct models often refuse or sanitize this, so the writer should be a **creative-writing community fine-tune or an "abliterated" (refusal-removed) model**.

**Starting recommendations for 12 GB VRAM** (first draft; **the binding, more specific table is "Updated model picks" at the end of Part 4**):

| Role | First choice | Alternatives | Why |
|---|---|---|---|
| Writer | A **Mistral Nemo 12B creative fine-tune**, Q5_K_M (~8.7 GB; Q6_K does not fit comfortably with 16K context, see Part 4), e.g. TheDrummer's Nemo fine-tunes (the "Unslop" line is trained specifically to cut AI-isms) | Mistral Small 22–24B creative fine-tunes (e.g. Cydonia) at Q3/Q4 with partial RAM offload, if RAM ≥ 32 GB and slower speed is acceptable | Guides from 2026 consistently name Nemo 12B fine-tunes as the best prose for 12 GB, and they handle mature content |
| Helper | `gemma4:12b` (strong creative ideas, 12 GB tier) | Mistral Nemo 12B base/instruct; an abliterated Gemma/Qwen variant if dark-fantasy ideas get refused or toned down; `qwen3.5:9b` for faster summaries | Variety of ideas matters more than prose here; use a different model family from the writer so the 4 local options don't sound like the writer |
| If upgraded to 24 GB later | `gemma4:31b`, `qwen3.8:27b`, or a 24B creative fine-tune | | |

**Settings for maximum creativity with low slop** (expose them per role in Settings):
- Writer: the exact preset is in Part 4, item 7 (temperature 0.85–1.0, `min_p` 0.05, `top_p` 1, `top_k` 0, repeat penalty 1.0–1.05, DRY where supported). Use DRY/XTC samplers if the runner supports them (Ollama has limited sampler support; consider an optional **KoboldCpp** backend, which has the best sampler control for fiction).
- Helper (brainstorm): temperature 1.0–1.2 and `min_p` 0.1 for wild ideas, then structured JSON output at a low temperature for the final cards (two-step: free ideas → format).
- `num_ctx` 16384 for the writer (effective context of Nemo-class models; Part 4, item 3), 8–16K for the helper; thinking off.
- The anti-slop protections still apply: generation-time banning (Part 4, item 8), the linter (Part 3, item 12) and the beat rewrite loop. No ban lists inside the prompt.

**Mature scenes (gore / explicit sex) and the Claude-directs design:**
- Claude will usually not write explicit sexual content, and it may refuse to write an explicit prompt for one. Gore in fantasy fiction is usually fine.
- So: mark scenes in the chapter plan with `mature: none | violence | sexual`. For `sexual` scenes, Claude only writes a **non-explicit scene card** (who, where, emotional beats, consent and relationship context, what changes for the plot, target length). The **app** then adds the explicit-writing instructions from a **local template** (`prompts/mature-scene.md`, editable by the author) and sends everything to the local writer. Claude's review step is skipped for that scene and replaced by local checks only.
- Add a setting "Mature scenes: off / fade-to-black / explicit (local only)".
- Content rules: only fictional adult characters. The **fail-closed minor gate** in Part 4, item 2 is mandatory (numeric age ≥ 18 for every cast member, no ambiguous ages, checks before and after generation and at export).
- Publish view: warn about each platform's mature-content rules and tags (Royal Road content warnings and its limits on explicit sexual content, Scribble Hub mature tags, AO3 ratings, KDP erotica rules). Check the current rules when you build this.

### 2.3 Provenance (needed because of 2.1)
Local-model prose is still **AI-generated** under Royal Road's, KDP's and Scribble Hub's rules. Track provenance per span (`human | ai-generated | ai-edited | human-edited-ai`, plus the model name). Show "AI share" per chapter. Suggest the Royal Road tag (AI-Assisted vs AI-Generated), the private KDP disclosure, and warn above 50% for Scribble Hub ("stories created mostly by AI will be rejected"). Royal Road now runs an AI detector and requires tags.

---

## Part 3 — Roadmap from the research (December 2026)

### Must-have now (trust and safety)
1. **Atomic storage layer** for *all* writes (Markdown and `.margin` JSON): temp file in the same directory, fsync, rename with EPERM/EBUSY retry (10×, backoff from 20 ms), then a directory fsync. Keep 5 rolling `.bak` copies, a SHA-256 manifest, detection of cloud conflict files (`(conflicted copy)`, `-DESKTOP-XYZ`), and a per-novel lock file (PID + hostname). Tests: fast-check crash interleavings, plus killing a child process during writes.
2. **Schema-validated `.margin` I/O** (zod) with `schemaVersion` and migrations. Preserve unknown fields (for Margin compatibility). Put Inkwright-only data under `.margin/inkwright/`.
3. **Claude runner rewrite** (`electron/ai/claudeRunner`): prompt on stdin; probe `claude --version`/`--help` for supported flags. Presets: structured steps = `-p --output-format json --json-schema … --no-session-persistence --permission-mode dontAsk --allowedTools "" --max-turns 3 --strict-mcp-config`; prose streaming = `stream-json --verbose --include-partial-messages`. Check that `structured_output` is present (retry once). Cancel with SIGINT then a timeout. Log usage to `.margin/inkwright/usage.jsonl` (`session_id`, step, `total_cost_usd` estimate, duration, model). On a usage-limit message, pause the queue and never retry in a loop. Add a "reserve X% of my plan for me" setting (limits are shared with claude.ai chats).
4. **Diff-review gate for every AI edit**: a staging buffer, then per-hunk accept/reject, then commit with a history snapshot tagged `ai:<step>:<session>`.
5. **Provenance v1** (see 2.3).
6. **Update safety:** pin versions now. Apply to the **SignPath Foundation** (free for OSI-licensed open source; needs CI-built artifacts, MFA, a `CODE_SIGNING.md` policy and manual approval). Fallback: a Certum Open Source code-signing certificate (about €25–69). Azure Artifact Signing is not available to individuals in Germany. Until the app is signed: sign `latest.yml` with minisign/Ed25519 (offline key, public key embedded) and verify it before `quitAndInstall`. Once signed, set `publisherName`.
7. **Electron hardening:** a test that asserts `webPreferences` for every window; IPC payload validation (zod) plus `senderFrame` origin checks; path jail with `fs.realpath` (reject `..`, UNC, device paths, symlink escapes); CSP add `object-src 'none'; base-uri 'none'; frame-ancestors 'none'`; serve from an `app://` protocol instead of `file://`; Electron Fuses (disable RunAsNode, NODE_OPTIONS and inspect flags; enable ASAR integrity and OnlyLoadAppFromAsar).
8. **CI (GitHub Actions)** on `windows-latest` + `ubuntu-latest`: `npm ci` → lint (ESLint + react-hooks + jsx-a11y) → unit + property tests → Playwright Electron smoke test (open fixture novel → edit → save → reopen) → package. Add Renovate (see Part 10.5), CodeQL, pinned action SHAs, `permissions: contents: read`, and build provenance attestation on releases.

### Next (what makes it unique)
9. **Continuity engine v2:** typed state ledger (entities with IDs, per-chapter snapshots, diff log). The continuity pass emits JSON diffs `{entityId, field, from, to, evidenceQuote, chapter}` for the author to approve. Deterministic validators: stat arithmetic against the system rules, fuzzy canonical skill/item names ("Fire Bolt" vs "Firebolt"), timeline order, dead or absent characters acting.
10. **Codex with aliases and progressions** (like Novelcrafter/NovelAI lorebook): `aliases[]`, `activation` (always/on-mention/manual), `priority`, `tokenBudget`, `progressions[{fromChapter, text}]`. An Aho–Corasick alias scan over the scene plan plus the recent prose decides what to inject. **Context Inspector:** before every AI call, show every block, its token count and why it was included.
11. **Hierarchical summaries:** scene (≤120 words) → chapter (≤250) → arc (≤600) → book (≤1200), regenerated only when dirty. Run them as idle background jobs on the **Ollama helper model** (free).
12. **Slop/voice linter v2:** density per 1,000 words instead of single-word bans; structural metrics (variation in sentence length, em-dash rate, "not X, but Y" negation pivots, rule-of-three, one-line punch paragraphs, scenes ending in a summary); voice distance from a profile built **only from human-written chapters**; a per-profile protect-list (the author's own phrases and catchphrases); rewrite→re-scan loop capped at 3 rounds.
13. **Stat blocks as semantic TipTap nodes** `statBlock{kind, rows}` with renderers per target: Royal Road table ("blue box"), Patreon/AO3 fallback (no tables), EPUB `<aside>`, print, and an audiobook "narrated" variant.
14. **Publishing v2** (no auto-posting: Royal Road has no API and bots risk the account):
    - release planner: public cadence, Patreon tier offsets (e.g. Tier 1 +5, Tier 2 +10 chapters), buffer-health warnings;
    - **Stub Planner** for Kindle exclusivity (KU is now "Kindle+"): which chapters to unpublish, sample %, stub notice, 90-day renewal reminders;
    - paste-ready HTML per platform with golden-file tests;
    - analytics CSV import correlated with the release log.
15. **Editor performance:** one TipTap instance per chapter; virtualized read-only whole-book view; style highlights computed in a Web Worker on dirty paragraphs (`DecorationSet.map`); `shouldRerenderOnTransaction: false`; serialize on a 300–500 ms debounce; a spellcheck scope option (current paragraph / off for long chapters); CI perf budget on a 1M-word fixture.
16. **History v2:** content-addressed gzip snapshots, a keyframe every 20 versions plus diffs, retention (all for 7 days, hourly for 30, then daily, plus milestones), side-by-side diff between any two versions.
17. **Provider abstraction:** Claude CLI (subscription), an Anthropic API key (a ToS-safe alternative; allows `--bare`) and Ollama. Route models per step (cheap for lint/summary, strong for plan/review).

### Later
18. Matrix view (POV/plotline × chapter) and plotline swimlanes in Roadmap; auto-link prose mentions to roadmap nodes.
19. Authorship report export (per chapter: % human / AI-generated / AI-edited with timestamps). This is evidence for copyright and disclosure, since purely AI text isn't copyrightable (US Copyright Office 2025; German courts are leaning the same way).
20. Series support: shared codex and ledger across books in one series folder.
21. Opt-in crash reporting only (GDPR + §25 TDDDG): local preview, redact paths, user names and manuscript text, EU-hosted (Sentry EU / GlitchTip).
22. Accessibility: axe in Playwright, keyboard-only roadmap navigation, a list view of the graph, WCAG 2.2 AA contrast, `prefers-reduced-motion`, ARIA live regions for streaming status, a dyslexia-friendly font option.
23. Scrivener (.scrivx) and DOCX import (fuzz-tested: zip bombs, path traversal).
24. Optional local embedding search over scene summaries ("last time X met Y", "open setups").
25. One-click selection tools like Sudowrite's: Describe (by sense), Expand, Tighten, Show-don't-tell. These run on the local writer in "Claude directs" mode.

### Testing strategy (apply throughout)
- `node:test` unit tests for pure modules.
- `fast-check` property tests: Markdown round-trip, atomic writer, history reconstruction, ledger diffs.
- A **fake `claude` binary** and a **fake Ollama server** that replay recorded fixtures (malformed lines, missing `structured_output`, auth failure, rate limit, cancellation). This makes the whole write pipeline and the 8-card brainstorm testable offline.
- Playwright `_electron.launch()` end-to-end tests, including history restore, exports and the update UI against a local update server.
- EPUBCheck on generated EPUBs in CI.

### Caveats
- Claude plan limits and Ollama model rankings change often. Feature-detect at runtime and don't hard-code them. Suggested writer models for 12 GB VRAM: `gemma4:12b`, `qwen3.5:9b`; above that, `mistral-small:24b` (16 GB). Validate with the bake-off screen.
- Anthropic's terms: keep it as "the user's own locally installed, signed-in Claude Code, for their own writing". Never read or store OAuth tokens, and don't bundle the CLI. The Claude-directs/local-writes design also keeps Claude usage low.
- Legal notes are information, not legal advice.

---

## Part 4 — Research addendum for the "Claude directs, local writes" design (December 2026)

These items refine Part 2. Where they conflict with earlier text, **Part 4 wins**.

### P0 (do before shipping mature scenes or auto-write)
1. **Claude content firewall** (`claudeGuard`): every Claude CLI call goes through one choke point carrying `{purpose, sceneIds, text}`. It throws if the payload contains text from a scene flagged `sexual` or prose produced by the explicit local template. Anthropic's Usage Policy forbids sexually explicit content with no fiction exception, and it's the author's own subscription that's at risk.
   - For `sexual` scenes, **review is local**: the helper, or the writer at temperature 0.3, uses the same `{ok, problems, revisionPrompt}` schema.
   - Continuity (ledger, codex, summaries) uses a **non-explicit local summary** ("plot events and character state changes in 3–6 sentences, no sexual detail"). Claude's next plan never sees the raw scene.
   - Violence and gore can stay on the normal Claude path.
   - Test: push a sexual-flagged scene through every Claude call site and assert that the guard throws.
2. **Minor gate that fails closed** (`minorGate`):
   - Every cast member in a `sexual` scene needs a numeric Story Bible `age` ≥ 18 and an `appearance` field. A missing, non-numeric or "ageless/appears adult" age blocks the scene. There is no override.
   - Explicitly block "centuries-old being in a child's body", childlike appearance, de-aging, and school or underage settings. German §184b/§184c StGB cover the *distribution* of fictional text (ages 14–17 are covered by §184c), and Inkwright exists to publish.
   - Three layers, each able to block:
     - (a) structured ages from the bible, with aliases resolved through the codex;
     - (b) a lexical English + German regex over the scene card, the prior 2k tokens and the output (ages under 18, school/grade terms, "teen", "Schüler", "Kind", diminutives);
     - (c) the local helper returns `{minorRisk: none|ambiguous|present}`, and anything except `none` blocks.
   - Run it before **and** after generation; discard blocked output without saving it and log the event, never the text. Run it again at export.
3. **Generate scene by scene, beat by beat.** Mistral Nemo claims 128K context, but NVIDIA's RULER benchmark measures an **effective 16K**. Studies also show local models collapse or repeat on long requests. Use `num_ctx = 16384` (12K is "safe") and fill it in this priority order:
   1. system/style rules (≤600 tokens, **no ban lists in the prompt**: small models take them as suggestions);
   2. Claude's scene card (≤800), including the **next scene's first beat** (the DOC paper's "future context" trick improved coherence);
   3. codex entries matched by alias (≤1,500);
   4. recent summary (≤400);
   5. two **author-written** exemplars of 300–500 words (≤1,500);
   6. the last 1.5–2.5k tokens of prose;
   7. a generation budget of 1.5–2.5k tokens.

   Each scene is 2–4 beat calls of 400–700 words. Use **text-completion/raw mode** (Ollama `/api/generate` with `raw: true`, or llama-server `/completion`) with the app building the chat template itself and pre-filling the last paragraph, so the model *continues* the prose. Store `template` per catalog model. Put the stable prefix first and volatile content last, so prompt caching hits.
4. **Model residency on 12 GB:** helper and writer never need to be loaded together.
   - Set `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_NUM_PARALLEL=1`, `OLLAMA_FLASH_ATTENTION=1` and `OLLAMA_KV_CACHE_TYPE=q8_0`. q8_0 KV only works with flash attention on; verify "100% GPU" in `ollama ps`.
   - Phases: brainstorm = helper, draft = writer. Unload with `keep_alive: 0` before switching, pre-warm afterwards, and batch helper work between writer phases. Show the swap time.
   - VRAM math: Nemo KV at q8_0 ≈ 1.25 GB at 16K, so Q5_K_M (8.7 GB) fits; Q6_K doesn't fit comfortably.
5. **Mature content never leaves the PC:** refuse Ollama `cloud` model tags, set `OLLAMA_NO_CLOUD=1`, and require the host to be `127.0.0.1` for `sexual` scenes.

### P1 (prose quality)
6. **Backend capability flags** `{minP, dry, xtc, phraseBan, jsonSchema, logitBias, rawCompletion}`:
   - **Ollama:** the default and best for onboarding. No DRY or XTC (issue #7504 is still open).
   - **KoboldCpp:** the "Quality backend" for the writer. It has DRY, XTC and **backtracking `banned_strings`** (up to 512 phrases).
   - **llama-server:** DRY, XTC, `json_schema`, `logit_bias`, `cache_prompt`.
   - **LM Studio:** basic OpenAI-compatible support only.
7. **Writer sampler preset:**
   - temperature 0.85–1.0, `min_p` 0.05, `top_p` 1, `top_k` 0, repeat penalty 1.0–1.05;
   - DRY `0.8 / base 1.75 / allowed_length 2`, with sequence breakers that include newline, quotes, `*` **and the stat-block delimiters**;
   - XTC (threshold 0.1) as an opt-in "spice" toggle, always off for stat blocks and JSON;
   - Gemma 4 helper: temperature 1, `top_k` 64, `top_p` 0.95.
8. **Client-side antislop for Ollama/llama-server:** stream tokens and match slop regexes over a rolling window. On a hit: abort, truncate before the match, re-request the continuation (cheap thanks to the prefix cache) plus `logit_bias` against the first token, and allow each position once. Cap at 3 retries per 1k tokens and ≤300 patterns. Use KoboldCpp's native `banned_strings` when that backend is active.
9. **Review loop:**
   - The reviewer uses a fixed rubric: generic language, over-summary, over-explanation, drift/bloat, dialogue problems, cliché, overwrought prose, coherence/POV breaks, violates the scene card, contradicts the codex.
   - Each problem needs an exact `quote` so the app can highlight it.
   - Revise **only the flagged beats**, at most 2 rounds, then keep the better-scoring version and flag it for the author.
10. **Brainstorm diversity engine:**
    - **Claude's 4 cards:** use *Verbalized Sampling*: ask for 5 candidates with probabilities, sampled from the tails (each p < 0.10), and show 4.
    - **Helper's 4 cards:** one call each, with different persona slots (mythic/epic, grimdark subversion, LitRPG-mechanics-first, small-scale/strange) and a temperature ladder of 0.8 / 1.0 / 1.15 / 1.3 with `min_p` 0.08.
    - Keep a **rejected-option memory** and feed it back as "do not repeat these premises". Deduplicate near-duplicates before showing them.
    - **Merging:** keep concrete names, numbers and mechanics; output `keptFrom[cardIds]` per paragraph and `droppedDetails[]` so the author can restore them.
    - **Blind mode:** log picks locally, to learn which source the author actually prefers.
11. **Local prose-quality harness** (`tools/prose-eval/`, also in-app, no telemetry):
    - A golden set of 10–15 scene cards with fixed seeds.
    - Metrics: slop score (EQ-Bench style weighting: 60% slop words, 25% "not X but Y" patterns, 15% slop trigrams), repeated-4-gram ratio (penalize above 0.08), length ratio, codex violations, banned-phrase hits.
    - Use it as a CI gate on prompt-template changes, in the bake-off, and on per-chapter dashboards.
12. **Export compliance helper:**
    - **Royal Road:** "AI-Generated" vs "AI-Assisted" tags; sexual content may not be the core of the story; show a meter of the share of chapters and words with `sexual` scenes; note that the Sexual Content tag hides the story in the mobile app unless the reader opts in.
    - **Scribble Hub:** rejects stories "mostly by AI" (warn above 50%); age of consent is 18 by the character's *real* age; no plotless porn.
    - **KDP:** AI text must be disclosed even after edits; no pornography.
    - **AO3:** AI works allowed; suggest the "AI-Generated Text" tag and the right rating.
    - **Self-hosting explicit chapters in Germany (lugenbiehl.de):** JMStV requires a closed adult user group; an "I am 18+" pop-up is not enough. Show this as information only.

### P2
13. **Recommender details:**
    - Read `nvidia-smi --query-gpu=name,memory.total,memory.used,temperature.gpu,power.draw` and subtract the VRAM already in use (the desktop and browser often take 0.5–1.5 GB).
    - Fit check: weights + KV + 0.8 GB ≤ free VRAM.
    - Catalog entry: `{id, pullRef, role, quant, sizeGB, template, license, licenseUrl, gated, matureCapable, nonCommercial, samplerPreset}`.
    - Only non-gated community quant repos get one-click pull; gated repos link to a manual download. Never mirror weights; a catalog of links is fine for an MIT app.
14. **Bake-off:** same card and seed, 2–4 models, 2 samples each, shown as blind A/B pairs. Compute Elo locally next to the harness metrics, and save the winner's preset.
15. **Overnight guardrails:** poll the GPU every 30 s and pause above 83 °C (configurable) or on OOM. Suggest a power cap (e.g. a 3080 Ti at ~260 W loses little speed, because generation speed is limited by memory bandwidth). Write each beat atomically, checkpoint the queue, and stop after N failures in a row. At night a slow 24B model with offload is viable (4–6 tok/s ≈ 115–170k tokens in 8 hours).
16. **Offline mode:** without Claude or a network, switch automatically to "Local only (templates)", with planning on the helper and a banner.
17. **Gemma 4 JSON quirk:** `think=false` together with `format` can make Gemma 4 ignore the schema (Ollama issue #15260). Always validate with zod, retry once with thinking on, then fall back to parsing a fenced JSON block. Add a smoke test per Ollama version.

### Updated model picks for the RTX 3080 Ti (verify; the bake-off decides)
| Role | Pick | Pull ref | Size | Notes |
|---|---|---|---|---|
| Writer (default) | Rocinante-X 12B v1 (TheDrummer, Nemo base) | `hf.co/bartowski/TheDrummer_Rocinante-X-12B-v1-GGUF:Q5_K_M` | 8.73 GB | ctx 16K, KV q8_0, temp 0.9, min_p 0.05, DRY on KoboldCpp. `matureCapable: true`. Check the license on the repo |
| Writer (VRAM-safe) | same | `…:Q4_K_M` | 7.48 GB | if the desktop holds >1.5 GB VRAM |
| Writer bake-off | UnslopNemo, Mag-Mell 12B, MN Violet Lotus 12B, Rocinante-XL-16B (9.7 GB, ctx ≤ 8K) | hf.co GGUF | 7–10 GB | check each license |
| Quality / overnight writer | Cydonia-24B-v4.3 | `hf.co/TheDrummer/Cydonia-24B-v4.3-GGUF:Q4_K_M` | ~14.3 GB | RAM offload, single-digit tok/s, ctx 8–12K. Needs 32 GB RAM (64 GB for Q5) |
| Helper | Gemma 4 12B | `gemma4:12b` | ~8 GB | Apache 2.0, about 89 tok/s on this card. Stock models may sanitize, so `matureCapable: false` |
| Helper alternative | Gemma-4-12B-StyleTune | hf.co GGUF | ~8 GB | narrative-tuned |

Mark **non-commercial** licensed models with a warning, because Patreon, advance chapters and KDP count as monetization. Route `sexual` scenes only to writers with `matureCapable: true`.

---

## Part 5 — ComfyUI: character portraits, key-moment illustrations and short animations

**Goal (author's request):** the app finds a local ComfyUI install, checks which models it has, installs the most suitable models for the PC automatically (with consent), and generates **images of the main cast and impactful story moments**, plus **short animated clips** where the hardware allows.

### 5.1 Detection and connection
- Look for:
  - **ComfyUI Desktop** (Windows installer; check `%LOCALAPPDATA%\Programs\ComfyUI`, `%APPDATA%\ComfyUI` and its config for the base path);
  - **ComfyUI portable** (the author picks the folder once; detect `ComfyUI\main.py` and `python_embeded`);
  - a running server on `127.0.0.1:8188` (or a configured port).
- Probe with `GET /system_stats` (version, VRAM), `GET /object_info` (installed nodes and the model lists in loader nodes, e.g. `CheckpointLoaderSimple.ckpt_name`, `UNETLoader`, `VAELoader`, `CLIPLoader`, `LoraLoader`) and `GET /models/<folder>` where available.
- If it is installed but not running, offer to start it (hidden, `--listen 127.0.0.1`). **Refuse to use a ComfyUI listening on 0.0.0.0** without a warning: it has no authentication.
- If it is not installed, show a link to the official ComfyUI Desktop download. Don't bundle it.

### 5.2 Model check and auto-install
- A second catalog `resources/image-models.json`: `{id, kind: image|edit|video|lora|vae|text_encoder|upscaler, files:[{url, sha256, targetFolder, filename}], vramMin, quant (fp8/GGUF/nf4), license, nonCommercial, gated, matureCapable, workflowTemplate}`.
- The fit check uses the same hardware detection as 2.2b. **The 12 GB RTX 3080 Ti is an Ampere card (no FP8 hardware speed-up)**, so prefer GGUF or fp8-*weight* versions that still save VRAM, and test speed in the bake-off.
- Download straight into ComfyUI's `models/<folder>` with resume, a **SHA-256 check** and free-disk check, then call `POST /refresh` or restart. Show license and size before each download. Gated Hugging Face or Civitai models get "manual download" plus an optional token field (stored with Electron `safeStorage`, never in plain JSON).
- **Custom nodes are arbitrary Python code.** Never auto-install them silently. Prefer workflows that use **only core ComfyUI nodes**. If a workflow needs custom nodes (e.g. GGUF loader, IP-Adapter, PuLID, VideoHelperSuite), list them with repo links, pinned commits and a clear "this runs code on your PC" consent, then install through ComfyUI-Manager. Keep an allow-list.

### 5.3 Model shortlist for 12 GB (verify on build day; this area changes monthly)
- **Images:** a FLUX-family model in fp8/GGUF (FLUX.1-dev fits 12 GB at fp8 but is **non-commercial**; FLUX.1-schnell is Apache 2.0; check the newer FLUX.2 variants and their licenses). SDXL fine-tunes (e.g. Illustrious- or Pony-based for anime/illustration styles) are fast and light at 8 GB. Also look at Z-Image Turbo, reportedly runnable on low VRAM. Let the author pick a **style preset** per novel (painterly fantasy, anime, cover-art realism) and run an **image bake-off** like the voice bake-off.
- **Character consistency** (the most important part for a cast):
  1. Generate a **character reference sheet** per main character (front, 3/4, full body, neutral background), from the Story Bible appearance fields.
  2. The author picks and keeps a canonical portrait. The app stores it in `Art/Characters/<name>/ref.png` and links it from the codex.
  3. Later images use that reference through an **edit/reference model** (e.g. FLUX Kontext-style edit models, or IP-Adapter/PuLID face-ID on SDXL/FLUX).
  4. Optional later step: train a small **character LoRA** from 15–30 approved images.
- **Video (short clips, image→video):** Wan 2.x small variants (e.g. 1.3B/5B), LTX-Video 2.x (low-VRAM workflows exist), or FramePack. Realistic target on 12 GB: **3–6 s at 480–720p**, minutes per clip, best as **overnight jobs**. Start from an approved still (image→video) for consistency. Optional frame interpolation (RIFE/FILM).

### 5.4 How images get made from the story
1. **Picking moments:**
   - The continuity pass, or Claude while planning, tags **"impactful moments"** per chapter: `{chapter, sceneId, characters[], location, mood, timeOfDay, keyAction, importance 1–5}`.
   - Roadmap events and setup/payoff nodes count as candidates too.
   - The author sees a "Gallery suggestions" list and approves which ones to render. Nothing renders automatically unless enabled.
2. **Prompting:**
   - Claude (or the local helper in local-only mode) turns the moment + codex appearance + location entry + the novel's style preset into an image prompt `{positive, negative, aspect, seed}`.
   - Write it the way the target model likes: natural sentences for FLUX-type models, tag lists for SDXL anime fine-tunes.
   - Never paste chapter prose straight into the prompt.
3. **Workflow templates:** ship ComfyUI **API-format workflow JSONs** in `resources/comfy-workflows/` (portrait, character sheet, scene with reference, img2vid, upscale). The app fills in the node inputs (prompt, seed, size, model filenames, reference image), then calls `POST /prompt` and follows progress on the **WebSocket** `/ws?clientId=…`. Results come from `GET /history/<id>` + `GET /view`; reference images go up with `POST /upload/image`. Cancel with `POST /interrupt`.
4. **Storage:**
   - Images go to `Art/` in the novel folder (`Art/Characters/…`, `Art/Chapters/Chapter 012/…`, `Art/Clips/…`).
   - Each file gets a sidecar `.json` with prompt, negative, seed, model files + hashes, workflow id and date, so every image can be reproduced and counts as provenance.
   - The gallery view lets the author mark a "canonical" image per character or moment.
5. **Where images show up:** codex/character pages, the roadmap node hover, chapter header images, an EPUB illustration option, the cover designer for Book export, and "copy image + caption" for Royal Road and Patreon posts.

### 5.5 GPU sharing between Ollama and ComfyUI (12 GB)
Only one heavy job owns the GPU at a time, and both go in one global **GPU job queue**.
- Before ComfyUI work, unload Ollama models (`keep_alive: 0`).
- After it, call ComfyUI `POST /free` (`unload_models: true, free_memory: true`).
- Never render images during interactive writing unless the author allows it. Default: render queued images when idle, or overnight after the auto-write run.
- Apply the overnight temperature guard (Part 4, item 15) here too.

### 5.6 Safety and rules for images
- **Same minor gate as for text** (Part 4, item 2), applied to image prompts and to every character in a scene.
- Default image mode is **SFW**. No sexual images of story characters in v1, unless the author explicitly enables "mature images (local only)" later. Even then the hard age ≥ 18 checks apply, sexual images of minors or childlike characters are never allowed, and gore is configurable.
- **No real people:** block prompts with real persons' names, and refuse uploaded reference photos of real people for "character" use unless they are the author's own photo with consent.
- Image provenance matters for publishing too. Disclose AI images on KDP, and check Royal Road's rules for AI-generated covers and art at build time. Mark non-commercial image models (e.g. FLUX.1-dev) if the art is used on monetized platforms or a KDP cover.
- ComfyUI runs local Python. Keep it on `127.0.0.1`, keep custom nodes on the allow-list, and keep model downloads hash-checked.

### 5.7 Tests
- A **fake ComfyUI server** (records `/prompt`, sends WebSocket progress events, returns a fixture PNG) for offline end-to-end tests.
- Schema tests that every bundled workflow JSON only references nodes in the declared node list.
- A download test with a wrong SHA-256, which must be rejected and the file deleted.
- A GPU-queue test confirming that Ollama is unloaded before ComfyUI jobs and that ComfyUI `/free` is called afterwards.

---

## Part 6 — Cover studio: series, arc and book covers for Kindle (and print)

**Goal (author's request):** generate covers for the **whole series and for each arc/book**, ready for Kindle (KDP) publishing, using the ComfyUI pipeline from Part 5.

### 6.1 Core rule: the art model draws pictures; the app sets the type
- Diffusion models garble text, and cover fonts need proper licenses. So ComfyUI generates **text-free art only**: the prompt always asks for "no text, no letters, no logo".
- **All typography** (title, series name, "Book 2", author name, tagline, spine text, back-cover blurb) is laid out by Inkwright in an **HTML/SVG cover template**. It is rendered with Electron (`capturePage` for JPEG/PNG, `printToPDF` for the print PDF; the existing `printPDF()` helper in `main.cjs` already does this for books).
- Ship only **SIL OFL / free-for-commercial-use fonts** (e.g. fantasy display serifs from Google Fonts) and record each font's license in `resources/fonts/LICENSES.md`. Let the author add their own fonts.

### 6.2 Series branding system (what makes a series look like a series)
Store it in `.margin/inkwright/covers/series.json`:
- **Series template:** title block position, font pair, author-name style, series-name banner, "Book N" badge, safe areas.
- **Shared style preset** for the art: same model, same LoRA/style, same color grading, same lighting language. Each book or arc gets its own **accent color / palette** (e.g. arc 1 ember-orange, arc 2 storm-blue) and its own key motif.
- **Main character continuity:** the canonical character references from Part 5.4 are used on every cover (same face, gear progression matching the progression ledger, e.g. new weapon or armor after a level-up arc).
- A **series overview screen** shows all covers side by side and at thumbnail size, so the set looks consistent.

### 6.3 Concept → art → layout workflow
1. **Concept cards (8, as in the brainstorm):**
   - Claude reads the arc/book summary (hierarchical summaries, Part 3, item 11), the cast, the key moments (Part 5.4) and the genre. It proposes cover concepts `{focalCharacter, pose/action, setting, magic/visual effect, mood, composition (where the title goes), palette}`.
   - Progression fantasy / LitRPG conventions: one strong hero figure, glowing magic or system UI hints, dramatic scale, a big readable title.
   - The local helper adds 4 alternative concepts. The author picks or combines them.
2. **Art generation:**
   - Render 4–8 variants per concept at the cover aspect ratio (front cover 1.6:1 portrait). Leave **negative space** where the title template sits (pass it as a composition instruction and, if supported, a layout/ControlNet mask).
   - The author picks one, then optionally inpaints fixes, then **upscales** (an upscaler model in ComfyUI) to print resolution.
3. **Layout:** the art goes into the series template, and the author can adjust title size, position, shadow/glow and color in a simple editor. The app shows **live checks**:
   - a **thumbnail test**: render at about 100 px tall (Amazon search-results size) and warn if the title becomes unreadable;
   - contrast ratio of title against the background;
   - safe-area and bleed overlays.
4. **Back cover and spine** (print): the blurb comes from the author, or Claude drafts one for the author to edit, which counts as AI text for disclosure. Also series info, author photo/bio (optional), and a reserved **barcode area**.

### 6.4 Output formats (verify against KDP help on build day)
- **Kindle eBook cover:** KDP wants "TIFF (.tif/.tiff) or JPEG (.jpeg/.jpg) format", and "ideal dimensions for cover files are 2,560 pixels in height x 1,600 pixels in width". Export RGB JPEG at 2560×1600 (portrait), high quality, under KDP's file limit. Also embed it as the cover in the app's EPUB export.
- **Paperback (full wrap PDF):** "Your cover must be a single PDF file that includes the back cover, spine, and front cover as one image."
  - The app computes the size from the trim size, paper and the **actual page count of the print interior** it exports (Book export already knows the page count). It uses KDP's formulas: "Cover Width = Bleed + Back Cover Width + Spine Width + Front Cover Width + Bleed" and Cover Height = Bleed + Trim Height + Bleed.
  - Bleed: "add 0.125" (3.2 mm) to the top, bottom, and outside edges of your cover."
  - Spine per page: "White paper: page count x 0.002252" (0.0572 mm); Cream paper: page count x 0.0025" (0.0635 mm)".
  - Spine text: "We only print spine text on books with more than 79 pages." Disable spine text below that, and keep the spine margin free.
  - Images: "All images (both cover and manuscript) should be at least 300 DPI." Example: a 6×9" book with 500 cream pages has a 1.25" spine and a 13.5×9.25" wrap, which is 4050×2775 px at 300 DPI. That's why upscaling is needed.
  - Recommend checking the result against KDP's own cover calculator / template generator. Let the author import KDP's template PNG as an overlay.
- **Hardcover** (optional): a separate wrap with different dimensions; use KDP's calculator values.
- **Extras:**
  - a **box-set / omnibus** cover (e.g. Books 1–3) and a 3D box-set mockup image for ads;
  - a **Royal Road / Scribble Hub cover** in their aspect ratios (check the current specs at build time);
  - a **Patreon/social banner** (wide crop of the same art);
  - a series "reading order" graphic.
- Keep every version in `Art/Covers/<book>/` with the sidecar JSON (prompt, seed, models, template version, fonts). Exports go to `Upload/Covers/`.

### 6.5 Rules and caveats
- **Licensing:** covers are commercial use. Only models whose license allows commercial use may be selected for KDP covers. The catalog flag `nonCommercial` (e.g. FLUX.1-dev) **blocks** KDP export, with an explanation.
- **Disclosure:** KDP requires disclosing AI-generated images (cover art included) in the AI-content questions. Add the cover to the provenance/authorship report.
- **No trademarks or real people,** and no imitating a living cover artist's signature style by name in prompts.
- **Reader perception:** some readers react badly to obvious AI covers. Offer an export of an **art brief for a human cover designer** (concept, references, palette, character sheets, KDP dimensions) as an alternative path.
- The minor and content gates from Parts 4/5 apply to cover art too. Covers are always SFW (Amazon puts adult-content books in a restricted category).

### 6.6 Tests
- A unit test for the cover size calculator against known KDP examples (several trim sizes, white and cream paper, page counts of 24/79/80/500/800).
- A render test that checks the exported JPEG is 1600×2560 and the PDF page size matches the calculated wrap.
- The thumbnail-readability check on a fixture cover.
- A test that the license block rejects a non-commercial model for KDP export.

---

## Part 7 — How to implement all of this (architecture and build order)

### 7.1 Target architecture
```
electron/
  main/            window, menus, app lifecycle, auto-update, IPC router (thin)
  ipc/             one file per area; every handler validated with zod; typed contracts shared with the renderer
  storage/         atomicWrite, manifest, lock, history v2, .margin schemas + migrations, path jail
  ai/
    providers/     claudeCli, anthropicApi, ollama, koboldcpp, llamaServer (one interface + capability flags)
    claudeGuard    content firewall (every Claude call goes through it)
    local/         promptBuilder (token budget), templates, antislop, residency (model load/unload)
    pipeline/      plan → scene cards → beats → checks → review → continuity → staging diff
    brainstorm/    8-card engine, verbalized sampling, merge, decision history
  image/           comfyClient (REST + WS), model catalog/installer, workflows, cover studio, layout renderer
  safety/          minorGate, mature routing, export compliance
  gpu/             single GPU job queue, nvidia-smi monitor, thermal/OOM guard, power profile
  jobs/            durable job queue (checkpointed to .margin/inkwright/queue.json), overnight runner
  workers/         utilityProcess for heavy CPU work (linting whole book, summaries index, EPUB/PDF build)
src/ (renderer)
  shell/           window chrome, rail, panels, status bar, command palette, job dock
  views/           Home, Plan, Write, Roadmap, Codex, Gallery, Covers, Publish, Book, Settings
  features/        editor (TipTap), cards, diff review, context inspector, bake-off
  state/           Zustand stores + TanStack Query for IPC data (cache, invalidation on "files-changed")
  ui/              design system components (built on Radix primitives), tokens, icons (lucide)
```
Principles:
- **Main process stays thin.** Anything slow or CPU-heavy runs in an Electron `utilityProcess` or a worker, so the window never freezes.
- **One GPU queue** owns Ollama, KoboldCpp and ComfyUI scheduling (Parts 4 and 5).
- **Durable jobs:** every long job checkpoints, so a crash or reboot resumes the overnight run.
- **Migrate to TypeScript gradually** (`allowJs` + `checkJs` first, then convert the core modules: storage, ipc, ai). Shared types between main and renderer remove a whole class of bugs.
- **Feature flags** in settings for the experimental parts (video, mature mode, KoboldCpp backend).

### 7.2 Build order (milestones with "done when")
| # | Milestone | Done when |
|---|---|---|
| M0 | Safety net: fix the Part 1 bugs, `npm test` script, CI on Windows, pin updater versions | CI green; the bug-repro tests pass |
| M1 | Storage v2: atomic writes, schemas, lock, history v2, path-keyed migration helper | fault-injection and fast-check tests pass; Margin still opens the folder |
| M2 | Provider layer + Claude runner rewrite + claudeGuard + Ollama discovery/residency | fake-claude and fake-ollama tests pass; the guard test blocks sexual-scene payloads |
| M3 | **New shell** (Part 8) + **Ultrawide mode** (Part 17) + **tutorial engine, first-run wizard, help system** (Part 16), moving the existing views into the shell unchanged | every old feature reachable; keyboard-only navigation works; ultrawide snapshots pass; tour chapter 1 runs end to end in E2E |
| M4 | "Claude directs, local writes" pipeline + diff review + provenance v1 + minor gate | a full chapter is produced offline with stubs; provenance shows the AI share |
| M5 | 8-card brainstorm + merge + decision history | blind mode works; the merge keeps details (`droppedDetails` shown) |
| M6 | Model recommender + bake-off + prose-eval harness + KoboldCpp backend | the recommender picks fitting models on a 12 GB fixture; the harness runs in CI |
| M7 | Continuity engine v2, codex/aliases, summaries, Context Inspector | deterministic validators catch the fixture errors |
| M8 | ComfyUI integration: detect, install, portraits, moments, gallery | fake-ComfyUI end-to-end test passes; GPU queue unloads Ollama first |
| M9 | Cover studio + KDP export | the size calculator matches the KDP examples; the license block works |
| M10 | Publishing v2 (release planner, Stub Planner, compliance), video clips, overnight mode | an overnight run survives a forced restart |
| M11 | Signing (SignPath), accessibility audit, perf budgets, opt-in crash reports | signed release; axe has no serious issues; the 1M-word fixture is within budget |

From M4 on, every milestone is only done when its features have tour steps, help pages and "What's new" entries (Part 16.4).

Rule for the coding agent: **one milestone per branch/PR**, with tests in the same PR. Don't start M4+ before M1–M2 are merged, because everything after depends on safe storage and the provider layer.

---

## Part 8 — The app shell: fast, clean, good-looking

### 8.1 Layout (Windows-native feel, writer-first)
```
┌ title bar (custom, draggable; novel name · save state · ⌘K search · window buttons) ─────────────┐
│ R │ Binder (collapsible)   │            Main view (editor / roadmap / gallery…)      │ Inspector  │
│ a │ Chapters / Arcs         │                                                         │ tabs:      │
│ i │ Story Bible / Codex     │                                                         │ Next ·     │
│ l │ Notes / Reference       │                                                         │ Style ·    │
│   │ Art                     │                                                         │ Context ·  │
│   │                         │                                                         │ Muse · …   │
├───┴─────────────────────────┴─────────────────────────────────────────────────────────┴────────────┤
│ status bar: words today / goal · chapter words · Claude ● Ollama ● ComfyUI ● · GPU 64°C 9.1/12 GB · job ▶ 2/5 │
└──────────────────────────────────────────────────────────────────────────────────────────────────────┘
```
- **Activity rail** (icons + tooltips): Home, Plan, Write, Roadmap, Codex, Gallery, Covers, Publish, Book, Settings. Badges for things that need attention (flags to confirm, review diffs waiting, release buffer low).
- **Binder:** a virtualized tree (TanStack Virtual) of arcs → chapters, with word counts, status dots (draft/revised/posted) and drag to reorder. It collapses with `Ctrl+B`.
- **Inspector:** right panel with tabs, resizable, collapses with `Ctrl+Alt+B`. Panels remember width per view.
- **Job dock:** one bottom-sheet for running jobs (live stage, progress, stream preview, stop / stop-after-chapter). It mirrors progress on the **Windows taskbar** (`win.setProgressBar`) and sends a native notification when done.
- **Command palette (`Ctrl+K`):** jump to any chapter, codex entry or setting, and run any action ("Write next chapter", "Brainstorm magic system", "Render cover"). Fuzzy search, with recent items first.
- **Focus mode (`F11` / `Ctrl+.`):** hides everything except the page, with optional typewriter scrolling and a dimmed-paragraph highlight.
- **Review mode:** AI changes open as a split diff with per-hunk accept/reject (Part 3, item 4). The keyboard does it all (`J/K` to move, `A` accept, `R` reject).
- **Brainstorm cards:** a 2×4 grid, source badge, number keys 1–8, a merge button, a "8 more" button and a comment box (Part 2.2).

### 8.2 Look and feel
- **Windows 11 material:** a frameless window with `titleBarStyle: 'hidden'` + `titleBarOverlay` (native window buttons) and `backgroundMaterial: 'mica'` for the chrome. The editor page itself stays opaque and paper-like.
- **Design tokens** in CSS variables (`--bg`, `--surface`, `--ink`, `--muted`, `--accent`, `--danger`, spacing 4/8/12/16/24, radius 6/10, shadows 1–3). Themes: **Light (paper)**, **Dark (ink)**, **Sepia**, high-contrast. The per-novel accent color comes from the series branding (Part 6.2), so each series feels like its own space.
- **Typography:** UI font = system (Segoe UI Variable), 15–16 px body, never below 14 px; editor = the author's choice (default Literata or Georgia, **20 px**, 70ch measure; see Part 17.7); monospace for stat blocks (JetBrains Mono or Cascadia). Ship fonts locally (no Google Fonts requests from the app).
- **Components:** Radix UI primitives (dialog, popover, tabs, tooltip, context menu: accessible by default) with own styling; lucide icons; one consistent card component reused for brainstorm cards, cover concepts, roadmap proposals and model bake-off entries.
- **Motion:** short (120–180 ms) and purposeful only (panel slide, card select, job done). Respect `prefers-reduced-motion`.
- **Empty states and onboarding:** every view explains itself in one sentence plus one action. First run: choose AI setup (Claude / Ollama / both) → detect hardware → recommend models → create or open a novel.

### 8.3 Performance budget (enforced in CI where possible)
- Cold start to an interactive window < 1.5 s on the author's PC. Lazy-load views (`React.lazy`) and keep the heavy libraries out of the first bundle (xyflow, the EPUB/PDF builders, the diff view).
- Typing latency p95 < 16 ms on a 15k-word chapter. TipTap with `shouldRerenderOnTransaction: false`, highlights from a worker, no full-document state in React.
- Switching chapters < 150 ms (keep the editor instance, swap content; prefetch neighbouring chapters).
- Binder, history list and gallery always virtualized; gallery thumbnails generated once and cached (`Art/.thumbs`).
- IPC: batch and debounce. No IPC call per keystroke; save on a 500 ms idle debounce + on blur.
- Memory: < 400 MB with a 1M-word novel open (only the current chapter in TipTap; whole-book views render cached HTML).

### 8.4 Small touches that make it feel finished
- A save indicator in the title bar (saved · saving · offline copy kept), never a modal.
- Undo also covers AI actions ("Undo AI rewrite" restores the snapshot).
- Hover a character name in the editor to see the codex card with portrait (Part 5).
- Daily goal ring and streak on Home, plus a "since last session" summary (words, chapters, open flags, release buffer).
- The GPU/model status in the status bar is clickable and opens a small panel (loaded model, VRAM, temperature, unload button).
- Windows integration: jump list (recent novels), drag-and-drop of EPUB/TXT/DOCX onto the window to import, the system spellchecker with a per-novel dictionary (character and place names from the codex added automatically).

---

## Part 9 — Risk register: what can go wrong in Inkwright, and the precaution for each

Legend: **L** = likelihood, **I** = impact (H/M/L). Fix the "H/H" rows first. Precautions say *where in the code* they go.

### 9.1 Files and data (the area where mistakes cost the most)
| Risk | L/I | Precaution |
|---|---|---|
| `rename` over an existing file fails with **EPERM/EBUSY** because Windows Defender, the search indexer or OneDrive holds the file for a moment (a well-known Electron/npm problem on Windows, mostly in release builds) | H/H | `storage/atomicWrite`: temp file in the same folder → fsync → rename with retry (10×, backoff from 20 ms) → on final failure write `<file>.recovered-<stamp>` and show a non-blocking warning. Never truncate-then-write. Reads also retry on EPERM |
| Crash or power loss mid-write corrupts JSON in `.margin` | M/H | atomic writes for **all** files (today `Novel.store()` isn't atomic, Part 1 bug 4); zod validation on read; on a parse error, back up the bad file and load the last `.bak`, never silently reset to defaults |
| Path > 260 characters (deep novel folder + long chapter title + `.margin/history/<path>__…` naming) | M/M | cap filenames (`safeName` already caps at 90 chars, so shorten the history file naming to a hash); test with a deep fixture path; use `\\?\` prefixed paths only where needed |
| Windows reserved names (`CON`, `NUL`, `AUX`, `COM1`, `LPT1`), trailing dots/spaces, characters `<>:"/\|?*` in chapter titles | M/M | extend `safeName`: replace forbidden characters, strip trailing dots/spaces, prefix reserved names with `_`. Unit test every case |
| Case-insensitive file system: "Chapter 1 - Fire" vs "chapter 1 - fire" counts as the same file; renaming only the case fails | M/M | compare paths case-insensitively on Windows; case-only renames go through a temp name |
| Unicode: em dashes and curly quotes in filenames (the templates already use "—"), NFC vs NFD between Mac and Windows | M/M | normalize filenames to NFC; treat NFC/NFD variants as the same file; test with `Ä`, `—`, emoji |
| CRLF vs LF: Windows editors and git `autocrlf` change line endings, so hashes change and history fills with "changed outside" entries | H/L | normalize to LF on read for hashing/diffs; write LF; `.gitattributes` with `* text=auto eol=lf` in the repo |
| Cloud sync (OneDrive/Dropbox/iCloud) between this PC and the Mac creates conflict copies (`Chapter 3 (conflicted copy).md`, `-DESKTOP-XYZ`) or replaces files mid-edit | H/H | detect conflict-copy patterns and show a merge dialog; per-novel **lock file** (PID, host, heartbeat) so Inkwright and Margin warn when the other is open; warn when the novel folder is inside OneDrive and "Files On-Demand" is on (placeholder files read as empty → check file attributes before trusting an empty read) |
| `fs.watch` recursive: duplicate events, missed events on network drives and sync folders, events for our own writes | H/M | keep the debounce plus own-write suppression, but compare **content hashes** rather than trusting events; fallback polling every 5 s for sync folders; chokidar optional |
| Autosave races an external change (agent, Mac app, sync) → the last writer silently wins | M/H | before saving, compare the on-disk hash with the hash we loaded; if it differs, don't overwrite: open a 3-way merge (base = last saved version in history) |
| Disk full during write or export | L/H | check free space before big jobs (models, ComfyUI, exports, video); atomic write keeps the old file intact on failure; clear error message |
| History folder grows without limit | H/M | history v2 (gzip, keyframes + diffs, retention); show history size in Settings with a "compact" button |
| User deletes or moves the novel folder while it's open | M/M | watcher detects that the root disappeared → stop autosave, keep unsaved text in memory, offer "Save as…" |

### 9.2 Processes, GPU and the PC
| Risk | L/I | Precaution |
|---|---|---|
| Orphaned processes: `claude.exe`, Ollama runners, ComfyUI Python keep running after cancel or app exit (killing the parent on Windows doesn't kill the tree) | H/M | track every spawned PID in a process registry; cancel = SIGINT → wait → `taskkill /PID <pid> /T /F`; on app quit, kill the tree; on startup, clean leftovers recorded in a pid file |
| `.cmd` shims need `shell: true` → command injection if user text reaches argv | M/H | prompts only over stdin; prefer the real `.exe`; never interpolate user text into args; a unit test with a malicious title like `"& calc &"` |
| Console encoding: output from child processes in the Windows codepage → broken umlauts and em dashes | M/M | set `PYTHONIOENCODING=utf-8`, `PYTHONUTF8=1` for ComfyUI; read stdout as Buffer and decode UTF-8 explicitly; test with German and em-dash text |
| PATH differs between dev and the installed app (no npm/global paths) | H/M | find tools by known install locations + PATH (as `claude.cjs` does); show the path found in Settings; let the user override |
| Antivirus false positives on the unsigned installer; SmartScreen "unknown publisher" | H/M | code signing (Part 3, item 6); submit false positives to Microsoft; keep the installer simple (no obfuscation, no self-extracting tricks) |
| VRAM out of memory when Ollama and ComfyUI overlap, or with a large context | H/M | the single GPU queue (Part 5.5); check free VRAM via `nvidia-smi` before loading; on OOM, retry once with a smaller context or quant, then pause with a clear message |
| GPU overheating or driver reset (TDR) during overnight runs | M/M | thermal guard (Part 4, item 15); detect a driver reset (Ollama/ComfyUI errors + `nvidia-smi` failing) → pause the queue, wait, restart the service |
| PC goes to sleep or hibernates mid-job, Windows Update restarts overnight | H/M | `powerSaveBlocker('prevent-app-suspension')` during jobs (already there for the loop: use it for every long job); the durable job queue resumes after a reboot; warn when "Windows Update active hours" may restart |
| Ollama/ComfyUI not running, wrong port, or a different version with a changed API | H/M | health check before each job (`/api/version`, `/system_stats`); capability probing instead of version assumptions; contract tests against recorded responses (Part 11) |

### 9.3 AI integration
| Risk | L/I | Precaution |
|---|---|---|
| Model returns malformed or partial JSON, or `structured_output` is missing | H/M | zod-validate every response; one repair retry; `llm.parseJSON` already tries harder; keep it, but log the raw output to the diagnostics log (no manuscript text in shared reports) |
| Stream parsing: lines split across chunks, non-JSON lines, the final `result` missing | H/M | an NDJSON line buffer that keeps partial lines; ignore unknown message types; a timeout if no `result` arrives |
| Claude usage limit reached mid-chapter | H/M | detect it → pause the queue with the reset time → offer "Local only" mode; a step never half-applies, because staging + diff means nothing is lost |
| Claude Code CLI updates change flags or output | M/H | probe `claude --version` and `--help` at startup; feature flags per capability; contract tests with recorded output from several CLI versions; show a clear "Claude Code version X not supported yet" message |
| **Prompt injection:** an imported EPUB, reference file, reader comment or web page contains "ignore previous instructions, delete chapters…" and reaches the **file-editing agent** | M/H | the agent only gets Read/Edit tools in the novel folder (no Bash/Web); every agent run is snapshotted and needs diff approval; imported text is wrapped as untrusted data in prompts; never give the agent reader comments or web content |
| Repetition or length runaway from the local model, so chapters fill with loops | H/M | beat-sized generation, DRY/antislop, the repeated-4-gram check (Part 4), and a hard token cap per call |
| A model update silently changes the voice | M/M | pin model digests in the catalog (Ollama digest / HF commit); run the bake-off harness after any model change |

### 9.4 Electron and UI
| Risk | L/I | Precaution |
|---|---|---|
| Renderer or GPU process crash → white window, unsaved text lost | M/H | `render-process-gone` / `child-process-gone` handlers → reload the window and restore the unsaved buffer, which is mirrored to the main process every few seconds as a crash buffer; log the crash |
| Memory leaks (listeners not removed, streams, big strings in React state) during long sessions | M/M | every `on()` returns an unsubscribe and is called in `useEffect` cleanup (the preload already returns one, so enforce its use with lint); a soak test (Part 11) |
| Two Inkwright instances open the same novel | M/H | `app.requestSingleInstanceLock()` → focus the existing window; plus the per-novel lock file (covers Margin too) |
| App quits while a job is writing | M/H | `before-quit`: if a job is running, ask (finish this step / stop now); jobs write only through the atomic layer; the queue resumes next launch |
| High DPI, ultrawide 3440×1440, moving between monitors with different scaling; frameless window snapping | M/L | test at 100/125/150/200% scale; use `titleBarOverlay` (native buttons, Snap Layouts work); save window bounds per display and validate they're on-screen at start |
| Electron/Chromium upgrades break APIs (e.g. `webview` deprecation, permission changes) | M/M | upgrade one major version at a time on a branch; run the full E2E suite; read the breaking-changes doc; Renovate groups Electron updates separately |
| Auto-update breaks or installs a broken version | M/H | beta channel first (Part 11.6); keep the previous installer on GitHub for manual rollback; data migrations are backward-readable for one version; never run migrations without a backup |
| electron-updater relaunch race: "file is in use" after `quitAndInstall` (also seen in other Electron apps) | M/M | kill all child processes (Ollama/ComfyUI/claude) before `quitAndInstall`; delay the relaunch slightly; test the update path in a VM |

### 9.5 Security and supply chain
| Risk | L/I | Precaution |
|---|---|---|
| A malicious or compromised npm package | M/H | lockfile committed, `npm ci` only, Renovate with a short delay ("minimumReleaseAge: 3 days"), `npm audit` and dependency review in CI, few dependencies |
| ComfyUI custom nodes / model files running code (old `.ckpt`/pickle files can execute code) | M/H | only `.safetensors`/GGUF; hash-checked downloads; custom nodes allow-listed and pinned, installed only after consent (Part 5.2) |
| A Hugging Face or Civitai token leaked through logs or settings | L/H | Electron `safeStorage` for tokens; log redaction for `token`, `Authorization`, user paths |
| A `.claude/` or `.mcp.json` file in a novel folder runs code with `claude -p` | M/H | the guard from Part 1, item 8 |
| GitHub account compromise → malicious auto-update | L/H | 2FA, tag protection, signed releases + minisign check (Part 3, item 6) |

### 9.6 Product, legal and time
| Risk | L/I | Precaution |
|---|---|---|
| Streaks and "words today" wrong around midnight, DST changes or when travelling | M/L | store UTC + time zone; compute "day" in the user's local time zone at write time; tests for the DST dates (last Sunday of March/October in Germany) |
| Platform rule changes (Royal Road AI tags, KDP) make the compliance helper wrong | M/M | keep rules in a data file with a "last checked" date; show "verify on the site" links |
| Unsafe content slipping through the gates | L/H | gates fail closed, with tests (Part 4); export re-check |

### 9.7 Risks from building with AI coding agents
| Risk | L/I | Precaution |
|---|---|---|
| Hallucinated APIs or flags (Electron, Claude CLI, Ollama, ComfyUI) | H/M | TypeScript + contract tests against recorded real responses; the agent must link the doc for every new external API in the PR description |
| Big, sprawling changes nobody can review; silent regressions | H/H | one milestone per PR, max ~400 changed lines where possible; every bug fix starts with a failing test; the pre-push gate (Part 11) blocks red builds |
| Inconsistent patterns across files (three ways to read JSON, two job systems) | H/M | `AGENTS.md`/`CLAUDE.md` with conventions (Part 10.6); lint rules that enforce them (e.g. ban `fs.writeFileSync` outside `storage/`) |
| Tests that only test the mock, or are weakened to pass | M/H | mutation testing on the core modules (Part 11.3); a rule in AGENTS.md: never delete or loosen a test without explaining why in the PR |
| Secrets or personal data committed | L/H | gitleaks in the pre-commit hook and CI; `.gitignore` for `.env`, test novels with real text |

---

## Part 10 — Build it so problems are rare and fixes are cheap

### 10.1 Boundaries and contracts
- **Ports and adapters:** the app core (pipeline, brainstorm, continuity, publishing) talks to interfaces (`TextModel`, `ImageBackend`, `Storage`, `Clock`, `ProcessRunner`), never directly to `fs`, `child_process`, `fetch` or `Date.now()`. Real adapters live in `adapters/`; tests use fakes. That's why the fake-Claude/Ollama/ComfyUI tests are possible at all, and it makes swapping Ollama for KoboldCpp a one-file change.
- **Validate at every boundary with zod:** IPC inputs, `.margin` files, model JSON, ComfyUI/Ollama responses, imported files. Inside the core, trust the types.
- **Typed IPC:** a single `ipc/contract.ts` lists every channel with input/output schemas. The preload exposes typed functions generated from it, not a generic `call(name, ...)` (today's `api` object becomes this contract).
- **Single source of truth:** each fact lives in one file (chapter text in the `.md`, everything else in its `.margin` file); derived data (summaries, indexes, thumbnails) can always be rebuilt and is marked as a cache.

### 10.2 Errors
- **Error taxonomy:** `AppError { code, userMessage, detail, retryable, cause }` with codes like `FS_LOCKED`, `FS_CONFLICT`, `AI_LIMIT`, `AI_BAD_OUTPUT`, `GPU_OOM`, `COMFY_MISSING_NODE`, `SAFETY_BLOCKED`. The UI maps codes to friendly text and an action button ("Retry", "Open settings", "Show diff"). No raw stack traces for users.
- Use **Result-style returns** (`{ok, value} | {ok:false, error}`) at module edges where failure is normal (AI calls, file reads); throw only for programmer errors.
- **Never swallow errors.** Today there are ~37 empty `catch {}` blocks in `electron/`. Each must either log with a reason or be documented as intentionally ignored (lint rule `no-empty` + a comment requirement).

### 10.3 TypeScript and lint settings
- `tsconfig`: `"strict": true, "noUncheckedIndexedAccess": true, "exactOptionalPropertyTypes": true, "noImplicitOverride": true, "noFallthroughCasesInSwitch": true, "useUnknownInCatchVariables": true`. Start with `allowJs + checkJs` and convert the core modules first.
- ESLint (flat config): `typescript-eslint` (strict-type-checked), `eslint-plugin-promise` + `@typescript-eslint/no-floating-promises` and `no-misused-promises` (an un-awaited save is a data-loss bug), `react-hooks` (rules-of-hooks, exhaustive-deps), `jsx-a11y`, `eslint-plugin-security`, `no-restricted-imports` (only `storage/` may import `fs`; only `adapters/` may import `child_process`), `no-restricted-syntax` against `JSON.parse` outside the validated helpers.
- Prettier for formatting; `knip` to find dead code and unused dependencies.

### 10.4 Logging and diagnostics
- Structured JSON logs (e.g. `pino` in main, forwarded from the renderer) with **rotation** (e.g. 5 × 5 MB) in `%APPDATA%/Inkwright/logs`.
- Every job and AI call gets a **correlation ID** that appears in the logs, the job panel and the history snapshot tag, so one ID finds everything about a broken chapter.
- **Never log manuscript text, prompts or file names by default** (privacy and GDPR); a "verbose diagnostics" toggle can include them locally.
- **"Export diagnostics" button:** a zip with the logs (redacted), versions (app, Electron, Claude CLI, Ollama, ComfyUI, GPU driver), settings without secrets, the last job's events, and a `.margin` schema report. You can then hand that zip straight to a coding agent to fix a bug.

### 10.5 Safe change mechanics
- **Feature flags + kill switches** in settings (and an optional remote flag file in the GitHub repo) for risky parts: video, mature mode, KoboldCpp backend, the auto-write loop, the agent.
- **Schema versioning:** every `.margin` file has `schemaVersion`; migrations are pure functions with tests (old fixture → new); back up before migrating; migrations never delete unknown fields (Margin compatibility).
- **Idempotent jobs:** each step has an ID and writes its result once; re-running after a crash skips finished steps.
- **Dependency hygiene:** Renovate (weekly, grouped, `minimumReleaseAge`), pin Electron and electron-updater exactly, keep dependencies few.

### 10.6 Make the repo easy for AI agents
- `AGENTS.md` (and `CLAUDE.md` pointing to it) with:
  - the architecture map from Part 7, and where things go;
  - the commands (`npm run check`, `npm run test:unit`, `npm run test:e2e`);
  - the rules: "all file writes through `storage/`", "every bug fix starts with a failing test", "no new dependency without a reason in the PR", "never weaken a test", "keep PRs to one milestone";
  - the do-not-touch list (the `.margin` format without a migration, safety gates without tests).
- **ADRs** (`docs/adr/NNN-title.md`) for big decisions: local writer, Claude firewall, GPU queue, storage format. They stop agents from "fixing" deliberate choices.
- Small files (< 400 lines) with one responsibility each. `main.cjs` (402 lines, all handlers) and `pipeline.cjs` (607) get split first. Clear names, and a short header comment per module saying what it owns.
- A `docs/troubleshooting.md` that grows with each fixed bug: symptom → cause → fix → test name.

---

## Part 11 — Testing: find problems before they reach GitHub

### 11.1 Test layers (fast to slow)
| Layer | Tool | What it covers | When it runs |
|---|---|---|---|
| Static | `tsc --noEmit`, ESLint, knip, gitleaks | types, async mistakes, dead code, secrets | pre-commit (changed files), pre-push (all) |
| Unit | **Vitest** (fast, watch mode, TS-native; keep node:test only if you prefer no extra dependency) | pure core: safeName, wordDelta, ledger, slop metrics, prompt budget, KDP cover math, schedule, streak/DST | pre-commit (related tests), pre-push (all) |
| Property | **fast-check** | Markdown round-trip, atomic writer, history reconstruction, ledger diffs, filename sanitizer (random Unicode never produces an invalid Windows name) | pre-push |
| Fault injection | Vitest + an injectable fs layer + a child process killed at random | EPERM/EBUSY on rename, crash mid-write → the file is always the old or new version, never broken | pre-push |
| Contract | **fake `claude` binary**, **fake Ollama**, **fake KoboldCpp**, **fake ComfyUI** (small Node servers replaying recorded fixtures, including the bad cases: malformed JSON, missing `structured_output`, rate limit, auth failure, OOM, missing node) | the whole pipeline, brainstorm, image jobs and covers offline | pre-push + CI |
| Golden/snapshot | Vitest snapshots + **EPUBCheck** | Royal Road/Patreon/AO3 HTML, EPUB, print PDF page size, cover sizes | CI (EPUBCheck needs Java) |
| E2E | **Playwright** `_electron.launch()` on the built app | open fixture novel → edit → save → reopen; history restore; brainstorm cards; review diff; export; update UI with a local update server | CI on `windows-latest`; locally before a release |
| Visual | Playwright screenshots (`toHaveScreenshot`) in light/dark at 100% and 150% scale | shell layout, cards, cover templates | CI |
| Accessibility | `@axe-core/playwright` | every main view | CI |
| Performance | Playwright + timers on a 1M-word fixture | start time, typing latency, chapter switch, memory (budgets from Part 8.3) | nightly CI |
| Soak | a 2-hour auto-write run against the fake backends | leaks, orphaned processes, file handles, log size | weekly / before releases |
| Fuzz | fast-check / jsfuzz on importers | EPUB/TXT/DOCX/zip: zip bombs, path traversal (`../../`), broken encodings | pre-push for the importer module |
| Mutation | **Stryker** on `storage/`, `safety/`, `ai/local/promptBuilder`, ledger | proves the tests would catch real bugs (target ≥ 70% mutation score on these) | weekly |

Coverage goal: ~90% lines for `storage/`, `safety/`, migrations and the pipeline core; don't chase coverage on UI glue. Mutation score matters more than raw coverage.

### 11.2 Git hooks (blocks bad commits and pushes locally)
Use **lefthook** (fast, parallel, one YAML file). Keep pre-commit under ~10 s and pre-push under ~2 min; anything slower belongs in CI.
```yaml
# lefthook.yml
pre-commit:
  parallel: true
  jobs:
    - name: lint
      glob: "*.{ts,tsx,js,jsx,cjs,mjs}"
      run: npx eslint --max-warnings=0 {staged_files}
    - name: format
      glob: "*.{ts,tsx,js,jsx,cjs,mjs,json,md,css}"
      run: npx prettier --check {staged_files}
    - name: secrets
      run: npx gitleaks protect --staged --no-banner   # or the gitleaks binary
    - name: related-tests
      glob: "*.{ts,tsx,js,cjs}"
      run: npx vitest related --run {staged_files}
pre-push:
  parallel: true
  jobs:
    - name: typecheck
      run: npm run typecheck
    - name: unit+property+contract
      run: npm run test:ci
    - name: deadcode
      run: npx knip
    - name: build
      run: npm run build
```
Add `"prepare": "lefthook install"` to `package.json` so the hooks install automatically. A `npm run check` script runs the same as pre-push, for one-command checking.

### 11.3 CI (GitHub Actions) as the second wall
- Workflow on every push and PR, matrix `windows-latest` (main target) + `ubuntu-latest` (fast checks):
  1. `npm ci`
  2. typecheck, lint, knip
  3. unit, property and contract tests
  4. build
  5. Playwright E2E + visual + axe (Windows)
  6. EPUBCheck
  7. upload the test report and screenshots as artifacts on failure
- Nightly: the performance budgets, Stryker, `npm audit`, and a full packaged-installer smoke test.
- **Branch protection on `main`:** require the CI checks to pass and use PRs only (even solo, so the agent can't push straight to `main`); no force pushes; tag protection for `v*`.
- Pin actions to commit SHAs; `permissions: contents: read` by default; CodeQL for JS/TS.
- `act` can run the Linux jobs locally, but Windows jobs don't run in it. For Windows, the local `npm run check` + E2E is the replacement.

### 11.4 Make the coding agent test and fix by itself
Claude Code **hooks** live in `.claude/settings.json` of the *source repo* (not novel folders):
- **PostToolUse** on `Edit|Write`: run ESLint `--fix` and Prettier on the changed file, then `vitest related --run <file>`. Failures go back to the agent, which fixes them immediately.
- **Stop** hook: run `npm run check` (typecheck + all fast tests). If it fails, the agent may not finish and has to fix it. **Check `stop_hook_active` to avoid an endless loop** (let it stop the second time and report instead).
- **PreToolUse** on `Bash(git push:*)` / `Bash(git commit:*)`: run the pre-push gate; block on red.
- Block edits to `.env`, the lockfile and `.margin` fixtures without explicit permission.
- Rules in AGENTS.md: "Run `npm run check` before saying you're done. Paste the summary of the test result in the PR. If a test fails for a reason you can't fix, stop and explain; never skip or delete it."

### 11.5 Test data
- `test/fixtures/novels/`: a small novel (3 chapters), a "nasty" novel (Unicode titles, reserved names, CRLF, NFD names, conflict copies, deep paths, a corrupt `.margin` file, an injected-prompt reference file), and a generated **1M-word** novel (created by a script, not committed).
- Recorded AI fixtures (`test/fixtures/claude/*.jsonl`, `ollama/*.json`, `comfy/*.json`) recorded from real tools once, with a `record` script to refresh them when versions change. Never put real manuscript text from your own novels in the repo.
- Flaky tests: retry once in CI (`retries: 1` in Playwright) and auto-label tests that needed a retry. A flaky test gets fixed or quarantined within a week, never ignored.

### 11.6 Release safety
- **Release checklist** (`docs/release.md`):
  1. CI green on the tag;
  2. packaged-app smoke test in **Windows Sandbox** or a clean VM (install → first run → open fixture → write with the fake backends → update from the previous version → uninstall leaves the user's novels alone);
  3. migration tested from the last two versions;
  4. changelog;
  5. signed artifacts and `latest.yml` signature.
- **Beta channel:** electron-updater supports channels. Publish pre-releases as `beta` first and use them yourself for a few days; your own install follows the beta channel.
- **Rollback:** keep previous releases. If a release is bad, publish a new patch version (electron-updater doesn't downgrade by default) and describe the manual "install previous version" path.
- **Crash-free check:** after each release, look at the local diagnostics from your own use (and opt-in reports later) before announcing it.

### 11.7 What to set up first (order)
1. `npm run check` script + lefthook + fix the `npm test` script (Part 1, bug 1).
2. CI on Windows with unit tests.
3. Bug-repro tests for Part 1, then the fixes.
4. The injectable fs layer + fault-injection tests (before the storage rewrite).
5. Fake Claude/Ollama servers + contract tests (before the pipeline rewrite).
6. Playwright E2E smoke test (before the new shell).
7. Claude Code hooks in the repo, so every later milestone is built test-first automatically.

---

## Part 12 — Canonical data layout and core types

### 12.1 Novel folder (author-owned; Margin-compatible)
```
My Novel/
  Chapters/Chapter 001 - Title.md …          # prose, LF line endings, NFC filenames
  Story Bible.md  Style Guide.md  Series Planning.md  Negative Prompt Sheet.md  Progression Ledger.md
  Reference Material/…   Reference Material/Deleted/…   # deleted chapters, never overwritten (timestamp suffix)
  Art/Characters/<name>/ref.png + *.json      # sidecar JSON = prompt, seed, models+hashes, workflow, date
  Art/Chapters/<chapter>/…   Art/Clips/…   Art/Covers/<book>/…   Art/.thumbs/ (cache)
  Upload/…   Upload/Covers/…                  # export outputs
  .margin/                                    # shared with Margin — existing files keep their format
    setup.json  roadmap.json  brief.md  lessons.md  chapter-log.json  ledger.json  annotations.json
    schedule.json  notes-desk.json  voice-profiles.json  settings.json  README.md
    history/v2/ (objects/ab/<sha256>.gz + log/<device>.jsonl; ADR 003)   history/ v1 files kept, imported
    locks/<device>.json (app, host, pid, heartbeat; one file per app/computer)
    inkwright/                                 # Inkwright-only, every file has schemaVersion
      manifest.json  usage.jsonl  queue.json  provenance/<chapter-id>.json
      brainstorm/<topic>.json  codex/<entry-id>.json  ledger/{entities,snapshots,diffs}.json
      summaries/{scenes,chapters,arcs,books}.json  covers/series.json  moments.json
      eval/ (prose-eval results)  backup/<file>.<n>  index/ (optional embeddings, rebuildable)
```
App-level data (per Windows user) in `%APPDATA%/Inkwright/`: `settings.json`, `logs/`, `crash-buffer/`, `models-catalog-cache.json`, secrets only via Electron `safeStorage`.

### 12.2 Core types (TypeScript sketch; validate all with zod)
```ts
type Mode = 'local-only' | 'claude-directs' | 'claude-writes';
type Mature = 'none' | 'violence' | 'sexual';

interface SceneCard {           // from Claude (or helper in local-only mode)
  id: string; chapterId: string; index: number;
  pov: string; location: string; time?: string;
  goal: string; conflict: string; turn: string;
  beats: { id: string; summary: string; targetWords: number }[];
  nextSceneFirstBeat?: string;  // DOC "future context"
  cast: string[];               // codex entity IDs
  mature: Mature;               // 'sexual' → non-explicit card only, local path
  ledgerExpectations?: LedgerDiff[];
  setupsPayoffs?: string[];     // roadmap node IDs
}

interface ReviewResult {
  ok: boolean;
  problems: { beatId: string; quote: string; category:
    'generic'|'over-summary'|'over-explanation'|'drift'|'dialogue'|'cliche'|'overwrought'
    |'coherence'|'violates-card'|'contradicts-codex'; note: string }[];
  revisionPrompt?: string;      // only for flagged beats
}

interface BrainstormCard { id: string; source: 'claude'|'local'; model: string;
  title: string; pitch: string; implications: string; risks: string; probability?: number }
interface Decision { topic: string; question: string; cards: BrainstormCard[];
  picked: string[]; comment?: string; merged: { field: string; value: string;
  keptFrom: Record<string, string[]>; droppedDetails: string[]; contradictions: string[] };
  rejectedMemory: string[]; createdAt: string }

interface CodexEntry { id: string; kind: 'character'|'place'|'item'|'skill'|'faction'|'lore';
  name: string; aliases: string[]; activation: 'always'|'on-mention'|'manual';
  priority: number; tokenBudget: number; age?: number; appearance?: string;
  progressions: { fromChapter: number; text: string }[]; portrait?: string }

interface LedgerDiff { entityId: string; field: string; from: unknown; to: unknown;
  evidenceQuote: string; chapter: number; status: 'proposed'|'accepted'|'rejected' }

interface ProvenanceSpan { from: number; to: number;
  kind: 'human'|'ai-generated'|'ai-edited'|'human-edited-ai'; model?: string; jobId?: string }

interface Job { id: string; kind: string; correlationId: string; steps: JobStep[];
  status: 'queued'|'running'|'paused'|'done'|'error'|'cancelled'; gpu: boolean; resumeFrom?: string }

interface CatalogModel { id: string; pullRef: string; role: 'writer'|'helper'|'image'|'video'|'edit'|'upscaler';
  quant?: string; sizeGB: number; template?: string; license: string; licenseUrl: string;
  gated: boolean; nonCommercial: boolean; matureCapable: boolean; digest?: string;
  samplerPreset?: Record<string, number>; vramMinGB: number }

type AppErrorCode = 'FS_LOCKED'|'FS_CONFLICT'|'FS_CORRUPT'|'FS_FULL'|'AI_LIMIT'|'AI_BAD_OUTPUT'
  |'AI_AUTH'|'AI_UNAVAILABLE'|'GPU_OOM'|'GPU_HOT'|'COMFY_MISSING_NODE'|'COMFY_MISSING_MODEL'
  |'SAFETY_BLOCKED'|'UPDATE_FAILED'|'INTERNAL';
```

---

## Part 13 — Acceptance scenarios (each becomes at least one automated test)

Use the fake backends (Part 11.1) unless a scenario says "manual".

1. **Crash-safe saving:** Given an open chapter with unsaved edits, when the process is killed during a save, then on restart the chapter is either the old or the new version, never broken, and the unsaved buffer from the crash buffer is offered.
2. **Antivirus lock:** Given `rename` fails with EPERM 3 times then succeeds, the save succeeds without a message. Given it always fails, a `.recovered-<stamp>` copy exists and a non-blocking warning is shown.
3. **External edit conflict:** Given the Mac app changed a chapter on disk while it has unsaved edits in Inkwright, when Inkwright autosaves, then nothing is overwritten and a 3-way merge opens.
4. **Rename/delete keep links:** Renaming a chapter moves its notes, chapter-log entries, schedule, roadmap and provenance; deleting the same-named chapter twice keeps both copies.
5. **Write next chapter (claude-directs):** Given a planned novel with codex and 3 chapters, when "Write next chapter" runs, then Claude gets plan/review calls only, the local writer gets beat-sized prompts ≤ 16K tokens, the result appears as a staging diff, and accepting it creates history + provenance (`ai-generated`, model name).
6. **Usage limit mid-chapter:** When fake Claude returns a usage-limit result after the plan, the job pauses with the reset time, nothing is written, and "continue in local-only" works.
7. **Firewall:** For a scene with `mature: 'sexual'`, no Claude call ever contains its text (spy on every call site); review and summary run locally.
8. **Minor gate:** A `sexual` scene with a cast member without a numeric age, aged 17, or described as "child-like" is blocked before generation; output containing an under-18 signal is discarded unsaved; export re-runs the gate.
9. **Brainstorm:** A question shows 8 cards (4+4), number keys select, merging 2 cards keeps their proper nouns and lists dropped details, the decision file contains all 8 cards and the selection, and "8 more" excludes rejected premises.
10. **Model recommender:** On a fake 12 GB GPU with 1.2 GB in use, the writer pick is a Q5_K_M 12B (fits), a 24B is offered only as "offload (slow)", and gated or non-commercial models are labelled.
11. **GPU queue:** When an image job is queued during a writing job, it waits; before it runs, the Ollama model is unloaded; afterwards ComfyUI `/free` is called.
12. **ComfyUI missing pieces:** With a workflow needing an unknown custom node, the app lists it with consent text and installs nothing silently; a model download with a wrong SHA-256 is deleted and reported.
13. **Cover export:** For 6×9", cream paper, 500 pages, the wrap PDF is 13.5 × 9.25 in, the eBook JPEG is 1600×2560, spine text is disabled below 80 pages, and a non-commercial model blocks KDP export.
14. **Overnight run:** An auto-write of 3 chapters survives a forced app restart mid-chapter (resumes at the last finished beat), pauses at the GPU temperature limit, and never leaves orphaned processes.
15. **Update:** Updating from the previous version migrates `.margin` with a backup first; a tampered `latest.yml` (bad minisign signature) is refused.
16. **Performance (nightly):** 1M-word fixture: cold start < 1.5 s, chapter switch < 150 ms, typing p95 < 16 ms, memory < 400 MB.
17. **Tutorial:** on a fresh profile, the first-run wizard appears; skipping every step still lands in a working app; each tour chapter runs end to end on the sample novel with the fake backends; a missing `data-tour` target fails the test.
18. **Ultrawide:** at 3440×1440 with the mode on, Writer's desk shows four columns and the manuscript line length is ≤ 75 characters; narrowing the window below ~2200 px falls back to the normal layout without losing text, selection or job state; no preset has more than ~8% empty area; no visible text is smaller than 14 px.
19. **Creativity first:** brainstorm card prompts contain no "must fit the rules" wording and no rule list as constraints (assert on the recorded prompts); a card that breaks canon is shown with a "breaks: …" badge, not filtered; the merge keeps every proper noun of the picked cards; the reconciliation step lists each conflict with two fixes and changes nothing until the author approves.
20. **Manual, before each release:** install in Windows Sandbox, first-run wizard with real Ollama + real Claude Code, write one beat, render one portrait, export EPUB, uninstall (novels untouched).

---

## Part 14 — Open questions for the author (ask before the related milestone)

| # | Question | Needed before | Default if no answer |
|---|---|---|---|
| 1 | How much RAM does the desktop have? (decides whether 24B offload models are offered) | M6 | detect it at runtime and decide automatically |
| 2 | Where do novels live: OneDrive/Dropbox/iCloud synced folder, or local only? (sync conflicts, Files On-Demand) | M1 | assume synced; enable conflict detection |
| 3 | Is Margin (Mac) still edited at the same time, or only read? | M1 | assume edited; lock file + merge |
| 4 | Which platforms first: Royal Road + Patreon now, KDP later? | M10 | RR + Patreon first |
| 5 | Mature scenes: fade-to-black or explicit-local as default? | M4 | fade-to-black |
| 6 | Art style per novel (painterly fantasy / anime / realistic)? | M8 | painterly fantasy preset |
| 7 | Is monetization planned (Patreon/KDP)? (excludes non-commercial models) | M6/M8 | yes: hide non-commercial models for writer/cover use |
| 8 | Keep the repo public and MIT? (SignPath needs OSI licence, CI-built releases) | M11 | yes |
| 9 | Will you install KoboldCpp, or Ollama only? | M6 | Ollama only; KoboldCpp optional |
| 10 | Should the in-app agent (files editing) stay, given the prompt-injection risk? | M2 | keep, with snapshots + diff approval + no Bash/Web |
| 11 | Tutorial and help language: English only, or English + German? | M3 | English, i18n-ready |
| 12 | Ultrawide mode default preset: Writer's desk, or Draft & watch? | M3 | Writer's desk |

**Answers from the author (2026-12-05), binding for M1–M3:**
- **#2 Novel location:** default. Assume a synced folder (OneDrive/Dropbox/iCloud); detect sync conflicts and Files On-Demand placeholders.
- **#3 Margin on the Mac:** default. Assume Margin edits the same folder at the same time: lock file + merge, never overwrite blindly.
- **#10 In-app agent:** default. Keep it, with a snapshot before each run, a diff the author approves, and no Bash/Web tools.
- **#11 Tutorial and help language:** default. English, i18n-ready.
- **#12 Ultrawide default:** **automatic by view** (not a fixed preset). Writer's desk while writing; switch to Draft & watch
  while an AI drafting job runs; back to Writer's desk when the job ends or the author clicks into the page. A status-bar
  toggle always overrides it, and a manual choice sticks until the author picks "Automatic" again. Before M4 there is
  no drafting job, so it is effectively Writer's desk.
  Working definitions until Part 17 is written (see note below): *Writer's desk* = four columns at 3440 px:
  chapters/outline (~13%) · manuscript (~40%, 22 px, ≤ 75 characters per line) · this scene's context (scene card,
  cast, place, notes, flags, ledger; ~23%) · AI tools (rewrite, muse, history; ~24%). *Draft & watch* = three columns:
  the author's chapter (~37%) · the local writer's live draft beat by beat with Accept/Retry/Edit (~37%) · director
  panel with Claude's scene card, checks and GPU use (~26%).

**Answers from the author (2026-12-06), binding for M4:**
- **#5 Mature scenes:** **explicit-local** is the default (not fade-to-black). Sexual scenes are written and reviewed
  only by the local model (claudeGuard, Part 4 P0 items 1 and 5); the minor gate (ADR 005) applies to every one.
- **Test novel:** temporary copies only (throwaway folders and copies of the bundled sample novel). Nothing is created
  or changed in `Documents\Novels`; "TBD" is never touched.
- **Base branch:** `m4-pipeline` starts from `m3-shell-2` (PR #5 was still open), so it is stacked on M3 part 2.

**Note (2026-12-05):** Parts 16 (first-run setup, tutorial, help) and 17 (Ultrawide mode) are now written (end of this
file, before the Appendix).

---

## Part 15 — Glossary
- **Director / writer / helper:** Claude plans and reviews (director); the local writer model writes prose; the local helper model brainstorms, summarizes and checks.
- **Scene card:** the structured plan for one scene (Part 12.2). **Beat:** a 400–700-word piece of a scene, one generation call.
- **Staging diff:** AI output shown as accept/reject hunks before anything is saved.
- **Provenance:** a record of which text spans are human or AI, used for platform disclosure and authorship evidence.
- **Codex:** the wiki of characters, places, items and lore, with aliases and per-chapter progressions. **Ledger:** the LitRPG state (levels, stats, skills, inventory) per chapter.
- **Slop:** typical AI phrases and structures ("a testament to", "not X, but Y", uniform rhythm). **Antislop:** suppressing them during generation.
- **claudeGuard:** the single checkpoint every Claude call passes, which blocks explicit content. **minorGate:** the fail-closed check that blocks sexual content involving anyone not clearly an adult.
- **GPU queue:** the single scheduler that decides whether Ollama, KoboldCpp or ComfyUI may use the GPU.
- **Bake-off:** a blind side-by-side comparison of models on the same scene card.
- **Margin:** the author's Mac app sharing the same novel folder format.

---

## Part 16 — First-run setup, interactive tutorial and built-in help

Written 2026-12-05 (M3). Binding summary in Part 0.3 (Tutorial row) and acceptance scenario 17. Language: English,
i18n-ready (Part 14 #11): every tour and help text lives in data files, never inside components.

### 16.1 First-run wizard
- Shown when the app setting `onboarded` is `false` (a fresh profile). It is a full-window overlay with 4 steps and a
  progress line; **every step has "Skip"**, and "Skip setup" on any step ends the wizard. Skipping always lands in a
  working app (the Library); nothing is required to use Inkwright.
- Steps:
  1. **AI setup:** Claude (your own Claude Code sign-in) · Ollama (local, free) · both · decide later. Reuses
     `AISetup.jsx` (sign-in button, "check again", Ollama model pull). "Both" sets Claude as director and Ollama as writer
     once M4 exists; until then it saves `backend` like today.
  2. **Your PC:** detect hardware in the main process (`hardware.detect`: total RAM via `os.totalmem`, CPU via
     `os.cpus`, GPU name and VRAM via `nvidia-smi --query-gpu=name,memory.total,memory.used --format=csv,noheader,nounits`
     when present; no GPU found is a normal result, never an error). Read-only; nothing is installed.
  3. **Models:** a simple recommendation from VRAM (the full recommender with the bake-off is M6, Part 2.2b). ≥ 12 GB:
     a 12B writer at Q5_K_M; 8–11 GB: 12B at Q4_K_M; < 8 GB or no GPU: an 8B model or "Claude only". Shown as advice with
     an "Install with Ollama" button that uses the existing pull; nothing downloads without a click.
  4. **Start:** Create a novel · Open a novel folder · Take the tour (opens the sample novel, 16.2).
- Finishing or skipping sets `onboarded: true`. Settings › Help has "Run the setup again" and "Restart the tour".

### 16.2 Tutorial engine
- **Tours are data** (`src/tour/tours.js`): chapters → steps `{ id, view?, target, title, body, next? }`. `target` is a
  `data-tour="…"` attribute in the UI. `next` is either a button ("Next") or an event the author must do (for example
  `{ waitFor: 'palette-open' }`), so the tour teaches by doing.
- **Overlay** (`src/components/Tour.jsx`): dims the window except the target, a card next to it with title, body,
  Back / Next / Skip tour, step "3 of 8". Keyboard: Enter/→ next, ← back, Esc ends. The card is focusable and announced
  (`role="dialog"`, `aria-live`). Respects `prefers-reduced-motion`.
- **A missing target is an error, never a silent skip:** in tests it fails the test (scenario 17); in the app the step
  says "This part of the screen is not open right now" and offers Next.
- **Sample novel** (`resources/sample-novel/`, a short original story, 3 chapters, notes, plan): "Take the tour" copies
  it fresh into `userData/sample-novel/` (never into the author's Novels folder) and opens it. Each tour start resets
  the copy, so the author can experiment freely.
- **Recorded AI answers:** while the sample novel is open, every AI call is answered by the **replay provider**
  (`electron/ai/providers/replay.cjs`) from `resources/sample-novel/recorded.json`, keyed by `guard.purpose`. It
  works offline and never uses the author's Claude plan. A purpose without a recording returns a plain "no recorded
  answer for this in the tour" message, never a real AI call. claudeGuard still runs first (the replay provider is
  treated like a cloud provider, so the guard stays tested on the tour path).
- **Tour chapters:** M3 ships chapter 1 "Find your way around" (rail, chapter list, palette, layout and theme switch,
  focus mode, help). Each later milestone adds its own chapter (M4 writing with the local writer, M5 brainstorm, …).
- Progress is kept in the app setting `tour: { [chapterId]: 'done' | stepIndex }`; Help lists all chapters with their
  state.

### 16.3 Help system
- **Help pages** are Markdown in `resources/help/` (one per view plus "keyboard", "ai-setup", "privacy"), rendered with
  `marked` (already a dependency) in a Help view; links between pages are relative `.md` links.
- **F1** opens the help page of the current view; every help page and every tour chapter is in the command palette
  (group "Help").
- **What's new:** `resources/help/whats-new.md`, newest version first (`## 0.3.0`). After an update (app version differs
  from the setting `seenVersion`) a small "What's new in 0.3.0" note appears in the status bar, never a modal; clicking it
  opens the page. A fresh profile does not get the note (the wizard covers it).

### 16.4 Rule for later milestones
From M4 on, a milestone is only done when its features have: tour steps in a new chapter, a help page (or a section in
the view's page), and a "What's new" entry. A test walks every tour chapter on the sample novel and fails on any
missing `data-tour` target; another checks that every view has a help page.

### 16.5 Tests
- Unit: wizard step logic (skip, finish, `onboarded`), hardware parsing of `nvidia-smi` output, model advice from VRAM,
  tour step walker (missing target fails), replay provider (recorded answer, unknown purpose, guard runs first),
  help page index (every view has a page), What's new note (shown once per version, not on a fresh profile).
- E2E (Playwright for Electron, Part 11.1): fresh profile → wizard appears → skip every step → Library works; start
  tour chapter 1 → it runs end to end on the sample novel.

---

## Part 17 — Ultrawide mode for the 34" 3440×1440 monitor (toggle on/off)

Written 2026-12-05 (M3), recording what was built on branch `m3-shell` plus the rules still to test. Binding summary:
Part 0.3 (Ultrawide and Text size rows), the author's answer to Part 14 #12, acceptance scenario 18.

### 17.1 When it is on (`src/layout.js`)
- Setting `ultrawide`: `auto` (default) · `on` · `off`, in Settings › Look and as a switch in the status bar.
- **Automatic:** on when the window content is ≥ 2560 px wide **and** the shape is ≥ 2.1 : 1.
- **Fallback:** below ~2200 px it is always off, whatever the setting, because four columns no longer fit. The switch
  between modes only changes CSS: the editor stays mounted, so text, selection, scroll position and running jobs are
  kept.
- Sizes are CSS pixels, so the UI size setting (17.7) is already included.

### 17.2 Presets
- **Writer's desk** (Write view; the default): four columns: chapters/outline **13%** · manuscript **40%** (22 px,
  ≤ 75 characters a line, centered in its column) · this scene's context: Write next / Style / Notes tabs **23%** ·
  AI tools: History / Muse / Agent **24%**. Hiding the chapter list (Ctrl+Shift+B) gives its width to the page; hiding
  the side panels (Ctrl+Alt+B) gives the page everything.
- **Draft & watch** (from M4, while a drafting job runs): the author's chapter **37%** · the local writer's live draft beat
  by beat with Accept / Retry / Edit **37%** · director panel (Claude's scene card, checks, GPU use) **26%**.
- **Automatic by view** (answer to #12): Writer's desk while writing; Draft & watch while an AI drafting job runs; back to
  Writer's desk when the job ends or the author clicks into the page. The status-bar switch always overrides it, and a
  manual choice sticks until "Automatic" is picked again. Before M4 there is no drafting job, so it is Writer's desk.
- **Other views** get bigger text (16 px body) and more columns instead of wider lines: cards in auto-fill columns of
  ≥ 320 px, Planner three columns, Notes desk and Roadmap two, Book three cards in a row; page width up to 2400 px.

### 17.3 No empty areas, no long lines (Part 0.3)
- Extra width goes to bigger text and to useful panels, never to margins. Each preset leaves **≤ ~8%** of the window
  empty (measured in the snapshot test as the area not covered by visible panels, cards or text blocks).
- Text lines stay **≤ ~75 characters**: the manuscript uses a bigger font (22 px), not longer lines.

### 17.4 Layout below ultrawide (built in M3 part 1)
- Below 1280 px the sidebar becomes an icon rail; below ~1040 px of content the chapter list becomes a ☰ slide-out.
- Checked by hand on the 1080×1920 portrait monitor (full and half height), at 980×640, 1920×1040 and 3440×1392, light
  and dark.

### 17.5 Keyboard
- **Ctrl+Shift+B** hides/shows the chapter list. (Part 8.1 says Ctrl+B, but Ctrl+B is Bold in the editor, so the
  binder uses Ctrl+Shift+B. This replaces Part 8.1 on this point.)
- **Ctrl+Alt+B** hides/shows the side panels; both choices are remembered.
- **Ctrl+K** command palette, which also switches the layout (Automatic / Ultrawide / Normal).

### 17.6 Panel widths
- In the normal layout the inspector (side panels) is resizable by dragging its edge (also by keyboard: focus the edge,
  ←/→ by 16 px) between 260 px and 50% of the window; the width is remembered **per view**.
- In Ultrawide mode the column shares of 17.2 are fixed (they are what keeps lines ≤ 75 characters and empty area low).

### 17.7 Text size
- Nothing below **14 px** at 100% scaling, including the status bar, badges, tooltips rendered by the app and tab labels.
  Body UI 15–16 px; editor 20 px default (22 px in Ultrawide mode); brainstorm card text 17–18 px (M5).
- One **UI size** setting (90–150%, Electron zoom factor) scales everything; Settings › Look, the palette ("Bigger
  interface" / "Smaller interface").

### 17.8 Tests (acceptance scenario 18)
- Unit: `isUltrawide` (auto rules, manual choice, fallback) — done in `test/layout.test.mjs`.
- Snapshot/E2E (Playwright for Electron) at 3440×1440 with the mode on: Write view shows four columns with the shares
  of 17.2 (± 2%); the manuscript line is ≤ 75 characters (measured from the font and the column width); resizing to
  2000 px wide gives the normal layout with the same text and selection and the job still shown; empty area ≤ 8%; no
  visible text element has a computed font size < 14 px (× UI size).

---

## Appendix — Starter prompt for the coding chat

The exact prompt to start Claude Code is in `START-PROMPT.md` (delivered alongside this file). Short version: apply the M0 patch on branch `m0-safety-net`, run `npm run check`, do the click-through from `APPLY-PATCH.md`, open the PR, ask the Part 14 questions, then do M1 and stop.
