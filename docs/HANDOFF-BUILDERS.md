# Handoff: Cast Builder, Power Systems and Universe Builder (M12–M18)

For a coding agent working on Inkwright. Read `AGENTS.md` and `docs/HANDOFF.md` Part 0 first; their rules still
apply. This file adds milestones M12–M18 and is the single source of truth for them. Precedence: Part 0 of
HANDOFF.md > section 0 of this file > the rest of this file.

---

## 0. Binding decisions (author, 15 Dec 2026)

| Topic | Decision |
| --- | --- |
| Order | **Data first, 3D second.** Character sheets, races, power systems, skills and the world tree are validated JSON; every view (2D, three.js, Unreal) is computed from that data. |
| Realism | The realistic 3D view looks like a modern RPG character creator (Cyberpunk 2077 level), **not** ComfyUI pictures. It is built with **Unreal Engine 5.8+ and MetaHuman**. |
| Studio window | The realistic creator is a separate app window, **Inkwright Studio** (the Unreal Editor running a small Inkwright project), where the author designs and views a character. Studio and Inkwright share the character sheet over a local bridge. No Pixel Streaming. |
| Where choices are made | **In Inkwright Studio** (author, 15 Dec 2026, ADR 056): race, presets, overlays, parts, chimera body regions, soul race, integration and sliders are picked in Studio, where the model changes at once. The sheet stays the data underneath: Inkwright checks and saves every change. The Cast view stays as the data editor and fallback. |
| Fallback | A light three.js viewer (MakeHuman CC0 body) inside Inkwright works without Unreal, while the GPU is busy writing, and for universe views. Lazy-loaded. |
| Description to model | Claude (or the local helper in `local-only` mode) turns a description into a JSON patch of sheet values (race, sliders, parts, colours, traits). zod checks it, values are clamped, the author accepts or rejects each change. **No AI mesh generation.** |
| Stats | Eight stats (STR AGI VIT INT WIS PER CHA MAN). **Human baseline 10 in every stat.** Races add modifiers. |
| Hybrids | Without body regions: race modifiers averaged by share. |
| Chimeras | With body regions: physical stats from the race of the part that drives them; INT, WIS, CHA from the soul; an integration penalty on body stats shrinks as integration (0…1, per chapter in the ledger) rises. Implemented in `electron/builders/stats.cjs`. |
| Coverage | Every character always wears clothing that covers explicit parts (`base-layer` outfit, not removable). No explicit anatomy is modelled. Characters under 18: no posed renders, pictures or turntables (same rule as portraits, ADR 005/016). Default view is clothed. |
| Universe | A tree of scales: universe → plane → galaxy → sector → system → body → region → settlement → site. Each scale is its own view; zoom moves between them. Content comes from **seeds**; only edits and canon are stored. "Complete" means complete wherever the story goes. |
| Story Bible | Builders work before a Story Bible exists. **Export to Story Bible** writes builder data into the right sections through the ADR 043 line merge, with per-section review. Sections the builders can't fill get a visible **To fill** line, a Planner checklist and an 8-card brainstorm button per gap. |
| Exports | Characters: `.glb`, `.fbx` (rig and animations), front/side/back PNGs, a character-sheet poster, an MP4 turntable. Universe: an offline interactive planning map (single HTML file, everything visible, for the author) and printable map images (PNG/SVG at 6×9, 5×8, A5 and EPUB full page). |
| Templates | Shipped JSON in `resources/templates/` (already written: see section 3). Applying one copies it into the novel; shipped files are never edited at run time. |

---

## 1. What already exists in this folder (copy `repo/` into the Inkwright repo)

```
repo/electron/builders/schemas.cjs     zod schemas for templates (strict) and author data (loose)
repo/electron/builders/stats.cjs       stat resolution: race, hybrid, chimera, overlays, author, ledger
repo/electron/builders/templates.cjs   loader, cross-reference check, applyCopy, summary
repo/resources/templates/*.json        the template library (13 files + 12 skill files)
repo/scripts/validate-templates.mjs    prints the library summary or every problem
repo/test/builders.test.mjs            11 tests (run against zod 4.6.7, vitest 5, fast-check 4)
repo/docs/HANDOFF-BUILDERS.md          this file
repo/docs/{DATA-MODEL,STORY-BIBLE-EXPORT,UNREAL-STUDIO,UNIVERSE-GENERATOR,RESEARCH}.md
repo/docs/adr/047–053                  ADR drafts for these milestones
repo/docs/examples/chimera-mc-sheet.json  example chimera character sheet
tools/gen/*.py                         Python generators that write the template JSON (edit, then build_all.py)
studio/                                Inkwright Studio scaffold (Unreal Python scripts, sample sheet)
```

Checked before handing over: `eslint` clean with the repo's config, `tsc` loose clean, `stats.cjs` and
`schemas.cjs` clean under the strict settings (add them to `tsconfig.strict.json`), tests green.
Not checked: `npm run check` in the real repo (do that first, PR 1). The Unreal scripts are untested drafts for the
spike (PR 12); API names come from the UE 5.8 docs.

---

## 2. Target layout

```
electron/builders/            schemas, stats, templates, sheets (CRUD), story-bible export, gaps, describe (AI patch)
electron/builders/powers.cjs  power systems and skills for a novel; recommendations; clash checks
electron/world/               world tree store, seeded generators (galaxy, system, planet, region), populate, travel
electron/world/worker.cjs     generator worker (planet cells run off the main thread)
electron/studio/              Unreal Studio bridge: detect, launch, Remote Control client, job queue
src/views/Cast.jsx            Cast Builder (React.lazy)
src/views/Powers.jsx          Power system editor and skill trees (React.lazy, uses @xyflow/react)
src/views/Universe.jsx        Universe Builder (React.lazy)
src/three/                    three.js viewers (character, galaxy, system, planet); own lazy chunk
studio/ (separate repo)       Inkwright Studio Unreal project
```

Novel folder additions (all Inkwright-only data under `.margin/inkwright/`, every file has `schemaVersion`):

```
.margin/inkwright/cast/<id>.json            character sheets
.margin/inkwright/powers/system.json        the novel's power system (copied from a template, then edited)
.margin/inkwright/powers/skills.json        the novel's skill library
.margin/inkwright/races.json                races and overlays the novel uses (copied, then edited)
.margin/inkwright/world/<id>.json           world nodes (seed + edits + canon)
.margin/inkwright/builder-base/             last rendering of each Story Bible section (merge base, ADR 043)
Art/Characters/<name>/3D/                   exports: .glb, .fbx, PNGs, MP4, each with a sidecar .json
Art/Maps/                                   printable maps and the interactive planning map
Reference Material/World/                   Markdown summaries of canon places for Margin and Obsidian
```

Rename/delete safety: character sheets are keyed by id, not chapter path. Any store that holds chapter paths
(for example an MC path stop linked to a chapter file) must be added to `Novel.movePathEverywhere`.

---

## 3. The template library (done)

| File | Holds |
| --- | --- |
| `stats.json` | 8 stats, scale 0–100 with examples, derived values (health, stamina, energy pool …) |
| `races.json` | 55 races (male and female presets each, MetaHuman and MakeHuman targets) and 14 overlays (vampire, lich, soulless vessel, reincarnated …) |
| `traits.json` | 114 traits and 61 handicaps with mechanical effects |
| `parts.json` | 83 race parts (ears, horns, tails, wings, skins, eyes, lower bodies) with how to build each in Unreal and three.js and a difficulty |
| `anatomy.json` | 36 organs, 16 skeleton variants, 10 mana-channel layouts (incl. `chimera-grafted` and `soul-anchors`) |
| `power-systems.json` | 12 systems with energy, conduits, ranks, affinities, rules, stat links, growth, costs, hooks and pitfalls |
| `skills/<system>.json` | 453 skills with rank, cost, effect, limits, prerequisites and evolutions |
| `laws.json` | 38 physical and metaphysical laws, 8 presets |
| `cosmologies.json` | 10 cosmology templates with layers and connections |
| `space.json` | 30 biomes, 36 celestial types (stars, planets, moons, galaxies), 8 energy-density levels |
| `population.json` | 12 settlement tiers, 23 polities (tribe to galactic council), 20 organisations, 26 relation types |
| `hooks.json` | 35 opportunity hooks for the MC |
| `outfits.json` | 32 outfits including the non-removable base layer |

Edit templates through `tools/gen/*.py` and run `python3 tools/gen/build_all.py`, or edit the JSON directly and
delete the generator. Either way `npm test` validates them.

---

## 4. Milestones

Each numbered item is one PR (< 400 changed lines where possible; the template JSON in PR 2 is data, say so in the
PR). Each PR: failing test first where it fixes or adds behaviour, ADR for every decision, `npm run check` green,
tour chapter + help page at the end of each milestone.

### M12 — Foundations (data only)

1. **Builder schemas and stat rules.** Copy `electron/builders/{schemas,stats}.cjs` and `test/builders.test.mjs`
   (the template tests are skipped until PR 2: guard with `test.skipIf(!fs.existsSync(dir))`). Add both modules to
   `tsconfig.strict.json`. ADR 047 (data first) and ADR 048 (stat rules).
   *Done when:* `npm run check` green; stat tests pass.
2. **Template library.** Copy `resources/templates/`, `electron/builders/templates.cjs`,
   `scripts/validate-templates.mjs`; remove the skip. Make sure electron-builder ships `resources/**` (it does today).
   ADR 049. *Done when:* the test validates every file and reference; the installer contains the templates.
3. **Sheets store and bridges.** `electron/builders/sheets.cjs`: list/read/write/delete character sheets through
   `Novel.store` (loose schema, unknown keys kept). Bridges: sheet ↔ codex entry (two-way; codex `age` and
   `appearance` filled from the sheet; author edits to the codex win), stats per chapter from the ledger
   (`at.ledger`, `at.integration`), sheet → `stat-status` block via `stats.statBlock`. IPC: `cast.list`,
   `cast.get`, `cast.save`, `cast.delete`, `cast.resolve(id, chapter)`.
   *Done when:* a sheet round-trips through a temp novel folder; deleting a sheet leaves the codex entry; tests cover
   the ledger override and a codex conflict.

### M13 — Cast Builder without 3D

> Status (15 Dec 2026, ADR 056): items 4 and 5 are done (#89, #90) and form the data layer. The author makes the
> choices in Studio, so M15 comes next. Items 6 and 7 stay and wait until the Studio choices (item 14b) work; the
> per-novel stat-rule setting from item 5 is dropped for now.

4. **Cast view.** `src/views/Cast.jsx` (lazy): character list, sheet tabs (Identity, Ancestry, Body, Look, Anatomy,
   Stats, Traits & handicaps, Skills, Relations, Notes), chapter slider for stats. The stat panel shows the
   breakdown (`resolve().breakdown`) on hover. Text sizes per HANDOFF 0.3. *Done when:* e2e test creates a
   character, changes ancestry, sees stats update.
5. **Races, overlays, hybrids, chimeras.** Race picker with male/female preset, overlays, ancestry shares, the
   chimera region editor (a body outline with regions to assign), soul race, integration slider, the per-novel
   stat-rule setting (default: author decision above). *Done when:* the chimera example from the tests can be built in
   the UI and the numbers match.
6. **Create from description.** `electron/builders/describe.cjs`: prompt Claude (guard purpose
   `cast-from-description`; explicit chapters never sent) or the local helper; parse a JSON patch with zod; clamp to
   ranges; return a per-field diff for review, like Draft Review. Include the race list and part ids in the prompt,
   not the whole library. *Done when:* recorded-answer test (replay provider) produces a valid patch; an invalid
   answer gives a plain-sentence error.
7. **Import cast from the Story Bible and codex.** Build draft sheets for characters already known (name, age,
   appearance text, race guess) for the author to review. *Done when:* the sample novel's cast imports.

### M14 — Power systems and skills

8. **Power system editor.** Forms for energy, conduits, ranks, affinities, rules, stat links, growth, costs.
   Start from one or more templates (combine: e.g. LitRPG on top of cultivation). *Done when:* applying a template
   copies it into `.margin/inkwright/powers/system.json` and edits persist.
9. **Graph view.** The system as an @xyflow graph (energy → conduits → ranks → affinities → rules). Rule check:
   opposed affinities, rank order, missing skill library.
10. **Skills and skill trees.** Per character: known / learning / planned / locked / lost, with chapter ranges,
    stored on the sheet (`skills[]`); the novel's skill library in `powers/skills.json`. Tree view with
    prerequisites and evolutions; timeline strip under it. Growth-path view against the arc plan.
11. **Recommendations and checks.** Filter the library by hard prerequisites (rank, stats, traits, affinities,
    skills), then ask Claude/helper for 8 skill cards (reuse the brainstorm card UI) with why, when and risk.
    Clash checks (a skill breaking a power-system rule or a handicap). Canon guard rule: a skill used in a chapter
    before its `fromChapter`. *Done when:* the recommendation returns only eligible skills; the canon guard flags the
    seeded test chapter.

### M14b — Builder-first Story Bible

11a. **Export to Story Bible.** `electron/builders/storyBible.cjs` renders builder data into sections (see
    `docs/STORY-BIBLE-EXPORT.md`), merges each section line by line against `.margin/inkwright/builder-base/`
    (reuse `merge3` with `lines`, ADR 041/043), shows a per-section review, writes through `Novel.write`.
11b. **Gaps.** "To fill" lines, the Planner checklist (jump to each gap), and an 8-card brainstorm button per gap
    that uses builder data as context. *Done when:* a novel started only in the builders exports a Story Bible with
    marked gaps; editing the Story Bible by hand and exporting again keeps the author's lines.

### M15 — Inkwright Studio (Unreal + MetaHuman) and the light viewer

12. **Spike (one week, no merge).** Follow `docs/UNREAL-STUDIO.md` §2. Prove: (a) the MetaHuman Python API sets body
    constraints and face/skin values from a JSON sheet; (b) Inkwright reaches the editor over the Remote Control API
    and gets a status back; (c) VRAM fits with the writer model unloaded; (d) a `.glb` export opens in Blender.
    Write the result as ADR 050. If (a) or (b) fails, the three.js viewer becomes the main 3D view and the plan
    for M15 shrinks to PRs 17–18. Also prove (e, ADR 056): a change in a Studio panel reaches Inkwright, which saves
    the sheet, and the model shows it.
13. **Studio project + bridge.** The `studio/` scaffold becomes its own repo. `electron/studio/`: detect UE (Setup
    Check, like ComfyUI), launch Studio with the novel's sheet folder, Remote Control client (HTTP 30010 /
    WebSocket 30020), GPU-queue phase "3D studio" (unload writer and ComfyUI models first). Studio watches the sheet
    file and pushes edits back over the bridge; Inkwright writes them (Studio never writes novel files itself).
14. **Sheet → MetaHuman.** Map body presets (`metahuman` constraint targets), face values, skin, eyes, hair,
    outfit; race presets; coverage outfit always on. Verify constraint names against the live API and update
    `races.json` presets if they differ.
14b. **Choices in Studio (ADR 056).** A Studio panel (Editor Utility Widget) for race and male/female preset,
    overlays, parts, the soul's race and integration; chimera body regions painted on the 3D body (click a part with
    a race picked, like the Cast view's outline). Each change goes over the bridge to Inkwright, which checks it with
    `CharacterSheet`, saves it and returns the stats (`cast.preview`) for the panel. *Done when:* the chimera example
    built in Studio saves the same sheet as the Cast view test and the panel shows the same numbers.
15. **Fantasy parts in Unreal.** Ears (morph or skinned mesh), horns, tails, wings, scales, fur grooms, glow
    materials. Use `parts.json` `unreal.method` and `difficulty`; ship easy parts first. Non-humanoid bodies last.
16. **Inner layers and alive.** X-ray skeleton, organs, mana channels drawn from `anatomy.json` layouts (glowing
    splines through node positions), idle animation, breathing, blinking, poses, cast line-up.
17. **three.js fallback viewer.** `tools/makehuman-to-gltf/` converts MakeHuman CC0 base mesh, targets and skeleton
    into one `.glb` with morph targets (offline script, output as a release asset downloaded on first use with a
    SHA-256 check). `src/three/CharacterView.jsx` binds sheet values to morphs. Pause rendering when hidden or when
    the GPU queue runs. Budget test: start-up JS unchanged.
18. **Book illustrations.** Studio renders stills; optional ComfyUI pass for painted styles. Image safety rules
    (adults only, SFW) apply to both.

### M16 — Universe core

19. **World tree.** `electron/world/store.cjs`: nodes with `seed`, `generator` (id@version), `laws` (overrides),
    `edits`, `canon`. Law inheritance (child inherits parent laws unless overridden). Universe/plane diagram view.
20. **Space views.** Galaxy point cloud (seeded spiral or elliptical), star system orbits (schematic or to scale),
    from `space.json` celestial types. Zoom hands off between scales.
21. **Planet generator.** `docs/UNIVERSE-GENERATOR.md`: Fibonacci sphere cells → plates → elevation → climate →
    biomes → rivers, in `electron/world/worker.cjs`. Same seed + version = same planet (test). Globe view with LOD.
22. **Region maps and Azgaar import.** 2D region map with borders, roads, settlements. Tolerant importer for
    Azgaar full JSON (fixtures from real exports; unknown fields ignored).
23. **Populate.** Races by habitat (`races[].habitats` vs biomes), settlement tiers by habitability, polities and
    relations, energy-density overlay. Works at planet, system and galaxy scale.

### M17 — Story integration

24. **Relationship graph.** Extend the story graph: characters, factions, polities; typed, time-dependent links
    (`population.json` relation types, `fromChapter`).
25. **MC path.** Stops across scales, each with place, chapter range and goal; links to roadmap events. Travel
    time from distance and method; warning when a chapter skips impossible distances.
26. **Opportunities and canon.** 8 MC hook cards per place (templates in `hooks.json` + Claude); canon places become
    codex entries; Markdown summaries in `Reference Material/World/`.

### M18 — Exports

27. **Character files.** `.glb` (glTF exporter with skin weights, morph targets, animation) and `.fbx` from
    Studio; sidecar JSON (sheet version, date, settings, licence note).
28. **Pictures and turntable.** Front/side/back renders, poster (sheet stats, traits, handicaps laid out by the
    app, not drawn by a model), MP4 turntable via Movie Render Queue. Minor gate applies.
29. **Interactive planning map.** One offline HTML file (no network), zoom universe → settlement, layers.
30. **Printable maps.** PNG/SVG at book and EPUB sizes, wired into `book.cjs`.

---

## 5. Safety and privacy (unchanged rules, applied to the builders)

- `claudeGuard`: description-to-model and recommendations send builder data, never explicit chapter text.
- Minor gate: numeric age on every sheet; under 18 → no posed renders, pictures, turntables or ComfyUI images.
- Coverage: the `base-layer` outfit is always on and cannot be removed; there is no setting to remove it.
- No telemetry; Studio talks only to `127.0.0.1`.
- Licences: never commit MetaHuman assets or generated characters to the public Inkwright repo.

## 6. Open questions to ask the author (when the related PR starts)

1. ~~Studio: is installing Unreal Engine 5.8+ with MetaHuman Core Data (tens of GB) on the desktop fine? (PR 12)~~
   The author wants the choices made in Unreal (ADR 056). The install needs the author's Epic account and licence:
   the author installs it; the spike starts when Unreal opens.
2. Which races must look right first? Proposed order: human, elves, dwarf, orc, beast-kin, dragonkin, fiend,
   homunculus/chimera parts. (PR 15)
3. Integration speed for the chimera MC: by chapters, by events (anchor binding), or both? (PR 10)
4. Universe scale for the first novel: one planet, one system, or a galaxy? (PR 19)
