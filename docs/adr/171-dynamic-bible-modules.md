# ADR 171: Story Bible sections that follow the genre

- Date: 2026-12-26
- Status: **accepted** (the author, 26 Dec 2026: all five proposals as written, and all steps one after another). Done: all steps.
- Source: the author's design "A Dynamic, Genre-Aware Story Bible" (Dec 2026). It was written without access to the code; this record checks it against `main` at 8e6ee94 (1.21.0).

## Context
The story setup already shows and hides its pages by genre, but every Story Bible has the same 16 sections. A story about somebody reborn into a novel they know needs death flags and the original plot; a cultivation story needs other things. The design proposes **bible modules**: small packages, one per genre or trope, that can be combined and switched off without losing text.

The idea holds. Most of what it wants to build on exists. Six things in it do not fit the code and are changed below.

### What exists and is reused
| Need | Exists |
|---|---|
| Conditions | `setupRules.evaluate` (31 facts, 12 operators), `Cond` in `builders/schemas.cjs` |
| Library with id and link checks, content hash | `core/storySetup.cjs`; the author's own templates (`mine.`) in `<userData>/story-setup/templates.json` |
| Writing blocks into the bible, with review and line merge | `builders/storyBible.cjs` (`render`, `preview`, `apply`): sections 2, 3, 7 and 8 |
| Gaps with Write / Brainstorm / Show | the same file (`gaps`, `gapCard`, `fill`), marked by `**To fill:**` in the text (ADR 077) |
| Changes per chapter that the author approves | `core/continuity.cjs`: entity, field, from, to, quote, chapter, pending / approved / rejected (ADR 013) |
| Moving and removing chapter numbers | `core/forget.cjs`, `core/renumber.cjs` |
| Facts per scene under a token limit | `core/codex.cjs` and `ai/promptBuilder.cjs` (codex: 2,200 tokens of 16,384) |
| Answers in a fixed JSON shape | both ways: Claude Code with `--json-schema`, Ollama with `format`; one retry (`ai/llm.cjs`) |

The bible template is `resources/templates/Story Bible — Template.md`: 1 Series core, 2 World rules, 3 Main cast, 4 Supporting cast, 5 Relationships, 6 Places, 7 Factions, 8 Timeline, 9 Canon log, 10 Progression ledger, 11 Setups & payoffs, 12 Open threads, 13 Glossary, 14 Hard rules, 15 Roadmap, 16 Decisions log.

The `M_*` ids (`M_crossover`, `M_tier_ladder` …) are 16 blocks of questions for the planning session, in the knowledge file. They store nothing. Ours are called `bible.*`, so nothing clashes.

### What does not fit, and was tried
1. **HTML comments as markers cannot be used.** `docs/STORY-BIBLE-EXPORT.md` rules them out, the editor runs with `html: false`, and `canon.facts` hands such a line to the AI as a fact (tried). What Margin does with them can't be tested on this PC.
2. **"Author only" and "dormant" would leak.** In a novel with a brief, every line the author adds to `Story Bible.md` goes into the local writer's rules through `canon.changes`. Tried on a copy of the sample novel: a line marked "author only" and a line under a "Dormant" heading both arrived there. This has to be solved first.
3. **The sample conditions never fire.** They use `operator`, `genres` and `tropes`; the code has `op`, `genre.all`, `tropes.want`, and ids like `genre.cultivation`. `transmigration` and `reincarnated-into-novel` do not exist. Ids like `reinc.originalFate` fail the id rule (lower case only).
4. **A second state file would duplicate the continuity file.** `bible-state.json` would hold what `continuity.json` holds, need its own approval list, and its own handling of deleted chapters. What is really missing is "the value as of chapter N": today the change approved last wins, also when it belongs to an earlier chapter (tried).
5. **Half of the cultivation module exists.** Realms with lifespan, rarity and breakthrough are the ranks of the power system, techniques are skills, sects are factions, world tiers are the Universe. The setup already asks "Who does the hero belong to?", "How does the hero get here?" and "What does the hero know?".
6. **Section numbers.** The design's example puts genre notes in section 9, which is the canon log. A block under section 3 is taken for a person by the cast import (tried).

## Decision

### 1. Two marks in plain text, and one reader for all AI calls
- `- **Secret:** Fate in the original: dies at the Azure trial`. The planner and the director may read it; the local writer never does. The author can put it before any line, also without a module.
- `### Romance (resting since chapter 212)`. No AI reads the block. The text stays where it is; waking it only takes the words in brackets away.
- Both work like `**To fill:**`: visible, plain Markdown, kept by Margin, and they still work after a heading is renamed.
- `canon.cjs` gets one function that says who may read what. Every place that gives the bible to an AI uses it: `canon.changes`, director, pipeline, planner (`adoptMessage`), notes desk, outline, brainstorm, search by meaning, pictures, talk to a character. A line that starts to rest must not be reported as "REMOVED, no longer true".
- `known`, `facts` and `changes` leave secrets out unless the call says `secrets: true`, so a forgotten caller hides too much, never too little. A secret takes along its paragraph or list entry and what is indented under it. A test fails when new code reads the bible past `canon.cjs`.
- In "Write next", only the private plan gets the secrets; the calls that write prose have their own reference text without them.
- A line that became a secret, or a block that rests, is not told as "REMOVED". The director hears that it is secret or rests; the writer hears nothing about secrets.
- The template's "**Secrets** (who knows what):" is such a line, so old bibles profit too. The plan's own field "Secrets" of a character reached the writer when the character was not on the roadmap; that is closed.
- The cast import takes no secret and nobody who rests, but it still takes an age from any line: the age check must know it.
- **Limits:** the director knows the secrets and writes the scene cards. It is told to name only what the scene shows; code cannot fully prevent a hint. The Notes desk, the Muse and the Claude agent can open the files themselves; they are told what the marks mean, which is a request, not a lock. The search by meaning shows its finds to the author only.

### 2. A module is a file in `resources/story-bible/modules/`
Strict zod schema `BibleModule`, loaded like the setup library. As in the design (`activateIf`, `suggests`, `conflictsWith` as a warning only, `sections`, `fields`, `questions`, `checks`, levels core / recommended / optional), with the real operators, facts and id rule. Two new facts come from answers the setup already has: `arrival.kind` and `arrival.knows`.
- **Built (step 2):** a module has lines about a person (`person`) and `sections` with `fields`, or with one repeated line (`item`: one death flag after the other). Each line brings its own question (`ask`), which becomes the "To fill" text, so the separate `questions` of the design are not needed. `secret` writes the mark of point 1 and forces `writer: never`. `tracked` lines change over the chapters; `stateOnly` ones live only in the continuity file and never in the bible.
- The loader refuses unknown facts, values a fact can never have, unknown modules, and two blocks or lines of one name. `node scripts/validate-templates.mjs` lists the modules.
- `uses` points to a builder (power system, skills, factions, universe). A module never has its own copy; it links there and shows the gap when the builder is empty.

### 3. Which modules a novel uses: `.margin/inkwright/bible-modules.json`
`{ schemaVersion, modules: [{ id, version, status: "active" | "resting", since, reason }] }`. `full: true` on an entry means that the author asked for everything, not only the core lines. Entries this version does not know stay in the file. Off means resting once the text is in the bible: the headings get the mark, and lines about a person move under a `####` heading with the mark at the end of that person's block (`builders/bibleRest.cjs`). An export writes above that heading. `version` is the one whose questions were offered last. The author's own modules (`mine.…`) are in `own` of the same file, so they belong to the novel and move with it. Not in the Blueprint: novels made without the setup have none, and starting the setup again replaces it. Margin never sees it.

### 4. The text lives only in `Story Bible.md`
- Module blocks are more blocks of today's export: same review, same line merge, same History. Nothing changes in an existing novel until the author presses "Add genre sections" and ticks lines.
- About one person → lines in that person's block in section 3. About power, factions or the timeline → a block in section 2, 7 or 8. Everything else → a new **`## 17. Genre and trope notes`**. No section is renumbered. A section 17 survives an update by the planning session (tried).

### 5. State over the chapters: the continuity file, extended
`stateAt(chapter)` works out a value from the approved changes in chapter order. Module fields that change (realm, a death flag, who knows the secret) are ordinary continuity fields with optional `knownBy`. Unlike the numbers today, they count only once approved. No new file.
- **Built (step 6):** `core/moduleState.cjs`. A module's change is a line in `diffs` with a `fieldId`, and `about` for an entry of a list (its name: the words before the colon). It never goes into an entity, the v1 ledger or `Progression Ledger.md`, because the writer reads those and a line can be a secret. Forgetting a chapter and moving numbers up work as for every other line, so `forget.cjs` and `renumber.cjs` did not change. `knownBy` was not needed: who knows a secret is a followed line of its own.

### 6. What the writer gets
Module facts join the codex block, at most 450 of its 2,200 tokens, dropped from optional to core. State is taken as of the chapter before the scene. The Context Inspector shows them like every other fact.
- **Built (step 7):** `core/moduleFacts.cjs`. A line about a person goes in when that person is in the scene, a line of a section when the scene speaks of its words; `writer: always` goes in every time. A person's line that is still as it started comes last. The lines leave the "latest changes" of the writer's rules, so nothing is told twice. The director, and Claude when it writes, get a list "How things stand before this chapter"; only the director's has secrets. A rewrite doesn't know its chapter, so it gets only what never changes.
- **Built (step 8):** `core/moduleCheck.cjs`. One small call of its own per chapter, not a part of the continuity pass: it knows the author's secrets, and the pass writes the chapter log, which the writer reads. It gets the lines of the people in the chapter, as they stood before it, and the modules' `checks`. A change or problem without its exact words in the chapter is dropped. It runs after Write next (a failure costs the check, not the chapter), after a draft is accepted (local helper), and from the Continuity box; an explicit chapter is read on this PC only.
- **Tried with real local models (26 Dec 2026, three invented chapters):** without thinking, `qwen3:14b` and `mistral-nemo:12b` reported every line, changed or not, and made up realms. What helped: each finding says how sure it is, a free answer must consist of the quote's own words, one sentence counts for one person, quotation marks don't matter, and room to think. Then `qwen3:14b` found the avoided bad end and the wrong price in both runs and the suspicion in one of two, invented nothing, and missed a breakthrough twice. 12B models without thinking stay weak at it. The help page says so.
- `writer: never` and `secret` are one thing now, checked by the loader: only the mark in the text is respected by every call.

## The first two modules
| Module | Switched on by | New | Linked, not copied |
|---|---|---|---|
| `bible.known-world` | arrival "villainess" or "story-world"; the hero knows "the plot"; tropes doom flags or canon divergence | the original work and how much the hero read; original plot with status; what the hero changed; death flags; the body's former owner; per person: fate and role in the original, knows the secret | timeline, cast, power system (if it was a game) |
| `bible.cultivation` | tag `cultivation` | tribulations; injuries and bottlenecks per person; pills, grades and currency; dao, karma and face | realms, techniques, sects, world tiers |

## The other fifteen (step 9)
Villainess and otome game, system and levels, magic academy, regression and time loop, another world, kingdom and base building, dungeon core, romance, new body and monster hero, epic fantasy, science fiction, mystery, horror, hidden world in a modern city, slice of life. They follow the author's catalogue, without what Inkwright keeps elsewhere: levels, stats and items stay in the ledger, travel times and faster-than-light rules in the Universe, setups in the Roadmap. `test/bibleCatalogue.test.mjs` says which story calls for which one, and puts all of them into one novel.

## Steps (one small PR each)
| # | Step | Main files | Done when |
|---|---|---|---|
| 1 | The two marks and the one reader | `canon.cjs`, `director.cjs`, `pipeline.cjs`, `planner.cjs`, `notes.cjs`, `ipc/planning.cjs` | no secret in any writer prompt, no resting line in any AI prompt, for every path above |
| 2 | Schema, loader, two modules, validator | `schemas.cjs`, new `core/bibleModules.cjs`, `resources/story-bible/`, `scripts/validate-templates.mjs` | bad ids, links and conditions are refused with a readable message |
| 3 | Switching on: the list, and "Your bible will contain" in the setup | `setupRules.cjs`, `shapes.cjs`, `StorySetup.jsx`, `SetupReview.jsx` | cultivation + second life suggests both; cosy suggests none; nothing is on without a tick |
| 4 | Into the bible, gaps, "Add genre sections" | `builders/storyBible.cjs`, `BibleExport.jsx`, `BibleGaps.jsx` | an untouched novel keeps its file byte for byte; the author's lines survive a second export |
| 5 | Rest and wake, own modules, newer versions | `bibleModules.cjs`, `blueprintEdit.cjs` | off and on again gives back every line |
| 6 | State as of a chapter | `continuity.cjs`, `forget.cjs`, `renumber.cjs` | right with approvals out of order; nothing from a later chapter; deleting a chapter moves it |
| 7 | Facts for the writer | `codex.cjs`, `director.cjs` | under the limit in three test novels |
| 8 | Proposals after a chapter, and checks | `pipeline.cjs`, `staging.cjs`, `continuity.cjs` | nothing counts before the author's yes; planted mistakes are found |
| 9+ | More modules | `resources/story-bible/` | one PR per module |

Each step with something to see brings its help page, tour step, What's new entry and accessibility test. A step that grows past about 400 lines is split.

## Questions, answered by the author (26 Dec 2026: “Approve as written”)
1. **Where do the sections go?** inside the numbered sections where they belong, the rest in a new section 17.
2. **Lean or full at the start?** Lean. Only the core fields; the others behind "More for this genre".
3. **May the AI switch a module on?** No, it only suggests.
4. **Where do resting sections stay?** In `Story Bible.md`, marked as resting. A side file would be tidier, but Margin would not show it and it could be forgotten.
5. **Can own modules be shared as files?** Later. They are made in step 5; export and import can follow without changing the format.

## Not done
No form library, no rules-engine package, no database. The wizard, export, gap list and power system builder stay as they are. Age rules and the rules for sexual content are not touched. The planner's `M_*` questions stay.
