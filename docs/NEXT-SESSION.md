# Next session (updated 2026-12-22)

**One "Now" only.** Replace the text below in each PR; do not add a second "Now". Finished work goes to
`docs/archive/SESSIONS-2026-12.md` (history, not instructions) and to the ADRs.

## Now
- **1.8.0 is released** (23 Dec, unsigned, built by the release workflow). M0–M12, M13 items 4–5, the Story Setup
  Wizard, cast psychology, Voice Lab, the reference library (ADR 063) and M15 up to step 15a (ADR 061) are done.
- **All open work is in [`PLAN-OPEN-NOTES.md`](PLAN-OPEN-NOTES.md)**, in order, with the author's answers of 22 Dec.
  **Phase 0** (clean up the notes) is done. **1.1** (keep the last words typed, ADR 064), **1.2** (age check on accepted agent text) and
  **1.3** (wait at Claude's usage limit, ADR 065) are done, and **1.4** (Electron 45.8.2, updater's `semver` patched, `renovate.json`).
  Renovate starts once the author installs its GitHub app. **1.5** (calls only from our own page, ADR 066; `app://`,
  strict page rules and Electron Fuses, ADR 067) is done. **1.6**: novels from five old versions
  are tested automatically; the installer test in Windows Sandbox waits for the author.
  **Phase 2**: 2.1 (blind comparison, ADR 068) is done. Next: **2.2** (the author reads about 20 pairs per question; ask for GPU time). 2.3 (filler words in the passage search) is done.
  **Phase 3**: 3.1 (outline reads the story memory), 3.2 (stat checks read stat blocks) and 3.3 (fade to black, ADR 069) are done.
  3.4: genre groups, the ending tone, "Edit story setup" (ADR 070, D4) and the LitRPG E2E (D8) are done; chosen genre modules (D5) were compared and not done. 3.5 is done (ADR 071). **Phase 3 is
  finished**.
  **Phase 4**: 4.1 (a character from a description, ADR 072) and 4.2 (import the cast, ADR 073) are done. 4.3: the power system
  editor with picture and rule check (ADR 074, new `powers/` folder approved 22 Dec) is done. 4.4: skills, tree,
  timeline, suggestions and the "used too early" check are done (ADR 075). 4.6: tour and help
  are done. 4.5: Export to Story Bible with a review per line (ADR 076; D9 answered: numbered headings), and the "To fill"
  lines with checklist and brainstorm (ADR 077) are done. **Phase 4 is finished.**
  **Phase 6** (approved 22 Dec; D10: by hand; D12: one star system, shortened distances with a switch): 6.1 in five parts. Done: 1, the world
  tree with laws (ADR 078, Universe page), 2, the planet generator with its map (ADR 079), 3, globe, star system
  and galaxy (ADR 080), 4, region maps and the Azgaar import (ADR 081; still to try with a real export of the author's), and 5, peoples,
  towns and states (ADR 082). Step 6.1 is finished. 6.2 (M17): relationship graph with factions is
  done (ADR 083), and so is the main character's path (ADR 084), and ideas and
  canon places (ADR 085). Step 6.2 is finished. 6.3 items 29 and 30, the offline map
  and maps for the book, are done too (ADR 086, 087); items 27 and 28 wait for Phase 5. Next: release 1.10.0.
  Phase 7 has begun: pictures in the chapters and the studio cover in the EPUB are done (ADR 088), and name cards and typewriter scrolling (ADR 089), recent novels in the taskbar menu (ADR 090), the art brief (ADR 091), and dropping files onto the window (ADR 092). Releases need no separate yes any more (author, 23 Dec).
- **Unreal Studio (Phase 5) has begun** (23 Dec; it was to come last, author, 22 Dec). 5.1 is done: a registered model's own
  textures (ADR 093). 5.2 too: whole bodies and creatures are shown (ADR 094). 5.3 too: `.glb` import works (addendum in ADR 061). 5.4 too:
  body sliders are saved into the sheet (ADR 095). 5.5 too: body parts can be clicked (ADR 096). Inkwright now keeps
  the project's Python files up to date itself (ADR 097). 1.12.0 has all of that. **5.6**: the
  human ears are gone under animal ears (ADR 098), goat legs and the waist ring fit the measured body (ADR 099); Studio makes its part models itself with Blender (ADR 100), whole animal heads (ADR 101) moving flames, aura and extra arms (ADR 102), and MetaHuman's own hair and beards from the sheet's words (ADR 103; a style takes minutes the first time, so wait or run twice before judging a photo); face shapes from the words (ADR 104: `face_shape.py` pushes MetaHuman's 79 face points; a hand-shaped face is kept); fantasy skin colours by MetaHuman's own multiplier (ADR 105, `skin_tint.py`; body textures blur for a while when many characters load, so photograph clothing with few); step 5.7 has begun: mana channels, organs and bones show inside the body (ADR 106 and 107: `inside.cjs`, `inner_layers.py`, `make_inner.py`; anything drawn over the body must use `body_cut.keep`, or cut-away legs come back); breathing, walking and moods play through MetaHuman's retargeter (ADR 108, `moods.py`; adults only; find temporary actors by tag, never with `get_all_level_actors`; a test editor only moves with `-ini:EditorSettings:[/Script/UnrealEd.EditorPerformanceSettings]:bThrottleCPUWhenNotForeground=False`); the cast stands side by side (ADR 109, `lineup.py`); `castStudio.e2e.mjs` clicks the Studio bar against a stand-in server, so extend it with every new Studio button; item 17: a figure beside the sheet without Unreal (ADR 110, `src/figure/`); next: item 18, book illustrations. Import scripts can be tested without MetaHuman in a small throwaway project:
  `UnrealEditor-Cmd.exe <uproject> -run=pythonscript -script=<file> -unattended -AllowCommandletRendering` (about 2 minutes;
  with `-nullrhi` materials can't be built).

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
  `npx vite build`, then `npx playwright test --shard=1/3 --output=<own temp folder>` and so on.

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
