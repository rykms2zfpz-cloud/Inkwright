# Next session: later polish after M11 (updated 2026-12-06; M11 done except signing, which is the author's)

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
| M0–M9 | merged into `main` (PRs #1–#21). M9 = KDP cover sizes, license block, Cover studio, eBook JPEG + paperback PDF export |
| M10 part 1 | merged (PR #22): overnight runs (ADR 020): beat checkpoints, auto-resume after restart, GPU temperature guard; checked live with mistral-nemo |
| M10 part 2 | merged (PR #23): publishing v2 (ADR 021): Patreon tiers + buffer health, Stub Planner (KDP Select / Kindle+), stats CSV, platform rules file, golden-file paste tests |
| M10 part 3 | merged (PR #24): clips (ADR 022): Wan 2.2 i2v from own pictures, clip queue, overnight clips; live 5 s clip in 113 s |
| M11 part 1 | merged (PR #25): accessibility (ADR 023): axe-core audit of every view in light/sepia/dark (E2E), contrast colours, resizer value, editor name, no buttons inside buttons; version 0.11.0 |
| M11 part 2 | merged (PR #26): perf budgets (ADR 024): generated 1M-word novel, `npm run perf`, nightly CI; start 0.40 s, switch 12 ms, typing p95 6.9 ms, memory 356 MB |
| M11 part 3 | merged (PR #27): crash reports (ADR 025): redacted, kept on this PC, Settings › Crash reports (look, copy, delete), notice on next start; nothing is sent |
| After M11 | merged: PR #28 (left-over ComfyUI cleanup, a Linux/macOS safety net), PR #29 (nightly perf window size; GitHub numbers in ADR 024), PR #31 (nightly typing budget 24 ms on GitHub's slower runner only: it measured 15.7 and 16.3 ms on the same code) |
| Later polish 1 | series branding presets (ADR 026): Book › Cover studio › Series look; preset on the PC + copy in `.margin/inkwright/covers/series.json`, accent per book, drift check, read-only series overview; version 0.12.0 (PR #32) |
| Later polish 2 | image bake-off (ADR 027): Images › Image bake-off; blind pairs of pictures from 2–4 installed models of one style, image Elo + seconds per picture in the profile, the winner goes first for the style (`settings.imageModels`). Checked live: Z-Image Turbo GGUF vs Juggernaut XL, 4 pictures in ~70 s (PR #33) |
| Later polish 3 | A+ content (ADR 028): Book › A+ content; banner 1940 × 600, single and three images 600 × 600 cut from Inkwright pictures, JPEG < 2 MB marked 300 DPI in `Upload/A+ Content`, cover-reuse warning, text check against KDP's A+ guidelines; nothing uploaded |
| Tests | about 390 unit tests, 44 E2E (+ `npm run perf`), `npm run check` green |
| This PC | Ollama (mistral-nemo:12b, qwen3:14b, cydonia 24B); ComfyUI 0.44.0 at `E:/StableDiffusion/ComfyUI` (venv, started by Inkwright hidden on 127.0.0.1:8188, log in `<profile>/logs/comfyui.log`), models shared from `E:/StableDiffusion/sd-webui-forge-neo/models` through `extra_model_paths.yaml` (Z-Image Turbo GGUF, Juggernaut XL, Nova Anime XL, Wan 2.2 i2v, 4x-UltraSharp and 4x-AnimeSharp upscalers), AnimateDiff, ComfyUI-GGUF and VideoHelperSuite custom nodes |

Live checks: write a temporary `test/e2e/zz-live.e2e.mjs` that launches with a temp copy of `resources/sample-novel` and real settings, drive the UI, copy the outputs to the scratchpad, and delete the spec before committing. To look at a PDF, open it in an Electron window with `webPreferences: { plugins: true }` and `capturePage`.
E2E restart tests: kill the whole process tree (`taskkill /T /F`); a plain kill leaves helpers that hold the single-instance lock.
Known ComfyUI quirk (ADR 019): loading an upscaler in the same workflow as Z-Image froze ComfyUI 0.44 in 2 of 4 runs; upscale in a separate job after `/free`.

## Next steps
1. **Start with Windows:** the author said "not now" (2026-12-06); don't build or ask again unless they bring it up. Left-over ComfyUI: done (electron/comfy/orphan.cjs); on Windows it can't really happen (the job
   object stops ComfyUI with Inkwright, checked with a hard Electron crash), the cleanup covers Linux/macOS.
2. **M11 is done** apart from signing (SignPath, the author's). Perf budgets: `npm run perf` (ADR 024); memory has the
   least room. Crash reports could later be sent to an EU service (ADR 025) once the author picks one.
   The HANDOFF milestones end with M11: next are the "later polish" items below and the author's to-do list. Accessibility: run `A11Y_DUMP=<file> npx playwright test
   test/e2e/a11y.e2e.mjs` to list colour pairs; moderate/minor axe findings are not enforced yet.
3. Later polish, in the author's order: ~~series branding presets~~ (ADR 026), ~~image bake-off~~ (ADR 027), ~~A+ content~~
   (ADR 028): all done. **Still open:** scenes that use a character's reference picture (see the model note below;
   waits for the author's OK before any download). Ideas for later: a font-pair choice in the series preset, the A+
   comparison chart from the series covers (KDP gives only its minimum size), the author's own pictures in A+.
4. **Reference-picture scenes: model proposal (2026-12-06), waiting for the author's OK; nothing downloaded.**
   Recommended: **FLUX.2 [klein] 4B** (distilled), Apache-2.0 ("open weights available for commercial use"), "multi-reference
   editing" in one model, ComfyUI core nodes (VAE Encode → ReferenceLatent), no custom nodes. Files from
   huggingface.co/Comfy-Org/Flux-2-Klein-4B: `split_files/diffusion_models/flux-2-klein-4b.safetensors` 7.75 GB,
   `split_files/vae/flux2-vae.safetensors` 336 MB, text encoder `qwen_3_4b.safetensors` 8.04 GB or
   `qwen_3_4b_fp4_flux2.safetensors` 3.85 GB (first try the `qwen3_4b_fp8_scaled.safetensors` Z-Image already uses:
   same Qwen3-4B, may work and saves the download). So about 8.1 GB, at most 16.1 GB. Rejected: FLUX.1 Kontext dev
   (non-commercial), Qwen-Image-Edit-2511 (Q4 GGUF ~13 GB, tight on 12 GB, slow), Z-Image-Edit (not released yet),
   SDXL IP-Adapter / InstantID (custom nodes, insightface install). Not on this PC yet: no edit, IP-Adapter or
   clip_vision model.
Every milestone needs tour steps, help pages and What's new (HANDOFF Part 16.4).

## The author's to-do list (account and real-world items)
- Check the Royal Road / Scribble Hub AI rules by hand (their pages returned 403 to the tools), then update `resources/platform-rules.json` and its `checked` date.
- Before keeping any sample chapters up during KDP Select: check the KDP Select terms (KDP's help names no allowance).
- Try draft, brainstorm, reconcile and the bake-off with real Claude + Ollama; run `npm run prose-eval -- --ollama
  <model> --save` once models are installed, and keep good outputs as reference samples.
- Check the licenses of the community fine-tunes in `resources/models.json` before publishing with them.
- The "Check for a newer list" catalog URL only works once the GitHub repo is public.
- Decide whether to download Z-Image Turbo for ComfyUI's built-in nodes (12.2 GB; the GGUF one you have already works).
- Check the license of Nova Anime XL (and other anime checkpoints) before publishing art made with them; the app shows "check before publishing" until then.
- Before uploading a cover: compare the paperback size with KDP's own cover calculator (the app says so too).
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
- Decide whether crash reports should ever be sent automatically (needs an EU-hosted service account: Sentry EU or
  GlitchTip). Until then they stay on the PC and you copy them by hand.
- Try Inkwright once with NVDA or Narrator (Windows' screen reader, Ctrl+Win+Enter) and say what is hard to reach.
