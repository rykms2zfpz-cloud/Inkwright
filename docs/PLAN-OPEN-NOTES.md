# Plan: finish the open notes (written 2026-12-22, against `main` at 084a79d, version 1.7.0)

For Claude Code. Save as `docs/PLAN-OPEN-NOTES.md`. It collects every open item from `docs/NEXT-SESSION.md`,
`docs/HANDOFF.md`, `docs/HANDOFF-BUILDERS.md`, `docs/MARGIN-FOLLOWUPS.md` and ADR 061/063.
`AGENTS.md` and HANDOFF Part 0 still win over this file.

**Marks:** `[note]` = open in the project's own notes. `[found]` = found in the code on 22 Dec, not in the notes as
an open task. `[ASK]` = stop until the author answers. File and line hints are from 084a79d; check them first.

## Starting prompt

> Read `AGENTS.md`, HANDOFF Part 0, the first section of `docs/NEXT-SESSION.md`, and `docs/PLAN-OPEN-NOTES.md`.
> Ask me the questions in section 1 of the plan that block Phases 0–3, all in one go. Then work through the plan in
> order, one PR per step. Tick each step in the plan when its PR is merged. Stop at the end of each phase and tell me
> in simple English what changed and what I should try.

## Rules for every step

1. One step = one branch = one PR, under about 400 changed lines. Split a step if it grows.
2. Read the named ADR and code before editing. If the item is already done, tick it, say so, and move on.
3. Bugs start with a failing test. New features need an ADR (next free number: **150**; 051–053 are reserved),
   a help page, a tour step and a What's new entry (HANDOFF Part 16.4).
4. `npm run check` green before every push; full `npm run e2e` if UI or tours changed. Merge only with all three CI checks green.
5. **Never** touch `C:\Users\timlu\Documents\Novels` or the "TBD" novel. Use temp profiles and copies of the sample novel.
6. **Never print text from the author's books into the session.** Counts and titles only.
7. Ask before installing, downloading a model, changing the folder format or a safety gate, or releasing.
8. Update the "Now" section of `docs/NEXT-SESSION.md` in each PR. Replace old text; do not add another "Now".

**Baseline on 22 Dec:** `npm run check` passes on Linux: 863 unit tests, 0 lint errors (28 warnings), types clean,
start-up JS 305 of 600 kB. CI on PR #156 is green (Ubuntu, Windows, E2E). No open issues or PRs.

---

## 1. Questions for the author

**Answered on 22 Dec 2026** (these win over the "Suggested default" column):

| # | Answer |
|---|---|
| D1 | Order is right, but **Studio comes last**: Phase 5 starts when everything else is done, with no separate go-ahead. Steps that need Studio (6.3 items 27–28, 6.4) come after it. |
| D2 | Inkwright's own app folder, never synced; deleted after each good save. |
| D3 | Wait for Claude and keep all progress. The local director is offered as a setting and a button. |
| D4 | Yes: existing novels and "Edit blueprint", with a diff the author approves. |
| D5 | Yes, only if a before/after comparison shows nothing is lost. |
| D6 | Keep the token budgets. Daily local model for planning: `qwen3:14b` (context size not asked yet). |
| D8 | An invented LitRPG. |
| 0.3 | Yes, delete the merged branches. |

Still open: D7 (blocks nothing), D11 (before Phase 5). Answered 22 Dec: D10 (chimera integration stays by hand per chapter), D12 (one star system, shortened distances with a switch to real ones).

Ask the first group before Phase 0. Ask the others only when their phase starts.

| # | Question | Blocks | Suggested default |
|---|---|---|---|
| D1 | Is this phase order right? Studio comes last. | all | yes |
| D2 | Where should unsaved text be kept for crash recovery? | 1.1 | Inkwright's own app folder, not the novel folder; deleted after each save |
| D3 | When Claude's limit is hit overnight: wait, or continue with the local director? | 1.3 | wait; offer the local director as a setting |
| D4 | Wizard Q5: may existing novels use Story Setup, or "Edit blueprint" after planning has started? | 3.4 | yes, with a diff you approve |
| D5 | Wizard Q7: send the planner only the chosen genre modules? | 3.4 | yes, if a before/after comparison shows nothing lost |
| D6 | Wizard Q8: are the token budgets fine, and which local model and context size do you use daily? | 3.4 | keep budgets |
| D7 | Wizard Q9: German labels in the app later? | none | not now |
| D8 | Wizard Q12: which planned novel should be the test Blueprint? | 3.4 | an invented LitRPG one |
| D9 | Builders Q10: which Story Bible headings win, today's numbered template or the new names? | Phase 4, M14b | **answered 22 Dec: today's numbered template** |
| D10 | How fast should a chimera's integration rise? | Phase 4, step 4.3 | set by hand per chapter |
| D11 | Do you own Character Creator 5, Maya or ZBrush? Which races must look right first? | Phase 5 | Blender only; the list in HANDOFF-BUILDERS Part E |
| D12 | Universe: scale of the first novel, and true or compressed distances? | Phase 6 | one star system; compressed, with a switch |

---

## Phase 0: Clean up the notes

Do this first: the old notes can send a new session the wrong way.

- [x] **0.1 Shorten `NEXT-SESSION.md`** `[found]`. It is 67 kB with several "Now" sections, and it **ends with a
  "Prompt for the next chat" that says to start M4**, finished on 6 Dec.
  - Move finished work, unchanged, to `docs/archive/SESSIONS-2026-12.md`.
  - Keep: current state, next step, open items (link here), standing approvals, this PC's setup, traps, the author's to-do list.
  - *Done when:* it is under 12 kB, has one "Now" and one current prompt, and no open item or trap was lost.
- [x] **0.2 Correct outdated statements** `[found]`.
  - Margin PR #1 is **merged** (12 Dec). `MARGIN-FOLLOWUPS.md` and NEXT-SESSION say it is not.
  - HANDOFF's header still says v0.2.0, no CI, node:test. Mark Part 1's bugs as fixed or open after checking each one.
  - HANDOFF-BUILDERS: mark M12, M13 items 4–5, and M15 items 12–15 and 14b as done; mark E-C2 and E-C3 as answered (17 Dec).
  - AGENTS.md: add `electron/builders`, `library`, `studio`, `voice`, `comfy` and `studio/` to the map.
- [x] **0.3 Old branches** `[found]`. The 105 merged remote branches were deleted on 22 Dec with the author's yes.

## Phase 1: Protect the author's work

- [x] **1.1 Do not lose the last words typed** `[found]`, and the crash buffer from HANDOFF Part 13 #1 `[note]`.
  - *Now:* `src/views/Write.jsx` saves 1.2 s after the last key. Nothing in `src/` or `electron/` listens for the window
    closing to save first, and a comment in `main.cjs` (near `render-process-gone`) says unsaved text is lost in a crash.
    This comes from reading the code; **reproduce it first**.
  - *Tests first (E2E):* (a) type and close the window at once; (b) type and kill the renderer; (c) type and quit through
    the update path. The text must be there, or be offered, on the next start.
  - *Build:* on close, main holds the window, asks the renderer to flush, and closes when it answers or after a short
    timeout. Between saves, keep a small recovery copy (chapter, base hash, text) at the place from D2, written through
    `electron/storage/`. On opening the chapter, offer it only if it differs from the file. Clear it after a good save.
  - *Careful:* use the existing conflict flow if the file changed meanwhile. Never overwrite silently or log the text.
- [x] **1.2 Age check when agent text is accepted** `[note]`. `agentReview.decide` writes accepted text without the
  minor-protection check; only the export check catches it later.
  - Read ADR 005 and ADR 033. Run the gate on the proposed text before `novel.write`, for one change and for "Accept all".
  - Fail closed, no override; the change stays pending with a plain sentence. Keep the export check.
  - *Tests:* blocked text is not written; helper missing means blocked where ADR 005 requires the helper; ordinary text passes.
- [x] **1.3 Pause at Claude's usage limit** `[note]` (HANDOFF Part 13 #6).
  - *Now:* the limit is only a text message (`friendly()` in `providers/claude.cjs`). The overnight run counts it as a
    failure, retries after 15 s, and gives up after three.
  - Give the error a code. Overnight and other long jobs switch to "waiting for Claude", keep their checkpoint, do not
    count a failure, and try again at the reset time if the CLI reports one, otherwise at long intervals.
  - Show the wait in the job dock, with "Continue with the local director" (ADR 037) and "Stop".
  - *Tests:* fake Claude hits the limit mid-chapter; nothing is lost; the run continues; survives an app restart.
- [x] **1.4 Dependencies** `[found]`.
  - Electron 45.6.1 → newest 45.x (45.8.2 on 22 Dec). Read the release notes; keep the exact pin; run the full E2E.
  - `npm audit`: 5 high and 6 moderate, all high ones in build tools (`tar`, `plist`). The app itself has 2 moderate
    (`semver` inside `electron-updater`). **Do not use `npm audit fix --force`**: it would downgrade the updater.
  - Add weekly Renovate with a 3-day minimum age (decided in HANDOFF 0.3, missing in the repo). The author must install the Renovate app.
- [x] **1.5 Harden the window** `[note]`. Two PRs.
  - (a) **Done (ADR 066).** Accept IPC calls only from the main window's own frame (`ipcMain.handle('call')` ignores the sender today), and
    check the input of calls that take paths or write files.
  - (b) **Done (ADR 067).** Serve the app from `app://` instead of `file:`, tighten the CSP, set Electron Fuses. Test images, covers, PDF
    export, the feedback browser and a packaged build: these depend on `file:` today.
- [ ] **1.6 Test an update for real** `[note]`. Neither 1.6.0 nor 1.7.0 was tested as an installer over the older version.
  - Automated: **done.** `test/fixtures/old-novels/` holds one invented novel each from 0.2.0, 1.0.1, 1.3.0, 1.5.0 and 1.7.0,
    written by their own released code (`make.cjs`). Opening changes no old file, all history is there, the first change makes a backup.
    Add a fixture for each new release.
  - By hand, `[ASK]`: in Windows Sandbox install the previous version, create a novel, install the new one, check it, uninstall.

*Stop: report, and offer release 1.7.1 (author's yes needed).*

## Phase 2: Settle what actually improves the prose

ADR 063 measured no reliable gain from passages, notes or labels, and found the local judges unreliable. The author is the judge that is missing.

- [x] **2.1 Blind comparison for the author** `[note]`. Three open questions need the same tool: ideas with and without
  notes; Fresh against Classic word choice (ADR 044); weighting of filler words.
  - Extend the bake-off (`electron/core/bakeoff.cjs`, ADR 012); do not build a second one. Same scene card and seed,
    random sides, "no difference" allowed, settings hidden until the end.
  - Results stay on the PC: counts, not prose, in any report. Show how sure the result is; few answers prove nothing.
  - **Done (ADR 068)**: Settings › AI › *Blind comparison*. Rarity weights exist only inside the comparison.
- [ ] **2.2 Prepare and run the comparisons** `[ASK]` (GPU time, about 20 pairs each to read).
- [x] **2.3 Filler words in passage search** `[note]`. In `electron/library/pick.cjs`, words such as "first" and "whether"
  count as much as "lighthouse".
  - Rarity weights showed no gain, so do not add them again without a win in 2.1. Extending the `STOP` list with plainly
    empty words is fine; test that telling words stay.
- [ ] **2.4 Act on the results.** Write them into ADR 044 and 063. Set defaults to match; switch off what did not help.
- [ ] **2.5 Live checks never done** `[note]` `[ASK]`.
  - Outline chat with real Claude and Ollama, on a copy of the sample novel (ADR 054).
  - Voice Lab: scene labels on a real book, one full training run, pause and resume on the real GPU (ADR 060).
  - Ask what still feels "weird" about overnight runs.

## Phase 3: Finish the small story features

- [x] **3.1 Outline and cover ideas read the story memory** `[note]`. Pass `memory.view` (ADR 039) to `outline.cjs` and the
  cover concepts, inside the existing token budgets. Only the Claude-safe version may reach Claude.
  - **Done for the outline and the outline chat** (ADR 039). There are no AI cover concepts to connect: the author types the cover idea.
    Building them (HANDOFF Part 6) would be a new feature: ask the author.
- [x] **3.2 Stat checks read stat blocks** `[note]`. The arithmetic checks in `continuity.cjs` use the rows from
  `statblock.parse` (ADR 042). Tests: wrong sum flagged, right sum quiet, unknown layout ignored.
- [x] **3.3 Mature-scene setting** `[note]`. Explicit-local stays the default (author, 6 Dec); add fade-to-black. Gates unchanged.
- [x] **3.4 Story Setup leftovers** `[note]`, after D4–D6 and D8.
  - ✓ Group the 27 genres on the genre step if the screen needs it (look first).
  - ✓ Per-genre default ending tone (Grimdark: ambiguous).
  - ✓ Q5: "Edit story setup" and existing novels (ADR 070). ✓ Q12: `test/fixtures/litrpg-blueprint.json`, as an E2E test.
  - ✓ Q7 compared, **not done** (D5: only if nothing is lost): it would save about 600 of 3,900 tokens per planning turn, but choices
    outside the genre need modules too (a regression hero or a romance trope in a LitRPG), and the four SF genres name none (ADR 057).
- [x] **3.5 Ask before installing ComfyUI custom nodes** `[note]` (HANDOFF Part 13 #12). First check that nothing is installed silently today.
  - **Checked:** nothing is. One model needs an add-on (ComfyUI-GGUF); the app now says so and never installs it (ADR 071).

*Stop: report, and offer release 1.8.0.*

## Phase 4: Cast, powers and Story Bible export (no Unreal needed)

M13 items 6–7 waited for choices in Studio (14b). That was finished on 20 Dec, so they can start. Details: HANDOFF-BUILDERS Part D §4.

- [x] **4.1 Create a character from a description** (M13 item 6): `electron/builders/describe.cjs`, checked patch, each field accepted or rejected.
- [x] **4.2 Import the cast** from Story Bible and codex (M13 item 7). Drafts only; the author's codex text wins.
- [x] **4.3 Power systems** (M14 items 8–9): editor, then graph view and rule check. `[ASK]` first: it adds
  `.margin/inkwright/powers/`. Bring in D10 here.
- [x] **4.4 Skills** (M14 items 10–11): skill trees with chapter ranges, then recommendations and the "used too early" check.
- [x] **4.5 Export to Story Bible** (M14b, `docs/STORY-BIBLE-EXPORT.md`), after D9. Two PRs: export with review per section
  through the ADR 043 merge; then "To fill" lines, checklist and a brainstorm button per gap. Update the spec's headings to D9 first. ✓ both (ADR 076, 077).
- [x] **4.6 Tour and help** for M13–M14b. ✓ M13–M14 (tour chapter "Build your characters and their powers"). ✓ M14b (tour step "Into the Story Bible").

*Stop: report, and offer a release.*

## Phase 5: Inkwright Studio (**last: after Phases 6 and 7**, author, 22 Dec)

- [x] **5.1 Textures of registered models** `[note]`. Done 23 Dec (ADR 093). `import_assets.py` never imports them, and `parts_stage.py` drops the
  part's colour when an entry lists textures (`mat = None`, two places). Fix the colour loss first, then import textures, then let the form accept them.
- [x] **5.2 Whole bodies** `[note]`. Done 23 Dec (ADR 094). Before: `body` and `creature` are imported but never placed on the stage.
- [x] **5.3 Test `.glb` import** in Studio `[note]`. Done 23 Dec: it did not work; fixed (addendum in ADR 061).
- [x] **5.4 Slider changes flow back** `[note]`. Done 23 Dec (ADR 095). Before: Studio offers `poll_changes`; nothing in Inkwright calls it. Same rule as
  14b: Inkwright checks and saves, Studio never writes novel files.
- [x] **5.5 Click body parts on the 3D model** to give them a race `[note]`. Done 23 Dec (ADR 096).
- [x] **5.6 Looks** `[note]`, by D11: hair and face shapes; moving flames and extra arms; an animal head instead of a snout; hidden human
  ears under animal ears; wide-hip waist ring; goat legs. One PR each, checked by render. Done 23 Dec: human ears hidden (ADR 098), goat legs and waist ring (ADR 099), animal heads (ADR 101), moving flames and extra arms (ADR 102), hair and beards (ADR 103), face shapes (ADR 104), fantasy skin colours (ADR 105). D11 by its default: Blender only.
- [x] **5.7 Rest of M15** `[note]`: item 16 done 23 Dec (ADR 106 to 109: mana channels, organs, bones, breathing, walking, moods, cast line-up), 17 done 23 Dec (ADR 110: a figure beside the sheet, without Unreal), 18 done 23 Dec (ADR 111, 119: pictures, painted versions). Image-to-3D done 24 Dec (ADR 124). CC5: its FBX files can already be registered (ADR 061); Auto Setup is left out (D11: Blender only).
  Moving `studio/` to its own repo and passing the sheet folder: `[ASK]` whether still wanted.

## Phase 6: Universe and exports (M16–M18)

Comes before Phase 5, except for the parts that need Studio. Large. Start each milestone with a short plan the author approves, after D12.

- [x] **6.1 M16** items 19–23: world tree, space views, planet generator, region maps and Azgaar import, population.
  Plan and folder approved 22 Dec, in this order: ✓ world tree with laws (ADR 078); ✓ planet generator (ADR 079); ✓ globe, star system and galaxy views (ADR 080); ✓ region maps and Azgaar import (ADR 081); ✓ peoples, towns and states (ADR 082). Done 23 Dec.
- [x] **6.2 M17** items 24–26: ✓ relationship graph with factions (ADR 083); ✓ main character's path (ADR 084); ✓ hooks and canon places (ADR 085). Done 23 Dec.
- [x] **6.3 M18** items 29–30: ✓ offline interactive map (ADR 086), ✓ printable maps (ADR 087). Done 23 Dec. Item 28: pictures and turntable video done 23 Dec (ADR 111, 118), poster done 23 Dec (ADR 120); item 27 (character files) done 23 Dec (ADR 123).
- [x] **6.4 M16a**: the universe in Studio. Done 24 Dec (ADR 062). Left out on purpose: a landscape to walk on, volumetric clouds, own shapes for a world tree.

## Phase 7: Post-1.0 wish list

The author left the choice to Claude (23 Dec). Done: chapter pictures with captions, EPUB cover from the Cover studio (ADR 088); wide banner (ADR 165); marking story moments while writing (ADR 166);
cards with portraits on hover, typewriter scrolling and dimmed paragraphs (ADR 089); recent novels in
the taskbar menu (ADR 090); art brief (ADR 091); drag and drop (ADR 092).

- **Books:** chapter pictures in the EPUB, EPUB cover from the Cover studio, picture captions, banners, art brief, hardcover covers.
- **Editor pictures:** portraits on hover, reference sheets and LoRA training, inpainting, tagging story moments while writing.
- **AI:** Anthropic API key as an alternative, `usage.jsonl`, editing in the prompt inspector.
- **Windows:** jump list, drag and drop, typewriter scrolling, GPU panel, crash ring buffer, sidebar badges.
- Postponed by the author, do not raise: "Start with Windows".

## To do from the comparison with other software (23 Dec 2026)

Compared with Novelcrafter, Sudowrite, Plottr, Scrivener, Campfire, Storyflow, Reedsy Studio, WriteIDE, Chronicle and LittleTool. Most of it is from
their own pages, guides and reviews; few direct user complaints could be found, and Royal Road's AI page refuses automated reading.

**Already as good or better here:** story context without copying, own keys or local models, a planner that asks, story graph with families and factions, stat
blocks and a ledger, Patreon tiers and buffer health, version history, stub planner,
covers with a calm place for the title and a contrast check. None of the tools found had a deck of story cards.

- [x] C1. KDP also wants AI pictures and translations declared; the app only spoke of text.
- [x] C2. Show the day the buffer runs out.
- [x] C3. **Calculators for LitRPG** (LittleTool has them): experience needed per level as a curve, and loot odds, saved with the power system so that the
  writer model and the stat check use them.
- [x] C4. **Stat history** (Chronicle, WriteIDE): one table per character, chapter by chapter, from the ledger, with CSV export.
- [x] C5. **Plot lines as rows** (Plottr): the outline as a grid, chapters across, threads down, with gaps visible at a glance.
- [x] C6. **Revision passes**: go through the book with one question at a time (openings, dialogue, repeated words, dangling threads) and tick chapters off.
- [ ] C7. Translations: say so in the AI disclosure when Inkwright ever makes one. Nothing to do today.

## To do from the second comparison (author's report, 24 Dec 2026)

The report compares Inkwright with NovelAI, Aeon Timeline, Path of Building, Arcweave, World Anvil, Vellum and others. It was written from a feature list, so
each idea was checked against the code first. Order: value for a serial author against effort. One PR each.

**Already here:** who wrote what (ADR 008), status boxes per platform and in books (ADR 042), window hardening and fuses (ADR 066, 067), buffer and Patreon tiers
(ADR 021), checks that learn and "never flag this again", signing prepared (ADR 034; SignPath is the author's to do), stat history (ADR 114).

- [x] S1. AI disclosure: small shares are no longer rounded to "none"; Royal Road's exception with a note to copy; rules of December 2026 (ADR 131).
- [x] S2. **Another version of a part** in the draft review: write it again without losing the first, switch between versions, and decide with the keyboard (ADR 132).
- [x] S3. **Find text in the whole novel** with Ctrl+K (ADR 133; no index needed). Search by meaning: ADR 146 (author, 24 Dec: do it).
- [x] S4. Style checks leave the novel's own names and skills alone; everything set to "never flag again" is listed and can be taken back (ADR 134).
- [x] S5. Skill tree: the card on a skill says whether it is too early and what it opens; compare two characters, or one at two chapters (ADR 135).
- [x] S6. Go through the book chapter by chapter with the numbers before and after each one, and try a "what if" that is never saved (ADR 136).
- [x] S7. Two orders: the order of telling and the order in which it happens, for flashbacks and side stories (ADR 137).
- [x] S8. A chapter slider on the region map (path, places so far), and an offline map "up to chapter N" for readers (ADR 138).
- [x] S9. Read aloud with the current sentence marked, with the voices Windows already has (ADR 139). Kokoro as a better voice: ADR 147 (author, 24 Dec: do it).
- [x] S10. Preview of a chapter as phone, e-reader and printed page (ADR 140).
- [x] S11. Release plan: a ready notice for patrons, and a hint above two chapters a day (ADR 141).
- [x] S12. Story graph: fold chapters into arcs, draw only what is on screen (ADR 142).
- [x] S13. Other words the writer considered: double-click a word in a draft, choose one, and the part goes on from there (ADR 143). Works with Ollama and KoboldCpp.
- [x] S14. Talk to a character as they are in chapter N (Cast › Talk, ADR 144). Answers never enter the book by themselves.
- [x] S15. Ctrl+K with actions on a thing ("Kael at chapter 300", ADR 145).

**Left out of S1 to S15 without saying so** (found 24 Dec, when the author asked and every line of the report was read against the code again). Same rules, one PR each:

- [x] T1. **How names are spoken**: read aloud says invented names the way the author wants, the same every time (ADR 148).
- [x] T2. The single changes of an AI rewrite (a rewritten passage, the agent) can be taken or left one by one, with the keyboard (ADR 149). Drafts already work by parts (S2).
- [x] T3. EPUB check: every export is checked, and a mistake leads to its chapter (ADR 157).
- [x] T4. A coloured bar above the draft: what the writer model was given, and how much of each (ADR 154).
- [x] T5. Who and what is in which scene, as a table (scenes down, characters, places and groups across; ADR 156).
- [x] T6. A place on the map lists the scenes that play there; pins can be hidden by kind (ADR 159).
- [x] T7. Skill tree: colours by how often a skill is used in the text, and what is lost when a learned skill is taken out (ADR 160).
- [x] T8. Chapter by chapter: the setups that are still open at that point (Revise).
- [x] T9. A switch for checks only, without any AI rewriting in Revise and Style (ADR 163).
- [x] T10. Books: a sign of your own between scenes, large first letters (ADR 158).
- [x] T11. Release plan: suggested times (at most two a day, varied), and the buffer in the status bar.
- [x] T12. A note that Royal Road runs a detector, and that AI-edited text can be flagged (Publish, ADR 163).
- [x] T13. Play a scene: two to four characters talk, the author steers, and the result is a list of beats, never prose (ADR 161).
- [x] T14. The app window refuses camera, microphone, location and the like by default (added to ADR 066).
- [x] T15. Cards on the boards can be locked, so that moving the board never moves a card (ADR 153).

**Not doing:** TipTap's paid change tracking, posting for the author, anything that hides AI text from detectors, badges and streaks, a second database for search (ADR 146 keeps one small file of numbers instead).
**The report was wrong or out of date on:** React Flow (we use 13, not 12) and what the draft review and the disclosure page already do.

## The flexible story setup (the author's list of 31 December 2026)

The author stopped halfway through the wizard because it is too rigid, later pages don't build on earlier ones, some suggestions are weird, and everything has to
cost something. Design decisions go into ADR 174 (173 is the Mac edition). One small PR per step, failing tests for "Done when" first. A step that waits for the
author does not stop the next one. **I want** in the author's list is a requirement; the way there may be simpler.

Checked on 31 December against `0b8199a` (1.23.0): all findings hold. Twelve genres have no fitting arc at all (gamelit, superhero, time loop, villain lead, steampunk,
fairy tale, historical, sea, comic, exploration, sports, second life have 0; progression, academy, romantasy, paranormal romance have 1 to 4).

- [x] F7A. **Mac branch:** merge `main` (1.23.0) into `claude/project-thread-wtl5t5`; its ADR becomes 173. Never merged into `main` unless the author says so.
  *Done when:* check and "Mac build" are green, the shelf makes sense there, and the author knows where to download the app.
- [x] F1. **The libraries mined from the author's books:** a table (mined, on the shelf, taken, missing) for the author, and generic ideas from what is mined but not
  used, above all for the question cards (ADR 172: no names, plots or wording). No new bibles.
  *Done when:* nothing mined is left out without a reason; loaders and content tests pass.
  *Done:* 160 more question cards, from what many series have in common; 7 older secrets without an answer now have one; a test holds the form of bonds and secrets.
  Kept for later: changes of the hero (F3), bonds as arcs (F4), feels (F6). Not used: names, single plots, and unproven lines of the 13 series that are raw facts only.
- [x] F2. **Start anywhere, in any order:** "What do you already have?", every page open, a tick means answered, pages can be moved, genre can wait and is suggested later.
  *Done when:* a test and an E2E run start with the hero, skip the genre, go out of order, close, reopen and find all as it was; an old setup opens unchanged; the quick start works.
- [x] F3. **A character who starts one way and ends another:** start, end, when, what sets it off; a few trait values; the gap proposes the arc.
  *Done when:* bubbly start and villain lead give a steep change arc in the first quarter in 1,000 of 1,000 seeded runs, with the reason; "bit by bit" spreads it; "does not change" forces none.
- [x] F4. **Later suggestions follow from earlier decisions:** one "story so far" of kept things only; relationship arcs; what a genre needs, not only what clashes;
  "Your story changed. New suggestions?"; a short reason on a suggestion.
  *Done when:* romantasy, 1,000 runs, short and long: always a relationship arc, and in every arc something moves between people; cozy to grimdark leaves nothing behind unnoticed;
  keeping "From hero to villain" changes the arcs; a test lists every genre with fewer than five fitting arcs.
- [x] F5. **Cost is a choice:** "Does power cost something here?", open by default; cost, limit and effort kept apart; victories too. Existing novels keep their texts.
  *Done when:* a whole setup with "No" has no cost in the seeds, the planner prompt, the scene plan or the checks; "Yes, always" is as today.
- [x] F6. **Feels that match real novels:** one question instead of two, named the way readers talk, a few sliders, at least four that fit each genre; other cards that are riddles go. The author checked the list on 1 January 2027: all 28 fit.
  `[ASK]` before merging: the list of feels, and *Reborn from the Cosmos*. *Done when:* the confirmed feels take one or two taps, a test keeps every genre covered, the author has gone through the list.
- [x] F7B. **Mac branch again**, with the new wizard: every page works without a local model, no button leads to something refused. Same "Done when" as F7A.

## To do from the technology report (author's report, 1 January 2027)

The report asks whether Electron, the editor and the other building blocks are still the right ones. Its answer: keep them, and fix how Inkwright uses them.
Each claim was checked against the code and measured first ([ADR 175](adr/175-typing-stays-smooth.md)). Same rules, one PR each.

- [x] U1. The chapter list of a long novel draws less and is left alone while typing. The nightly speed run was red because of it.
- [x] U2. The editor no longer turns the whole chapter into Markdown at every key.
- [x] U3. Style checks run in short parts, so keys come through between them, and read the novel's names once instead of twice. (A thread of their own was tried: 25 MB for nothing more.)
- [x] U9. The copy for a crash is written without stopping the main process: it could stand still for 250 ms while the author typed.
- [x] U10. Saving a chapter does not stop the main process either (it was up to 320 ms). The order history, then file stays ([ADR 176](adr/176-saving-goes-on-behind.md)).
- [x] U4. A collection of texts that must come back unchanged. It found lost letters in today's package, now mended. `@tiptap/markdown` was tried and not taken: it changes more texts ([ADR 178](adr/178-texts-come-back-unchanged.md)).
- [x] U5. Claude answers sooner: ideas appear one by one; the first after about 4 s instead of all after 15 s or more ([ADR 177](adr/177-ideas-one-by-one.md)).
- [ ] U6. Electron 45.8.3 (done 1 January 2027, out with 1.25.3), then 46 in February, before 45 ends on 27 April 2027. On 1 January 46 was still a beta.
- [x] U7. `styles.css` in layers; one set of durations for movement ([ADR 180](adr/180-styles-in-layers.md)).
- [ ] U8. TypeScript step by step ([ADR 181](adr/181-types-without-a-build.md)). Done on 1 January 2027: shared types, every call between window and main process, and the strict check for the whole main process; 187 of its 220 files pass. Still open: the 33 files in `scripts/strict-open.json`, the small ones first, then `planner`, `main` and `planet`.

**Already here:** Ctrl+K with visible buttons, focus and typewriter mode, no streaks, starting anywhere (F2), `useEditor` without a redraw per key, streaming from Claude for texts.
**The report was too simple on:** the style checks. A process of their own costs more memory than the budget has.
**Only the author can decide:** the Mac branch into `main` (the report says yes, the author said no on 31 December: it stays apart), and Apple's Developer ID for 99 USD a year.

## Separate session: Margin (Mac app, its own repo)

PR #1 is merged; `main` is still 0.7.0. Work in this order; details in `docs/MARGIN-FOLLOWUPS.md`.

- [ ] **M1. Dates with fractions of a second (item 2): first, because notes can be lost.** Still open: `ProjectStore`, `ClaudeWriter`,
  `RoadmapStore` and `Sync` decode with plain `.iso8601`.
- [ ] M2. Check whether the planning test (item 1) still fails on `main`; fix the test or the checker.
- [ ] M3. History labels, lasting lock banner, sync conflict copies, copied log events (items 3, 4, 6, 8). Keep item 7 as it is.
- [ ] M4. `[ASK]` one place for deleted chapters (item 5).
- [ ] M5. Release 0.8.0 after the author has tested on the Mac. The Margin repo is public: ask before pushing.

---

## Only the author can do these

**Soon**
- [ ] Turn on 2FA for GitHub. Until updates are signed, the account is all that protects automatic updates.
- [ ] Create the update signing key (ADR 034, `scripts/update-key.mjs`); keep it off the repo. `resources/update-key.pub` does not exist yet.
- [ ] Press **Forget the deleted chapters…** in your own novel, and work out story, arcs and chapters again (your outline was made under the old 400-chapter limit).

**Before publishing**
- [ ] Read Royal Road's and Scribble Hub's AI rules yourself (both refuse automated reading). Royal Road's lines follow your report of 24 Dec; check the tag for AI translations.
- [ ] Check KDP Select's terms on sample chapters, and compare cover sizes with KDP's calculator.
- [ ] Check the licences of the writer models and of Nova Anime XL.

**When you have time**
- [ ] Pick the Voice Lab tools folder once in the app. Save good outputs as samples with `npm run prose-eval -- --ollama <model> --save`.
- [ ] SignPath signing. Try Inkwright once with Narrator or NVDA. Decide whether crash reports stay manual (default: yes).

---

## Suggested improvements (not approved; do not build without the author's yes)

1. **Learn from your own reviews.** The draft review already knows which beats you accept or reject. Count this locally per model, setting and
   "with or without passages". It measures real chapters and costs you no extra time. Goes well after 2.1.
2. **Ten-chapter drift test.** Draft ten chapters in a row from one fixed plan, then count canon breaks, repeated phrases and lost
   threads. Today's tests look at beats or single chapters; long serials fail over many. Run by hand before a release.
3. **Slower releases with a test channel.** 1.6.0 and 1.7.0 came out within an hour, unsigned, and neither was tested as an update. Publish a
   pre-release first, use it for a few days, then promote it.
4. **Split `electron/main.cjs`** (2,051 lines) by area, moving code only, one area per PR. Makes 1.5 easier and changes safer.
5. **Open items as GitHub issues** instead of long notes, with one milestone per phase. Sessions then read one issue, not three handoff files (343 kB).
6. **Finish one book with the app before Phase 6.** Use it for a real arc, from Story Setup to a Royal Road export, and let what annoys you decide the next phase.
7. **Series support:** one codex and ledger across several books (HANDOFF Part 3 #20), useful once book two starts.

## The author's list of 23 December, evening (before the rest of the Studio)
- [x] Reference files stay visible while a text is open. The cause was fixed in 1.11.0 (the page grew with the text); the list now also has its own place below a long chapter list.
- [x] A button "Write x chapters" next to "Write chapter".
- [x] Story outline with the scenes of each chapter, shown next to the editor on demand; the writers follow them (ADR 121).
- [x] Wizard: no limit of three cards for genres and the rest.
- [x] Wizard: a new power ladder step with more options.
- [x] Wizard: arcs with a general setting first, then what happens in them (academy arc: training, fights, tournament).
- [x] Wizard: the universe, the world, the rules, the cast and the other Story Bible parts as interactive steps.
- [x] Everywhere in the wizard: recommendations that show at once and can be changed, from a large library and a rule-based chooser; the AI is optional.
- [x] The libraries: from craft knowledge, own ideas and a few from the local AI (about 3,800 ideas, 38 genres). The local AI wrote 970; most were the same clocks, mirrors and locked doors, so only the good ones were kept, reworded.
