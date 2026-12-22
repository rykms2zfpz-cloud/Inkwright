# Archive: session notes up to 22 December 2026

This is the old `docs/NEXT-SESSION.md`, moved here unchanged on 2026-12-22. It is history: **do not follow its "Now",
"Next" or "Prompt for the next chat" sections.** The current state is in `docs/NEXT-SESSION.md`, the open work in
`docs/PLAN-OPEN-NOTES.md`.

---

# Next session: M15 step 15 (every race part in Studio) and 15a (asset registry, own skeletons, retargeted idles, ADR 061) done. 1.7.0 released 22 Dec. (updated 2026-12-22)

## Now (2026-12-22): a break from Studio, usability first (author)
- **Reference library, parts 1 and 2 done** (ADR 063): `electron/library/`, view *Reference books* (`src/views/References.jsx`).
  The author's EPUBs give up to 100 passages each; the local writer sees one or two per scene within a hard token limit.
  Measured: no reliable gain in the prose yet (numbers in the ADR).
- **Part 3, scene notes, done**: `notes.cjs`, for the brainstorm and the scene plan. Author's yes (22 Dec): Claude may see notes, no names or wording;
  book text itself never goes to Claude. Needs an instruction model as helper (qwen3:14b works, Rocinante does not).
- **Part 4, ratings from the web, done**: `ratings.cjs`, `claude.search` (web search is its only tool), job `refs-ratings` in the background lane.
- **Measured** (ADR 063): scene notes gave no proven gain for ideas (56 % of blind picks, p 0.29) or chapter plans (3 to 3). Matching by question instead of premise is fixed.
- **Scene labels tried, not built** (ADR 063): no better passages than word search (blind grade 1.02 against 1.00 of 3).
- Open: the author's own blind verdict on ideas with and without notes.
- **Menu grouped** (`NAV_GROUPS` in `src/App.jsx`): Planning, Writing, Publishing; Library and Reference books stay on top. Help, Settings and the theme stay in place when the views scroll.
- **Scene browser done** (22 Dec, ADR 063): *Find scenes* in Reference books (`electron/library/browse.cjs`, `src/components/SceneBrowser.jsx`).
- **"Why this example?" done** (22 Dec, ADR 063): the draft review lists the passages the writer saw per scene (`service.seen`, `src/components/WriterExamples.jsx`).
- **A real chapter through *Draft* with the library on: done** (22 Dec, ADR 063). Works; three picking faults fixed (site notices, cast names, one book for every scene).
  Open: filler words still count like telling ones; no local judge could tell whether weighting them helps. **When testing on the author's books, never print book text into a Claude session**: counts and titles only.
  The usability list from 22 Dec (menu, scene browser, this) is finished. Ask the author what comes next; Studio is still on its break.
- **Released 1.7.0** (22 Dec, tag `v1.7.0`, built by the release workflow, unsigned; no update key exists yet, ADR 034). All 78 app tests passed against the program built on the author's PC, and the published files match their checksums. Not tested by us: the installer over an installed 1.6.0.
- **Released 1.6.0** (22 Dec, tag `v1.6.0`, built by the release workflow, unsigned; no update key exists yet, ADR 034). The draft's app was compared with the tag and passed 20 app tests before publishing. Not tested by us: the installer over an installed 1.5.0.

## Now (2026-12-17, evening): the Unreal Studio spike is done
- **Unreal Engine 5.9 + MetaHuman** are installed at `E:\Epic Games\UE_5.9` (author, 15 Dec). The Studio project is
  `E:\Inkwright-Studio\InkwrightStudio` (outside the repo; MetaHuman assets and renders stay there, never in the repo).
  Its scripts and config are mirrored in the repo under `studio/` (branch `spike/unreal-studio`, not for merge as is).
- **All seven spike days pass; the results, numbers and the changes for M15 are in ADR 050.** Highlights: real
  MetaHuman constraint names and scales, the bridge path in `Saved/inkwright-bridge.json`, a Remote Control
  allow-list for the five bridge functions, glb/fbx exports with skeleton (858 face shape keys once rigged), a 6 s
  MP4 turntable, horns that follow the head bone, and VRAM: Studio + writer fit (11.7/12.3 GB) but the writer runs at
  half speed, so keep the `studio` GPU phase.
- **The author is signed in to Epic in MetaHuman Creator** (cloud auto-rig and texture download work). The sign-in
  starts from *Create Full Rig*. The test elf `spike_elf_plus` is rigged and built (`/Game/Inkwright/Built/rigged_aelith`).
- Installed on 2026-12-17 with the author's blanket OK ("download everything needed, prompt me for logins"):
  **Blender 5.3.1** (winget) and **ffmpeg 9.1** (winget `Gyan.FFmpeg`, found under
  `%LOCALAPPDATA%\Microsoft\WinGet\Packages\Gyan.FFmpeg*`).
- How to run Studio headless from scripts: `UnrealEditor.exe <uproject> -ExecCmds="py <script>"` (the script quits
  with `unreal.SystemLibrary.quit_editor()`; `-ExecutePythonScript` closes the editor as soon as the script returns,
  so tick callbacks never run). Put the window on the portrait monitor: `-WinX=-1080 -WinY=-480 -ResX=1080 -ResY=1800 -Windowed`.
- **Released 1.5.0** (17 Dec): wizard, psychology, Voice Lab and the 1.4.2 notes.
- **M15 PR 13 done** (`electron/studio/bridge.cjs`, `src/components/CastStudio.jsx`): finds UE 5.x and the Studio
  project (Settings `studioProject`, picked in the Cast view; `studioEngine` optional), opens Studio after the GPU
  queue's `studio` phase frees the card, closes only the Studio Inkwright started, and *Show in Studio* sends the
  saved sheet (`apply_sheet`). Checked live: bridge ready 24 s after launch, the elf's 12 values applied in 9 s.
  Not in PR 13 (later): moving `studio/` to its own repo, the WebSocket (30020) and Studio → Inkwright edits
  (`poll_changes` is there, nothing calls it yet; 14b), passing the novel's sheet folder to Studio.
- **M15 PR 14 done** (`electron/studio/metahuman.cjs`): `races.json` presets use the real MetaHuman constraint names
  (schema checks them: `METAHUMAN_BODY`); Inkwright works out the body (preset scaled to the sheet, muscle/fat/sex
  converted), skin and iris palette positions (`resources/studio/metahuman-colours.json`, made by
  `studio/tools/colour_map.cjs` from palettes exported with `export_palettes.py`) and sends them; Studio sets them and
  keeps the base layer on (`show_top_underwear`). The Look tab has skin/eyes/hair fields. Checked live: values set
  and read back; **checked by render (20 Dec)**: skin u = light → dark and v = warm → neutral as mapped, iris
  colours right, the violet tint works. Studio must set `preview_material_type = EDITABLE` (else MetaHuman shows
  grey clay), and skin textures take 1–3 minutes to appear after a change. Render lighting in test scripts must be
  dim (sun 0.25, sky 0.08): exposure overrides have no effect. Hair and face shapes: later.
- **M15 14b done** (20 Dec, ADR 056 "Built"): Show in Studio links the character to Studio's Choices panel; changes
  there are saved by Inkwright with the Cast rules, stats go back, the body reshapes. Live-checked with the chimera
  example (same sheet and numbers as the Cast e2e test). Still open: clicking body parts on the 3D model, and the
  Creator's own sliders flowing back (`poll_changes`).
- **M15 step 15, first part done** (20 Dec): Studio attaches the 13 easy static parts (ram, bull, demon, dragon and
  oni horns, antlers, unicorn horn, halo, mushroom cap, tusks, claws, fins, visible core). Models are made from code
  by `studio/tools/make_parts.py` (Blender) into `<Studio project>/Parts`; `parts_stage.py` scales them to the head
  and attaches them to head, jaw, chest, finger or forearm bones. Inkwright works out the parts
  (`metahuman.cjs` `partsOf`: race parts by chimera region, overlays, the sheet's own) and names those Studio cannot
  build yet. Checked by render (`E:/Inkwright-Studio/InkwrightStudio/Spike/p15*.png`) and through the real bridge.
- **15b ears done** (20 Dec): all 12 ear parts. Elf, goblin and fin ears sit on the ear bones (made for the left,
  mirrored for the right); cat, wolf, fox, rabbit, round, dog (floppy), deer and bat ears sit on top of the head.
  They are painted in the character's colours: Inkwright sends `tones` (skin word colour; fur = hair word colour,
  `FUR` in `metahuman.cjs`), and `metahuman-colours.json` now keeps every word's own colour (`rgb`). Checked by
  render (`Spike/p15c_*.png`, `p15d_g0.png`). Known limits: the human ears stay under animal ears (hiding them needs
  MetaHuman face sculpting); the ears do not move yet (no bones).
- **15c tails and wings done** (20 Dec): all 16 tails (fox-tails-multiple: three) and 5 wings (bat, dragon,
  feathered, angelic, insect) are skeletal meshes with bone chains (`rig()` in `make_parts.py`), attached to the
  pelvis and upper back and scaled to the body; skeletal materials are marked `used_with_skeletal_mesh`. They stand
  in their rest pose: no animation yet. Checked by render (`Spike/p15e_*.png`). arm-wings (harpies) is a custom body.
- **15d skin layers done** (21 Dec): partial and full scales, bark, stone, crystal, rune and graft seams, glowing
  markings, gills, water and slime bodies, metal joints, slit pupils and glowing eyes are drawn by one shader
  (`studio/Content/Python/skin_layers.py`) as Unreal's overlay material on the Body and Face meshes, from the rest-pose
  position, so MetaHuman's skin stays untouched. Colours come from Inkwright's `tones` (skin, mark, eyes). The base
  clothing is painted into MetaHuman's skin, so the shader leaves it clear: near the top and briefs (from the spine
  and pelvis bones) it skips any grey or white pixel underneath (HANDOFF-BUILDERS Part 0). Bump `MASTER`'s version
  when the shader changes. Checked by render (`Spike/p15f_*.png`).
- **15e idle animation done** (21 Dec): `make_parts.py` bakes a 4-second loop into every tail, wing and ear (ears
  now have three bones each): tails sway with a wave running down them, wings rise and settle, ears flick now and
  then. Chains that start where another ends (wing fingers at the wrist) hang from it, so the membrane moves with
  the arm. Studio imports the loop with the model (and imports it on its own if Unreal's importer skips it) and
  plays it in the editor. Like any animation in the Unreal editor, it plays while the viewport is realtime (the
  default with the window in use); a headless test run pauses it after a while, so checks read bone positions,
  not pictures.
- **15f custom bodies done** (21 Dec): horse body (centaur), snake body (lamia), spider body (arachne) and fish tail
  (merfolk) take the place of the legs; hooves, talons and root feet the place of the feet. MetaHuman's own legs are
  left out by `studio/Content/Python/body_cut.py`: a copy of the skin material chain (`/Game/Inkwright/Parts/BodyCut`)
  whose see-through mask drops everything below a height on the body at rest (hiding bones needs the editor to keep
  refreshing the body, which it pauses in the background). The character is lifted so its hips sit on the lower
  body; a lower body brings its own tail and feet, so separate tails and hooves are skipped (`covered` in the
  report). Fish and snake tails wear full scales in the skin colour and sway at the tip. Checked by render
  (`Spike/p15h_*.png`).
- **15g arm-wings and goat legs done** (21 Dec): a harpy's arms carry rows of feathers in three pieces (upper arm,
  forearm, hand), each following its bone and stretched to the arm's length. A satyr's legs are cut just above the
  knee and continue as furred goat legs that bend back to a cloven hoof, stretched so the hoof meets the floor
  (separate hooves are then `covered`). Checked by render (`Spike/p15h_*.png`).
- **15h fur and feathers done** (21 Dec): `full-fur` (minotaur) and `feathers` (harpy, avian-folk, siren) are
  Unreal grooms (hair strands) grown on each character's own body: Studio saves the body, Blender grows the strands
  on it (`studio/Content/Python/make_grooms.py`), Unreal imports them and binds them to the body
  (`groom_parts.py`), in MetaHuman's hair material, tinted by the fur colour, and only above any body cut. **Studio
  now needs Blender 4.2+ on the author's PC for these two parts** (`INKWRIGHT_BLENDER` or Program Files). Why not
  one groom moved onto every body: Unreal's transfer matches bodies by texture coordinates in 0..1 and MetaHuman
  bodies use 1..2. A USD file (Unreal's USD importer reads hair) could drop Blender later. The project now turns on
  the HairStrands and AlembicHairImporter plugins. Fur stops at the neck (the head is a separate mesh) and covers
  the painted underwear. Checked by render.
- **15i face parts done** (21 Dec): muzzle (kobold, lizardfolk, minotaur), beak, whiskers, mandibles, antennae
  (with bones; the tips sway), compound eyes, extra eyes (small spider eyes on the forehead) and fangs, each a
  model on a face bone (`make_parts.py` FACE), scaled to the head. Part materials are now remade when their entry
  in `MATERIALS` changes (a tag on the asset); before, an old material was kept by name. The muzzle is a snout put
  over the face, not an animal head: that would need a custom head mesh. Checked by render with head close-ups.
- **15j leaf hair and extra arms done** (21 Dec): `leaf-hair` (dryad, treefolk) is a cap of about 600 leaves laid
  over the scalp with a few blossoms (second material); `extra-arms` (insectkin) is a second, thinner pair of chitin
  arms from the lower ribs (spine_03), bent forward. Both are still models: the arms do not move yet.
- **15k effects done** (21 Dec): `flame-hair` (ember-kin) is a glowing model of fire tongues on the scalp;
  `elemental-aura` is an overlay material on every mesh of the character (`glow.py`): unlit, additive, pushed
  0.8 cm out, brightest at the edges, in the element's colour (`tonesOf().aura`: ember orange, tide blue, stone
  amber, wind white; other races their marking colour). Not Niagara: particle systems can't be built from Python,
  so nothing moves yet. The aura also lights the inner face meshes a little (eyes, mouth).
- **Every race part now reaches Studio.** The waist ring is sized for an average body (wide hips show a little at
  the sides); the goat legs read a little like boots. Q10 is still open for M14b.
- **15a race and part assets done** (21 Dec, ADR 061): `electron/studio/assets.cjs` (strict) keeps a registry in
  `<userData>/studio/assets/` (licence required, SHA-256 per file, FBX/GLB checked by their first bytes, `shareable`
  only for Inkwright's own models or open licences, never Character Creator). IPC `studio.assets`, `studio.addAsset`,
  `studio.removeAsset`. Show in Studio sends the models for the character's parts and race
  (`applyPayload(sheet, lib, forStudio)`), and `studio/Content/Python/import_assets.py` imports them into
  `/Game/Inkwright/Assets/<id>/v<hash>/` on one of three routes: `metahuman-body` (leader pose on the body),
  `own` (own skeleton; idle from the file or retargeted from a reference rig via IK Rigs + IK Retargeter, chains
  matched by bone names `<chain>_NN`), `none` (static). A registered model wins over make_parts.py's.
  `make_parts.py -- <out> horse-body-rigged quadruped-ref elf-ears-shared` makes the three proof assets (the elf
  ears need `Parts/mh_body_ref.fbx/.json`, written by Studio, and `INKWRIGHT_MH_REF`). Checked live: centaur horse
  body with retargeted idle, elf ears following the head, idle `.glb` opens in Blender (`Spike/a15a_*`).
  **Traps found:** registry models must be built in centimetres (unit scale 0.01) or a retargeted idle shrinks them
  100×; never delete Unreal assets from a script (Unreal asks, the script hangs) — new versions get new folders.
- **The form to add models done** (22 Dec): Cast › *3D models…* (`src/components/CastModels.jsx`, `src/studioModels.js`);
  works without Unreal. Show in Studio now also says when one of these models failed to import. Found on the way:
  `import_assets.py` never applies a registered model's textures, and a part whose entry has texture files loses its
  own colour in `parts_stage.py` (`mat = None`), so the form takes no textures; whole bodies (`body`, `creature`) are
  imported but never placed on the stage. `.glb` import is untested in Studio.
- Next: those two gaps (textures, whole bodies), then open ends of M15 (moving flames and arms, an animal head instead of a snout) or the next milestone.

## Now (2026-12-16): the Story Setup Wizard comes before M15
- **The plan is one file: `docs/HANDOFF-BUILDERS.md`.** Part 0 = binding decisions and the order of work; Part A =
  Story Setup Wizard (PRs A1–A16); Part B = cast psychology (B1–B5); Part C = Voice Lab (C1–C8); Part D = the
  builders M12–M18 (with new item 15a race assets and M16a universe in Studio); Part E = all open questions.
- **Done: PR A1** (ADR 057): the eight checks from Part A §2 are answered in the ADR; `test/templatesLoadAll.test.mjs`
  shows that `templates.loadAll` reads sub-folders and fails on an unknown kind, so the wizard library goes to
  `resources/story-setup/` (its own folder and loader). The merged handoff was added in the same PR.
- **Done: PR A2**: story-setup schemas at the end of `electron/builders/schemas.cjs` (`StoryItem`, `StoryStep`,
  `StoryRule`, `Cond`, loose `Blueprint`; ids may contain dots), `electron/core/storySetup.cjs` (`load(dir, links)` →
  `{items, byId, byKind, steps, rules, hash}`, cross-check against builder ids, the 16 `M_*` modules and the catalog),
  `resources/story-setup/lengths.json` (8 tiers) and `steps.json` (14 steps; genre-dependent steps say "Continue":
  the UI should name the next visible step), `scripts/validate-templates.mjs` prints both libraries, tests in
  `test/storySetup.test.mjs`.
- **Done: PR A3**: `electron/core/setupRules.cjs` (strict): `facts(bp, lib)` (31 named facts, list in `FACTS`),
  `evaluate` (all / any / not + 12 operators; a missing fact or a bad condition is false, never an error),
  `run(rules, facts, dismissed, touched)`, `scores(lib, kind, facts)` (affinity + genre fit ± length fit; excludes and
  requires become conflicts with a reason; top 3 recommended), `visibleSteps`. `resources/story-setup/rules.json`
  holds R1–R8 **without `suggest`** (the ids arrive in A5/A6: add them there). Tests incl. fast-check properties.
- **Done: PR A4**: `electron/core/blueprint.cjs` (strict): `fresh`, `load` (damaged file → moved aside by the storage
  layer or restored from a backup; a file from another version → copied to `blueprint.unreadable-<stamp>.json`; the
  author gets a sentence), `save` (validates, whole-second dates), `check` (warnings, visible steps, scores per kind,
  facts; < 20 ms), `library` (cards and steps for the renderer; rules stay in main). IPC `blueprint.library`,
  `blueprint.get` (`{blueprint, problem, fresh}`), `blueprint.save`, `blueprint.check(bp, touched)`.
- **Done: PR A5**: `genres.json` (13: LitRPG, GameLit, progression and 10 sub-genres), `systems.json` (13, each with
  a crunch dial and UI-module slots), `ladders.json` (11, with editable tier names, caps and costs; anti-treadmill
  advice in every card). One item per line in these files. Card scores now count a sub-genre's parent. Content
  invariants in `test/storySetupContent.test.mjs`. The data was generated from Part A §9.1–9.3 by a throwaway
  script; edit the JSON directly from now on. Ladders for cultivation do not list `genre.cultivation` yet (it
  arrives in A13): add it there.
- **Done: PR A6**: `arcs.json` (17), `universes.json` (14, tower has a floors slot), `rules.json` now R1–R24 (no R18;
  the hook tip is static text for the arcs step) with `suggest` lists. Arcs that repeat or may sit anywhere are never
  "misplaced". Acceptance tests: LitRPG 2M + multiverse + 9 arcs gives no warnings; 10M+ in one city gives R1.
- **Answers (16 Dec):** Q1 rough size on the genre step: yes. Q2 install `@dnd-kit/react` 0.5.4 exact: yes (in A9).
  Q3 data-heavy content PRs: allowed, say so in the PR body.
- **Done: PR A7**: `src/components/StorySetup.jsx` (lazy sheet over the Planner: step rail, step, preview and advice),
  `SetupCards.jsx` (radio/checkbox grid, roving tabindex, arrows, 1–9, Enter continues, word badges),
  `SetupReview.jsx` (summary, idea, Start planning; advice panel with Why?/Dismiss/fixes), `src/storySetup.js`
  (pure helpers: nav, labels, toggleGenre, pick, preselect, undo, debounce, summary). Planner: "Set up my story
  (recommended)" / "Resume story setup"; the old form stays as "Skip setup and start planning". Steps without a
  card kind yet (crossover, realms, romance, case, stakes, arcs, people) say so and offer "Let the brainstorm
  decide". Start planning still calls `plan.start({spark, deep})`; applying the Blueprint is A11.
  E2E `test/e2e/story-setup.e2e.mjs` (2 tests, axe on the sheet).
- **Done: PR A8**: steps carry `slots` (crossover, realms, romance, case, stakes; options with display `labels`;
  keys `romance.heat`, `romance.promise`, `cast.ages` write those Blueprint fields, others go on the step's pick).
  The cross-check rejects slots whose options, labels and default disagree. `SetupSlots.jsx` edits slots (the System
  card's crunch dial and modules too); `SetupLadder.jsx` renames, adds, removes and moves tiers (buttons, live
  region, focus follows), sets caps and costs; edits keep `fromTemplate` and set `customized`. Heat 4–5 and
  teen/mixed leads lock each other out in the UI (R21 stays as the rule). An automatic size now follows the main
  genre until the author picks one (`length.auto`). The romance step only shows for romance genres (pack C).
- **Done: PR A9**: `@dnd-kit/react` 0.5.4 (exact; in the wizard chunk, about 140 kB with the wizard; start-up
  unchanged). `structures.json` (10 structures from §9.7; Serial Arc Engine is the default from 1M words, Three-Act
  below; structure scores follow the length). `SetupArcs.jsx`: add arcs from the library (recommended first), rename,
  words, remove; reorder by drag handle, Move up/down, Move to…, Alt+↑/↓; the live region names the new position; the
  focus follows the arc. Length bar with 25/50/75% marks; a placement band per arc and a chip when an arc sits far from
  where it usually goes (`lengthBar` matches the rule facts). E2E: keyboard-only reorder and a mouse drag.
- **Done: PR A10**: `SetupScale.jsx`: universe details (worlds, regions, floors for towers, the card's checklist) and
  the length step (target words, words per chapter, volumes, chapters per week; chapters, words per volume, weeks; the
  tier's suggested settings, arcs and words per power tier; a note when the arc count is off; "Plan the complete series
  up front", on by R7 from 400k words, the author's choice wins and is passed to `plan.start`). Typed words pick the
  tier and set volumes near 220k each. Advice: "Show fixes" is its own button; the review step can bring dismissed
  advice back. Scoring: length cards follow the main genre's range (+2 typical, 0 in range, -2 outside); only cards
  with a positive score are "Recommended".
  **Spec fix:** R1 fired below 4 worlds, so its own fix (Layered realms, 3 worlds) could never clear it; it now fires
  below 2 worlds, matching its message ("one world"). Changed in `rules.json` and the handoff; a content test checks
  that the realm and multiverse fixes clear R1. The planet fix still warns while the story has one POV, as R1 says.
- **Done: PR A11**: `blueprint.cjs` gets `seeds(bp, lib)` (catalog fields: genre, mode, System, progression, power
  scale, cosmology, length, volumes, arc count; lists: arcs, tiers, rules, tracked; then the cards' own seeds, slots
  filled; every key checked against the catalog, none were missing), `applySeeds(s, seeds, planner)` (empty fields
  and empty lists only), `compile(bp, lib, {audience, budget, topic})` → `{text, tokens, dropped}` (priority order,
  `never` cards left out, topic → kinds map in `TOPIC_KINDS`, avoided tropes as "does NOT want"), `startBlock` (≤ 400
  tokens; a long arc list is shortened to first three … last) and `section(novel, audience)`. `planner.system(s,
  extra)` appends the STORY BLUEPRINT section only when the Blueprint is `applied`; `answerAction(..., extra)` adds
  the block to `[START]`. `plan.start({blueprint: true})` seeds, writes the documents and roadmap, and saves the
  Blueprint as `applied` with `filled` (new optional schema key). IPC `blueprint.preview`; the review step has a
  "What the AI sees" panel. The Planner's first card now keeps the idea typed in the wizard. Tests:
  `test/blueprintApply.test.mjs` (fake model) and an apply E2E.
- **Done: PR A12**: `blueprint.forBrainstorm(bp, lib, topic)` → `{claude, local, open, checks}`: the topic slice of
  the applied Blueprint (Claude 1,200 / local 600 tokens; `compile(..., {warnings: false})` so accepted warnings stay
  out), `open` when a step the author left to brainstorming settles this topic (`STEP_TOPICS`), and `checks` = the
  messages of setup rules that fire for the topic (dismissed ones excluded). `brainstorm.cardPrompt` adds the setup
  text sized for each model as inspiration, plus the "invent freely within the blueprint" line; `label(cards, rules,
  ask, checks)` gets the checks, and the label canon also lists the setup choices. Tests in
  `test/blueprintBrainstorm.test.mjs` (no rule message in any card prompt, every topic within budget).
- **Done: PR A13** (content pack C): `genres.json` +3 (cultivation, isekai, romantasy; their steps realms, crossover
  and romance already existed from A8), `arcs.json` +13 (arrival, learning the rules, first betrayal, return-home
  question, final confrontation; clan humiliation, sect exam, outer disciple, secret realm, auction, alchemy contest,
  immortal realm, dao-heart climax). Existing ladders (xianxia, daoist lineage) and arcs (tournament, faction war,
  ascension, academy, town building, regression opener) list the new genres, version +1. The romance rules (R20–R23)
  already existed. Generator: scratchpad `packC.cjs` (throwaway; edit the JSON from now on).
  **Scoring fix:** arcs were judged by comparing their own size with the whole story's length, so nearly every arc
  showed as "unusual"; arcs now score by genre fit only, and equal arcs come in story order (openers recommended).
- **Done: PR A14** (content pack D): `genres.json` +11 (epic, grimdark, urban fantasy, paranormal romance, space
  opera, military SF, cyberpunk, post-apocalyptic, mystery/cosmic horror, cozy, kingdom building), `arcs.json` +56
  (each genre's arc order from §9.8; shared arcs where genres overlap: case, the job, crew, fleet battle, conspiracy,
  pyrrhic victory). Existing arcs (final confrontation, betrayal/heist, revenge, faction war, town building, time
  skip, academy) list the new genres, version +1. Under 400 lines, so one PR. Grimdark's default ending tone
  (ambiguous) is in its card text only: the Blueprint has no per-genre default yet. Generator: scratchpad
  `packD.cjs` (throwaway). The genre step now shows 27 genres: check in A15/A16 whether it needs grouping.
- **Done: PR A15**: `archetypes.json` (24 protagonist and 20 antagonist kinds; Royal Road lead tags as tags) and
  `tropes.json` (24 themes and 81 genre tropes, with `multiple-lovers` on Harem and `hard-magic` on Hard magic so
  R22 and R12 fire from wanted tropes). `SetupPeople.jsx`: the "Characters and tropes" step with Your hero (up to 2),
  The opposition (up to 2), Themes (up to 3), Tropes you want, Tropes to avoid (picking a trope in one list takes it
  out of the other); each list shows what fits the genres first, with "Show all". Helpers `togglePerson`,
  `setTrope`, `shortList` in `src/storySetup.js`; review summary rows; the planner's [START] block gets a "Hero: …;
  opposition: …; themes: …; tropes wanted / to avoid" line. Structures were already complete in A9. Generator:
  scratchpad `packE.cjs` (throwaway). The psychology library (Part B, B4) plugs into this step later.
  Correction to the A14 note: the library has 27 genres, not 30.
- **Done: PR B1** (ADR 059): `resources/templates/psychology.json` part 1 (15 dimensions, 16 research traits,
  4 attachment styles, 9 defences, 4 stress responses), strict `PsychItem` schema, cross-checks in
  `templates.cjs` (`psychCheck`), `test/psychology.test.mjs`. Generator in the scratchpad was throwaway; the JSON
  is the source of truth.
- **Done: PR B2**: 33 clinical conditions in `psychology.json` (10 personality disorders + 23 others from the B.3
  seed list), each with onset, sources (DSM-5-TR / ICD-11, NIMH/NHS titles), strengths, misconceptions and a
  `portrayalNotes` line; AI snippet says "rough description, not a diagnosis". Age checks: antisocial PD warns under
  18, conduct disorder informs at 18+. Generator in the scratchpad was throwaway.
- **Done: PR B3**: 24 fiction types in `psychology.json` (the 14 -dere types plus chuunibyou, genki, ojou-sama,
  onee-san, cold and arrogant young master, battle maniac, smiling villain, hidden-power slacker, OP-but-humble MC),
  each with real analogues and what fiction exaggerates. `resources/templates/psych-rules.json` (kind
  `psych-rules`): 6 cues (regex phrases found in the author's profile text, e.g. "cured after one talk") and 8
  cross-item rules. Sheets get a loose `psych` block (`ids`, `dims` 0–100, `cause` natural/supernatural + note,
  `text` profile parts, `dismissed`); old sheets stay valid. `electron/builders/psych.cjs` `checkPsych` (IPC
  `cast.checkPsych`): item conflicts (ids `<item>#<n>`) + rules, dismissed skipped, warn first, a supernatural
  cause turns everything into info "explained by" the note. `setupRules` knows the psych facts (`known()`).
  Antisocial PD with high affective empathy is info, not warn (ASPD is not psychopathy; psychopathy still warns).
- Author answer 2026-12-17 (E-B2): realism checks are **on by default**.
- **Done: PR B4**: Cast view **Psychology** tab (`src/components/CastPsych.jsx`, helpers in `src/psych.js`):
  completeness meter over the ten B.5 parts, live realism checks (`cast.checkPsych`, 150 ms after each change; "Keep it
  anyway" dismisses, "Show … again" restores), "Start from a story type" (archetype presets, never overwrites),
  chosen types with badges ("clinical · rough description, not a diagnosis", "fiction type") and real analogues, pickers
  by kind with search (attachment is one choice), 15 sliders with "not set" and what the value looks like, supernatural
  cause + note, seven profile text fields. `resources/templates/psych-presets.json` (kind `psych-presets`, 38 hero and
  villain archetypes; the non-person ones like eldritch or the System have none). `cast.library` sends
  `psychology: { items, presets }`; `blueprint.library` sends `psychPresets` (names) and the People step shows
  "Typical psychology" for the chosen hero and opposition. E2E `castPsych.e2e.mjs`. "Brainstorm this" per gap is B5.
- **Done: PR B5**: `psych.cjs` `card` (writer's portrayal card, ≤ 250 tokens, cut with `head`), `profileMarkdown` (the
  ten parts that have content), `bibleSeeds` / `seedBible` (personality, voice, want, need, wound, never, arc; only empty
  fields; want/need/wound/never come from "Want: …" lines in Core), `brainstormCard` (topic `psych-<id>`, question per
  part, the card as context). `sheets.syncCodex` writes `entry.portrayal` + `entry.psychology` (removed when the
  profile is empty); `codex.select` adds the card to a present character's entry (on top of its own budget); the codex
  editor shows the profile read-only. IPC `cast.portrayal`, `cast.seedBible` (needs setup.json), `cast.brainstormCard`,
  `brainstorm.done` (outside the planner); `Brainstorm.jsx` takes `onApply`; a `psych-*` topic reads the Blueprint's
  cast slice. The tab shows "What the writer gets", "Fill empty Story Bible fields" and "Brainstorm this" per empty part.
  **Part B is complete.**
- **Done: PR C1** (ADR 060): `electron/voice/epub.cjs` (bounded unpacking counted while it unpacks, links resolved inside
  the archive only, BOM / XML-declaration / UTF-8 / Windows-1252 decoding, paragraphs kept, `<hr>` and ornaments →
  `* * *`, front/back matter dropped by guide, `epub:type`, `linear="no"`, headings and file names; A/N and Patreon
  lines removed), `corpus` (author check warns), `electron/voice/books.cjs` (`<userData>/voice-lab/books/<sha256>.json`),
  IPC `voiceLab.books` / `voiceLab.import` (main's own dialog) / `voiceLab.remove`, claudeGuard refuses purpose
  `voice-lab`. Fuzz tests in `test/epub.test.mjs`. No UI yet (the Voice Lab view comes in C3).
- **Done: PR C2** (ADR 060): `electron/voice/scenes.cjs` (`segment`, `classify` with an injected helper, `tally`,
  store in `<userData>/voice-lab/scenes/`), `resources/voice/scene-types.json` (34 kinds; only `intimate` is adults-only
  and fails closed through `minorGate.scan` + helper minorRisk). Job `voiceLab.classify` (kind `voice-lab`, purpose
  `voice-lab`, via local, helper model, temperature 0.1); IPC `voiceLab.sceneTypes`, `voiceLab.scenes`; removing a book
  removes its labels. Tests `test/voiceScenes.test.mjs`. Not yet tried on a real book with the real helper (C3's view).
- **Done: PR C3** (ADR 060): `electron/voice/stylo.cjs` (`reference`/`delta` Burrows' Delta, `profile`, `overlap` +
  `sourceGrams`, `report` in plain English), IPC `voiceLab.report(shas, {rels | text})`, `src/components/VoiceLab.jsx`
  ("Learn a voice from books", lazy in Style & voice). Scenes are now 400–3,000 words (the plan's range). Tests
  `test/stylo.test.mjs`, `test/e2e/voiceLab.e2e.mjs`.
- **Done: PR C4** (ADR 060): `electron/voice/pairs.cjs` (`pickSamples`, `buildPairs` with injected helper and
  optional stand-in names, `exportDataset` → JSONL chat format, `listDatasets`), `electron/voice/trainSetup.cjs`
  (`check` with injected exec, `modelKey`, `shardComplete`), setting `voiceLabRoot`, job `voiceLab.dataset`, IPC
  `voiceLab.datasets` / `voiceLab.setupCheck` / `voiceLab.chooseRoot`; Training section in the Voice Lab. Tried the
  check on the real `E:\Inkwright-VoiceLab`: all green except the base weights (still downloading, correctly seen as
  incomplete). In the app, the author still has to pick that folder once ("Choose tools folder…").
- **Done: PR C5** (ADR 060): `tools/voice-train/train.py` (+ README; shipped via `build.extraResources`),
  `electron/voice/train.cjs` (`create`, `run` with OOM retry, `runOnce`, `pause`, `list`, `remove`, `scriptPath`),
  GPU queue kind `train` (`stopKobold` dep), job kind `voice-training` (main lane), IPC `voiceLab.runs` / `train` /
  `resume` / `pause` / `removeRun`; runs in the Voice Lab screen. Tests use `test/fixtures/fake-train.cjs`.
  Smoke-tested on the real RTX 3080 Ti (2026-12-17): `train.cjs` + `train.py`, 2 steps, training length 1,024, invented
  data: model load ~1 min, adapter saved (228 MB at rank 16). Not yet tried: a full run, pause/resume on the real GPU.
- **Done: PR C6** (ADR 060): `tools/voice-train/evaluate.py`, `electron/voice/evaluate.cjs` (`generate`, `evalRows`,
  `trainOriginals`, `score` with injected judge, `verdict`, `suggestNext`, baseline/eval/review stores), dataset export
  now writes `eval.meta.json`; job `voiceLab.evaluate` (GPU queue `train` phase, then the judge on the local helper);
  IPC `voiceLab.evaluation` / `voiceLab.review`; `voiceLab.train` takes `lr`. UI: test button, verdict, suggestions,
  `src/components/VoiceReview.jsx`. Tests `test/voiceEval.test.mjs` (fake `test/fixtures/fake-evaluate.cjs`), E2E in
  `voiceLab.e2e.mjs`.
  Smoke-tested on the real GPU (2026-12-17): `evaluate.py` baseline and with the C5 smoke adapter, 1 scene each, ~68 s
  per pass including the model load; perplexity of the original 1.73 → 1.40. The tokenizer warns about an "incorrect
  regex pattern" (`fix_mistral_regex`); checked: for Rocinante-X-12B-v1 both give identical tokens on varied text
  (quotes, contractions, numbers, accents, CJK, whitespace), so the flag is not needed.
- **Done: Ollama voices** (ADR 060): `tools/voice-train/merge.py` + `electron/voice/ollamaVoice.cjs` (`make`: merge →
  f16 GGUF → `llama-quantize` Q5_K_M (shipped with Ollama in `lib/ollama`, nothing installed) → `/api/create` with the
  writer's template; `findQuantize`, `parseParameters`), job `voiceLab.ollamaVoice(slug)`, "Make an Ollama version" on
  a preset, `preset.update`; the shared Ollama client now keeps the error text of a streamed 4xx. Real run 2026-12-17
  on the C5 test adapter, temporary Ollama on port 11499 (deleted after): merge 59 s, GGUF 74 s, Q5_K_M 98 s, Ollama
  25 s = 4 min 16 s, 8.7 GB, writes. Ollama 0.40.22 findings: create-time `quantize` refuses GGUF, offers only MLX
  types for safetensors (no MistralForCausalLM), and keeps unreferenced blobs after a restart.
- **Done: PR C8** (ADR 060): `electron/voice/novelVoice.cjs` (`get`/`set` voice.json, `resolve`, `optOut`, `recordUse`),
  `realDeps({voice})` (KoboldCpp `--lora`/`--loramult`, Ollama voice model), per-scene "preset voice: no" in
  `draftChapter`, `voiceFor`/`afterVoiceDraft` in main (draft + overnight: notice, copy check, record), IPC
  `novelVoice.get`/`set`/`used`; `VoicePicker.jsx` in Plan › Voice; reminder on the Book page. E2E
  `presetVoice.e2e.mjs` (fake Ollama).
- **Done: PR C7** (ADR 060): `electron/voice/preset.cjs` (`convert`, `ollamaCreate` + `uploadBlob` over the HTTP API,
  `ollamaDelete` (inkwright-voice-* only), `ollamaBaseFor`, `save`/`list` with `ready` and `matches`, `remove`),
  `koboldRun` `args`/`ensure` take `lora` (restart when the voice changes; `KOBOLD_LORA` when the file is missing), job
  `voiceLab.savePreset` (needs the review accepted), IPC `voiceLab.presets` / `voiceLab.removePreset`; Preset voices
  list in the Voice Lab. Smoke-tested 2026-12-17 with the C5 test adapter: conversion 6 s (114 MB GGUF); KoboldCpp
  1.x with `--lora` on port 5077 loaded it and wrote a sentence; **Ollama 0.40.22 refuses adapters** (tested on a
  temporary Ollama on port 11499 with its own store, deleted after; the author's Ollama untouched). For C8: the writer
  switch is KoboldCpp `--lora`; an Ollama voice needs a merged + quantised model (follow-up, needs `llama-quantize`).
- Author 2026-12-17: "start the downloads now" = approval for E-C2 (training stack) and E-C3 (tune the writer in use).
  In `E:\Inkwright-VoiceLab\` (outside the repo, not in AppData because of the MSIX sandbox): `venv` (Python 3.10,
  PyTorch cu128, Unsloth, triton-windows, gguf; log `tools.log`), `llama.cpp` (shallow clone, for
  `convert_lora_to_gguf.py`), `models/Rocinante-X-12B-v1` (TheDrummer/Rocinante-X-12B-v1 safetensors, 24.5 GB, bf16;
  Unsloth quantizes to 4-bit on load; log `models/download.log`). The writer runs it in KoboldCpp
  (`E:\KoboldCpp\models\Rocinante-X-12B-v1-Q5_K_M.gguf`) and Ollama. GPU: RTX 3080 Ti, 12 GB: a 12B QLoRA is tight;
  plan for sequence length below 4,096 if it runs out of memory.
- **Done: PR A16** (ADR 058): the author's own templates, **shared by all novels** in
  `<userData>/story-setup/templates.json` (author's answer to Q4: templates shared, decisions per novel).
  `storySetup.cjs` `loadUser` / `withUser` / `saveUser` / `removeUser`; "Save as my template", "Update my template"
  and "Delete this template" under a chosen System, ladder or universe (`SetupTemplate.jsx`); "Mine" badge;
  `blueprint.check` reports cards updated since they were picked ("OK, noted" moves the references only). Home's
  form has "Create and set up my story" (opens the wizard; the idea waits in a new Blueprint). No tour step (ask
  first). Full `npm run e2e`: 71 passed.
- **The Story Setup Wizard (Part A, A1–A16) is complete.** Next: **Part B, cast psychology (B1–B5)**; B4 plugs into
  the "Characters and tropes" step. Open questions still worth asking: Q5 (wizard for existing novels / after
  planning started), Q7 (inject only the chosen genre modules), Q8 (token budgets and the daily local model),
  Q9 (German UI labels), Q12 (E2E fixture novel). Q6 went with the default (seeds at "Start planning").
- Author answers of 2026-12-16: Voice Lab = private use + reminder + verbatim-copy check; psychology profiles for
  every main character; race assets = route left to the agent → local open image-to-3D starting mesh + Blender +
  Unreal Skeletal Mesh import (ADR 061 when built).
- E2E windows: the author wants them on the second monitor (portrait, left of the ultrawide) so the main monitor
  stays free.
- ADR numbers: 057 wizard, 058 author templates, 059 psychology, 060 Voice Lab, 061 race assets, 062 universe in
  Studio. 050–053 stay reserved for the Builders plan.

## Read this first
- Rules: `AGENTS.md`, `CLAUDE.md`, `docs/HANDOFF.md` (Part 0 is binding; build order in Part 7.2).
- Small commits, a failing test before every fix, `npm run check` green before every push. Plain English to the author.
- **Never touch the "TBD" novel. Nothing may be created or changed in `C:\Users\timlu\Documents\Novels`**: use temp
  copies only. Don't launch the dev app with the real profile; use E2E with temp profiles and the sample novel.
- Ask before anything that changes the author's novel folders or publishes anything.
- Standing approvals (author, 2026-12-06):
  - Push each step, open a PR, and merge it yourself (`gh pr merge N --merge --match-head-commit <sha>`) only when
    all three checks (ubuntu, windows, e2e) are green. If another PR merged meanwhile, `gh pr update-branch N` and
    wait for CI again.
  - HANDOFF Part 14 defaults: RAM detected at runtime, Royal Road + Patreon first, painterly fantasy, monetization
    yes (hide non-commercial models), public + MIT, Ollama first with KoboldCpp optional.
  - New npm packages are OK with a one-line reason in the PR.
- Account items (SignPath, store listings) stay on the author's to-do list.
- **Use the programs on this PC** (Ollama, ComfyUI, Claude Code) to build and check features for real. **Ask for
  approval each time** before installing anything, downloading a model, or changing anything outside the repo. Unit
  tests and CI keep using fake servers (CI has no GPU), so keep them deterministic.
- "Start with Windows" stays postponed (author, 2026-12-06): don't build or ask unless they bring it up.
- Wait for CI with `gh pr checks N --watch --interval 30` in the background.
- Tooling traps: Bash heredocs mangle backslashes; use the Edit/Write tools or a node script in the scratchpad. In
  PowerShell, pass PR bodies with `--body-file` (quotes inside `--body` break the arguments). Some files are CRLF.
  Windows PowerShell 5.1 `Set-Content -Encoding utf8` and `Add-Content -Encoding utf8` write a byte-order mark: don't
  use them on repo files (use the Edit/Write tools or `[IO.File]::WriteAllText`). Commit messages: write the file in
  Bash (`printf ... > /tmp/m.txt; git commit -F /tmp/m.txt`), not PowerShell.
- **AppData trap:** Claude runs as a Store (MSIX) app, so commands started from this session see a private copy of
  `%APPDATA%` (in `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming`) mixed with the real one, and the registry
  is virtualized too. To look at or change the author's real Inkwright profile or the real install, start the
  command outside the sandbox: `Invoke-CimMethod Win32_Process -MethodName Create -Arguments @{ CommandLine = ... }`
  and write its output to a file under `E:\Test Programs`. (Used for the 1.0.0 reinstall on 2026-12-07.)
- React compiler lint: don't read or write refs during render and don't mutate memoized values (see Graph.jsx: d3
  works on its own copies, React gets a position snapshot each tick).

## Done on 2026-12-15 (evening): Cast view, chimeras, and a change of direction (ADR 056)
- **Cast view (#89, M13 item 4)**: `src/views/Cast.jsx` (lazy, sidebar after Story outline), ten tabs, live stats from
  the unsaved sheet (`cast.preview`) with the breakdown on hover, Stats at chapter through the ledger, Save/Delete,
  under-18 picture rule. IPC `cast.preview/newId/library`.
- **Races, hybrids, chimeras (#90, M13 item 5)**: hybrid shares, a Chimera switch and a body outline to paint parts
  with a race (`src/castRegions.js`), soul race, integration slider, race preset on the Body tab. The E2E test builds
  the DATA-MODEL chimera example in the UI; all eight stats match at integration 0 and 1.
- **Change of direction (ADR 056)**: the author wants to make the character choices **in Unreal (Inkwright Studio)**,
  where the model changes at once; the sheet and the Cast view stay as the data layer and fallback. Don't grow the
  Cast view further. M13 items 6–7 wait until the Studio choices work (new M15 item 14b). The per-novel stat-rule
  setting is dropped (it would have added a folder-format file).
- **Next:** the author installs the Epic Games Launcher, Unreal Engine 5.8+ and MetaHuman (needs their Epic account
  and licence; nothing was installed as of 2026-12-15; E: has about 700 GB free; GPU RTX 3080 Ti, 12 GB). When
  Unreal opens, run the spike (HANDOFF-BUILDERS PR 12, `docs/UNREAL-STUDIO.md` §2 plus check (e)): one week, no
  merge, result as ADR 050. Ask before every install or download in that week (plugins from Fab, MetaHuman data).
- ADR numbers: the next free one outside the Builders plan is 057.

## Done on 2026-12-15 (afternoon): outline drift, outline chat, Builders M12 PRs 1–3
- **Builders plan (M12–M18)**: the author's plan folder moved from iCloud to `E:\Test Programs\Inkwright Builders` (PLAN.md,
  TEMPLATE-CATALOG.md, `repo/` with the files to copy, `tools/gen/` Python generators, `studio/` Unreal drafts).
  The build plan is now in the repo: `docs/HANDOFF-BUILDERS.md` (section 0 = the author's binding decisions; section 4 =
  32 PRs). Rules from the plan's START-HERE: one PR per numbered item, tests first, **ask before anything that touches
  the folder format, safety gates or what gets published**; the Unreal scripts in `studio/` wait for the spike (PR 12).
  - **PR 1 (#83)**: `electron/builders/schemas.cjs` + `stats.cjs` (strict types), builder tests, ADR 047–048, the
    builder docs in `docs/`.
  - **PR 2 (#86)**: the template library in `resources/templates/*.json` (next to the Markdown templates; the loader
    reads only `.json`), `templates.cjs` (strict), `scripts/validate-templates.mjs`, ADR 049. The JSON in the repo is the
    source of truth (the Python generators stay in the plan folder). Checked: the packaged app loads 55 races and
    453 skills from inside `app.asar`.
  - **PR 3 (#88, ADR 055)**: `electron/builders/sheets.cjs` (strict): sheets in `.margin/inkwright/cast/<id>.json` (the
    author said to start PR 3, which adds this folder); two-way codex bridge (`age`, `appearance`, `fromSheet`; the
    author's codex edits win, clashes returned; deleting a sheet keeps the entry); stats per chapter from the ledger's
    change lines; `stat-status` block; IPC `cast.list/get/save/delete/resolve`. M12 is complete.
  - M13 items 4 and 5 were done in the evening (see above).
  - ADR numbers 047–053 belong to the Builders plan (049 used; 050–053 are drafts in the plan folder). New ADRs
    outside it start at 055 (054 is the outline chat).
- **Outline drift fixed (#84, ADR 046 update)**: the Story Bible never reached the outline when a Planner setup
  existed; late batches listed every earlier chapter title and overflowed local models (Ollama cut the plan and story);
  the arc summary sat mid-prompt. Now: Story Bible + Series Planning as canon at every level, `fitPrompt` budget from
  num_ctx, arc summary last, a check after each batch (redo once, then `flags` shown in the view). The author's own
  outline needs the story, arcs and chapters worked out again to benefit.
- **Talk the outline through (#85, ADR 054)**: 💬 on the story, each arc and each arc's chapters opens a chat with the
  AI under *Who works it out*; it proposes changes, **Apply this change** uses them. Not tried live with Claude or
  Ollama yet (tests use fakes): offer the author a try on a temp copy of the sample novel.
- Version is 1.4.2 in package.json and What's new, **not released** (releasing = pushing a tag; ask first).
- Lesson: run the whole `npm run e2e` before pushing a change to tours (the tour walk-through counts steps).

## Where things stand
| What | State |
|---|---|
| M0–M11 | merged (PRs #1–#31); see HANDOFF 0.5 and the ADRs. Signing (SignPath) is the author's |
| Later polish | series look (ADR 026, #32), image bake-off (ADR 027, #33), A+ content (ADR 028, #34) |
| 1.0 work | reference-picture scenes with FLUX.2 [klein] 4B (ADR 029, #35), first-start check of the programs on this PC with one-click winget installs (ADR 030, #36), Story graph + Obsidian notes in `Story Notes/` (ADR 031, #37), dead-code cleanup (#38), design touch-up (#39), setup check reads `extra_model_paths.yaml` (#40) |
| Release | **1.0.1** on GitHub Releases (unsigned NSIS installer): downloads in their own job lane, the tour offered first, downloads ask first, dev copies use the taskbar id `app.inkwright.dev` (ADR 032, #43). 1.0.0 was Installed fresh on the author's PC; the old profile was renamed, not deleted |
| After the 1.0.1 review | agent works on a copy + review of every changed file (ADR 033, #45); minisign check of `latest.yml` before installing an update, active once `resources/update-key.pub` exists (ADR 034, #46); strict types for guard, minorGate and the Ollama provider (#47); README for 1.0 + GitHub description/topics (#48); release build in CI on `v*` tags into a draft release, manual run = dry run (#49); 45 merged branches deleted |
| **1.1.0 released** 2026-12-14 (GitHub Releases, unsigned, built by the release workflow from tag `v1.1.0`) | from the author's list `E:\Test Programs\Improvements for Inkwright.txt` (2026-12-14): steer a brainstorm ("8 more this way", ADR 035, #52); rename a novel from the Library ✎, folder too if it still has its default name (#53); KoboldCpp managed by Inkwright: download from GitHub with a SHA-256 check, uses Ollama's GGUF files, started and stopped like the other models (ADR 036, #54); "Who writes / who plans the scenes" for Write chapter and overnight, the local director (Ollama model or KoboldCpp), drafts follow the next plan card (ADR 037, #55); whole-book outline, Claude or a local model, turned into chapter cards (ADR 038, #56); local writer: no empty beats, short beats continued, long beats trimmed, chapter length in the director prompt (#57) |
| Tests | about 548 unit tests, 58 E2E (+ `npm run perf`), `npm run check` green |
| This PC | Ollama 0.40 (mistral-nemo:12b, qwen3:14b, cydonia 24B); ComfyUI 0.44.0 at `E:/StableDiffusion/ComfyUI` (+ models from `E:/StableDiffusion/sd-webui-forge-neo/models` through `extra_model_paths.yaml`: Z-Image Turbo GGUF, Juggernaut XL, Nova Anime XL, Wan 2.2 i2v, upscalers); FLUX.2 klein 4B + flux2-vae in ComfyUI's own models folder (klein works with the `qwen3_4b_fp8_scaled` text encoder); Claude Code is the copy inside the Claude desktop app, and on its own it is **not signed in** (the wizard's "Sign in with Claude" does it) |

Live checks: a temporary `test/e2e/zz-live.e2e.mjs` (temp profile, sample novel), or a node script in the scratchpad
that calls the electron/ modules (see ADR 029 for the reference-scene check). Delete temporary specs before committing.
E2E restart tests: kill the whole process tree (`taskkill /T /F`).
Known ComfyUI quirk (ADR 019): upscaler + Z-Image in one workflow froze ComfyUI 0.44; upscale in a separate job after `/free`.

## Done after 1.3.0 (2026-12-15): story outline + forgetting deleted chapters (**1.4.0 released** 2026-12-15, unsigned, GitHub Releases, built by the release workflow from tag `v1.4.0`)
- The author: Write next showed "Chapter 1", "Next plan card: Chapter 3" and a chapter log of 7 after they deleted
  every chapter; the roadmap still showed what came from them. Asked for a top-down outline (whole story → arcs →
  chapters) between Plan and Write that the writers follow, so the book doesn't drift.
- **ADR 046, #77**: Story outline view (`outline.cjs` v2: makeStory / makeArcs / generate per arc, out-of-date marks,
  `guide()` for chapter N with the previous and next chapter); "Writers follow this outline" for Claude and the local
  writer; mismatch notes in Write next; **Forget the deleted chapters…** (`forget.cjs`) in Write next and Roadmap.
- **1.4.1** (#80, released 2026-12-15, tag `v1.4.1`): the outline silently cut every chapter count to 400 (the author set 1,500); now up to 5,000, story length and arc count scale with the book, and the view says when the outline covers fewer chapters than set. The author's outline was made for 400 and needs the story and arcs worked out again.
- **Done 2026-12-15 (#84, see above):** the chapter outlines didn't match the Story Bible or the
  arc outline made before them. Level 3 drifts from levels 1–2 and from canon, which is exactly what the outline is
  meant to prevent. Nothing investigated yet. Places to look:
  - `outline.cjs generate`: how much of the Story Bible and the arc summary actually reaches each batch prompt
    (plan text may be cut at 24,000 characters; is the Story Bible itself sent, or only the plan?), and whether the
    batch size (10 chapters) leaves the model room to follow the arc.
  - Whether the arc summary is the right arc for the batch (arcs fitted by `fitArcs`, chapters 1–1500 vs 1–400).
  - Add a check after each batch, like the canon check (ADR 045): compare the chapters against the arc summary and the
    Story Bible, and redo or flag the ones that contradict them. Show the flags in the view.
  - Test with a fake model in a temp novel; never open or change the author's novel folder.
  - The author's outline was also made while the 400-chapter limit was still in place (fixed in 1.4.1).
- The author's own novel still has the leftovers: they need to press **Forget the deleted chapters…** themselves
  (don't touch their novel folder).
- Next: the Fresh vs Classic KoboldCpp comparison is still open (the author said not now); then ask which post-1.0 group comes next.

, less AI prose, canon guard (**1.3.0 released** 2026-12-15, unsigned, GitHub Releases, built by the release workflow from tag `v1.3.0`)
The author asked (2026-12-15): fix the Story Bible (Write view showed something other than the file; odd headings);
research with the browser how to remove "AI prose" and use it through KoboldCpp; make chapter writing and the scene
plans follow the Story Bible without inventing conflicting facts, but without less creative writing.
- **Story Bible editing** (ADR 043, #73): tables (TableKit), quotes and lists survive the Write view; a file it can't
  keep exactly opens in the Markdown view; real heading sizes; the planning session merges into the author's file
  (`planning-base/`, line merge, the author wins a conflict).
- **Less AI prose with KoboldCpp** (ADR 044, #74): ~450 banned phrases (curated antislop list, Apache-2.0,
  `resources/slop-phrases.json` + `LICENSE-antislop.txt`), phrases a writer model repeats across drafts learned per
  model (`.margin/slop-learned.json`), Adaptive-P on KoboldCpp 1.105.2+ (target 0.5, decay 0.9, min-p 0.03, temp 1,
  XTC off), *Word choice* setting (Fresh / Classic). Research notes are in the ADR. Not tried live yet: a chapter with
  the author's KoboldCpp 1.126.2 + Rocinante, Fresh vs Classic, would show whether Adaptive-P helps that model.
- **Canon guard** (ADR 045, #75): `canon.changes()` gives the author's own Story Bible / Series Planning edits since
  the brief to the director, the local writer and the Claude pipeline; the director sees later plan cards; binding
  canon vs free invention spelled out; a canon-check call on the scene cards with one fix round; the draft review
  lists what was fixed and invented.
- Next: offer the live Fresh vs Classic comparison (temp copy of the sample novel), then ask which post-1.0 group comes next.

 (**1.2.0 released** 2026-12-15, unsigned, GitHub Releases, built by the release workflow from tag `v1.2.0`)
- **Strict types finished**: every electron/core module the pipeline pulls in is under `tsconfig.strict.json`
  (#62 lint + catalog, #63 novel, #65 voice + llm + providers + settings, #66 checks, #67 roadmap, #68 pipeline +
  continuity + knowledge; summary.cjs and memory.cjs fixed on the way).
- **Story memory**, each with ADR, help, tour text and What's new 1.2.0:
  - arc + book summaries by the local helper (ADR 039, #64); Roadmap › *Story so far…*;
  - History compares two versions side by side (ADR 040, #69);
  - three-way merge for chapters changed outside Inkwright, History › *Merge…* (ADR 041, #70);
  - LitRPG stat blocks: ```stat-<kind> fences, toolbar ▤, per-platform rendering, Patreon in *Copy for*,
    Book › *Narration script* (ADR 042, #71).
- Still open from story memory: the outline (ADR 038) and cover concepts could read `memory.view`; stat arithmetic
  checks (HANDOFF item 9) could read the parsed stat block rows.
- Next: ask the author which post-1.0 group below comes next.

## Open from the 1.1.0 round
- **KoboldCpp tried for real (#59)**: the author has KoboldCpp 1.126.2 in `E:\KoboldCpp` (Rocinante-X-12B Q5_K_M in
  its `models` folder, plus a start script). Inkwright now finds it; qwen3:14b in Ollama directed, Rocinante in
  KoboldCpp wrote, swap and stop worked; a chapter came out at about 3,540 words (target 2,500–3,500) in about 5 min.
- **Overnight "works weirdly"**: fixed what was found (ignored plan cards, landed drafts counted again, unclear
  labels). Ask the author what exactly felt weird if it still does.
- Live check on this PC (2026-12-14, temp copy of the sample novel): qwen3:14b outlined 12 chapters in 160 s;
  qwen3:14b directing + mistral-nemo:12b writing gave 2,622 words for a 2,500–3,500 target in 123 s, model swaps 3–16 s.
- The beat helper `pb.beats` keeps every beat between 400 and 700 words; fakes in tests must write over 60 % of that
  or the writer is asked to carry on (extra calls).

## Left over from the 1.0.1 review
- Accepted Claude agent text doesn't get the after-writing minor-protection check (the export check catches it).
- The release workflow (`.github/workflows/release.yml`) builds into a draft; publishing needs the signature first.

## Next steps: post-1.0 work (from a review of HANDOFF against the code, 2026-12-07)
None of these is started. Ask the author which matter before picking one.
- **Pictures in books:** chapter illustrations in the EPUB; copy a picture with its caption; box-set and social
  banners; an art brief for a human artist; hardcover covers; the EPUB cover taken straight from the Cover studio.
- **Pictures in the editor:** character portraits on hover; reference sheets (front/side/back) and LoRA training;
  inpainting (fix one part of a picture); tagging story moments while writing.
- **AI backends:** an Anthropic API key as an alternative to Claude Code; a `usage.jsonl` log of AI use; pause and
  resume automatically when Claude's usage limit is hit; editing in the prompt inspector.
- **Safety and settings:** a mature-scene setting (HANDOFF Part 2); asking before installing ComfyUI custom nodes.
- **Windows polish:** Electron Fuses and an `app://` protocol; jump list; drag-and-drop of files; typewriter
  scrolling; a GPU panel; a crash ring buffer; badges on sidebar items; a migration test across versions.
Every feature needs an ADR, tour steps, help pages and What's new (HANDOFF Part 16.4).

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
- **Update signing key (ADR 034):** run `node scripts/update-key.mjs new <file outside the repo>` with
  `INKWRIGHT_KEY_PASS` set, keep the secret key file and passphrase safe (USB stick / password manager), commit
  `resources/update-key.pub`. From the next release on: push the tag, let CI build the draft, download `latest.yml`,
  `node scripts/update-key.mjs sign <key> latest.yml`, upload `latest.yml.minisig`, publish the draft.
- **2FA on the GitHub account**: until updates are signed, the account is the only thing protecting auto-updates.
- SignPath signing (1.0.0 is unsigned, so Windows SmartScreen warns once), auto-merge if wanted, (old merged branches were deleted on 2026-12-07).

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
