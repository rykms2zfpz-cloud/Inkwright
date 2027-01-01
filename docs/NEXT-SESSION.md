# Next session (updated 2027-01-01)

**One "Now" only.** Replace the text below in each PR; do not add a second "Now". Finished work goes to
`docs/archive/SESSIONS-2026-12.md` (history, not instructions) and to the ADRs.

## Now
**In work (all done ones are out with 1.25.4; 1.25.0 and 1.25.1 were tagged but never built, because a test found lost words: [ADR 179](adr/179-words-stay-in-their-chapter.md)):** the steps U1 to U8 from the author's technology report ([PLAN-OPEN-NOTES.md](PLAN-OPEN-NOTES.md#to-do-from-the-technology-report-authors-report-1-january-2027), [ADR 175](adr/175-typing-stays-smooth.md)). Done: smooth typing and saving (U1, U2, U3, U9, U10), Claude's ideas one by one (U5, [ADR 177](adr/177-ideas-one-by-one.md)). Texts come back unchanged (U4, [ADR 178](adr/178-texts-come-back-unchanged.md); the new Markdown package was tried and not taken). The styles stand in layers (U7, [ADR 180](adr/180-styles-in-layers.md)). The pages and all calls to the main process are type-checked, and the strict check covers the main process (U8, [ADR 181](adr/181-types-without-a-build.md)). All files of the main process pass it. Open: Electron 46 in February (U6).

**The Mac edition is part of `main`** since 1 January 2027 ([ADR 173](adr/173-inkwright-for-mac.md)). `mac.yml` builds and tries it on GitHub's Mac for every pull request; the app is an artifact of that run and not part of a release. Open: nobody has tried it on the author's own Mac yet.

**Done, out with 1.24.0:** the flexible story setup, steps F1 to F7 in [PLAN-OPEN-NOTES.md](PLAN-OPEN-NOTES.md#the-flexible-story-setup-the-authors-list-of-31-december-2026) ([ADR 174](adr/174-flexible-story-setup.md)). The Mac edition has it too. The author said on 1 January 2027 that all 28 feels fit. Open: one more feel they have not described yet.

The night plan ([OVERNIGHT-PLAN.md](OVERNIGHT-PLAN.md)) is done; [OVERNIGHT-REPORT.md](OVERNIGHT-REPORT.md) says what is better and what is open. Its questions 1, 2, 3 and 5 are answered and done (ADR 167 to 170), and the revision and the rehearsal were tried with two real 12B models. All of it goes out with 1.21.0. Question 4 (Java and EPUBCheck) is for later.

**Done, out with 1.22.0:** [ADR 171](adr/171-dynamic-bible-modules.md), Story Bible sections that follow the genre: all steps, 17 modules. Open, for later: sharing one's own modules as files; the author's look at the questions of the 15 new modules; a real chapter checked with Claude (tried so far with local models on invented chapters).

**Done, out with 1.24.0** (1.23.0 was built but never published): [ADR 172](adr/172-story-bible-shelf.md), a private shelf for story bibles, and about 500 generic ideas in the story setup. The author stopped the making of further bibles on 30 December; what is left is in their own note outside the repo (`E:\Test Programs\Story Bibles\WHAT-IS-LEFT.md`). Go on with it only when they ask. Later: generic ideas from the bibles still to come; an entry from the shelf into a novel's Story Bible with one click.

## Prompt for the next chat
> Continue Inkwright (`E:\Test Programs\Inkwright`). Read `AGENTS.md`, `docs/HANDOFF.md` Part 0, `docs/NEXT-SESSION.md`
> and `docs/PLAN-OPEN-NOTES.md`. Do the first step in the plan that is not ticked, one PR per step, and tick it when its
> PR is merged. Ask me the open questions a phase needs before you start it. Carry on from phase to phase (author, 22 Dec);
> stop only when I say so or a question needs my answer. At the end of each phase, tell me in simple English what changed.

## Rules and standing approvals
- Rules: `AGENTS.md`, HANDOFF Part 0, and "Rules for every step" in the plan. Plain, simple English to the author.
- **Never touch the "TBD" novel or anything in `C:\Users\timlu\Documents\Novels`.** Use temp copies or the sample novel,
  and never start the dev app with the real profile. **Never print text from the author's books**: counts and titles only.
- Push each step, open a PR, and merge it yourself (`gh pr merge N --merge --match-head-commit <sha>`) only when all three
  checks (ubuntu, windows, e2e) are green (`e2e` stands for four parts that run side by side). If another PR merged meanwhile: `gh pr update-branch N`, then wait for CI again.
- HANDOFF Part 14 defaults apply: RAM detected at runtime, Royal Road + Patreon first, painterly fantasy, monetization yes
  (hide non-commercial models), public + MIT, Ollama first with KoboldCpp optional.
- New npm packages are fine with a one-line reason in the PR.
- **Ask first:** installing programs, downloading models, changing anything outside the repo, the folder format, a safety
  gate, a release. Signing in anywhere is the author's to do.
- Build and check features with the real programs on this PC. Unit tests and CI use fake servers.
- Claude may see scene notes from the reference library (no names or wording), never book text (author, 22 Dec).
- Don't raise "Start with Windows" (postponed). E2E windows are invisible so the author can
  keep working (22 Dec); `INKWRIGHT_E2E_SHOW=1` shows them on the portrait monitor. Run the suite in parts at the same time:
  `npx vite build`, then `npx playwright test --shard=1/5 --output=<own temp folder>` and so on (five parts: about 3 minutes).

## This PC
- RTX 3080 Ti, 12 GB. Monitors: main 3440×1440 at x 0; portrait 1080×1920 at x −1080, y −480.
- Ollama 0.40 (mistral-nemo:12b, qwen3:14b, cydonia 24B). Helper and planner: `qwen3:14b`; Rocinante cannot do scene notes.
- KoboldCpp 1.126.2 in `E:\KoboldCpp`, writer `models\Rocinante-X-12B-v1-Q5_K_M.gguf`.
- ComfyUI 0.44.0 in `E:/StableDiffusion/ComfyUI`, more models in `E:/StableDiffusion/sd-webui-forge-neo/models`
  (`extra_model_paths.yaml`). FLUX.2 klein 4B uses the `qwen3_4b_fp8_scaled` text encoder.
- Claude Code is the copy inside the Claude desktop app; it is signed in (checked on 1 January 2027).
- Voice Lab tools in `E:\Inkwright-VoiceLab` (Python venv, llama.cpp, Rocinante base weights).
- Unreal Engine 5.9 + MetaHuman in `E:\Epic Games\UE_5.9`, project `E:\Inkwright-Studio\InkwrightStudio` (outside the
  repo; its assets and renders stay there), scripts mirrored in `studio/`. Blender 5.3.1, ffmpeg 9.1 (winget).
- Builders plan folder with the generators: `E:\Test Programs\Inkwright Builders`.

## Traps
**Shell and files**
- Bash heredocs can mangle backslashes: use the Edit/Write tools or a node script. Some files are CRLF.
- PowerShell 5.1 `Set-Content`/`Add-Content -Encoding utf8` write a byte-order mark: never on repo files. Pass PR bodies
  with `--body-file`, and write commit messages in Bash (`git commit -F`).
- **AppData:** Claude runs as a Store app and sees a private copy of `%APPDATA%` and the registry. To look at the real
  Inkwright profile or install, start the command with `Invoke-CimMethod Win32_Process -MethodName Create` and write its
  output to a file under `E:\Test Programs`.
- After `npm run dev`, Vite keeps running. Stop only the `node.exe`/`electron.exe` processes whose command line contains
  `Test Programs` and `Inkwright`.

**Tests**
- Run the whole `npm run e2e` before pushing a change to tours: the walk-through counts steps.
- Live checks: a temporary `test/e2e/zz-live.e2e.mjs` (temp profile, sample novel) or a node script in the scratchpad.
  Delete it before committing. Restart tests must kill the whole process tree (`taskkill /T /F`).
- `pb.beats` keeps beats at 400–700 words; a fake writer must write over 60 % of that or it is asked to carry on.
- Wait for CI with `gh pr checks N --watch --interval 30` in the background.

**App code**
- React compiler lint: don't read or write refs during render or change memoized values (see `Graph.jsx`).
- `resources/templates/*.json` and `resources/story-setup/*.json` are the source of truth; their generators were throwaway.
- ComfyUI 0.44 froze with an upscaler and Z-Image in one workflow: upscale in a separate job after `/free` (ADR 019).
- Ollama 0.40.22 refuses LoRA adapters: use KoboldCpp `--lora`, or merge and quantise (ADR 060).

**Releases**
- Pushing a `v*` tag builds a **draft** release. Once `resources/update-key.pub` exists: download `latest.yml`,
  `node scripts/update-key.mjs sign <key> latest.yml`, upload `latest.yml.minisig`, then publish.

**Unreal Studio** (details in ADR 050, 056, 061)
- Headless: `UnrealEditor.exe <uproject> -ExecCmds="py <script>"`, ending with `unreal.SystemLibrary.quit_editor()`.
  `-ExecutePythonScript` closes the editor too early. Portrait window: `-WinX=-1080 -WinY=-480 -ResX=1080 -ResY=1800 -Windowed`.
- Quitting Unreal by script while the Choices panel or MetaHuman Creator is open ends with an access violation (exit 3), with
  or without Inkwright's newer code. Results written before the quit are fine.
- Never delete Unreal assets from a script (Unreal asks and the script hangs): new versions get new folders.
- Registry models must be in centimetres (unit scale 0.01), or a retargeted idle shrinks them 100×.
- Set `preview_material_type = EDITABLE`, or MetaHuman shows grey clay. Skin textures take 1–3 minutes to appear. Test
  lighting must be dim (sun 0.25, sky 0.08); exposure overrides do nothing.
- Raise `MASTER`'s version in `skin_layers.py` when the shader changes. It skips grey and white pixels near the painted
  underwear, which must stay on. Skeletal materials need `used_with_skeletal_mesh`.
- Animations pause in a headless run: check bone positions, not pictures. Hiding leg bones fails there too, so
  `body_cut.py` uses a see-through mask.
- Fur and feathers need Blender 4.2+ on the PC (`INKWRIGHT_BLENDER`): Unreal cannot move one groom between bodies.
- Studio and the writer fit in VRAM together, but the writer runs at half speed: keep the `studio` GPU phase.

## Small open points that are not in the plan
- The author's own templates (ADR 058) have no tour step; ask first.
- Studio: the WebSocket (port 30020) is not used; ears, extra arms, flames and the aura do not move or only a little; the
  aura also lights the eyes and mouth a little; a USD import could replace Blender for fur.

## The author's to-do list
The main list is at the end of the plan ("Only the author can do these"). Also:
- Update key: `node scripts/update-key.mjs new <file outside the repo>` with `INKWRIGHT_KEY_PASS` set; keep the key file
  and passphrase safe, commit only `resources/update-key.pub`.
- Try draft, brainstorm, reconcile and the bake-off with real Claude + Ollama.
- Decide on Z-Image Turbo for ComfyUI's built-in nodes (12.2 GB; the GGUF one already works).
- Decide whether GitHub should merge green PRs by itself (auto-merge).
