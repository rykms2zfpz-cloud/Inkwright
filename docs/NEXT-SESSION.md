# Next session (updated 2026-12-24)

**One "Now" only.** Replace the text below in each PR; do not add a second "Now". Finished work goes to
`docs/archive/SESSIONS-2026-12.md` (history, not instructions) and to the ADRs.

## Now
- **1.19.0 is out** (24 Dec): search by meaning (ADR 146) and the Kokoro voice (ADR 147). 1.18.0, the same day: S1 to S15 of the second comparison, the speed round, less drift. 1.17.0: the universe in Studio (ADR 062) and 3D models from words (ADR 124). 1.16.0 came out the same night: the new story setup, scenes in the outline, pictures and
  3D files from Studio, posters. `package.json` is at 1.20.0 (not released yet). ADRs are used up to 149.
- **What the AI is told (24 Dec, ADRs 128–130):** only accepted facts go into the plan, every local prompt is counted and fits, and long plans are looked up by notes (`core/recall.cjs`). A new prompt that carries the plan, the Story Bible or the chapter log uses `recall.fit` or `outline.fitPrompt`, never `slice`.
- **Speed round (24 Dec):** pages open without a 300 ms placeholder (ADR 125), pictures load when they are looked at (ADR 126), long novels don't read everything again (ADR 127).
  Known and left: the story graph reads all chapters (150 ms) and still needs 0.6 s to open; Voice Lab inside Style & voice shows its placeholder for 300 ms; memory is close to its budget (387 of 400 MB).
- **New list (24 Dec):** "To do from the second comparison" in the plan, S1 to S15, sorted against the code. S1 to S15 are done. Search by meaning and the better voice are done too. The author heard two samples of Kokoro with invented names and found them good (24 Dec).
- **T1 to T15 (24 Dec):** suggestions of the same report that S1 to S15 had left out without saying so. The author asked about them. T1 (how names are spoken), T2 (single changes) and T14 (the window's permissions) are done; go on with T3, one PR each, before the Phase 7 wish list.
- **The plan is worked through.** Everything in Phases 1 to 6 that does not need the author is ticked. Also ask the author what they think of the story setup, the story cards and Studio, and fix what they dislike.
  After that: the rest of the Phase 7 wish list (reference sheets and LoRA, inpainting, tagging moments, banners, hardcover covers, API key), one PR each.
- **Story setup:** pages are in `resources/story-setup/steps.json`, ideas in `resources/story-cards/` and `resources/story-library/`, the chooser is `src/suggest.js`. New ideas are one line of text each; a test names every bad line.
- **Not checked with the author's own files:** six characters and all new Studio features in their own Studio project (only a trial project), steering through the universe with a real mouse, a real e-reader and printer.
- **Studio scripts** can run without the editor window: `UnrealEditor-Cmd.exe <uproject> -run=pythonscript -script=<file> -unattended -AllowCommandletRendering`
  (about 2 minutes; with `-nullrhi` materials can't be built).
- **3D models:** `resources/comfy-workflows/model-trellis2.json` builds with ComfyUI's own TRELLIS.2 nodes; `light` in it names the inputs for "Less detail".
- **Waits for the author:** 2.2 (about 20 blind pairs per question), 2.5 (live checks with Claude), the installer in Windows Sandbox (1.6),
  the Renovate app, a real Azgaar export, "Create Full Rig" in MetaHuman Creator, and `[ASK]` in 5.7 (its own repo for `studio/`).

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
  checks (ubuntu, windows, e2e) are green. If another PR merged meanwhile: `gh pr update-branch N`, then wait for CI again.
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
- Claude Code is the copy inside the Claude desktop app; on its own it is not signed in.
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
