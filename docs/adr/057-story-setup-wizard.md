# ADR 057: Story Setup Wizard before planning, fed by versioned template libraries

- Date: 2026-12-16
- Status: accepted

## Context
The author wants scripted pop-up steps before the brainstorm (genre → genre-specific choices such as the LitRPG
system → power ladder → structure and drag-and-drop arcs → universe → length → review), every choice backed by
templates from bestseller research, plus a compatibility engine that knows how choices interact (for example 10M+
words in one small world). The plan is Part A of `docs/HANDOFF-BUILDERS.md` (merged on this date with the
builders plan and the author's new requests: cast psychology, Voice Lab, race assets, the universe in Studio). It
comes before M15 because Unreal is not installed yet.

The research left eight points unverified. Checked in the repo on 2026-12-16:

1. **Margin and unknown `setup.json` keys.** Margin's `NovelSetup` (`Sources/Margin/NovelSetup.swift`) decodes
   with explicit `CodingKeys` and `decodeIfPresent`, so unknown keys are **ignored on read and dropped when Margin
   saves** the file. Values must be `[String: String]` and lists `[SetupEntry]`. A new key would therefore survive
   only until Margin's next save: the wizard adds no keys to `setup.json`.
2. **`templates.loadAll` and unknown files.** It reads every `*.json` under `resources/templates/`, **sub-folders
   included**, and one unknown `kind` makes the whole library fail with "unknown kind" (non-JSON files are
   ignored). `test/templatesLoadAll.test.mjs` records this. The wizard library therefore lives in its own folder
   **`resources/story-setup/`** next to `resources/templates/` (never inside it) with its own loader.
3. **Export to Story Bible mismatch.** `docs/STORY-BIBLE-EXPORT.md` (M14b, not built) plans headings like
   `## Premise`, `## Power system`, `## Races and peoples`; the current template
   (`resources/templates/Story Bible — Template.md`) has numbered headings `## 1. Series core` … `## 16. Decisions
   log`, which `planner.render` fills and Margin checks. The wizard writes **only catalog values and list items**
   through `planner.set` / `planner.upsert` and never writes sections. Which scheme M14b uses is open (Q10).
4. **IPC prefixes.** `setup.*` is taken (`setup.check`, `setup.install`: the Setup Check). `blueprint.*` is free and
   is used.
5. **Packaging.** electron-builder ships `resources/**` inside `app.asar` (`package.json` → `build.files`), and
   `templates.cjs` resolves its folder from `__dirname` (`../../resources/templates`); the packaged app already loads
   the builder library this way (checked for ADR 049). `resources/story-setup/` ships and resolves the same way.
6. **`edited` / `changed`.** `planner.set` / `upsert` push to `s.changed` (highlights in the UI; resets
   `reviewed`). Only `plan.setField` (the author's hand edit) adds to `s.edited`, which produces `[EDITED]`. Seeding
   with `set` / `upsert` therefore causes no `[EDITED]` message; the seeded keys are **not** added to `edited`, and the
   `[START]` message announces them instead. `s.changed` is cleared after seeding, as `plannerTurn` does with `keep`.
7. **Data paths.** `Novel.load` / `store` and `readData` / `writeData` take paths relative to `.margin/` and write
   atomically with backups; the brainstorm already stores `.margin/inkwright/brainstorm/<topic>.json` with
   `novel.store`. The Blueprint uses `novel.store('inkwright/blueprint.json', …)` and `novel.load(…)` with an
   `onCorrupt` callback, the same pattern.
8. **Genre module ids.** `knowledge.genreModules()` returns the raw Markdown section of `workflow.md`. Ids are found
   with `/M_[a-z_]+/g`: `M_tier_ladder, M_system_ui, M_crossover, M_jianghu, M_romance_arc, M_masquerade,
   M_cost_ledger, M_dread, M_episodic, M_macro_history, M_pantheon, M_shuangwen, M_kr_modern, M_continuity,
   M_promise_ledger, M_style` (16; the handoff listed 10). The loader's cross-check uses this list.

## Decision
- A data-driven wizard in front of the existing planner, not a second planner. Its output is a **Story Blueprint**
  at `.margin/inkwright/blueprint.json` (loose zod schema, `schemaVersion: 1`), compiled three ways: catalog seeds
  for **empty** `setup.json` fields and lists, a token-budgeted block in the planner's system prompt and `[START]`
  message, and topic-sliced "decided so far" context for the 8-card brainstorm.
- Library: strict, versioned JSON in `resources/story-setup/` (genres, systems, ladders, arcs, universes, lengths,
  structures, archetypes, tropes, rules, steps), each item with `evidence` (research / convention / proposal) and
  sources, linking to existing builder ids (power systems, law presets, cosmologies) and `M_*` modules instead of
  duplicating them.
- Compatibility engine: an in-house evaluator (about 100 lines) using json-rules-engine's condition shape; no new
  dependency. Warnings are advisory and can be dismissed. Rules never go into brainstorm card prompts, only into
  the post-hoc `label` step ("creativity first", ADR 009).
- Drag and drop: `@dnd-kit/react` 0.5.4 pinned exactly, only after the author approves the install (Q2); Move
  up / down / to buttons always work without it.
- IPC `blueprint.library/get/save/check/preview/saveTemplate`; the component is `StorySetup.jsx` (the existing
  `Wizard.jsx` is onboarding).

## Consequences
- No folder-format change: Margin keeps working, and the Story Bible fills through the existing renderer and merge.
- Two template loaders exist (builders and story setup); the story-setup loader cross-checks against the builder
  library, so a renamed builder id fails the tests instead of breaking silently.
- Most numeric thresholds come from one reader's library and a few bestsellers; they ship as data with visible
  evidence badges and are easy to retune.
- Token budgets (Claude 2,500 system + 400 start; local 900 planner / 600 brainstorm) are untested estimates and
  stay constants until measured.
- Open questions (asked before the PR that needs each; Part A §10 of the handoff): Q1 coarse length on the genre
  step, Q2 dnd-kit install, Q3 data PRs over 400 lines, Q4 global vs per-novel author templates, Q5 adopt flow /
  edit after start, Q6 seed timing, Q7 narrowing genre modules, Q8 token budgets and the daily local model, Q9 UI
  language, Q10 M14b heading scheme, Q11 heat ≥ 4 with teen casts, Q12 the E2E fixture novel.
- A11 (seeds): every catalog key the seeds target exists (core.genre, core.mode, world.system, world.progression,
  world.cosmology, plan.length, plan.volumes, plan.arcCount, plan.powerScale; lists arcs, tiers, rules, tracked), so
  none were dropped. The Blueprint reaches the planner only once it is `applied`; a draft never changes a prompt.
- A12 (brainstorm): the setup reaches card prompts only as inspiration, like the decisions; setup rules reach only
  the post-hoc label step, so cards are never shaped by them (ADR 009 stays intact). A test checks every rule message
  against every card prompt.
- Q4 answered (16 Dec): author templates are shared by all novels; the decisions stay per novel (ADR 058).
- Step 3.4 (22 Dec 2026), genre step: 27 cards are 1.3 screens at 1600×1000 and 2.5 at 1280×800, with the size question below them, so
  the step can show one group (`group` on each genre). All genres is the default; chosen genres stay visible.
- Step 3.4, ending tone: `endingTone` on a genre (only Grimdark has one: ambiguous) is taken over from the main genre until the author
  chooses on the review step. `endingBy` says who decided. Nothing is sent to the planner while nobody did, so older Blueprints give the
  same prompts as before.
- Step 3.4, genre modules (Q7, D5): the planner keeps getting all of them. Sending only the chosen genres' modules would save 1,700 to
  3,000 characters (median 2,460, about 600 tokens) of a 15,400-character prompt. What it would lose: `M_crossover` for the regression
  hero, reincarnation tropes and the isekai universe; `M_romance_arc` for the romance tropes; `M_dread` for an eldritch villain;
  `M_masquerade` for a hidden world, whenever the genre does not name them. The author's condition was that nothing is lost.
