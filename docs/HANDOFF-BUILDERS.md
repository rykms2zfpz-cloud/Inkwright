# Handoff: Story Setup Wizard, Cast Builder (with psychology), Voice Lab, Power Systems, Inkwright Studio and Universe Builder

For a coding agent working on Inkwright. This file, which used to hold only M12–M18, now also holds the
separate "Story Setup Wizard" handoff (merged here on 16 Dec 2026, with the author's new requests of the same day).
Read `CLAUDE.md`, `AGENTS.md` and `docs/HANDOFF.md` Part 0 first; their rules still apply.

**Precedence:** `docs/HANDOFF.md` Part 0 > `AGENTS.md` / `CLAUDE.md` > section 0 of this file > the rest of this file.
When anything conflicts, follow the higher one, note the conflict in the ADR and tell the author.

**Map of this file**

| Part | What | Status |
| --- | --- | --- |
| 0 | Binding decisions and the order of work | read first |
| A | Story Setup Wizard (genre → system → ladder → arcs → universe → length → review) | done, A1–A16 (ADR 057, 058); leftovers are step 3.4 of `PLAN-OPEN-NOTES.md` |
| B | Cast psychology: profiles for the main cast, a library of real and fiction-only traits, plausibility warnings | done, B1–B5 (ADR 059) |
| C | Voice Lab: learn an author's voice from `.epub` files, fine-tune the local writer, preset voices | done, C1–C8 (ADR 060); a full training run on the real GPU is not tried yet |
| D | Builders M12–M18: Cast, Power systems, Studio (Unreal + MetaHuman, race assets), Universe, Exports | M12, M13 items 4–5 and M15 items 12–15, 14b and 15a (first version) done; M13 items 6–7, M14 and M14b done on 22 Dec; open: rest of M15, M16–M18 |
| E | All open questions in one list | ask before the PR that needs them |

Section numbers inside a Part (for example "§9.9" inside Part A) refer to that Part.

---

## 0. Binding decisions and order of work

### 0.1 Order of work (author, 16 Dec 2026)

> **Replaced on 22 Dec 2026** by the phases in `docs/PLAN-OPEN-NOTES.md`: M13 items 6–7, M14 and M14b first, then M16–M18, and the
> rest of Studio (M15) last. Parts A, B and C below are finished.

1. **Part A, Story Setup Wizard**, PRs A1–A16. It does not depend on Unreal, so it ships first.
2. **Part B, Cast psychology**, PRs B1–B5. B4 plugs into the wizard's "Characters and tropes" step (A15) and the
   Cast view.
3. **Part C, Voice Lab**, PRs C1–C8. C1–C3 run without installs; C4 onwards needs the author to approve the
   training tool install (Part E).
4. **Part D, M15 onwards** once the author has installed Unreal Engine 5.8+ with MetaHuman. M16 (universe core) may
   start earlier because it does not need Unreal.

Each PR updates `docs/NEXT-SESSION.md` with what was done and what comes next.

### 0.2 Decisions (author, 15 Dec 2026, extended 16 Dec 2026)

| Topic | Decision |
| --- | --- |
| Order | **Data first, 3D second.** Character sheets, races, power systems, skills, psychology and the world tree are validated JSON; every view (2D, three.js, Unreal) is computed from that data. |
| Realism | The realistic 3D view looks like a modern RPG character creator (Cyberpunk 2077 level), **not** ComfyUI pictures. It is built with **Unreal Engine 5.8+ and MetaHuman**. |
| Studio window | The realistic creator is a separate app window, **Inkwright Studio** (the Unreal Editor running a small Inkwright project), where the author designs and views a character. Studio and Inkwright share the character sheet over a local bridge. No Pixel Streaming. |
| Where choices are made | **In Inkwright Studio** (ADR 056): race, presets, overlays, parts, chimera body regions, soul race, integration and sliders are picked in Studio, where the model changes at once. The sheet stays the data underneath: Inkwright checks and saves every change. The Cast view stays as the data editor and fallback. |
| Race assets (16 Dec) | Non-human races and parts are made as real game assets: modelled or sculpted in a DCC tool (Blender; Maya/ZBrush if the author has them) or brought in from Character Creator 5 (FBX / Auto Setup), then imported into Unreal as **Skeletal Meshes that share a compatible skeleton or are retargeted** to it. The exported models should look like the textured, rigged, game-ready models of Tripo Studio (see Part D, M15 item 15a). |
| Fallback | A light three.js viewer (MakeHuman CC0 body) inside Inkwright works without Unreal, while the GPU is busy writing, and for universe views. Lazy-loaded. |
| Description to model | Claude (or the local helper in `local-only` mode) turns a description into a JSON patch of sheet values (race, sliders, parts, colours, traits, psychology). zod checks it, values are clamped, the author accepts or rejects each change. A description or concept image may become a **starting mesh** through a local open image-to-3D model, always cleaned up, retopologised and rigged in Blender before Unreal (author left the route to the agent, 16 Dec 2026; ADR 061). |
| Stats | Eight stats (STR AGI VIT INT WIS PER CHA MAN). **Human baseline 10 in every stat.** Races add modifiers. |
| Hybrids | Without body regions: race modifiers averaged by share. |
| Chimeras | With body regions: physical stats from the race of the part that drives them; INT, WIS, CHA from the soul; an integration penalty on body stats shrinks as integration (0…1, per chapter in the ledger) rises. Implemented in `electron/builders/stats.cjs`. |
| Psychology (16 Dec) | Every main-cast character gets a **psychological profile** built from a library of real traits and conditions plus fiction-only types (yandere, tsundere …). The goal is a complete "how to portray this character" description. Unrealistic combinations get an advisory warning that the author can dismiss (Part B). |
| Voice Lab (16 Dec) | The author can upload one or more `.epub` files by one author; Inkwright mines scenes by type, fine-tunes the local writer model with a LoRA adapter, shows generated vs original scenes side by side and, if accepted, saves a **preset voice** named after the book and the base model. Preset voices are picked in the Story Bible's Voice section and load the adapted writer (Part C). Everything stays on the PC. |
| Coverage | Every character always wears clothing that covers explicit parts (`base-layer` outfit, not removable). No explicit anatomy is modelled. Characters under 18: no posed renders, pictures or turntables (same rule as portraits, ADR 005/016). Default view is clothed. |
| Universe | A tree of scales: universe → plane → galaxy → sector → system → body → region → settlement → site. Each scale is its own view; zoom moves between them. Content comes from **seeds**; only edits and canon are stored. "Complete" means complete wherever the story goes. |
| Universe in Studio (16 Dec) | In Studio the universe should end up feeling like **SpaceEngine**: one seamless, flyable universe from galaxy down to a planet's surface, but with magic as a physical layer (energy density, planes, ley lines, portals, laws that differ per plane). Inkwright stays the generator; Studio renders the same seeds (Part D, M16a). |
| Story Bible | Builders work before a Story Bible exists. **Export to Story Bible** writes builder data into the right sections through the ADR 043 line merge, with per-section review. Sections the builders can't fill get a visible **To fill** line, a Planner checklist and an 8-card brainstorm button per gap. The wizard (Part A) writes only catalog values and list items, never sections. |
| Exports | Characters: `.glb`, `.fbx` (rig and animations), front/side/back PNGs, a character-sheet poster, an MP4 turntable. Universe: an offline interactive map in the style of **universemap.net** (single HTML file, continuous zoom across scales, everything visible, for the author) and printable map images (PNG/SVG at 6×9, 5×8, A5 and EPUB full page). |
| Templates | Shipped JSON in `resources/templates/` (builders) and `resources/story-setup/` (wizard). Applying one copies it into the novel with `fromTemplate: {id, version}`; shipped files are never edited at run time. |

---

# Part A — Story Setup Wizard (ADR 057, next)

Merged from the wizard handoff (research report "Wizard turns bestseller research into Blueprints", 16 Dec 2026). "PR n" in this Part is PR **A n** in the overall order. Section numbers (§2, §9.9 …) refer to this Part. The "Characters and tropes" step (PR 15) links to the psychology library of Part B.

## 0. Context and goal

Inkwright is the author's Electron 45 + React 19 (plain JSX, `checkJs`) novel-writing app. Claude acts as director and planner, and a local Ollama or KoboldCpp model acts as writer and helper. Planning today works like this. `plan.start` creates `.margin/setup.json` through `planner.fresh()`. A Claude-driven planner then asks one question per card (`planner.turn`). On every card except the first, the 8-card brainstorm (`electron/core/brainstorm.cjs`: 4 Claude cards plus 4 local-helper cards) can propose ideas, and "Use this" writes the result back as an `[ANSWER]`. `planner.writeDocs` renders `Story Bible.md`, `Style Guide.md` and `Series Planning.md` from `setup.json` (`values` keyed by catalog fields, `lists` keyed by catalog list ids; see `electron/core/catalog.cjs`).

**Goal.** Add an interactive, pre-brainstorm **Story Setup Wizard**. It is a series of scripted pop-up steps with pre-selected answers:

genre → genre-specific sub-decisions (for example the LitRPG system type), power-ladder skeleton, structure and arcs (selectable and re-orderable by drag and drop) → universe type → length-based suggestions → review.

Every decision is backed by a **template library** compiled from bestseller research. Authors can mix, match and customise entries. A **compatibility engine** knows how choices interact; for example, a 10,000,000+ word story should not normally be set in one world with little regional breadth. The result is a **Story Blueprint** that:

1. seeds empty `setup.json` catalog fields and lists (so the Story Bible fills immediately),
2. is injected, within a token budget, into the planner's system prompt and `[START]` message,
3. gives the 8-card brainstorm topic-relevant "decided so far" context.

**Priority.** This comes **before** the Unreal Engine / Inkwright Studio work (M15, PRs 12–18 in Part D). That work is blocked until the author installs UE 5.8+ and MetaHuman anyway. Update `docs/NEXT-SESSION.md` so the next session continues with this plan, and record it as ADR 057.

---

## 1. Read first, and follow the repo's conventions (binding)

Read, in this order: `CLAUDE.md`, `AGENTS.md`, `docs/HANDOFF.md` **Part 0** (binding), `docs/NEXT-SESSION.md`, `docs/DATA-MODEL.md`, `docs/adr/049-template-library.md`, `docs/adr/000-template.md`, `docs/STORY-BIBLE-EXPORT.md`, `docs/MARGIN-FOLLOWUPS.md`.

Then skim these code files. Line numbers are from commit `bc5d53d` and may have moved:

| File | Why |
|---|---|
| `electron/core/catalog.cjs` (fields L10-72, lists L74-105, topics L107-139) | the only valid seed targets |
| `electron/core/planner.cjs` (system L36-68, set/upsert L132-151, apply L191-209, turn L211-259, answerAction L262-279, render L364-403, writeDocs L527-553, fresh L122-130) | where the Blueprint plugs in |
| `electron/core/brainstorm.cjs` (header L1-18, cardPrompt L44-53, generate L112-137, label L143-155, merge L194-225) | brainstorm context and the "creativity first" contract |
| `electron/ai/brainstormDeps.cjs` | local helper: `num_ctx 8192`, `num_predict 900` |
| `electron/main.cjs` (templateLibrary L105-107, brainstormContext L257-264, library.create L708-720, plan.start L786-792, brainstorm.* L801-823) | IPC `api` object |
| `electron/builders/schemas.cjs`, `electron/builders/templates.cjs` (loadAll L15, index L47, crossCheck L91, applyCopy L173) | zod pattern and template loader |
| `electron/core/knowledge.cjs` (genreModules L35) and `resources/knowledge/workflow.md` (L80+, `### Genre modules`) | genre modules `M_*` |
| `resources/templates/power-systems.json`, `laws.json`, `cosmologies.json` | ids to link to |
| `electron/core/novel.cjs` (L78-100: load, store, readData, writeData) | the only allowed write path |
| `src/views/Planner.jsx` (pre-start L73-90, Brainstorm mount L136), `src/views/Home.jsx` (create L9-70), `src/components/Brainstorm.jsx`, `src/components/Wizard.jsx` (onboarding, NOT this feature), `src/App.jsx` (lazy views) | UI patterns |

**Conventions you must follow:**

- **One feature per PR, under ~400 changed lines.** Split content packs per genre. If a pure-data PR cannot stay under the limit, say so in the PR body and ask the author first.
- **An ADR for each feature.** The next free number is **057** (047–053 are reserved for the Builders plan). Use `docs/adr/000-template.md`. ADR 057 is the wizard itself. Later PRs that make a real decision (for example user templates) take 058, 059 and so on.
- **Failing test first for every fix.** For features, write the unit test with the module.
- **AI calls are injected as deps** (as in `brainstorm.cjs`), so everything runs offline in Vitest with the fakes in `test/fakes/`.
- **IPC names are `area.verb`**, added to the `api` object in `electron/main.cjs`, called from the renderer with `call('name', …)`.
- **Lazy views and components** (`React.lazy`), as in `src/App.jsx`. The wizard must be its own chunk, because `npm run check` runs `scripts/budget.mjs`.
- **zod 4 schemas**: strict for shipped templates, loose for author data, `schemaVersion: 1`. Add new backend modules to `tsconfig.strict.json`.
- **Any `.margin` shape change needs a migration, a backup and a test.** This plan avoids shape changes. It never adds keys to `.margin/setup.json`, and it puts all wizard data under **`.margin/inkwright/`**.
- All writes go through `Novel.*` (atomic, with history). Never overwrite author text. Seed only empty fields.
- Plain-English, author-facing error sentences. An empty `catch {}` needs a "why" comment.
- No new dependency without a one-line reason in the PR. `docs/NEXT-SESSION.md` also says **ask the author before installs or downloads**, so ask before `npm install`.
- Never touch the author's real novels folder. Do not release. Do not touch Studio/Unreal files.
- **`npm run check` must pass before every push** (lint + typecheck + test + build + budget). Run `npm run e2e` when a PR changes UI or tours. Report the result.
- Standing approval (NEXT-SESSION): open the PR and self-merge when ubuntu, windows and e2e are green.

---

## 2. Verify first: unchecked items from the research (PR 1)

The repo survey could not confirm these points. Check each one and write the answer into ADR 057 under "Context". Do not guess.

1. **Does Margin accept unknown keys in `.margin/setup.json`?** Look in `docs/MARGIN-FOLLOWUPS.md` and any Margin notes, and grep for the setup schema. Whatever you find, the plan stays the same: no new `setup.json` keys. All wizard data goes to `.margin/inkwright/blueprint.json`. If Margin does validate keys, record which ones.
2. **How does `templates.loadAll(dir)` handle an unknown `.json` file** in `resources/templates/`? Does it throw, skip, or need a kind entry? Does it recurse into sub-folders (it reads `skills/`)? Write a small Vitest that runs `loadAll` on a temp copy containing an extra unknown file, and record the behaviour. The plan puts the wizard library in its own folder, **`resources/story-setup/`**, with its own loader, so `loadAll` is never affected. Confirm that this is safe.
3. **The Export-to-Story-Bible mismatch.** `docs/STORY-BIBLE-EXPORT.md` (M14b, not implemented; no `electron/builders/storyBible.cjs` exists) plans headings like `## Premise`, `## Races and peoples` and `## Power system`. These differ from the current numbered template (`## 1. Series core` … `## 16. Decisions log`) that Margin checks. The wizard must not write sections. It writes only catalog values and list items, which `planner.render` puts into the numbered template. Record the mismatch in ADR 057 and ask the author which heading scheme M14b should use (open question Q10).
4. **IPC prefix collisions.** Grep `electron/main.cjs` for `'blueprint.` and `'setup.`. The plan uses `blueprint.*`. If it is taken, pick `storySetup.*`.
5. **Packaging.** Find how `resources/` ships (the electron-builder config in `package.json` "build" or `electron-builder.yml`: `files` / `extraResources` / asar) and how `templateLibrary()` (main.cjs L105-107) resolves the folder at runtime. `resources/story-setup/` must ship and resolve the same way in dev and in the installed app.
6. **`s.edited` / `s.changed` semantics in `planner.cjs`.** Find out how they drive `[EDITED]`. Seeding values before `[START]` must not produce spurious `[EDITED]` messages. Record whether seeded keys should be added to `edited` (the plan's default is **no**; the `[START]` message announces them instead).
7. **`novel.readData` / `writeData` paths.** Confirm that they can read and write `.margin/inkwright/blueprint.json`, and check how `.margin/inkwright/brainstorm/<topic>.json` is written today. Follow that pattern.
8. How `knowledge.genreModules()` returns module ids (YAML text, or parsed objects). The loader's cross-check needs the list of `M_*` ids.

---

## 3. Architecture at a glance

```
resources/story-setup/            shipped library (strict JSON, versioned)
  genres.json systems.json ladders.json arcs.json universes.json lengths.json
  structures.json archetypes.json tropes.json rules.json steps.json
electron/builders/schemas.cjs     + strict StorySetup item/rule/step schemas, loose Blueprint schema
electron/core/storySetup.cjs      load(dir) → {items, byId, byKind, hash}; crossCheck(lib, builderLib, moduleIds)
electron/core/setupRules.cjs      facts(bp, lib); evaluate(cond, facts); run(rules, facts, dismissed) → events; scores()
electron/core/blueprint.cjs       fresh(), load(novel), save(novel, bp), compile(bp, lib, opts), seeds(bp, lib)
electron/main.cjs                 IPC blueprint.library/get/save/check/preview/saveTemplate; plan.start {blueprint:true}
electron/core/planner.cjs         system(s, extra) adds STORY BLUEPRINT; answerAction adds the blueprint to [START]
electron/core/brainstorm.cjs      cardPrompt accepts a blueprint slice in DECIDED SO FAR; label gets rule checks
src/components/StorySetup.jsx     lazy shell: step rail, step host, footer, warnings panel
src/components/SetupCards.jsx     card grid + preview + customise
src/components/SetupLadder.jsx    tier editor
src/components/SetupArcs.jsx      ordered arc list (dnd-kit + Move buttons) + length bar
src/components/SetupReview.jsx    review + length suggestions
src/storySetup.js                 pure renderer helpers (undo stack, reorder, length-bar maths)
.margin/inkwright/blueprint.json  the author's Blueprint (draft or applied)
<userData>/story-setup/templates/*.json   author-made templates, global (PR 16, ADR 058)
```

The rule engine runs only in the main process. The renderer calls `blueprint.check` (debounced to about 150 ms) on each change and gets `{ warnings, visibleSteps, scores, facts }` back. This keeps one copy of the logic, and CJS stays out of the renderer.

---

## 4. Data model

### 4.1 Library file format

Each file in `resources/story-setup/` looks like this:

```json
{ "kind": "arc", "libraryVersion": 1, "items": [ { "...": "..." } ] }
```

`steps.json` holds step items and `rules.json` holds rule items; they use their own schemas (4.3, 4.4). The loader computes a content hash (sha256 of the canonical JSON of all files) as `libraryHash`.

### 4.2 Template item schema (sketch, zod 4, CJS; adjust to the real zod 4 API)

Never use open maps (`z.record`) anywhere. Use `{key, value}` arrays instead, because LLM structured-output schemas handle free-form maps poorly. This lets the same schema constrain AI-proposed templates later.

```js
// electron/builders/schemas.cjs (additions)
const { z } = require('zod');
const Id = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);       // "arc.tutorial"
const KV = z.strictObject({ key: z.string().min(1), value: z.string() });
const Source = z.strictObject({ title: z.string().min(1), url: z.string().url().optional() });
const Range = z.strictObject({ min: z.number().int().nonnegative().optional(),
                               max: z.number().int().positive().optional(),
                               typical: z.number().int().positive().optional() });
const Slot = z.strictObject({
  key: z.string(), label: z.string(),
  type: z.enum(['text', 'number', 'select', 'multiselect', 'ordered']),
  options: z.array(z.string()).optional(),
  default: z.union([z.string(), z.number(), z.array(z.string())]).optional(),
  aiFill: z.boolean().default(true),        // may the brainstorm invent it if blank?
});
const Ai = z.strictObject({
  priority: z.number().int().min(0).max(100),               // higher = included first
  mode: z.enum(['always', 'relevant', 'never']),            // Novelcrafter-style inclusion
  snippet: z.string().max(400),                             // English; may contain {slotKey}
});
const Links = z.strictObject({
  modules: z.array(z.string()).default([]),                 // workflow.md M_* ids
  lawPreset: z.string().optional(),                         // laws.json presets[].id
  powerSystems: z.array(z.string()).default([]),            // power-systems.json ids
  cosmologies: z.array(z.string()).default([]),             // cosmologies.json ids
});
const base = {
  id: Id, version: z.number().int().min(1),
  name: z.string().min(1).max(60), summary: z.string().max(160), details: z.string().max(1500).default(''),
  evidence: z.enum(['research', 'convention', 'proposal']),
  sources: z.array(Source).default([]),
  examples: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  genres: z.array(Id).default([]),                          // where it fits; [] = any
  words: Range.optional(),
  pros: z.array(z.string()).default([]), cons: z.array(z.string()).default([]),
  requires: z.array(z.string()).default([]),                // "tag:litrpg" | "id:genre.cultivation"
  excludes: z.array(z.string()).default([]),
  affinity: z.array(z.strictObject({ tag: z.string(), weight: z.number().min(-3).max(3) })).default([]),
  links: Links.optional(),
  seeds: z.array(z.strictObject({ field: z.string(), text: z.string().max(600) })).default([]), // catalog value keys
  listSeeds: z.array(z.strictObject({ list: z.string(), fields: z.array(KV) })).default([]),    // catalog list ids
  slots: z.array(Slot).default([]),
  ai: Ai,
};
const Tier = z.strictObject({ name: z.string(), sub: z.array(z.string()).default([]), feat: z.string().optional() });
const Beat = z.strictObject({ id: Id, name: z.string(), purpose: z.string(), at: z.number().min(0).max(1), optional: z.boolean().default(false) });

const StoryItem = z.discriminatedUnion('kind', [
  z.strictObject({ ...base, kind: z.literal('genre'), parent: Id.optional(),
                   steps: z.array(Id).default([]), mode: z.enum(['portal-quest','immersive','intrusion','liminal']).optional() }),
  z.strictObject({ ...base, kind: z.literal('system'), crunch: z.enum(['crunchy','balanced','light']) }),
  z.strictObject({ ...base, kind: z.literal('ladder'), tiers: z.array(Tier).min(1),
                   cap: z.enum(['hard','soft','open']), energy: z.string().optional() }),
  z.strictObject({ ...base, kind: z.literal('arc'), words: Range,
                   placement: z.strictObject({ from: z.number().min(0).max(1), to: z.number().min(0).max(1), typical: z.number().min(0).max(1) }),
                   repeatable: z.boolean().default(false), prereqs: z.array(z.string()).default([]),
                   setsUp: z.array(z.string()).default([]), expands: z.boolean().default(false) }),
  z.strictObject({ ...base, kind: z.literal('universe'),
                   scope: z.enum(['city','region','continent','planet','realms','hidden','multiverse','tower','dungeon','galaxy','vr','postapoc','academy','isekai']),
                   worlds: z.number().int().min(1), regions: z.number().int().min(1), checklist: z.array(z.string()).default([]) }),
  z.strictObject({ ...base, kind: z.literal('length'), words: Range, deep: z.boolean(),
                   settings: Range, arcs: Range, wordsPerTier: Range.optional() }),
  z.strictObject({ ...base, kind: z.literal('structure'), beats: z.array(Beat).min(3),
                   fit: z.array(z.enum(['standalone','serial','track'])) }),
  z.strictObject({ ...base, kind: z.literal('protagonist') }),
  z.strictObject({ ...base, kind: z.literal('antagonist') }),
  z.strictObject({ ...base, kind: z.literal('theme') }),
  z.strictObject({ ...base, kind: z.literal('trope') }),
]);
```

Loader checks (`storySetup.crossCheck`). Each failure is a plain-English error naming the file and the id:

- ids are unique across all files
- `links.*` ids exist in the builder library and the module list
- `requires`/`excludes` `id:` targets exist
- `seeds[].field` is a key in `catalog.fields`
- `listSeeds[].list` is a key in `catalog.lists`, and its `fields[].key` values are that list's field keys
- every `evidence: "research"` item has at least one source
- `placement.from <= typical <= to`
- `words.min <= words.max`

### 4.3 Step schema (`steps.json`)

```js
const StoryStep = z.strictObject({
  id: Id, order: z.number().int(), title: z.string(), intro: z.string().max(300),   // the "script" text
  question: z.string(), pick: z.array(z.string()),     // item kinds offered, e.g. ["system"]
  multi: z.boolean().default(false), max: z.number().int().optional(),
  showIf: Cond.optional(), optional: z.boolean().default(false),
  nextLabel: z.string(),                               // destination-named button: "Continue to Universe"
});
```

### 4.4 Rule format (compatibility engine)

Rules use json-rules-engine's condition shape, but **do not add that package** (its last release was 7.3.1 in Feb 2025, and AGENTS.md rule 7 applies). Write a roughly 100-line evaluator.

```js
const Leaf = z.strictObject({ fact: z.string(),
  op: z.enum(['eq','ne','lt','lte','gt','gte','in','nin','contains','containsAny','containsNone','exists']),
  value: z.union([z.string(), z.number(), z.boolean(), z.array(z.string())]).optional() });
const Cond = z.lazy(() => z.union([
  z.strictObject({ all: z.array(Cond).min(1) }),
  z.strictObject({ any: z.array(Cond).min(1) }),
  z.strictObject({ not: Cond }),
  Leaf ]));
const StoryRule = z.strictObject({
  id: Id, version: z.number().int().min(1),
  evidence: z.enum(['research','convention','proposal']), sources: z.array(Source).default([]),
  severity: z.enum(['info','warn','conflict','auto']),   // 'auto' = sets a default, e.g. deep=true
  when: Cond, message: z.string().max(240), why: z.string().max(600),
  suggest: z.array(Id).default([]),                       // item ids to offer as fixes
  set: z.array(KV).optional(),                            // for 'auto' only
  topics: z.array(z.string()).default([]),                // catalog topics where label() may use it
});
```

Evaluator rules:

- A missing fact makes a leaf `false`. Never throw. In dev builds, log the unknown fact name; never log manuscript text.
- `run()` skips rules whose id is in `bp.dismissed`.
- Severities:
  - `conflict` comes from rules and from item `excludes`. It greys a card out with a reason. Advanced mode allows it.
  - `warn` and `info` appear in the warnings panel.
  - `auto` changes defaults only while the author has not touched that setting.

**Facts** (`setupRules.facts(bp, lib)` computes them; keep the names stable, because rules depend on them):

| Fact | Type | Meaning |
|---|---|---|
| `genre.primary` | string | primary genre id |
| `genre.all` | string[] | all chosen genre ids (primary + up to 2 secondary) |
| `tags` | string[] | union of tags of every selected item |
| `system.id`, `system.crunch` | string | chosen system and crunch dial |
| `system.modules` | string[] | UI modules ticked |
| `ladder.id`, `ladder.cap` | string | chosen ladder and cap type |
| `ladder.tiers` | number | number of top-level tiers after the author's edits |
| `arcs.count` | number | arcs in the list |
| `arcs.words` | number | sum of arc word estimates (author value, else `words.typical`, else the midpoint) |
| `arcs.ids` | string[] | template ids of the arcs (`fromTemplate.id`) |
| `arcs.misplaced` | string[] | arc ids whose position fraction is more than 0.25 away from `placement.typical` (position = cumulative words at the arc's midpoint ÷ `arcs.words`) |
| `arcs.expansions` | number | arcs with `expands: true` (ascension, multiverse, new region) |
| `arcs.wordsOff` | number | `abs(arcs.words − length.words) ÷ length.words` |
| `universe.id`, `universe.scope` | string | chosen universe |
| `universe.worlds`, `universe.regions`, `universe.floors` | number | after author edits (`floors` = 0 if undefined) |
| `length.words`, `length.tier` | number, string | target length and its tier id |
| `pov.count` | number | 1 = single POV |
| `cast.recurring` | number | author estimate (optional) |
| `cast.ages` | string | `adult` / `teen` / `mixed` |
| `romance.heat` | number | 0–5 (0 = no romance) |
| `romance.promise` | string | `hea` / `hfn` / `open` / `none` |
| `ending.tone` | string | `happy` / `bittersweet` / `ambiguous` / `tragic` |
| `tropes.want`, `tropes.avoid` | string[] | trope ids |

### 4.5 Blueprint (`.margin/inkwright/blueprint.json`, loose author data)

```js
const Ref = z.strictObject({ id: Id, version: z.number().int() });
const Pick = z.looseObject({ fromTemplate: Ref.nullable(), values: z.array(KV).default([]),
                             mode: z.enum(['chosen','brainstorm']).default('chosen') });
const Blueprint = z.looseObject({
  schemaVersion: z.literal(1), libraryHash: z.string(),
  status: z.enum(['draft','applied']), step: z.string(), updatedAt: z.string(),
  genres: z.array(z.looseObject({ fromTemplate: Ref, role: z.enum(['primary','secondary']) })).max(3),
  picks: z.array(z.looseObject({ step: z.string(), items: z.array(Pick) })),    // system, crossover, heat …
  ladder: z.looseObject({ fromTemplate: Ref.nullable(), tiers: z.array(Tier), cap: z.string(), costs: z.string().default('') }).nullable(),
  structure: Ref.nullable(),
  arcs: z.array(z.looseObject({ uid: z.string(), fromTemplate: Ref.nullable(), name: z.string(),
                                words: z.number().int().positive(), note: z.string().default('') })),
  universe: z.looseObject({ fromTemplate: Ref.nullable(), worlds: z.number().int(), regions: z.number().int(),
                            floors: z.number().int().default(0), note: z.string().default('') }).nullable(),
  length: z.looseObject({ words: z.number().int().positive(), chapterWords: z.number().int().positive(),
                          volumes: z.number().int().positive(), perWeek: z.number().optional() }),
  pov: z.number().int().min(1).default(1),
  cast: z.looseObject({ ages: z.enum(['adult','teen','mixed']).default('adult'), recurring: z.number().int().optional() }),
  romance: z.looseObject({ heat: z.number().int().min(0).max(5).default(0), promise: z.string().default('none') }),
  endingTone: z.string().default('bittersweet'),
  people: z.array(Pick).default([]),          // protagonist / antagonist / theme picks
  tropes: z.array(z.looseObject({ fromTemplate: Ref, stance: z.enum(['want','avoid']) })).default([]),
  unresolved: z.array(z.string()).default([]),   // step ids or slot keys left to the brainstorm
  dismissed: z.array(Id).default([]),            // rule ids the author accepted
  spark: z.string().default(''),                 // optional idea text from the review step
});
```

Copying follows ADR 049: a pick deep-copies the item's editable parts and stamps `fromTemplate: {id, version}`. When the library version is newer than the stamped one, the review step can offer "This template was updated. Review the changes?" without ever overwriting the author's edits. The renderer keeps the undo stack in memory only (last 50 states, Ctrl+Z). It is not persisted.

---

## 5. How the Blueprint feeds the planner and the brainstorm

All of this lives in `electron/core/blueprint.cjs` as pure functions, tested with fakes.

### 5.1 `seeds(bp, lib)`: fill the Story Bible without new keys

For each selected item, take `seeds[]` and `listSeeds[]`, substitute slot values, and add derived seeds:

| Catalog target | From |
|---|---|
| `core.genre` | "Primary (sub) + secondary …" |
| `core.mode` | crossover/genre `mode` |
| `core.tone` | genre + ending tone |
| `world.system` | system item + modules + crunch |
| `world.power` / `world.progression` | ladder text + cap + costs |
| `world.cosmology` | universe item + worlds/regions |
| `plan.length` | words + tier name |
| `plan.volumes` | `length.volumes` |
| `plan.arcCount` | `arcs.length` |
| `plan.powerScale` | ladder tier names joined with " → " |
| list `tiers` | one item per ladder tier |
| list `arcs` | one item per arc, in order, with the word estimate |
| list `rules` | hard rules from the ladder cap and universe (e.g. "Higher realm suppresses visitors to the local cap") |
| list `tracked` | stat names when the system is crunchy |

Verify every key exists in `catalog.cjs`. If one does not (for example `core.tone`), drop that seed and note it in the ADR. Apply with `planner.set` / `planner.upsert` **only where the value or list is empty**, then call `planner.writeDocs`. Never overwrite. Never add top-level keys to `setup.json`.

### 5.2 `compile(bp, lib, { audience, budget, topic })`: the prompt block

Steps:

1. Collect the selected items plus derived lines (arc order with words, ladder tiers, universe counts, length, unresolved list, dismissed warnings).
2. Drop `mode: 'never'`. Keep `relevant` items only if the topic map below includes their kind (or if no topic is given). `always` items always stay.
3. Sort by `ai.priority` (descending). Emit each snippet with `{slot}` values filled in.
4. Stop at `budget` tokens, estimated as `ceil(chars / 4)`.
5. Return `{ text, tokens, dropped: [ids] }`.

The `blueprint.preview` IPC returns this for a "What the AI sees" panel on the review step.

**Topic → kinds map** (catalog topics):

| Topics | Kinds included |
|---|---|
| spark, core | genre, length, structure, trope |
| scale | length, universe, arc |
| world, history, places | universe, system, genre |
| power | ladder, system |
| cast, bonds, fates | protagonist, theme, trope (+ romance heat) |
| opposition, endgame | antagonist, arc, ladder |
| spine, arc, chapters | structure, arc, length |
| mysteries | genre, trope |
| voice, craft, format | genre, system (crunch → stat-block frequency), length (chapter words) |

**Token budgets.** These are proposals. Expose them as constants and as settings later, because no benchmark exists yet:

| Consumer | Where | Budget |
|---|---|---|
| Planner, Claude backend | new `STORY BLUEPRINT` section in `planner.system(s, extra)` (persists across resumed sessions) | ≤ 2,500 tokens |
| Planner `[START]` message | appended in `answerAction` after `THE AUTHOR'S IDEA` | ≤ 400 tokens (summary + "ask first about") |
| Planner, Ollama backend (replays 12 turns + `digest(s)`) | same section, `audience:'local'` | ≤ 900 tokens |
| Brainstorm, Claude cards | `DECIDED SO FAR` in `cardPrompt`, topic-filtered | ≤ 1,200 tokens |
| Brainstorm, local helper (`num_ctx 8192`, `num_predict 900`) | same, `audience:'local'` | ≤ 600 tokens |
| Merge | merge prompt context | ≤ 800 tokens |

`[START]` addition (example output):

```
STORY BLUEPRINT (the author chose this in the setup wizard; treat it as decided unless the author changes it):
Genre: LitRPG (primary), Portal fantasy/Isekai (secondary). Target: Long serial, about 2,000,000 words, 9 volumes, ~2,600-word chapters.
System: Integrated multiverse; balanced crunch; status screen, level-up, skills, titles. Ladder: F → E → D → C → B → A → S (hard caps; evolution at thresholds).
Arcs in order: Tutorial (~200k) → Return to a changed world (~150k) → Town building (~250k) → Tournament (~120k) → … → Multiverse expansion (~300k).
Universe: Integrated multiverse, 3 worlds, 4 regions on the home world.
Already filled from the wizard: Genre & sub-genre, Power system, Progression, Roadmap arcs. Refine them, don't re-ask them.
Ask first about (left to brainstorming): magic costs; main antagonist.
Warnings the author accepted: none.
```

Add one line to the planner system prompt's message list explaining that a `STORY BLUEPRINT` block may appear. Option to measure, not to ship blindly: when a Blueprint exists, inject only the linked `M_*` genre modules instead of all of them, and log token counts in tests.

### 5.3 Brainstorm integration (keep the "creativity first" contract)

- `brainstormContext(n)` (main.cjs L257-264) loads the Blueprint and adds `compile(bp, lib, {topic, audience})` to the decisions/inspiration passed to `generate`: Claude gets the 1,200-token budget and the local helper gets 600.
- **Rules never go into the card prompt.** Pass the rule events whose `topics` include the current topic to `label()` as extra checks, so cards that break a Blueprint choice get a "breaks: …" label. This is the existing post-hoc pattern.
- Unresolved slots: when `bp.unresolved` contains the current topic's step, add the line "The author left this to brainstorming: invent freely within the blueprint."
- Write a test asserting that card-prompt text never contains any rule `message`.

---

## 6. UX specification

**Entry point:** the Planner pre-start branch (`src/views/Planner.jsx` L73-90), for novels without chapters.

- Show a primary button, "Set up my story (recommended)", and a secondary one, "Skip and start planning" (the existing flow, unchanged).
- If `.margin/inkwright/blueprint.json` is a draft, show "Resume story setup".
- In PR 16, Home's create form also opens the wizard after `library.create`, using the same `sessionStorage` hand-off pattern that `Wizard.jsx` uses with `'home.create'`.
- Do not show the wizard in the adopt flow (existing chapters) in v1.

**Shell:** a large, non-blocking sheet over the Planner. Do not build a small modal. The layout has three columns:

- **Left:** the step rail. Show all visible steps with the current step highlighted, completed steps ticked and the total count up front.
- **Centre:** the step, opened with its scripted intro line and question.
- **Right:** the preview and warnings panel. Help lives here, not in overlays.

Esc closes the sheet. Everything is autosaved (debounced at about 400 ms through `blueprint.save`). Footer buttons are named after their destination ("Continue to Universe", "Back to Arcs"). Users can go back freely. Going back never deletes later answers; they get a "review" flag if an upstream change invalidates them.

**Steps** (the `steps.json` seed; `showIf` uses the rule condition format):

| order | id | title | pick | showIf | notes |
|---|---|---|---|---|---|
| 0 | start | Story setup | — | — | Guided / Quick start (genre + size only) / Resume |
| 1 | genre | Genre and size | genre (multi, max 3), length (coarse) | — | first pick = primary; "How big is this story?" pre-selects the genre's typical length tier |
| 2 | system | Your System | system + crunch + UI modules | `tags containsAny [litrpg,gamelit,system]` | |
| 3 | crossover | How the hero arrives | crossover subtype | `tags containsAny [isekai,portal,reincarnation,regression]` | sets `core.mode` |
| 4 | realms | Realms and sects | cultivation subtype, sect/clan | `tags contains cultivation` | |
| 5 | romance | Romance | heat 0–5, promise, track | `tags containsAny [romance,romantasy]` or heat > 0 | |
| 6 | case | Cases and cost | case cadence, sanity cost | `tags containsAny [mystery,horror]` | |
| 7 | stakes | Stakes ceiling | cozy stakes, episodic/seasonal | `tags contains cozy` | |
| 8 | ladder | Power ladder | ladder (editable tiers) | `tags containsAny [progression,litrpg,cultivation,system]` | other genres get a simpler "Magic: none / soft / hard" pick |
| 9 | arcs | Structure and arcs | structure + ordered arcs | — | drag and drop + Move buttons + length bar |
| 10 | universe | Universe | universe + worlds/regions/floors | — | |
| 11 | people | Characters and tropes | protagonist, antagonist, themes, tropes want/avoid | optional | |
| 12 | length | Length and pacing | words, chapter words, volumes, release | — | shows length-based suggestions |
| 13 | review | Review | — | — | summary, warnings, "What the AI sees", spark textarea, "Start planning" (the only submit) |

The coarse length question sits on step 1 because arc and universe recommendations depend on it. Step 12 refines it. Ask the author about this order change (Q1).

**Card behaviour.** The grid uses a radiogroup (single) or checkbox group (multi) with a roving tabindex, arrow keys, and 1–9 to pick (as in Brainstorm). Enter continues. Each step **pre-selects the top-scoring card**. Score = sum of affinity weights over the current `tags` + genre match + length-fit bonus (+2 if `length.words` is inside `words`, −2 if outside). Badges:

- "Recommended" (top 3)
- "Unusual combo" (score < 0)
- "Conflicts with X" (excludes or conflict rule; greyed out with a reason; enabled in Advanced mode)
- an evidence badge: "Researched", "Convention" or "Proposal"

Never use colour alone. Selecting a card opens a preview with the summary, details, pros and cons, examples, sources and slots, plus "Customize" (inline slot edit) and "Save as my template" (PR 16). Each step has:

- "Let the brainstorm decide", which marks the step unresolved
- "Surprise me", a weighted random pick that respects conflicts and pinned choices

**Arcs step:**

- The structure picker comes first. Serial Arc Engine is the default when length ≥ 1M; Save the Cat or Three-Act when it is shorter.
- Below it, the ordered arc list. Add arcs from the library (filtered by genre and recommended), rename them and edit word estimates.
- Each row has a drag handle plus **Move up**, **Move down** and **Move to…** buttons; Alt+↑/↓ moves the focused row.
- A polite live region announces "Tournament moved to position 4 of 9".
- A length bar shows the summed arc words against the target and marks the 25%/50%/75% points.
- Each arc shows its typical placement as a faint band, and misplaced arcs get an info chip.

**Warnings panel.** It uses an `aria-live="polite"` region, grouped by severity. Each warning shows the message, a "Why?" expander (`why` plus sources and an evidence badge), "Show fixes" (the `suggest` cards) and "Dismiss" (adds the id to `dismissed`).

**Accessibility.** Move focus to the step heading on step change. Run axe-core in the E2E. Every interactive element needs a visible focus style in `src/styles.css`. Use the existing CSS variables and conventions; do not add a UI kit.

---

## 7. Dependencies (pinned)

| Package | Version | Why | Status |
|---|---|---|---|
| `@dnd-kit/react` | **0.5.4 exact** (`npm i -E @dnd-kit/react@0.5.4`) | Sortable arc list; React 18/19 peer; built-in keyboard sensor, ARIA and live regions. Pre-1.0, so pin it exactly. | **Ask the author before installing.** Released 2026-12-12. |
| `zod` | already `^4.6.7` | schemas; `z.toJSONSchema` for any Ollama `format` | present |
| — | — | Do **not** add json-rules-engine, xstate, zustand, Radix, Mantine or Headless UI. Plain `useState` and `ctx` as in the rest of the app. | — |

The fallback if the author declines the install, or if dnd-kit 0.x breaks: ship the Move up/down/to buttons only (fully functional) and add drag and drop later. Do not use legacy `@dnd-kit/core` 6.3.1 (no release in about two years). If a stable alternative is needed, `@hello-pangea/dnd` 18.0.1 is low-activity but stable. Lazy-load the arcs step so dnd-kit lives in the wizard chunk (`scripts/budget.mjs`).

---

## 8. Milestones (one PR each, < ~400 changed lines, in this order)

Each PR updates `docs/NEXT-SESSION.md` with what was done and what comes next. Write tests before code.

### PR 1: ADR 057 and verification
- **Goal:** decide and verify. No feature code.
- **Files:** `docs/adr/057-story-setup-wizard.md` (new), `docs/NEXT-SESSION.md` (wizard before M15), optional `test/templatesLoadAll.test.mjs` (documents `loadAll`'s unknown-file behaviour).
- **Acceptance:** the ADR records the answers to the eight checks in §2, the storage decision (`resources/story-setup/`, `.margin/inkwright/blueprint.json`, no `setup.json` keys), the rule-engine decision (in-house), the dnd-kit decision and the open questions in §10.
- **Tests:** the `loadAll` test if written; `npm run check` green.

### PR 2: Library schemas, loader, cross-check
- **Files:** `electron/builders/schemas.cjs` (StoryItem, StoryStep, StoryRule, Blueprint), `electron/core/storySetup.cjs` (new), `resources/story-setup/lengths.json` and `steps.json` (seed from §9), `scripts/validate-templates.mjs` (also validates `resources/story-setup/`), `tsconfig.strict.json`, `test/storySetup.test.mjs`.
- **Acceptance:** `load()` returns `{items, byId, byKind, steps, rules, hash}`. Each of these produces a plain-English error naming file and id: invalid item, duplicate id, unknown link (power system / law preset / cosmology / `M_*` module), unknown catalog field or list, research item without source. The hash is stable across runs.
- **Tests:** a fixture library in the test directory (valid, plus one broken file per error type).

### PR 3: Rule evaluator and facts
- **Files:** `electron/core/setupRules.cjs` (new: `facts`, `evaluate`, `run`, `scores`, `visibleSteps`), `resources/story-setup/rules.json` (the generic rules R1–R8 from §9.9), `test/setupRules.test.mjs`.
- **Acceptance:** all operators work. A missing fact gives `false`, never a throw. Dismissed rules are skipped. `auto` rules return `set` without overriding author-touched values. `visibleSteps` filters by `showIf`.
- **Tests:** one test per operator; fixture Blueprints asserting the expected warnings (10M + single city → R1; 3M + 5 tiers → R3). fast-check properties: `evaluate` never throws on arbitrary facts; `evaluate({not:{not:c}}) === evaluate(c)`.

### PR 4: Blueprint store and IPC
- **Files:** `electron/core/blueprint.cjs` (`fresh`, `load`, `save`; `compile` and `seeds` come in PR 11), `electron/main.cjs` (IPC `blueprint.library`, `blueprint.get`, `blueprint.save`, `blueprint.check`), `test/blueprint.test.mjs`.
- **Acceptance:**
  - Round trip through `novel.writeData` to `.margin/inkwright/blueprint.json`.
  - A corrupt file gives a plain-English error, the file is kept as-is, and nothing is overwritten.
  - `setup.json` is never touched.
  - `blueprint.check` returns `{warnings, visibleSteps, scores, facts}` in under 20 ms for the seed library.
- **Tests:** a temp novel folder (as other tests do).

### PR 5: LitRPG content pack A (genres, systems, ladders)
- **Files:** `resources/story-setup/genres.json` (§9.1), `systems.json` (§9.2), `ladders.json` (§9.3), `test/storySetupContent.test.mjs`.
- **Acceptance:** cross-check green. Every item has evidence. The LitRPG genre scores at least 5 systems positive.
- **Tests:** content invariants (unique ids; every ladder has at least 3 tiers; every `research` item has a source).

### PR 6: LitRPG content pack B (arcs, universes, lengths, rules)
- **Files:** `arcs.json` (§9.4), `universes.json` (§9.5), complete `lengths.json` (§9.6), `rules.json` adds R9–R24 (§9.9), tests.
- **Acceptance:** a fixture "LitRPG, 2M, integrated multiverse, 9 arcs" Blueprint produces zero warnings. "LitRPG, 10M+, single city" produces R1.

### PR 7: Wizard shell, genre-and-size step, review skeleton
- **Files:** `src/components/StorySetup.jsx`, `src/components/SetupCards.jsx`, `src/components/SetupReview.jsx` (skeleton), `src/storySetup.js` (undo stack, step navigation, debounce), `src/views/Planner.jsx` (entry buttons), `src/styles.css`, `test/storySetupUi.test.mjs` (pure helpers), `test/e2e/story-setup.e2e.mjs`. Keep `test/e2e/wizard.e2e.mjs` untouched; it is the onboarding wizard.
- **Acceptance:** lazy chunk; budget passes. Pre-selected recommendation; destination-named buttons; autosave and Resume; Esc closes without loss; axe has no violations.
- **E2E:** open → pick LitRPG + Isekai → size "Long serial" → close → reopen → Resume lands on the same step with the same picks.

### PR 8: Sub-decision steps and ladder editor
- **Files:** `src/components/SetupLadder.jsx`, `StorySetup.jsx` (step host for system/crossover/realms/romance/case/stakes), `steps.json` showIf, tests.
- **Acceptance:** the System step appears only for litrpg/gamelit/system tags. The crunch dial and UI modules are stored. Tiers can be renamed, added, removed and reordered with buttons. Customising stamps `fromTemplate`. "Let the brainstorm decide" adds the step to `unresolved`.
- **E2E:** with LitRPG chosen the System step shows; with Cozy only it is absent and the rail count updates.

### PR 9: Structure and arcs with drag and drop
- **Files:** `package.json` (`@dnd-kit/react` 0.5.4 exact, **after the author approves**), `src/components/SetupArcs.jsx`, `resources/story-setup/structures.json` (Serial Arc Engine, Three-Act, Save the Cat from §9.7), `src/storySetup.js` (`reorder`, `lengthBar`), tests.
- **Acceptance:** drag reorder works. Move up/down/to buttons and Alt+↑/↓ work. The live region announces the new position. The length bar and misplacement chips are correct. The structure default follows length.
- **Tests:** unit tests for `reorder`/`lengthBar`; E2E keyboard-only reorder.

### PR 10: Universe, length and pacing, warnings panel
- **Files:** `StorySetup.jsx` (universe and length steps), `src/components/SetupReview.jsx` (warnings panel, length suggestions), tests.
- **Acceptance:** the length step shows suggested settings count, arc count, words per tier and the `deep` default (from the length tier and rules R1–R8). Dismissing a warning persists. "Show fixes" applies a suggested card.
- **E2E:** choose 10M+ and "Single city" → warning R1 visible → pick "Layered realms" from fixes → warning gone.

### PR 11: Apply the Blueprint to the planner
- **Files:** `electron/core/blueprint.cjs` (`seeds`, `compile`), `electron/core/planner.cjs` (`system(s, extra)` adds the STORY BLUEPRINT section; `answerAction` appends the blueprint block to `[START]`), `electron/main.cjs` (`plan.start` accepts `{ spark, deep, blueprint: true }`: load the Blueprint, apply seeds to empty fields only, `writeDocs`, set `status:'applied'`; IPC `blueprint.preview`), `SetupReview.jsx` ("What the AI sees", "Start planning"), tests with the fake llm.
- **Acceptance:**
  - `Story Bible.md` shows the seeded genre, power system and roadmap arcs right after start.
  - Non-empty values are never overwritten (test).
  - The `[START]` prompt contains the blueprint and respects 400 tokens.
  - The system prompt section respects 2,500 (Claude) / 900 (local) tokens, with priority-ordered truncation (test with an oversized fixture).
  - No new keys in `setup.json` (test diffs the key sets).
  - `deep` follows the Blueprint.

### PR 12: Brainstorm integration
- **Files:** `electron/main.cjs` (`brainstormContext`), `electron/core/brainstorm.cjs` (`cardPrompt` and `label` accept blueprint/rule inputs), `electron/ai/brainstormDeps.cjs` (local budget), tests.
- **Acceptance:** topic slicing per §5.2. Local prompt blueprint text ≤ 600 tokens. Claude ≤ 1,200. Rule messages never appear in card prompts (test). Cards that contradict the Blueprint get a "breaks: …" label (fake label dep). Unresolved-topic line present.

### PR 13: Content pack C (cultivation, isekai, romantasy)
- **Files:** `genres.json`, `ladders.json`, `arcs.json` (new arcs), `rules.json` (romance rules), `steps.json` (realms, crossover, romance), tests. Content from §9.8.

### PR 14: Content pack D (remaining genres)
- Epic, grimdark, urban fantasy/PNR, space opera, military SF, cyberpunk, post-apocalyptic, mystery/horror, cozy, kingdom building (§9.8). Split into two PRs if it goes over 400 lines.

### PR 15: Structures, archetypes, themes, tropes, and the Characters-and-tropes step
- **Files:** `structures.json` (all 10), `archetypes.json` (protagonist and antagonist kinds), `tropes.json` (trope and theme kinds), `StorySetup.jsx` (people step with want/avoid), tests.

### PR 16: Author templates, Home entry, tour (ADR 058)
- **Files:** `electron/core/storySetup.cjs` (`loadUser`, `saveUser` in `<app.getPath('userData')>/story-setup/templates/`, validated with the same strict schema plus `source:"user"`), IPC `blueprint.saveTemplate` / `blueprint.deleteTemplate`, "Save as my template" in the preview, a "Template updated" notice, `src/views/Home.jsx` entry, `src/tour/tours.js` (only if the author wants a tour step), E2E.
- **Acceptance:** user templates appear with a "Mine" badge, are deep-copied into Blueprints and survive library updates. Run the full `npm run e2e`, because tour E2E counts steps.

**Later (not in this plan):** a Claude "director review" of the whole Blueprint (structured `{warnings[], suggestions[]}`), and AI-proposed library items behind an `ai-proposed → reviewed → published` gate.

---

## 9. Seed content

**Evidence keys** go in each item's `evidence` field:

- **R** = `research`: a cited source or a measurement from the author's own epub library (source title "Author's library measurement, Dec 2026", no URL)
- **C** = `convention`: genre convention, unsourced synthesis
- **P** = `proposal`: an Inkwright design number

**Source keys** for `sources[]`:

| Key | Title | URL |
|---|---|---|
| S1 | TV Tropes: LitRPG | https://tvtropes.org/pmwiki/pmwiki.php/Main/LitRpg |
| S2 | Building Systems in LitRPG | https://abnormalvaverage.com/2024/08/10/building-systems-in-litrpg-an-overview |
| S3 | Royal Road: The Primal Hunter | https://www.royalroad.com/fiction/36049 |
| S4 | How to Write Primal Hunter | https://fowl.substack.com/p/how-to-write-primal-hunter |
| S5 | Cradle sacred arts explained | https://booksofbrilliance.com/2026/12/08/cradle-sacred-arts-explained/ |
| S6 | A Pawn's Passage cultivation glossary | https://www.wuxiaworld.com/page/a-pawns-passage/cultivation-level-glossary |
| S7 | TV Tropes: Mother of Learning | https://tvtropes.org/pmwiki/pmwiki.php/LIterature/MotherOfLearning |
| S8 | The progression treadmill (Sarah Lin) | https://lr.sudovanilla.org/r/ProgressionFantasy/comments/ff1i15/the_progression_treadmill_thoughts_on_a_potential |
| S9 | Dungeon Crawler Carl floors explained | https://booksofbrilliance.com/2026/11/26/dungeon-crawler-carl-floors-explained/ |
| S10 | Wikipedia: Progression fantasy | https://en.wikipedia.org/wiki/Progression_fantasy |
| S11 | LitRPG vs Progression Fantasy | https://booksofbrilliance.com/2026/10/26/litrpg-vs-progression-fantasy/ |
| S12 | Exploring the subgenres of LitRPG | https://litrpgreads.com/blog/litrpg/exploring-the-subgenres-of-litrpg-books-from-gamelit-to-wuxia-and-beyond |
| S13 | Writing Codidact: shedding mechanics | https://writing.codidact.com/q/37797 |
| S14 | Royal Road Genres & Tags | https://www.royalroad.com/support/knowledgebase/98 |
| S15 | TV Tropes: Reborn as Villainess | https://www.tvtropes.org/pmwiki/pmwiki.php/Main/RebornAsVillainessStory |
| S16 | Writer's Digest: Cultivation novels | https://www.writersdigest.com/cultivation-novels-explained |
| S17 | Wikipedia: Lord of the Mysteries | https://en.wikipedia.org/wiki/Lord_of_the_Mysteries |
| S18 | Reedsy: Cozy fantasy | https://reedsy.com/blog/what-is-cozy-fantasy/ |
| S19 | Dabble: Grimdark fantasy | https://www.dabblewriter.com/articles/grimdark-fantasy |
| S20 | Goodreads: Kingdom building | https://www.goodreads.com/genres/kingdom-building |
| S21 | Romantasy heat levels | https://romantasyrealms.substack.com/p/romantasy-heat-levels |
| S22 | Reedsy: Story structure | https://reedsy.com/blog/guide/story-structure/ |
| S23 | Plottr: Romancing the Beat | https://plottr.com/romancing-the-beat-template/ |
| S24 | TV Tropes: Xianxia | https://www.tvtropes.org/pmwiki/pmwiki.php/Main/Xianxia |
| S25 | Wuxiaworld: Intro to Xianxia | https://www.wuxiaworld.com/page/introduction-to-chinese-webnovel-genres-xianxia |
| S26 | Wuxiaworld: Coiling Dragon | https://www.wuxiaworld.com/novel/coiling-dragon |
| S27 | The Wandering Inn (EverybodyWiki) | https://en.everybodywiki.com/The_Wandering_Inn |
| S28 | Completed progression fantasy series | https://booksofbrilliance.com/2026/11/22/completed-progression-fantasy-series/ |
| S29 | Longest SFF novels 2025 (Wertzone) | https://thewertzone.blogspot.com/2025/01/the-longest-sff-novels-of-all-time-2025.html?amp=1&m=1 |
| S30 | Romance dominates Kindle (K-lytics) | https://www.authormedia.com/zeitgeist-romance-dominates-kindle-but-shows-signs-of-maturing/ |
| L | Author's library measurement, Dec 2026 | (none) |

Builder ids you may link to:

- power systems: `classic-mana, cultivation, litrpg-system, aura, runes-inscription, bloodline, divine, contracts-summoning, alchemy-ingestion, psionics, soul-essence, arcane-technology`
- law presets: `earth-like, classic-high-fantasy, cultivation-world, litrpg-world, dying-magic, soul-world, mythic-world, cosmic-fantasy`
- cosmologies: `single-world, layered-realms, elemental-planes, multiverse-gates, tower-world, world-tree, dream-and-waking, cosmic-sky, flat-world, mirror-worlds`
- modules: `M_tier_ladder, M_system_ui, M_crossover, M_jianghu, M_romance_arc, M_masquerade, M_cost_ledger, M_dread, M_episodic, M_macro_history`

Verify the module ids against workflow.md. Every genre→id mapping below is **P** unless noted.

### 9.1 Genres for LitRPG pack A (full example first, then rows)

```json
{ "id": "genre.litrpg", "kind": "genre", "version": 1, "name": "LitRPG",
  "summary": "Visible game mechanics (levels, stats, skills) drive outcomes.",
  "details": "Mechanics are on the page and readers track them. Good systems are layered, rule-bound and appear only when needed; avoid random rewards and stat dumps that pad word count. Visible mechanics often thin out as a series matures.",
  "evidence": "research", "sources": [ {"title":"TV Tropes: LitRPG","url":"https://tvtropes.org/pmwiki/pmwiki.php/Main/LitRpg"},
    {"title":"Building Systems in LitRPG","url":"https://abnormalvaverage.com/2024/08/10/building-systems-in-litrpg-an-overview"} ],
  "examples": ["The Primal Hunter", "Dungeon Crawler Carl", "He Who Fights With Monsters", "Azarinth Healer"],
  "tags": ["litrpg", "system", "progression", "stats"], "genres": [],
  "words": { "min": 300000, "max": 10000000, "typical": 2000000 },
  "pros": ["Clear milestones", "Scales to million-word serials"], "cons": ["Numbers bloat", "Treadmill risk"],
  "affinity": [ {"tag":"multiverse","weight":2}, {"tag":"tower","weight":2}, {"tag":"vr","weight":1}, {"tag":"cozy","weight":-1} ],
  "links": { "modules": ["M_system_ui","M_tier_ladder"], "lawPreset": "litrpg-world", "powerSystems": ["litrpg-system"], "cosmologies": ["multiverse-gates","tower-world"] },
  "steps": ["step.system", "step.ladder"],
  "seeds": [ { "field": "core.genre", "text": "LitRPG{secondary}" } ],
  "ai": { "priority": 95, "mode": "always", "snippet": "Genre: LitRPG. Mechanics are visible and matter; keep system messages purposeful, show a milestone every volume, never reward without setup or cost." } }
```

| id | name | parent | tags | words typ. | links (modules / law / power / cosmo) | ev. + src |
|---|---|---|---|---|---|---|
| genre.gamelit | GameLit | — | gamelit, game | 120k (80k–150k standalone) | M_system_ui / litrpg-world / — / — | R S10,S12 |
| genre.progression | Progression fantasy | — | progression | 1.5M (500k–3M) | M_tier_ladder / — / aura, soul-essence, classic-mana / — | R S11 |
| genre.system-apocalypse | System apocalypse | genre.litrpg | litrpg, apocalypse, survival, base-building | 2M (500k–5M) | M_system_ui / litrpg-world / litrpg-system / multiverse-gates | R S1 |
| genre.vrmmo | VRMMO / game world | genre.litrpg | litrpg, vr, guild | 1.5M (300k–3M) | M_system_ui / litrpg-world / litrpg-system / mirror-worlds | R S1 |
| genre.dungeon-core | Dungeon core | genre.litrpg | litrpg, dungeon, base-building, nonhuman-lead | 1M (300k–2M) | M_system_ui / litrpg-world / litrpg-system / single-world | R S12 |
| genre.crafting-litrpg | Crafting LitRPG | genre.litrpg | litrpg, crafting, economy | 1M | M_system_ui / litrpg-world / litrpg-system, alchemy-ingestion / — | R S12 |
| genre.dark-litrpg | Dark LitRPG | genre.litrpg | litrpg, dark, permadeath, antihero | 1.5M | M_system_ui, M_cost_ledger / litrpg-world / litrpg-system / — | R S12 |
| genre.tower | Tower climbing | genre.litrpg | litrpg, tower | 1.5M | M_system_ui / litrpg-world / litrpg-system / tower-world | R S9 |
| genre.academy | Academy progression | genre.progression | progression, academy | 1M (500k–2M) | M_tier_ladder / — / classic-mana / — | R S7,S28 |
| genre.monster-evolution | Monster / non-human evolution | genre.litrpg | litrpg, nonhuman-lead, evolution | 1M | M_system_ui / litrpg-world / litrpg-system, bloodline / — | R L (Path of the Hive Queen ~1.06M) |
| genre.webnovel-system | Webnovel "System" (sign-in, rebate) | genre.litrpg | system, shop, gacha, urban | 1.5M (500k–3M) | M_system_ui / earth-like / litrpg-system / — | R L |
| genre.cozy-litrpg | Cozy LitRPG | genre.litrpg | litrpg, cozy, crafting | 500k | M_system_ui, M_episodic / litrpg-world / litrpg-system / — | C (example in L: Newt and Demon) |

### 9.2 LitRPG system types (`systems.json`; slots on every system: `crunch` select, `modules` multiselect)

| id | name | crunch | tags | pairs well (+2) | pairs badly (−2) | words | ev. |
|---|---|---|---|---|---|---|---|
| system.integrated-multiverse | Integrated multiverse system | balanced | system, multiverse, cosmic | multiverse, tutorial, records | cozy, single-town | 1M–10M+ | R S3,S4,L |
| system.apocalypse | System apocalypse / integration | balanced | system, apocalypse | base-building, faction-war, regression | academy-only | 500k–5M | R S1 |
| system.vrmmo | VRMMO game world | crunchy | system, vr, guild | raid, pvp, crafting | cultivation-ascension | 300k–3M | R S1 |
| system.personal | Personal "Gamer" system | crunchy | system, personal, op | regression, academy, hidden-identity | ensemble-equal | 300k–3M | R S1,S2 |
| system.hidden | Hidden / stat-light system | light | system, stat-light | mystery, dark | build-optimisation | any | R S2,L |
| system.dungeon-core | Dungeon-core management | balanced | system, dungeon | base-building, defender-pov | travel | 300k–2M | R S12 |
| system.class-skill | Class and skill tree | crunchy | system, class | tiered-evolution | stat-light | any | R S1,L |
| system.grade-evolution | Tiered evolution / grades | balanced | system, grades | multiverse, records | — | 1M+ | R L |
| system.achievements | Achievements and titles (module) | balanced | system, titles | comedy, cleverness | — | any | R S2,S9 |
| system.crafting | Crafting / professions (module) | balanced | system, crafting | town-building, economy | — | any | R S4,S12 |
| system.shop-gacha | Shop / gacha / rebate / sign-in | crunchy | system, shop, gacha | harem, urban, villain-lead | hard-magic, grimdark | 500k–3M | R L |
| system.beast-tamer | Beast tamer / summoner | balanced | system, companions, rarity | gacha | — | 500k–3M | R L |
| system.territory | Kingdom / territory system | balanced | system, kingdom | base-building, politics | travel | 1M+ | R S1,L |

**Crunch dial** (stored in `world.system`; drives stat-block frequency advice). Each row gives notification mentions per 100k words, as **R L** measurements:

| crunch | Notifications per 100k | Example | Advice |
|---|---|---|---|
| crunchy early-game | 30–45 | Primal Hunter Books 1–4 | one grade or class evolution per ~200k-word book |
| crunchy late-game | 10–20 | Primal Hunter Books 5–10 | cadence decays deliberately |
| notification-dense | ~150–200 "DING" | Azarinth Healer | tier changes rare (~4/100k) |
| light | 0–2 | Shadow Slave, LotM | 2–4 tier mentions per 100k; a major rank-up every 300k–600k words |

**UI modules** (multiselect; **R** S2, L): status screen, level-up notification, skill acquired/upgraded, quest window, achievement/title popup, inventory/storage, identify/appraisal, world announcement, shop/lottery, affection meter.

**Default stat list** (**C**): STR, AGI, END, VIT, TOU, INT, WIS, PER, WIL; pools HP/MP/Stamina; free points per level.

**Rarity scales** (**C** + L): Inferior → Common → Uncommon → Rare → Epic → Ancient → Legendary → Mythical → Divine → Unique, or F → E → D → C → B → A → S → SS → SSS.

### 9.3 Power-ladder skeletons (`ladders.json`; slots: `tierNames` ordered, `cap`, `costs` text, `energy` select)

| id | name | tiers (sub-stages in brackets) | cap | words | power link | ev. |
|---|---|---|---|---|---|---|
| ladder.grade-bands | Grade ladder with level bands | F, E, D, C, B, A, S, Godhood [levels continue across grades; evolution at thresholds] | hard | 1M+ | litrpg-system | R L (E-grade at ~78% of PH Book 1; C-grade dominant by Book 10); level thresholds C |
| ladder.letter-rank | Letter rank (hunter / awakener) | F, E, D, C, B, A, S, SS, SSS, EX | hard | 300k–2M | litrpg-system | R L; inflation warning C |
| ladder.xianxia | Classical xianxia realms | Body Tempering; Qi Condensation [layers 1–9]; Foundation Establishment; Core Formation; Nascent Soul; Soul Formation; Void Refinement; Body Integration; Mahayana; Tribulation Transcendence; Immortal [Earth, Heaven, Golden]; Dao Ancestor [each realm: early, mid, late, peak] | hard | 2M–10M | cultivation | core sequence R S25 (Qi Refining → Foundation → Golden Core → Nascent Soul), ~10 sub-ranks R S24; upper realms C |
| ladder.daoist-lineage | Daoist lineage (staged beings) | Houtian Being, Xiantian Being, Heavenly Being, Immortal [stages per S6] | hard | 2M+ | cultivation | R S6 |
| ladder.cradle | Metal and lord ladder | Foundation, Copper, Iron, Jade, Lowgold, Highgold, Truegold, Underlord, Overlord, Archlord, Sage / Herald, Monarch | soft (revelation gates from Underlord) | 500k–3M | aura | R S5 |
| ladder.metal | Simple metal ranks | Iron, Bronze, Silver, Gold, Diamond, Transcendent | hard | 500k–3M | soul-essence | C (Path of Ascension metal tiers R L) |
| ladder.sequence | Descending sequence per pathway | Sequence 9, 8, 7, 6, 5, 4, 3, 2, 1, 0 [potion + acting to digest; loss-of-control cost] | hard | 1M–3M | alchemy-ingestion | R L (S17 for the series) |
| ladder.rank-class | Rank × creature-class matrix | Humans: Sleeper, Awakened, Ascended, Transcendent, Supreme, Sacred, Divine. Creatures: Dormant, Awakened, Fallen, Corrupted, Great, Cursed, Unholy | hard | 1M–5M | soul-essence | R L |
| ladder.soft-cap | Skill over reserves | no tiers; reserves cap ~4× start; growth = shaping skill, knowledge, allies | soft | 500k–2M | classic-mana | R S7 |
| ladder.multi-path | Multi-path hybrid | cultivation path / class path / skill path (cultivators start weak and scale) | open | 1M+ | cultivation, litrpg-system | R S2 |
| ladder.late-layer | Records / Dao / Concept layer (add-on) | Records, Dao Fragments, Daos, Icons/Authority, Laws | open | add on above any ladder past ~2M | — | Icons/Authority R S5; Records R L; rest C |

Every ladder's `details` should say: "Show the ceiling early, put costs on power, keep growth visible (return to old zones), and avoid the treadmill where the world scales with the hero" (**R** S8).

### 9.4 Arc templates (`arcs.json`; `placement` as from–to with typical; `expands` true where marked ⇧)

| id | name | words min–max (typ.) | placement | sets up | genres | ev. |
|---|---|---|---|---|---|---|
| arc.tutorial | Tutorial | 100k–250k (200k) | 0–0.10 (0.02) | first evolution, changed world | litrpg | R L, S4 |
| arc.integration | Integration / apocalypse | 80k–300k (150k) | 0–0.15 (0.03) | town building, factions | litrpg, apocalypse | C (example L) |
| arc.regression-opener | Regression opener | 20k–100k (50k) | 0–0.05 (0.01) | optimised early game | regression | C (example L) |
| arc.first-dungeon | First dungeon / floor | 30k–120k (80k) | 0.05–0.25 (0.10) | loot, party bonds | litrpg | R S9 |
| arc.town-building | Town / base building | 100k–500k (250k) | 0.10–0.70 (0.30) | faction war, defence | litrpg, kingdom | R S3 tag; lengths C |
| arc.academy | Academy / sect school | 200k–1M (400k) | 0.05–0.50 (0.15) | mentors, cohort | academy, cultivation | R S7 |
| arc.tournament | Tournament | 50k–200k (120k), repeatable | 0.15–0.90 (0.40) | fame, patrons, enemies | any progression | R S9 (floor 11 arena); C |
| arc.time-skip | Time-skip / training | 5k–80k (30k), repeatable | between arcs only | power reveal | any | C |
| arc.revenge | Revenge | 30k–150k (80k) | 0.10–0.80 (0.30) | catharsis | any | R S4 (release pattern) |
| arc.betrayal-heist | Betrayal / heist | 50k–200k (100k) | 0.30–0.80 (0.55) | distrust, new faction | any | C |
| arc.faction-war | Faction war | 150k–500k (300k) | 0.40–0.95 (0.65) | political tier-up | any | R S9 (floor 9), L |
| arc.raid | World boss / raid | 30k–150k (80k), repeatable | end of a volume | big evolution | litrpg, vrmmo | C |
| arc.floor | Tower floor | 20k–150k (100k), repeatable | spine | next floor | tower | R S9 (1–2 floors per book) |
| arc.ascension ⇧ | Ascension / new realm | 50k–200k (100k) | season ends (0.30, 0.55, 0.80) | fresh ladder, new baseline | cultivation, progression | R S24, S5 |
| arc.multiverse ⇧ | Multiverse expansion | 300k+ (400k) | after 1M–3M words (0.50) | bigger players | litrpg, multiverse | R L (Primal Hunter); C |
| arc.time-loop | Time loop (spine) | whole story | 0–1 | mystery reveal | academy, mystery | R S7 |
| arc.new-region ⇧ | New region / continent | 100k–500k (250k) | 0.20–0.90 (0.50) | new cast, new politics | any long | R S25, S27 |

Opening rule for every serial arc list (**R** S4): the first climax lands by about chapter 5 (~8k words), and chapters run about 2.5k–2.8k words in Primal Hunter.

### 9.5 Universe templates (`universes.json`)

| id | name | scope | worlds / regions default | words | cosmology | checklist additions | ev. |
|---|---|---|---|---|---|---|---|
| universe.city | Single city / district | city | 1 / 1 | 100k–2M (needs a late reveal) | single-world | district map, gangs/guilds, dense NPC web | C |
| universe.valley | Home region, then wider lands | region | 1 / 2 | 500k–3M | single-world | clear "outside", early ceiling | R S28 (Cradle) |
| universe.continent | Single continent | continent | 1 / 3 | 1M–3M | single-world | nations, borders, trade routes | R S26 |
| universe.planet | One planet, many continents | planet | 1 / 5 | 3M–15M+ (TWI model) | single-world | per-continent cultures, POV roster | R S27, S29 |
| universe.realms | Layered realms (mortal → immortal → divine) | realms | 3 / 3 | 2M–13M+ | layered-realms | realm caps, ascension rules, suppression, native baseline, currency conversion, who follows upward | R S24, S26; L (Martial Peak ~13.5M) |
| universe.hidden | Planet + hidden world | hidden | 1 / 2 | 500k–5M | mirror-worlds | masquerade rules, exposure costs, crossing points | C (Heretical Edge ~4.1M L) |
| universe.multiverse | Integrated multiverse | multiverse | 3 / 3 | 2M–10M+ | multiverse-gates | world registry, travel rules, system administrator | R L (Primal Hunter) |
| universe.tower | Tower / floors | tower | 1 / 1, `floors` required | 100k–250k per floor | tower-world | per-floor theme, rules, boss, reward, word budget | R S9 |
| universe.dungeon | Dungeon world / core | dungeon | 1 / 1 | 300k–2M | single-world | dungeon mechanics, adventurer factions | C |
| universe.galaxy | Galaxy / space empire | galaxy | 5 / 5 | 3M–10M+ | cosmic-sky | star map, polities, tech tiers, travel-time table | R L (Star Odyssey ~10.2M, Mech Touch ~9.4M) |
| universe.vr-real | VR game + real world | vr | 2 / 2 | 1M–6M+ | mirror-worlds | game rules, real stakes, crossing rules | R L (~6.1M example) |
| universe.postapoc | Post-apocalyptic Earth | postapoc | 1 / 3 | 500k–5M | single-world | before/after maps, survivor factions, threat tiers | R L (shelf median ~2.5M) |
| universe.academy | Academy | academy | 1 / 1 | 500k–2M (more only if graduation opens the world) | single-world | years/ranks, exam calendar, faculty factions | R S28 |
| universe.isekai | Earth origin + destination | isekai | 2 / 2 | follows the destination | any | origin facts, transfer rules, knowledge assets | R S27 |

### 9.6 Length tiers (`lengths.json`; boundaries **P**, fitted to **R** S29 and L data)

| id | name | words | deep | settings | arcs | words per major tier | anchors |
|---|---|---|---|---|---|---|---|
| length.novella | Novella | < 60k | false | 1 | 1–3 | — | — |
| length.novel | Novel | 60k–150k | false | 1 | 1–4 (one structure) | — | GameLit standalone 80k–150k |
| length.big-novel | Big novel | 150k–400k | false | 1 | 3–6 | — | Primal Hunter books 195k–232k (L) |
| length.trilogy | Trilogy | 400k–1M | true | 1–2 | 6–12 | 150k–300k | — |
| length.serial | Long serial | 1M–3M | true | 1–3 | 15–30 (Western) / 5–10 major (CN) | 300k–700k | Worm 1.67M, Ward 1.94M, Pale 2.04M (S29); Azarinth 1.89M (L) |
| length.mega | Mega-serial | 3M–5M | true | 2–4 | 30–50 | 300k–700k | PGtE ~3.06M (S29); Shadow Slave 3.28M (L) |
| length.ultra | Ultra-serial | 5M–10M | true | 3–6 | 40–80 in 4–8 sagas | 400k–700k | Against the Gods 5.9M, Mech Touch 9.4M (L) |
| length.10m | 10M+ | ≥ 10M | true | 4+ (or 1 planet with 4+ regions + POV ensemble) | 50+ in 5–10 sagas | 400k–700k, realm reset every 2–4 tiers | TWI 14.2M (S29); Martial Peak 13.5M (L) |

Genre default tiers on step 1 come from the library's shelf medians (**R** L). Use them only to pre-select a tier.

| Genre | Default tier |
|---|---|
| Cultivation (median ~2.9M) | mega |
| Sci-fi/apocalypse (~2.5M) | serial |
| Fantasy/isekai (~1.5M) | serial |
| LitRPG (~1.1M) | serial |
| Romance-led (~1.2M) | serial or trilogy |
| Trade romantasy, cozy, urban fantasy, grimdark | trilogy |

Chapter words: default 2,600 for Western serials, 1,800 for webnovel style (**R** L: medians 1.5k–1.8k per chapter file). Always budget in words.

### 9.7 Structures (`structures.json`; **R** S22, S23 unless marked)

| id | beats (position) | fit |
|---|---|---|
| structure.serial-engine (**P**, default ≥ 1M) | baseline 0.0, arc hook 0.05, mini-goals with rewards every 3–5 chapters 0.1–0.6, mid-arc twist 0.5, climax with power/status jump 0.85, breather 0.93, seed of next arc 0.98. Nest chapters < arcs (10–60 chapters) < volumes < series; scope personal → local → regional → national → world → cosmic | serial |
| structure.three-act | setup 0.0, inciting incident 0.12, plot point 1 0.25, midpoint 0.5, plot point 2 0.75, climax 0.9, denouement 0.97 | standalone; per volume in serials |
| structure.save-the-cat | Opening Image, Theme Stated, Setup, Catalyst, Debate, Break into Two, B Story, Fun and Games, Midpoint, Bad Guys Close In, All Is Lost, Dark Night of the Soul, Break into Three, Finale, Final Image (15 beats) | standalone (commercial) |
| structure.heros-journey | 12 steps: Ordinary World → … → Return with the Elixir | volume 1 / origin |
| structure.seven-point | Hook, Plot Turn 1, Pinch 1, Midpoint, Pinch 2, Plot Turn 2, Resolution (plan backward from the ending) | standalone |
| structure.fichtean | rising crises, climax ~0.67, short resolution | thriller; chapter cadence in serials |
| structure.freytag | exposition, rising action, climax, falling action, catastrophe | tragedy / grimdark |
| structure.story-circle | You, Need, Go, Search, Find, Take, Return, Change (8) | serial, repeat per arc |
| structure.romancing-the-beat | Setup (Intro H1, Intro H2, Meet Cute, No Way 1, Adhesion); Falling (No Way 2, Inkling of Desire, Deepening Desire, Maybe This Could Work, Midpoint of Love); Retreating (Inkling of Doubt, Deepening Doubt, Retreat, Shields Up, Break Up); Fighting (Dark Night, Wake Up, Grand Gesture, What Whole-hearted Looks Like, Epilogue) | track: overlay on any main plot |
| structure.kishotenketsu (**C**) | introduction, development, twist, reconciliation (no central conflict needed) | cozy / slice-of-life chapters |

### 9.8 Other genres (packs C and D)

Format per genre: tags · links · steps · words · arc order (arc ids; new arcs get their own `arcs.json` entries, **C**) · protagonists · tropes · exemplars · evidence. The genre definition carries the evidence listed; arc orders and trope lists are **C** unless noted.

**genre.isekai (Portal fantasy / Isekai).**
- **Tags and links:** isekai, portal · M_crossover / classic-high-fantasy / classic-mana / — · `mode: portal-quest`.
- **Step "crossover"** options:
  - transported (body intact)
  - reincarnated (new body, memories)
  - transmigrated into an existing body (LotM style)
  - summoned hero / class summoning
  - villainess / otome (**R** S15: doom flags, exile prep, fiancé handling, plot derails, heroine also reincarnated)
  - regression / second chance
  - reverse isekai
  - novel or game world (MC knows the canon)
- **Arcs:** arrival → learning the rules → first crisis/betrayal → companions/base → academy or guild → politics/war → return-home question → final confrontation.
- **Protagonists:** OP Cheat, Useless-Skill Underdog, Knowledgeable Reader, Regretful Regressor, Modern-Knowledge Uplifter, Doomed Villainess, Mob Character, Salaryman Seeking Quiet Life.
- **Tropes:** truck-kun, goddess audience, cheat skill, status screen, useless-skill betrayal, modern-knowledge uplift, hiding power, baby genius, doom flags, canon divergence, party exile, guild rank-up, sympathetic demon king, return-home dilemma, slow-life retirement, reincarnated as monster, fellow reincarnator.
- **Exemplars:** Mushoku Tensei, Re:Zero, Ascendance of a Bookworm, My Next Life as a Villainess, LotM, Omniscient Reader's Viewpoint.
- **Evidence:** definition **R** S14.

**genre.cultivation (Xianxia / Wuxia / Xuanhuan).**
- **Tags and links:** cultivation, progression, sect · M_tier_ladder (+ M_jianghu for wuxia) / cultivation-world / cultivation / layered-realms.
- **Step "realms"** subtype (**R** S25):
  - cultivation path (expansion-heavy)
  - empire
  - honghuang (cosmic dao)
  - incense godhood
  - clan (the clan as protagonist)
  - farming / cautious / simulator (local, slow)
  - Second pick: sect / clan / lone.
- **Words:** 2M–10M.
- **Arcs:** home clan humiliation → sect exam → outer disciple → sect tournament → secret realm → auction → alchemy contest → sect war → ascension ⇧ (repeat at the next scale) → immortal realm → dao-heart climax.
- **Protagonists:** Trash-to-Genius, Reincarnated Expert, Cold Revenge Seeker, Scheming Rascal, Righteous Swordsman, Alchemist Prodigy.
- **Tropes:** face-slapping, young master, "you court death", engagement annulment, grandpa in a ring, heavenly tribulation, fortuitous encounter, secret realm, auction, pill alchemy, fighting above one's realm, hidden bloodline, spirit beast, dao comprehension, seclusion time-skip, sect betrayal.
- **Exemplars:** I Shall Seal the Heavens, Soul Land, A Thousand Li, Street Cultivation, Coiling Dragon, Forge of Destiny.
- **Evidence:** **R** S16, S24, S25. Peeve (**R** S8): "weakest town → continent → realm" repetition.

**genre.romantasy.**
- **Tags and links:** romance, romantasy, fantasy · M_romance_arc / classic-high-fantasy / — / —.
- **Step "romance":**
  - heat (**R** S21): 1 sweet/closed door, 2 mild (kissing), 3 sensual (open door, euphemism), 4 steamy (multiple explicit), 5 erotic (18+)
  - promise: HEA / HFN / deferred across the series
  - track: Romancing the Beat overlay
- **Words:** 90k–150k trade, 70k–100k indie, per book; series.
- **Protagonists:** Underestimated Human Heroine, Assassin Heroine, Cursed Princess; Morally Grey Fae Prince, Brooding Dragon Rider, Villain Love Interest.
- **Tropes:** enemies-to-lovers (note: search interest fell sharply over 12 months, **R** S30), fated mates, forced proximity, only one bed, marriage of convenience, touch-her-and-die, slow burn, bargain, rivals-to-lovers, war college, hidden power, love triangle, monster romance, grumpy/sunshine, secret royal, found family.
- **Exemplars:** ACOTAR, Fourth Wing, From Blood and Ash, Throne of Glass, The Cruel Prince.
- **Market note (R S30):** romance ≈70% of Kindle ebook sales.

**genre.epic.**
- **Links:** M_macro_history / classic-high-fantasy / classic-mana / single-world · `mode: immersive`.
- **Words:** 120k–250k+ per book.
- **Arcs:** ordinary world disrupted → fellowship → journey → midpoint revelation → split and POV braid → darkest hour → convergence → climactic battle → bittersweet return.
- **Protagonists:** Farmboy Chosen One, Reluctant Heir, Scholar of Lost Lore, Disgraced Knight, Thief with a Heart.
- **Tropes:** prophecy, dark lord, fellowship, mentor dies, magic artifact, lost heir, ancient evil, hard magic, court intrigue, epic siege, betrayer, cost of magic, bittersweet victory.
- **Exemplars:** Wheel of Time, Stormlight Archive, Mistborn.
- **Evidence:** **C**.

**genre.grimdark (Dark fantasy / Grimdark).**
- **Links:** M_cost_ledger / dying-magic / — / single-world.
- **Ending tone default:** ambiguous.
- **Arcs:** brutal opening → desperate alliance → pyrrhic victory → betrayal → line crossed → catastrophe → survivor's cost.
- **Protagonists (R S19):** anti-hero, villain protagonist, survivor, avenger; broken veteran, cynical mercenary (**C**).
- **Tropes:** morally grey cast, MC death, manipulative mentor, chosen-one-as-pawn, corrupting magic, absent or cruel gods, revenge quest, nobody is safe, Faustian bargain, mercenary company.
- **Exemplars:** The First Law, ASOIAF, The Poppy War, The Black Company.
- **Evidence:** **R** S19.

**genre.urban-fantasy / genre.pnr.**
- **Links:** M_masquerade / earth-like / — / mirror-worlds · `mode: intrusion` (or `liminal`).
- **Words:** UF 70k–100k, PNR 50k–80k per book.
- **Arcs per book:** case → investigation → faction politics → escalating attacks → ally reveal → showdown → cost → series breadcrumb.
- **Protagonists:** Snarky PI, Half-Breed Outsider, Monster Hunter, Fated-Mate Heroine, Cop with Second Sight.
- **Tropes:** masquerade, supernatural council, vampire/were/fae courts, fated mates, secret heritage, fae bargains, monster of the week, series big bad, neutral-ground bar, found-family crew.
- **Exemplars:** Dresden Files, Mercy Thompson, Kate Daniels, Rivers of London.
- **Evidence:** **C** (UF tag definition **R** S14).

**genre.space-opera / genre.military-sf / genre.cyberpunk / genre.postapoc.**
- **Links:** no module; earth-like / arcane-technology or psionics / cosmic-sky (space), single-world (others).
- **Space opera arcs:** crew assembled → job → political entanglement → imperial pursuit → precursor secret → rebellion → fleet battle.
- **Military SF arcs:** boot camp → first deployment → comrade lost → promotion → strategic turn → command → decisive battle.
- **Cyberpunk arcs:** job offer → crew → run → double-cross → corp retaliation → conspiracy → pyrrhic strike.
- **Post-apoc arcs:** collapse → survival → group → base → raiders/horde → internal betrayal → exodus or rebuilding → new hope.
- **Tropes (pick 10 each):** found-family crew, galactic empire, FTL, sentient ship, first contact; power armor, last stand, field promotion, incompetent brass; megacorp, augmentation cost, netrunner, heist, noir narration; raiders, scavenging run, safe zone that isn't, tyrant warlord, cure quest.
- **Exemplars:** The Expanse, Red Rising, Honor Harrington, Neuromancer, The Road, Station Eleven.
- **Evidence:** tag definitions **R** S14; length data **R** L (galaxy serials 5M–10M); rest **C**.

**genre.mystery-horror (Mystery / cosmic horror serial).**
- **Links:** M_dread / soul-world / alchemy-ingestion / single-world.
- **Step "case":** case cadence (one case per arc / meta-mystery only) and cost (sanity, identity, none).
- **Arcs:** uncanny event → joins occult org → case of the arc → escalating cost → deeper conspiracy → org betrayal → ascent and loss of humanity → meta-mystery reveal.
- **Protagonists:** Occult Detective, Cautious Transmigrator, Cult Infiltrator, Unreliable Narrator.
- **Tropes:** forbidden knowledge, losing control, secret society, ritual magic, rules horror, eldritch god, masks/identities, red herrings, time loop.
- **Exemplars:** Lord of the Mysteries (#1 on Qidian for months, **R** S17), Worm, Pact, Mother of Learning.
- **Evidence:** LotM **R** S17; rest **C**.

**genre.cozy (Cozy / slice of life).**
- **Links:** M_episodic / mythic-world / — / single-world.
- **Step "stakes":** stakes ceiling (village-level / personal only) and rhythm (episodic / seasonal).
- **Words:** 70k–100k books; episodic serials.
- **Arcs:** arrival → setting up shop/home → quirky neighbours → small problem → past catches up → community rallies → festival → next season.
- **Protagonists (R S18):** characters in transition (healing, starting over); Retired Warrior, Hedge Witch, Burned-out Newcomer, Gentle Giant (**C**).
- **Tropes:** shop/café, found family, magical familiar, food, seasonal festivals, small-town community, slow-burn romance, hobby mastery, retired hero, gentle humour.
- **Exemplars:** Legends & Lattes, House in the Cerulean Sea, Beware of Chicken.
- **Evidence:** **R** S18.

**genre.kingdom (Kingdom / civilization building).**
- **Links:** M_macro_history / classic-high-fantasy / — / single-world.
- **Arcs:** ruined domain inherited → first winter/crops → recruiting specialists → first tech leap → jealous neighbour skirmish → diplomacy and marriage alliance → large war → unification → governing problems.
- **Protagonists:** Modern-Knowledge Lord, Reluctant Ruler, Demon Lord Builder, Merchant King, Engineer Prince.
- **Tropes:** modern-knowledge uplift, gunpowder moment, frontier fief, recruiting misfits, resource tallies, economic reform, jealous nobles, church opposition, siege, logistics, succession crisis.
- **Exemplars:** Release That Witch, Realist Hero, Spellmonger, Destiny's Crucible.
- **Evidence:** **R** S20, S14.

**Preset combos** (offered as "popular blends", **C**; LotM blend **R** S17): Romantasy + Academy, Romantasy + Fae Court, Isekai + LitRPG, Isekai + Kingdom + Modern Knowledge, Regression + Apocalypse, Villainess + Court Intrigue, Cozy + Cultivation, Cozy + Crafting LitRPG, Urban Fantasy + Mystery, Space Opera + Military SF, Cyberpunk + Noir, Cosmic Horror + Mystery, Dark Fantasy + Romantasy, Xianxia + System.

**Archetype and theme cards** (PR 15, **C** unless noted):
- **Protagonists:** Chosen One, Reluctant Hero, Underdog/Trash-to-Genius, Hidden Master, Anti-Hero, Villain Protagonist, Regressor, Knowledgeable Outsider, Modern-Knowledge Uplifter, Schemer, Avenger, Survivor, Healer, Scholar, Craftsman, Ruler, Trickster, Warrior, Detective, Fish-out-of-water, Monster/Non-human Lead, Fallen Hero, Retired Veteran, Doomed Villainess. Royal Road lead tags (**R** S14) go in as tags: anti-hero-lead, anti-villain-lead, villainous-lead, strong-lead, local-protagonist, nonhuman-lead, female-lead, male-lead, multiple-leads.
- **Antagonists:** Dark Lord, Tyrant/Empire, Arrogant Young Master, Corrupt Institution, Mastermind, Fallen Mentor, Dark Double, Eldritch Entity, Apocalypse, Sympathetic Anti-Villain, Zealot, Betrayer Ally, Jealous Noble, Warlord, Rogue AI, Hunter, The System/Heavens, Original Heroine (villainess stories), Inner Demon, Rival Love Interest.
- **Themes:** power and its cost, identity and transformation, found family, revenge vs forgiveness, free will vs fate, second chances, belonging, humanity vs monstrosity, sacrifice, knowledge as danger, ambition, loyalty and betrayal, grief and healing, coming of age, corrupt institutions, survival ethics, love costs, progress vs tradition, freedom vs security, mortality and immortality, home and return, justice, truth and deception, hope against despair.

### 9.9 Rules (`rules.json`, one per line; fill `sources` from §9 keys; `why` is one or two sentences)

Generic rules (PR 3):

```json
{"id":"rule.r1-10m-one-world","version":1,"evidence":"research","severity":"warn","when":{"all":[{"fact":"length.words","op":"gte","value":10000000},{"fact":"universe.worlds","op":"lt","value":2},{"any":[{"fact":"universe.regions","op":"lt","value":4},{"fact":"pov.count","op":"lte","value":1}]}]},"message":"10M+ words rarely stay in one world unless it has 4+ distinct regions and several POVs.","why":"Long serials keep growth meaningful with fresh baselines: realm resets (xianxia) or continent-scale breadth with an ensemble (The Wandering Inn, ~14M words, five continents).","suggest":["universe.realms","universe.multiverse","universe.planet"],"topics":["scale","world","places"]}
{"id":"rule.r2-settings-by-length","version":1,"evidence":"proposal","severity":"info","when":{"all":[{"fact":"length.words","op":"gte","value":3000000},{"fact":"universe.worlds","op":"lt","value":2},{"fact":"universe.regions","op":"lt","value":2},{"fact":"arcs.expansions","op":"lt","value":1}]},"message":"3M+ words usually need 2–4 major settings or one planned expansion.","why":"Measured mega-serials change setting every 15–30% of their length or deepen an existing one.","suggest":["arc.new-region","arc.ascension"],"topics":["scale","spine"]}
{"id":"rule.r3-ladder-too-short","version":1,"evidence":"research","severity":"warn","when":{"all":[{"fact":"length.words","op":"gte","value":3000000},{"fact":"ladder.tiers","op":"lte","value":5},{"fact":"arcs.expansions","op":"lt","value":1}]},"message":"A 5-tier ladder runs out long before 3M words unless realms reset.","why":"About one major tier per 300k–700k words (LotM ~275k per Sequence, Shadow Slave ~650k per rank); resets every 2–4 tiers keep stakes.","suggest":["ladder.xianxia","ladder.late-layer","arc.ascension"],"topics":["power","scale"]}
{"id":"rule.r4-ladder-too-big","version":1,"evidence":"convention","severity":"warn","when":{"all":[{"fact":"length.words","op":"lt","value":1000000},{"fact":"ladder.id","op":"in","value":["ladder.xianxia","ladder.grade-bands","ladder.daoist-lineage"]}]},"message":"This ladder needs about 1M+ words to pay off.","why":"Crunchy grade systems and realm ladders reach their upper tiers only in long serials.","suggest":["ladder.soft-cap","ladder.metal"],"topics":["power"]}
{"id":"rule.r5-arc-words-off","version":1,"evidence":"proposal","severity":"warn","when":{"fact":"arcs.wordsOff","op":"gt","value":0.25},"message":"Your arcs add up to a length far from your target.","why":"Arc estimates more than 25% above or below the target usually mean rushed or padded arcs.","topics":["spine","scale"]}
{"id":"rule.r6-arc-count-short","version":1,"evidence":"proposal","severity":"info","when":{"all":[{"fact":"length.words","op":"lt","value":500000},{"fact":"arcs.count","op":"gt","value":6}]},"message":"Many arcs for this length; they may feel rushed.","why":"Under 500k words most stories run 3–6 arcs.","topics":["spine"]}
{"id":"rule.r7-deep-auto","version":1,"evidence":"proposal","severity":"auto","when":{"fact":"length.words","op":"gte","value":400000},"message":"Planning the complete series is switched on for this length.","why":"Series-length stories need the deep planning topics (scale, power, endgame).","set":[{"key":"deep","value":"true"}]}
{"id":"rule.r8-stagnant-setting","version":1,"evidence":"proposal","severity":"warn","when":{"all":[{"fact":"universe.scope","op":"in","value":["city","academy"]},{"fact":"length.words","op":"gte","value":2000000},{"fact":"arcs.expansions","op":"lt","value":1}]},"message":"A single city or academy past ~2M words needs a scope change or a deepening reveal.","why":"Academy series that run long widen into the world (Mage Errant); depth genres reveal deeper layers instead.","suggest":["arc.new-region"],"topics":["scale","places"]}
```

LitRPG and interplay rules (PR 6). Write them in the same format:

| id | when (fact op value) | sev | message (short) | ev. |
|---|---|---|---|---|
| rule.r9-tower-floors | universe.scope eq tower AND universe.floors eq 0 | warn | Set a floor count; it fixes your story length (~100k–250k per floor). | R S9 |
| rule.r10-system-universe | system.id in [integrated-multiverse, apocalypse] AND universe.scope in [city, academy] | info | A cosmic system usually needs a multiverse or tower to administer it. | C |
| rule.r11-crunch-stat-light | genre.all contains genre.litrpg AND system.crunch eq light | info | Readers expect visible numbers; consider labelling it progression fantasy. | R S11, S13 |
| rule.r12-shop-grimdark | system.id eq system.shop-gacha AND tags containsAny [grimdark, hard-magic] | info | Gacha/rebate systems clash with grimdark or hard-magic tone. | R L / C |
| rule.r13-vr-cultivation | system.id eq system.vrmmo AND tags contains cultivation | info | VR game stakes sit oddly with cosmic ascension. | C |
| rule.r14-dungeon-travel | system.id eq system.dungeon-core AND arcs.ids containsAny [arc.new-region, arc.multiverse] | info | A dungeon MC can't travel; use defender POV interludes instead. | C |
| rule.r15-tutorial-late | arcs.misplaced contains arc.tutorial | info | The tutorial normally opens the story. | R L |
| rule.r16-multiverse-early | arcs.misplaced contains arc.multiverse | info | Expanding before the home world is resolved shrinks earlier stakes. | R S8 |
| rule.r17-cast-large | pov.count eq 1 AND cast.recurring gte 50 | warn | Single POV with 50+ recurring characters; rotate the cast per setting. | P |
| tip.hook (not a rule) | static tip on the arcs step | info | First climax by ~chapter 5 / ~8k words. | R S4 |
| rule.r19-grimdark-cozy | tags containsAny [grimdark] AND tags containsAny [cozy] | warn | Grimdark and cozy contradict unless the contrast is deliberate. | C |
| rule.r20-hea-death | romance.promise eq hea AND ending.tone eq tragic | warn | A romance HEA promise conflicts with a tragic ending. | C |
| rule.r21-heat-minors | romance.heat gte 4 AND cast.ages in [teen, mixed] | conflict | Explicit heat with teen characters is not allowed. | C (also respect `electron/ai/minorGate.cjs`) |
| rule.r22-harem-long | tags contains multiple-lovers AND length.words gte 3000000 | info | Long harem stories need cast rotation and per-lover arcs. | R S24 |
| rule.r23-romance-mega | genre.primary eq genre.romantasy AND length.words gte 3000000 | info | Romance-led stories usually end earlier (romance shelf median ~1.2M). | R L |
| rule.r24-hardsf-cultivation | tags contains hard-sf AND tags contains cultivation | info | Explain cultivation in tech terms (magitech) or soften the SF. | C |

The hook tip cannot be checked from facts, so it ships as a static tip on the arcs step, not as a rule (there is no R18). Mark every rule's `evidence` as in the table.

### 9.10 Pet-peeve tips (review step, static, **R** S2, S8, S13 + **C**)

- No full status screen more often than about every 10k words.
- No reward without setup or cost.
- Enemies must not scale exactly with the MC.
- Do not shrink the home world in hindsight.
- No sudden premise or tone change.
- Keep about 15 or fewer active skills.
- Check the numbers.
- Show the ceiling early.
- Return to old zones to show growth.

---

## 10. Open questions for the author (put them in ADR 057 and ask before the PR that needs them)

- **Q1 (PR 7):** Step order. The author listed length last. This plan asks a coarse size on the genre step and refines it at the end, because arcs and universe depend on it. OK?
- **Q2 (PR 9):** May I install `@dnd-kit/react@0.5.4` (exact)? If not, Move buttons only.
- **Q3 (PR 5, 13, 14):** Pure-data content PRs may exceed 400 lines. Allowed, or split per kind?
- **Q4 (PR 16):** Should author templates be global (app user-data folder, shared across novels) or per novel?
- **Q5 (PR 7):** Show the wizard for existing novels (adopt flow) or after planning has started ("Edit blueprint", with a diff the author approves)?
- **Q6 (PR 11):** Should seeds be written into the Story Bible immediately at "Start planning" (the plan's default), or only after Claude's first turn?
- **Q7 (PR 11):** Should the planner inject only the selected `M_*` genre modules when a Blueprint exists? This saves tokens but changes the prompt.
- **Q8 (PR 11–12):** Are the token budgets acceptable (Claude 2,500 system + 400 start; local 900 planner / 600 brainstorm)? Which local model and context size do you use day to day?
- **Q9:** UI language. The library ships in English, and snippets for the AI stay English. Do you want German UI labels later (an `i18n` field per item)?
- **Q10:** For M14b Export, which heading scheme wins: the current numbered template or the planned `## Premise` / `## Power system` names? **Answered 22 Dec 2026: the numbered template (ADR 076).**
- **Q11 (PR 13):** Heat 4–5 policy. Confirm that the wizard should refuse heat ≥ 4 with teen or mixed-age casts, consistent with `minorGate.cjs`.
- **Q12:** Which of your planned novels should be the E2E fixture Blueprint (genre, length, universe)? Part D already lists "universe scale for the first novel" as open.

## 11. Do not

- Do not add keys to `.margin/setup.json` or change its shape.
- Do not edit the Story Bible template headings.
- Do not write sections directly.
- Do not put compatibility rules or warnings into brainstorm card prompts. They go to `label()` only.
- Do not add json-rules-engine, xstate, zustand or a UI kit. Do not use legacy `@dnd-kit/core`.
- Do not name the component `Wizard`, and do not change `test/e2e/wizard.e2e.mjs` (that is onboarding).
- Do not touch Studio/Unreal files, release, or the author's real novels folder.
- Do not mark a library entry `research` without a source from §9.

When all PRs are merged: update `docs/NEXT-SESSION.md` to return to the Studio spike (M15 PR 12) once Unreal is installed, run `npm run check` and `npm run e2e`, and report the results.

---

# Part B — Cast psychology (author request, 16 Dec 2026)

## B.0 Goal

At the end, every main-cast character has **a profile complete enough that the writer knows exactly how to portray
them**: how they think, speak, decide, react under stress, love, fight and change, and what they would never do. The
profile is built from a library of **real psychological traits and conditions** (with rough, plain-English
descriptions of how such a person behaves) and **fiction-only types** (yandere, tsundere …). When chosen types would
not normally appear together in reality, the app says so and explains why, but the author may keep the combination.

## B.1 Where it lives

- **Library:** `resources/templates/psychology.json` (strict, versioned, part of the ADR 049 builder library, so
  `templates.loadAll` and `crossCheck` know it; add a kind entry). Generated or edited the same way as the other
  template files (`tools/gen/`, then `build_all.py`, or plain JSON).
- **Author data:** a `psych` block on the character sheet `.margin/inkwright/cast/<id>.json` (loose schema, unknown
  keys kept, `schemaVersion` unchanged unless a migration is needed; if the sheet schema is strict anywhere, add a
  migration + backup + test per AGENTS.md).
- **Story Bible:** the profile summary is written only through existing catalog list fields of `characters`
  (`personality`, `voice`, `want`, `need`, `wound`, `never`, `arc`) and only where they are empty, the same rule as
  the wizard. No new `setup.json` keys.
- **Codex / writer prompt:** a compact "portrayal card" (≤ 250 tokens per character) is added to the writer's scene
  context for every character present in the beat, next to look and voice (`director.cjs` codex build, L71 today).

## B.2 Library item schema (zod 4, strict)

```js
const PsychItem = z.strictObject({
  id: Id, version: z.number().int().min(1),
  kind: z.enum(['dimension', 'trait', 'condition', 'fiction', 'attachment', 'defence', 'stress']),
  name: z.string().max(60), aka: z.array(z.string()).default([]),
  realism: z.enum(['clinical', 'research-trait', 'folk', 'fiction']),   // what kind of thing it is
  summary: z.string().max(200),
  behaviour: z.array(z.string()).min(3),          // what you SEE them do, observable, plain English
  inner: z.array(z.string()).default([]),         // how it feels from inside (for POV chapters)
  speech: z.array(z.string()).default([]),        // dialogue patterns, word choice, rhythm
  body: z.array(z.string()).default([]),          // body language, habits
  underStress: z.array(z.string()).default([]),
  inRelationships: z.array(z.string()).default([]),
  strengths: z.array(z.string()).default([]),     // every type gets real strengths, not only flaws
  growth: z.array(z.string()).default([]),        // realistic change over a story; what does NOT change quickly
  misconceptions: z.array(z.string()).default([]),// common wrong portrayals to avoid
  portrayalNotes: z.string().max(600).default(''),// respectful-portrayal note (conditions ≠ villainy etc.)
  onset: z.string().optional(),                   // e.g. "diagnosed only at 18+; before that: conduct problems"
  dims: z.array(z.strictObject({ dim: Id, lean: z.enum(['low', 'mid', 'high']) })).default([]), // typical Big Five etc.
  conflicts: z.array(z.strictObject({ with: z.string(), severity: z.enum(['info', 'warn']), why: z.string().max(300) })).default([]),
  realAnalogues: z.array(Id).default([]),         // for fiction types: the closest real patterns
  evidence: z.enum(['research', 'convention', 'proposal']), sources: z.array(Source).default([]),
  ai: Ai,                                          // same {priority, mode, snippet ≤ 400} as Part A
});
```

`conflicts[].with` uses the Part A rule-condition language on psych facts (`psych.dims.empathy`, `psych.ids`,
`age`, …), so one evaluator (`setupRules.evaluate`) serves both features.

## B.3 Library content (seed list; each entry gets behaviour, speech, stress, relationships, strengths, growth, misconceptions)

**Dimensions (sliders 0–100, kind `dimension`, `research-trait`).** Big Five / OCEAN: openness, conscientiousness,
extraversion, agreeableness, neuroticism. Add HEXACO honesty-humility. Plus story-useful dimensions: affective
empathy, cognitive empathy (kept separate on purpose: they split in psychopathy and autism), impulsivity, risk
appetite, need for control, self-esteem stability, shame vs guilt proneness, moral rigidity, trust baseline.

**Research traits (kind `trait`).** Dark Tetrad: psychopathy (primary/secondary), narcissism (grandiose and
vulnerable), Machiavellianism, everyday sadism. Also: alexithymia, high sensory-processing sensitivity, perfectionism
(self-oriented / socially prescribed), resilience/grit, authoritarianism, need for cognition, sensation seeking,
locus of control (internal/external).

**Clinical conditions (kind `condition`, `clinical`; descriptions from DSM-5-TR / ICD-11 criteria in plain words,
"rough description, not a diagnosis").** Personality disorders: antisocial, borderline, narcissistic, histrionic,
paranoid, schizoid, schizotypal, avoidant, dependent, obsessive-compulsive (OCPD). Others: PTSD, complex PTSD,
major depression, persistent depressive disorder, bipolar I/II, generalised anxiety, social anxiety, panic disorder,
OCD, ADHD, autism spectrum, dissociative identity disorder, depersonalisation/derealisation, intermittent explosive
disorder, conduct disorder (under 18), Tourette's, eating disorders (anorexia, bulimia), substance use disorder,
prolonged grief disorder, psychosis/schizophrenia, insomnia. Each gets `portrayalNotes` (for example "most people
with schizophrenia are not violent", "autism is not lack of empathy", "DID is rare and often sensationalised; keep the
alters' switching grounded").

**Attachment styles (kind `attachment`).** Secure, anxious-preoccupied, dismissive-avoidant, fearful-avoidant
(disorganised).

**Defence mechanisms and stress responses.** Denial, projection, displacement, intellectualisation, humour,
sublimation, rationalisation, splitting, reaction formation; fight / flight / freeze / fawn.

**Fiction-only types (kind `fiction`, `realism: fiction`).** The *-dere* family: yandere, yangire, tsundere,
kuudere, dandere, deredere, himedere, kamidere, bakadere, sadodere, dorodere, mayadere, undere, hiyakasudere.
Also chuunibyou, genki, ojou-sama, onee-san type, cold young master, arrogant young master (cultivation),
battle maniac, "smiling villain", hidden-power slacker, overpowered-but-humble MC. Each lists `realAnalogues`
(yandere → obsessive love, anxious attachment, borderline traits, possessive jealousy; tsundere → shame-prone,
avoidant/anxious mix; kuudere → alexithymia or emotional suppression; chuunibyou → identity exploration in
adolescence) and a note on what fiction exaggerates or romanticises (for example "yandere violence is abuse; the
genre treats it as devotion").

## B.4 Plausibility checks (rules, advisory, dismissible)

Rules are data in `psychology.json` (`conflicts`) plus a few cross-item rules in `resources/templates/psych-rules.json`,
evaluated by the Part A evaluator. Every message says **why** in one or two sentences and offers fixes. Examples:

| Combination | Severity | Why (short) |
| --- | --- | --- |
| psychopathy or antisocial + affective empathy high | warn | Low affective empathy is the core of psychopathy; cognitive empathy can be high (that is how manipulators read people). Suggest: keep cognitive empathy high, lower affective empathy, or call it "secondary psychopathy" / trauma-driven coldness. |
| antisocial PD with age < 18 | warn | The diagnosis requires adulthood; under 18 it is conduct disorder or callous-unemotional traits. |
| narcissistic (grandiose) + low self-focus / high humility | warn | Contradicts the definition; maybe vulnerable narcissism or false modesty as a mask. |
| avoidant PD + extraversion high | info | Avoidance is fear of rejection, not lack of wish for people; very high sociability contradicts it. |
| schizoid + strong wish for closeness | warn | Schizoid people do not want close relationships; the wish-but-fear pattern is avoidant. |
| autism + "no empathy" | warn | A common misconception; autistic people often feel strong affective empathy and struggle with reading cues. |
| OCD described as "liking things tidy" | info | OCD is distressing intrusive thoughts and compulsions; tidiness as a value is closer to OCPD. |
| bipolar shown as "mood swings within minutes" | info | Episodes last days to weeks; fast shifts fit borderline better. |
| borderline + secure attachment | info | Borderline usually comes with insecure (often fearful) attachment. |
| yandere + secure attachment + low jealousy | info | The type is defined by obsessive, possessive attachment. |
| Dark Tetrad high on all four + "beloved by everyone who knows them well" | info | Possible as a mask, but people close to them usually notice; plan the cracks. |
| any condition + "fixed after one talk" in the arc | info | Real change is slow; show setbacks. |
| magical or supernatural cause set (soul overlay, curse, system effect) | — | Warnings are downgraded to info with "explained by: …". A fantasy reason is allowed to break reality on purpose. |

The checks run in the main process (`cast.checkPsych`) on every change, like `blueprint.check`.

## B.5 The finished profile (what the author and the writer get)

For each main-cast character the Cast view's new **Psychology** tab, and a generated section in the character's
codex note, show:

1. **Snapshot**: one paragraph, plus the chosen types with evidence badges.
2. **Dimensions**: OCEAN + empathy split + the story dimensions as bars, with "what this looks like on the page".
3. **Core**: want, need, wound, the lie they believe, values ranked, fears, shame triggers, what they would never do.
4. **Behaviour**: daily habits, body language, how they enter a room, decision rules ("when cornered they …").
5. **Speech**: vocabulary, sentence length, tics, what they avoid saying, how they lie, sample lines (written by the
   AI on request, marked as suggestions).
6. **Under stress**: stress response, defence mechanisms, escalation ladder from calm to breaking point.
7. **Relationships**: attachment style, how they love, fight, apologise (or not), with each other main character.
8. **Arc limits**: what can realistically change over the story, how fast, and what setbacks look like.
9. **Portrayal notes**: misconceptions to avoid; for real conditions, a respectful-portrayal note.
10. **Warnings**: active plausibility warnings, or "explained by …".

Completeness meter: the tab shows which of the ten parts are still empty and offers "Brainstorm this" (8 cards,
Part A rules on context budgets apply) for each gap.

## B.6 PRs

- **B1** Schema + `psychology.json` part 1 (dimensions, research traits, attachment, defences, stress) + cross-check +
  tests. ADR 059 ("psychology library: real vs fiction, advisory realism checks").
- **B2** `psychology.json` part 2 (clinical conditions) with sources (DSM-5-TR / ICD-11 summaries, NIMH/NHS pages)
  and `portrayalNotes`. Pure data; may exceed 400 lines (ask, see Part A Q3).
- **B3** Fiction types + `psych-rules.json` + `cast.checkPsych` + tests (one test per row of the B.4 table, plus "a
  supernatural cause downgrades to info").
- **B4** Cast view **Psychology** tab (pickers with search, sliders, live warnings, completeness meter) + wizard
  People step links archetypes to psych presets + E2E.
- **B5** Profile output: codex note section, Story Bible seeding into empty `characters` fields, writer portrayal card
  (≤ 250 tokens per present character, tested), "Brainstorm this" per gap.

Safety: profiles are fiction aids, not diagnoses; the UI says "rough description" on every clinical entry. Minor
gate unchanged.

---

# Part C — Voice Lab (author request, 16 Dec 2026)

## C.0 Goal

The author uploads one or more `.epub` files **by the same author**. Inkwright mines them for scenes of every kind
that occurs in a web novel, builds a training set, and fine-tunes the local writer model with a **LoRA adapter** so
that, asked to write a similar scene, it reads like it could come from the same book. When the result is good, the
author sees generated scenes next to the original source scenes, side by side, and on acceptance it is saved as a
**preset voice** named `<ebook title> — <base model>`. Preset voices can be picked in the Story Bible's voice section;
picking one makes the writer load the adapted model.

## C.1 Ground rules

- **Local only.** Book text never leaves the PC. It is not sent to Claude (claudeGuard purpose `voice-lab` is
  refused for book text). Claude may receive only numbers (stylometric scores) and the author's own text.
- **Private use.** Imported books and adapters live in `<userData>/voice-lab/`, never in a novel folder, never in the
  repo, never in an export. The UI states that the author must own the books and that a voice trained on another
  author's books is for private drafting; before publishing chapters written with a preset voice the Book export
  shows a reminder. Ask the author (E-C1) how strict this should be.
- **No copying.** Every generated scene is checked for verbatim overlap with the source books (any shared run of
  ≥ 12 words, or > 2 % of 8-gram overlap, fails the sample and lowers the score). The check also runs when a preset
  voice writes into a real chapter, with a visible warning.
- **Imported text is untrusted data** (HANDOFF Part 9.3): wrap it as data in prompts; the file agent never sees it.
- **GPU queue:** training is a new phase "voice training" that unloads the writer and ComfyUI first, can be paused,
  and resumes from the last checkpoint.

## C.2 Pipeline

1. **Import** (`electron/voice/epub.cjs`, uses the existing `jszip`): read OPF spine order, strip HTML to text with
   paragraphs kept, drop front/back matter (TOC, copyright, afterword, author notes, "Support me on Patreon"). Fuzz
   test against zip bombs, path traversal and broken encodings (Part 11 rule). Several books → one corpus, with a
   check that the metadata author matches (warn if not).
2. **Segment into scenes**: chapter boundaries, scene breaks (`***`, `⁂`, blank-line runs, `<hr>`), POV or
   time/place shifts found by the local helper; scenes of 400–3,000 words (split or merge to fit).
3. **Classify scene types** with the local helper (structured output, zod schema via Ollama `format`), several labels
   per scene with confidence. Taxonomy (`resources/voice/scene-types.json`): chapter-opening hook, cliffhanger
   ending, action/fight, duel, battle (mass), aftermath, training/grinding, level-up/system message, power reveal /
   face-slap, tournament, dungeon/exploration, travel, worldbuilding/exposition, lore reveal, mystery/clue, horror/dread,
   banter/comedy, everyday/slice of life, crafting/cooking/shop, negotiation/politics, scheming, villain POV,
   interlude/side POV, emotional/grief, confession/romance, intimate (adult only, minor gate applies), flashback,
   introspection, letter/document, group strategy meeting, reunion, betrayal, death scene, victory/feast.
4. **Pick samples**: per type, up to 20 scenes (at least 3 for the type to count), spread across the books and
   across early/middle/late chapters; 10 % held out for evaluation, never trained on.
5. **Build training pairs** ("back-translation"): the local helper writes a beat outline for each scene (characters,
   setting, what happens, POV, tense, length) in the same format the writer gets from the director. Training pair =
   outline + scene type + the writer system prompt → original scene text. Names in the outline are kept, so the
   model learns voice, not plot; an option replaces proper nouns with placeholders to reduce plot leakage.
6. **Baseline**: before training, the current writer writes every held-out outline. Measure:
   - stylometry against the source: Burrows' Delta on the top 150 function words, sentence-length and
     paragraph-length distributions, dialogue ratio, adverb rate, POV/tense consistency, the project's existing
     AI-ism checks (ADR 044);
   - perplexity of the held-out originals under the model (lower = closer);
   - a blind local-judge pass ("which of these two passages is from the same book as these three samples?").
7. **Train** a QLoRA adapter (`tools/voice-train/`, a small Python project, run as a child process with progress over
   stdout JSON lines): rank 16–64, 1–3 epochs, sequence length 4,096, 4-bit base. Tool: **Unsloth** (Windows
   support, fits a 12B model in about 12 GB with 4-bit QLoRA; verify on build day). The base weights must be the
   **same model** the writer runs in Ollama/KoboldCpp (the Hugging Face safetensors of the exact fine-tune); a
   mismatch makes the adapter useless, so the setup check compares names and refuses unknown pairs.
8. **Evaluate and iterate**: same metrics as the baseline. "Success" = Delta at least 30 % closer than the baseline,
   perplexity lower, judge picks the generated passage as "same book" ≥ 40 % of the time (chance is 50 %), and zero
   verbatim-overlap failures. If not reached, try up to three settings (rank, epochs, learning rate) and keep the
   best; report honestly if it never reaches the bar.
9. **Review (side by side)**: for each scene type, the held-out original on the left and the adapted writer's scene
   from the same outline on the right (plus the untuned baseline in a collapsible third column). The author rates
   each pair (good / not yet) and accepts or rejects the voice as a whole. Scores are shown in plain English ("closer
   to the book than before in sentence rhythm and dialogue; weaker in action scenes").
10. **Save as preset voice**: convert the adapter to GGUF with llama.cpp's `convert_lora_to_gguf.py`, then
    `ollama create inkwright-voice-<slug>` with a Modelfile `FROM <writer base>` + `ADAPTER <adapter.gguf>` (Ollama
    supports adapters for Llama, Mistral and Gemma bases; KoboldCpp takes `--lora`). Store
    `<userData>/voice-lab/voices/<slug>.json`: `{ schemaVersion: 1, id, name: "<book title> — <base model>",
    books: [{title, author, sha256}], baseModel, adapter: {path, sha256, rank, epochs}, ollamaModel, sceneTypes,
    metrics: {baseline, final}, createdAt, accepted: true }`.

## C.3 Using a preset voice

- **Pick:** the Story Bible "Voice" topic (catalog `style.voice`, Style Guide "Voice in three adjectives") gets a
  "Preset voice" picker in the Planner/Style view. The choice is stored in `.margin/inkwright/voice.json`
  (`{schemaVersion: 1, preset: id | null, strength}`), **not** in `setup.json`, and the line "Preset voice: <name>"
  is written into `style.voice` only if that field is empty.
- **Write:** when a preset is set, the writer backend uses `ollamaModel` (or KoboldCpp with `--lora`) instead of the
  plain writer; the system prompt and Style Guide still apply. If the adapter is missing (another PC), the writer
  falls back to the plain model with a visible notice. Per-scene override: the beat can say "use preset voice for this
  scene: no".
- **Model change:** if the author switches the writer base model, presets for the old base are marked "needs
  retraining" and are not loaded.

## C.4 PRs (ADR 060)

- **C1** `epub.cjs` import + cleaning + fuzz tests (fixtures: small public-domain EPUBs made in the test, no
  copyrighted text in the repo).
- **C2** Segmentation + scene classification (helper injected as dep, fake in tests) + `scene-types.json`.
- **C3** Stylometry module (`electron/voice/stylo.cjs`: Delta, distributions, overlap check) + baseline report UI
  ("Voice Lab" view, lazy). Useful alone: it shows how the current writer differs from the book.
- **C4** Training-pair builder + dataset export (JSONL) + setup check for the training tool (detect Python, CUDA,
  Unsloth; **ask the author before any install or model download**).
- **C5** `tools/voice-train/` runner + GPU-queue phase + progress/pause/resume (fake trainer in CI).
- **C6** Evaluate-and-iterate loop + side-by-side review UI.
- **C7** GGUF conversion + `ollama create` + preset store + KoboldCpp `--lora` path.
- **C8** Preset picker in the Story Bible voice section + writer switch + fallback + export reminder + E2E with a
  fake backend.

---

# Part D — Builders M12–M18 (Cast, Power systems, Studio, Universe, Exports)

Binding decisions for this Part are in section 0.2 above.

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

> Status: done (#83, #86, #88; ADR 047–049, 055).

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
> choices in Studio. Items 6 and 7 are open and can start: they waited for the Studio choices (item 14b), done on
> 20 Dec. The per-novel stat-rule setting from item 5 is dropped for now.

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

> Status (22 Dec 2026): done (ADR 076, 077).

11a. **Export to Story Bible.** `electron/builders/storyBible.cjs` renders builder data into sections (see
    `docs/STORY-BIBLE-EXPORT.md`), merges each section line by line against `.margin/inkwright/builder-base/`
    (reuse `merge3` with `lines`, ADR 041/043), shows a per-section review, writes through `Novel.write`.
11b. **Gaps.** "To fill" lines, the Planner checklist (jump to each gap), and an 8-card brainstorm button per gap
    that uses builder data as context. *Done when:* a novel started only in the builders exports a Story Bible with
    marked gaps; editing the Story Bible by hand and exporting again keeps the author's lines.

### M15 — Inkwright Studio (Unreal + MetaHuman) and the light viewer

> Status (22 Dec 2026): items 12, 13, 14, 14b and 15 are done (ADR 050, 056), 15a in its first version (ADR 061).
> Open: items 16–18 and the leftovers in Phase 5 of `docs/PLAN-OPEN-NOTES.md`. `studio/` is still in this repo.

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
15a. **Race and part assets (author, 16 Dec 2026; ADR 061).** *Status 21 Dec 2026: registry, Studio import and both
    proofs done (ADR 061); the registry is `<userData>/studio/assets/` (not `registry.json` alone), the import script is
    `studio/Content/Python/import_assets.py`. The form is Cast › 3D models… (22 Dec). Open: textures of
    registered models, placing whole bodies, image-to-3D, CC5 Auto Setup.* How the models for races, parts and creatures are
    made so they look like finished, textured, rigged game models (the look of Tripo Studio's exports: clean PBR
    textures, quad-friendly topology, auto-rigged, `.glb`/`.fbx`):
    - **Sources**, in order of preference: (1) **Blender** (free; sculpt, retopology, UVs, texture bake, Rigify or a
      MetaHuman-compatible armature; scripted with Blender Python from `tools/blender/` so steps are repeatable);
      Maya/ZBrush only if the author owns them; (2) **Character Creator 5** characters exported as FBX through
      Reallusion's **Auto Setup for Unreal** (needs the author's CC5 licence); (3) **AI image-to-3D** (decided 16 Dec 2026) as a starting mesh: a ComfyUI concept image of the race (Part 5 pipeline, adults only) →
      a local image-to-3D model (candidates to verify on build day: TRELLIS 2 (MIT), TripoSG / TripoSR (MIT);
      Hunyuan3D's licence excludes the EU, UK and South Korea, so do not use it) → Blender cleanup, retopology and
      rig. Tripo's own cloud service would need the author's account and sends images off the PC; ask first.
    - **Into Unreal**: import as **Skeletal Meshes**. Bodies that stay humanoid share the MetaHuman body skeleton (or
      a compatible one) so animations and the Studio sliders work; different bodies (taurs, nagas, winged, quadruped)
      get their own skeleton plus an **IK Rig + IK Retargeter** to reuse humanoid animations where it makes sense.
      Parts (ears, horns, tails, wings) are separate skeletal meshes attached to sockets or, for tails/wings, extra
      bones driven by Control Rig / physics. Record per part in `parts.json` `unreal.method` which route it uses.
    - **Pipeline in Inkwright**: `electron/studio/assets.cjs` keeps an asset registry
      (`<userData>/studio/assets/registry.json`: id, race/part id, source, licence, files, sha256, skeleton). Studio
      imports registered assets with an Unreal Python script (`studio/Scripts/import_assets.py`: FBX/GLB import
      options, skeleton assignment, LODs, materials). Licence field required; CC5 and MetaHuman assets never go into
      the public repo.
    - *Done when:* one elf (humanoid, shared skeleton, ear part) and one non-humanoid race (own skeleton, retargeted
      idle) import through the script, show in Studio, and export to `.glb` that opens in Blender.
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

### M16a — The universe in Studio, SpaceEngine-style (author, 16 Dec 2026; ADR 062)

The goal for Studio is a universe that feels like **SpaceEngine**: one seamless world you can fly through from the
whole universe down to a galaxy, a star system, a planet and its surface, with real scale, stars and nebulae, planet
atmospheres, day and night. Unlike SpaceEngine, magic is part of the physics.

- **One generator.** Inkwright's seeded generators (M16, `electron/world/`) stay the only source of truth. Studio
  reads the same world tree and generated data (cell maps, heightmaps, biome maps, star catalogues exported to
  `<userData>/studio/world-cache/`), so the three.js views, the exported map and Studio always match. Studio never
  invents geography.
- **Seamless scale** in Unreal: Large World Coordinates (double precision), a floating origin per scale, and a
  hand-off between representations: galaxy = GPU particle cloud (Niagara) + volumetric nebulae; system = orbit
  scene with real or schematic distances; planet = cube-sphere with quadtree LOD from the generator's heightmap,
  Sky Atmosphere and Volumetric Clouds; surface = a streamed landscape tile around the camera.
- **Magic layers** (all data-driven from `laws.json`, `cosmologies.json`, `space.json` energy-density levels):
  energy-density as visible fields (mana nebulae, glow on high-density zones), ley lines drawn on planets, planes
  and layered realms as switchable layers (mortal → immortal → divine, with the transition shown as a veil or gate),
  portals and multiverse gates as places you can fly to, world-tree or flat-world cosmologies rendered as their own
  shapes, and per-plane laws shown as overlays (for example "no FTL here", "gravity 0.6", "qi density ×10").
  Physically impossible bodies are allowed when a law says so (floating islands, a sun that orbits the world).
- **Story layers**: polities, settlements, MC path, chapters, canon places as toggleable labels, like M17.
- **Performance**: the GPU queue phase "3D studio" applies; quality presets for the 12 GB card.
- PRs (after the M15 spike works): **16a-1** world cache export + Studio import script; **16a-2** galaxy and system
  views; **16a-3** planet LOD + atmosphere; **16a-4** magic layers; **16a-5** seamless transitions and fly controls.
  *Done when:* from one seed, the author flies from the universe view to a named settlement on a planet without a
  loading screen longer than 2 s, and the same places appear in the exported map.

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
29. **Interactive planning map, in the style of universemap.net (author, 16 Dec 2026).** One offline HTML file (no
    network, three.js and data inlined, size budget checked in CI) with **continuous zoom across all scales**
    (universe → plane → galaxy → sector → system → body → region → settlement → site): logarithmic zoom with the
    mouse wheel, a scale bar that switches units (km → AU → light-years → "planes"), labels that fade in and out by
    importance, click for an info panel (canon summary, chapters, polity, laws, energy density), search, and layers
    (magic density, ley lines, polities, trade routes, MC path, chapter markers). Everything is visible (it is the
    author's tool, no spoiler hiding). Uses the same generator data as the app and Studio.
30. **Printable maps.** PNG/SVG at book and EPUB sizes, wired into `book.cjs`.

---

## 5. Safety and privacy (unchanged rules, applied to the builders)

- `claudeGuard`: description-to-model and recommendations send builder data, never explicit chapter text.
- Minor gate: numeric age on every sheet; under 18 → no posed renders, pictures, turntables or ComfyUI images.
- Coverage: the `base-layer` outfit is always on and cannot be removed; there is no setting to remove it.
- No telemetry; Studio talks only to `127.0.0.1`.
- Licences: never commit MetaHuman assets or generated characters to the public Inkwright repo.

## 6. Open questions

Moved to Part E.

---

# Part E — Open questions (one list; ask before the PR that needs each)

**Story Setup Wizard (Part A):** Q1–Q12 in Part A §10. Answered 22 Dec: Q5 yes, with a diff; Q7 yes, if a comparison shows
nothing lost; Q8 budgets stay, `qwen3:14b`; Q12 an invented LitRPG. Still open: Q9 (German labels) and Q10 (before M14b).

**Cast psychology (Part B)**

- ~~**E-B1 (B1):** Which main-cast roles get the full profile by default: protagonist and antagonist only, or every
  entry in the `characters` list?~~ Answered 16 Dec: every main character in `characters`; supporting cast optional.
- ~~**E-B2 (B3):** Should plausibility warnings be on by default, or only when the author asks "check realism"?~~ Answered 17 Dec: on by default.

**Voice Lab (Part C)**

- ~~**E-C1 (C1):** The books will often be by other authors. Confirm: private drafting use only, nothing published
  that copies the voice of a living author without permission, and a reminder on export. Or stricter (only books the
  author wrote)?~~ Answered 16 Dec: private use + reminder + verbatim-copy check.
- ~~**E-C2 (C4):** May I install the training stack when C4 starts (Python 3.12 venv, PyTorch with CUDA, Unsloth,
  llama.cpp conversion script; about 10–15 GB) and download the writer's base weights from Hugging Face (about 8 GB in
  4-bit)?~~ Answered 17 Dec: yes; installed in `E:\Inkwright-VoiceLab` (Python 3.10).
- ~~**E-C3 (C4):** Which writer model should be tuned first (the one Ollama uses today)?~~ Answered 17 Dec: the writer in
  use, Rocinante-X-12B-v1.

**Builders, Studio, Universe (Part D)**

- ~~**E-D1 (M15 15a):** The 15 Dec decision says "no AI mesh generation". The Tripo Studio reference suggests
  AI image-to-3D. Keep it off (Blender/CC5 only, Tripo is only the quality target), allow a local open model as a
  starting mesh, or allow Tripo's cloud service with your account?~~ Answered 16 Dec: "the character building happens in Unreal; how assets get there is up to you" → local open image-to-3D as a starting mesh + Blender + Unreal import; Tripo cloud not used.
- **E-D2 (15a):** Do you own Character Creator 5 (and Auto Setup), Maya or ZBrush, or Blender only?
- **E-D3 (M16a):** How real should space be: true distances and real physics (SpaceEngine), or compressed
  "story scale" distances by default with a switch?
- Earlier builder questions still open: which races must look right first (proposed: human, elves, dwarf, orc,
  beast-kin, dragonkin, fiend, homunculus/chimera parts; PR 15); integration speed for the chimera MC (PR 10);
  universe scale for the first novel (PR 19).
