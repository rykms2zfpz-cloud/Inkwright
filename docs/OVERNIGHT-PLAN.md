# Inkwright: overnight plan, 24 to 25 December 2026

For Claude Code, working on `E:\Test Programs\Inkwright`. Written against `main` at `4666db5` (1.19.0, PR #270 merged).
The author is away until about 08:00 and cannot answer. Work on your own the whole night.

`AGENTS.md`, `docs/HANDOFF.md` Part 0 and "Rules and standing approvals" in `docs/NEXT-SESSION.md` win over this file.

## 0. How to work tonight

**Order set by the author:** open work on the universe first, then this plan, then any other work on Studio.
The plan marks all universe steps (6.1 to 6.4) as done. Check that this is still true. Finish what is open and does not
need the author, then start section 1. Start no new Studio features tonight; fixing broken Studio code is fine.

1. **Never wait for an answer.** Unsure about a detail: take the simplest safe option and write it down. If it needs the
   author's yes, skip it, note it under "Questions" in the morning report, and take the next item.
2. **Check first what already exists.** This list was partly written from reading, without running the app. For each item
   look at the code, ADRs 128 to 147 and `git log`. Already there: say so in one line and move on. Do not build it twice.
3. **One item = one branch = one PR**, under about 400 changed lines. Merge only with all three checks green, as the
   standing approval in `NEXT-SESSION.md` says. While CI runs, work on the next item.
4. **Bugs start with a failing test.** If a suspected bug cannot be reproduced, write "not a bug" and why. Change nothing.
5. **New features** need an ADR (next free: **148**), help, a tour step and What's new, as always.
6. **Use parallel agents for reading** (audits, reviews, looking at screenshots). Use at most two writing at the same time,
   each in its own worktree and in different files. Never run `npm run e2e` next to a build or `npm run check` in the same folder.
7. **Leave `main` working at every moment.** The night can end at any point because of a usage limit. Commit and push small
   steps. Update the progress list in section 7 with every merge, so a new session can carry on from it.
8. **When the list is done, do not stop.** Go to section 6.

**Not tonight, whatever seems useful:** releases or tags, installing programs, downloading models, changing the novel
folder format or a safety gate, anything in `C:\Users\timlu\Documents\Novels` or the "TBD" novel, printing text from the
author's books, deleting branches or the author's files, weakening or skipping a test, `npm audit fix --force`,
posting anywhere, telemetry. Stop only programs that you started yourself.

---

## 1. Review yesterday's burst first (highest value)

About 20 features were merged on 24 December (ADRs 128 to 147, S1 to S17). Every one passed its own tests, but nobody has
looked at them together. Start here.

### 1.1 Suspected problems, found by reading. Not proven: reproduce each one first

| # | Where | Suspicion |
|---|---|---|
| A | `electron/core/meaning.cjs`, `passages()` | **Windows line endings.** The paragraph pattern looks for an empty line as `[ \t]*\n`, and `readText` does not change `\r\n`. In a chapter with `\r\n`, all paragraphs may become one block. If it starts with `# Title`, the heading rule may then skip the **whole chapter**, so search by meaning never finds it. Test with an LF and a CRLF copy of the same chapter: same passages expected. |
| B | The whole app | Same cause, wider: look for every other pattern with `\n\n`, `\n` or `$` that runs on chapter text (find, read aloud, summaries, scene breaks, stat blocks, notes, publish, book). Add one shared CRLF fixture and run it through all of them. |
| C | `meaning.cjs`, `INLINE = 16` | 16 passages of about 120 words are less than one normal chapter. So the author is probably asked to "read" the novel again after nearly every new chapter. Better: read new passages quietly when no job runs and the PC is idle, on the processor or with the card free, and never during writing or an overnight run. |
| D | `meaning.cjs`, `read()` | Every search cuts and hashes the whole novel again. Measure with a 1M-word novel. If typing or the window gets slow, keep the passages per file until that file changes. |
| E | `core/characterTalk.cjs` | Talks are kept under `id@chapterNumber`. Insert, delete or reorder a chapter and an old talk may belong to the wrong chapter. Decide by path or a stable id; keep the old talks readable. |
| F | `characterTalk.cjs`, `background()` | Reads every chapter up to N in one go, on opening the tab and on every message. Measure at chapter 300+; the window must not freeze. |
| G | `userData/meaning/` | The file name comes from the folder path. Renaming or moving a novel probably leaves the old file behind and starts from zero. Move it along on rename; clean up files whose novel is gone. |
| H | `core/find.cjs` | Accents: does `cafe` find `café`, and `Xaelith` find `Xae'lith`? Fantasy names need this. Also check that a long search stops when the author types on. |
| I | Errors shown as a toast (`App.jsx`) | Only one toast at a time: a second one replaces the first, and an error disappears after 7 seconds. Errors should stay until closed, or be kept in a small list. |

### 1.2 Audit by area, with parallel read-only agents

One agent per row. Each returns: file and line, what goes wrong, how to reproduce it, how bad it is (data loss, wrong
result, freeze, cosmetic) and how sure it is. A second agent then tries to **disprove** each finding. Fix only what survives, worst first.

| Area | Ask especially |
|---|---|
| Saving and history | What if the file changes, is locked, or the app closes in the middle? Undo after accepting AI text? |
| Path-keyed data | Is every new store of ADRs 128 to 147 in `Novel.movePathEverywhere` where it must be? Rename, delete, reorder. |
| AI calls | Cancel at every stage; Ollama, KoboldCpp or Claude missing, slow or answering nonsense; a prompt over the window; explicit chapters never reach Claude, in the new features too. |
| Jobs | Two jobs at once, switching or closing the novel while one runs, an overnight run plus read aloud, talk or search. |
| Draft review (S2, S13) | Versions, "other words" and accept or reject in mixed order; does the "who wrote it" record still fit afterwards? |
| Story order, chapter slider, maps (S7, S8) | Events without a chapter, deleted places, a book with 0, 1 and 500 chapters. **Reader map: can anything from after chapter N be found in the HTML source?** |
| Read aloud (S9, Kokoro) | Editing while it reads, switching chapter, speed, long sentences, closing the app. Does the voice program always end? |
| Book and publish | Device preview against the real EPUB and PDF; tables, status boxes, notes and special characters per platform. |
| Window security | Every new call that takes a path or writes a file checks its input. |

### 1.3 Whole-app walk

- Run the full E2E suite. Then add **one long test that crosses the app**: create a novel, plan, outline, cast, draft with a
  fake writer, accept, continuity, rename a chapter, search, read aloud, publish, export, close, reopen. Compare counts at the end.
- Run it a second time on a generated **500-chapter, 1M-word novel** (`npm run perf` has one). List every page that takes over
  300 ms, and memory per page. Known: 387 of 400 MB, story graph 0.6 s, Voice Lab placeholder 300 ms.

---

## 2. Code health

- [x] **Fix the 37 lint warnings** by cause, not with disable comments. Most are `setState` inside effects that copy a job's
  result into the page. Build one small hook for "a job of this kind finished" and use it everywhere. That also removes stale-data bugs.
- [x] **Split `electron/main.cjs`** (2,780 lines, up from 2,051 on 22 Dec). Move the `api` calls into files by area
  (`electron/ipc/world.cjs`, `cast.cjs`, `write.cjs` …). Move code only, one area per PR. First add a test that lists all call
  names, so none gets lost. Every later step gets easier and safer.
- [x] (a rule for files that are touched anyway, nothing to finish) **Very long lines.** Many lines are over 240 characters (`main.cjs`, `StoryOutline.jsx`, `Write.jsx`, `Cast.jsx`,
  `World.jsx`). Break them up only in files you touch anyway.
- [x] (measured again on 1 January 2027: Write opens in about 0.1 s with 500 chapters, so a split would gain nothing) **Big first load of Write** (665 kB). See what is really needed at opening; load tables and rare panels later.
- [ ] (not possible today, see progress) **`npm audit`:** `tar` is rated high (build tools only) and has a fix without `--force`. Check the lock file change and the installer build.
- [x] (measured again on 1 January 2027: 377 MB with the 1M-word novel, of which the page's own data is 15 MB; most of the rest is Chromium) **Memory:** find the two biggest holders with a heap snapshot on the 1M-word novel. Goal: 50 MB below the budget.

---

## 3. Design

First take pictures of **every page** with the sample novel and an invented full novel: 3440×1440, 1440×900 and 1080×1920, light,
dark and sepia. Let one agent per page judge them against this list. Fix shared parts first (`styles.css`, shared components),
then single pages. Put before and after pictures in a folder outside the repo and name it in the report.

- [x] **One look for the same thing.** Headers, buttons, cards, empty pages, loading and error states are the same on all pages.
  One main button per screen.
- [x] **Real icons.** (ADR 150) The menu uses text characters (✎ ☰ ♙ ✦ ◎ ⟿ ✺), which look uneven and depend on the Windows font. Use one small
  set of own SVG icons with the same line width.
- [x] **Calmer menu.** (ADR 150) 14 pages for an open novel plus Library, Reference books, Help and Settings. Let groups fold, and let the
  author pin favourites. Keep all pages in Ctrl+K.
- [x] **Long forms** (Cast, Powers, World, Settings): sections that fold, a jump list at the side, a search field in Settings.
- [x] **Empty pages** say in one sentence what the page is for, with one button to start and one link to an example.
- [x] **Ultrawide:** no empty halves, no text lines over about 75 characters. **Portrait:** nothing cut off, no sideways scrolling.
- [x] **Plain words:** the same name for the same thing everywhere (part or beat, codex or canon, Story Bible).

---

## 4. More interactive

The aim is direct work on the thing itself: see it, move it, undo it. Links between pages count more than new pages.
From the second comparison (24 Dec). Many ideas from it are already built as S1 to S15.

**Small, do these first**
- [x] **Undo for every drag, delete and bulk action** outside the editor (outline, roadmap, plot lines, maps, graph, cast), with
  Ctrl+Z and an "Undo" button in the message. If a page has no undo today, that comes before any new feature on it.
- [x] **Every name is a door.** Character, place, faction, skill and chapter names are clickable on all pages: hover shows the card, click opens it.
  Add **Back and Forward** (Alt+Left/Right, mouse buttons) through visited pages, with their scroll position.
- [x] **Lock for boards:** in the graph, maps and plot grid, cards move only after unlocking or pressing E (Aeon Timeline does this on tablets).
- [x] **What the writer saw:** a small bar over a draft shows how the prompt was filled (Story Bible, codex, earlier text, style), with token
  counts. A click opens the Context Inspector at that part (as in NovelAI).

**Medium**
- [x] **"Today" page** when a novel opens: carry on where you stopped, drafts waiting for review, warnings, buffer and next release, last
  night's run, and **one suggested next step**. Every line is a button. No badges or streak pressure.
- [x] **Two pages side by side** in ultrawide: outline and text, map and timeline, sheet and chapter. Choosing something on one side
  shows it on the other. Drag a scene from the outline to another chapter.
- [x] **Who is where:** a grid of scenes against characters, places and factions; click to set, filter by one column (as in Aeon's matrix).
  Fill it first from what the chapters already say.
- [x] **Map folders:** show or hide groups of pins; click a place to see every scene there.
- [x] **Skill tree what-if:** try skills in a copy that is never saved, see each change in the numbers at once, then "Suggest as change"
  through the normal review. Colour the tree by use, so forgotten skills stand out (as in Path of Building).
- [x] **Scene rehearsal:** pick 2 to 4 characters and a place; the local model plays them turn by turn, the author steers.
  The result is a **list of beats for the outline, never prose for the book**. Same limits as Cast › Talk (ADR 144).

---

## 5. Section by section against specialist programs

Only gaps not covered above. Check first; skip what exists.

| Section | Compared with | Close this gap |
|---|---|---|
| Book | Vellum, Atticus | Choose the scene-break ornament; drop caps on or off; "fewer lonely lines" or "even page ends" for print |
| Book | EPUB checkers | Our own basic check after every export: missing pictures, broken links, empty chapters, bad ids. A click opens the chapter. (The official EPUBCheck needs Java: ask, do not install) |
| Status boxes | Vellum's special text styles | One button in the editor for a system box; the same look in preview, EPUB, PDF and platform copies |
| Style | ProWritingAid | Repeated words and heavy sentences first, the rest folded. A switch "only point out, never rewrite", because AI rewrites of your own text can need a tag on Royal Road |
| Revise | Arcweave, articy | In the chapter-by-chapter view (S6), also show promises still open at that point |
| Universe | LegendKeeper | One timeline lane per faction or region |
| Editor | NovelAI | A clear list of all versions of a part, and "keep only the accepted one" to tidy up |

Done so far: Book (both rows, ADR 157 and 158) · Status boxes (the button and the same look existed since ADR 042; the checks now know every kind of box) · Style (ADR 163) · Revise · Editor (list of versions, tidy up) · Universe (lanes, ADR 164) · T11 (suggested times, buffer in the status bar).

**Do not copy:** paid TipTap change tracking, posting for the author, hiding AI text from detectors, badges and points, a second database.

---

## 6. When everything above is done

Repeat until the usage is gone, one area per round:

1. Pick the area with the most bugs found tonight. Audit it again with fresh agents that have not seen the earlier findings.
2. Write **random tests** (`fast-check` is installed) for storage, path moves, draft review, story order, seeds and import. Fix what falls over.
3. Go through one page only with the keyboard, one with 200 % text size, one with an empty novel, one with a damaged file.
4. Read the help page of an area and do exactly what it says. Fix the app or the text where they differ.
5. Then the open Phase 7 wishes that need no download or yes: banners, hardcover covers, tagging moments.

**Round 1, random tests (`test/randomRounds.test.mjs`):** chapters renamed and deleted with all that belongs to them, undo and redo, draft review, story order, moved scenes, import. Two bugs found and fixed, both in renaming a chapter. Faults planted on purpose were found.

**Round 2, fresh reviews:** two readers who had not seen the earlier findings read the core and the pages. 19 findings, all repaired (#316 to #319). The worst were in Story outline: four ways to lose the author's text.
**Round 3, one page each way:**
- *Damaged file:* some data files left a white window when they were damaged. Now such a file is set aside, and a broken page says so without taking the other pages with it (#315).
- *Empty novel:* nothing found; `emptyPages.e2e.mjs` already covers every page.
- *Large text:* at 150 %, the largest size Inkwright offers, nothing is cut off or out of reach.
- *Only the keyboard:* Tab reaches every control on all pages. Tick boxes and sliders showed no focus: fixed (#319).
**Round 4, the help page of Publish:** followed step by step with 20 chapters. Every step and every number is right.
**Round 5, Phase 7 wishes:** a wide banner (#320, ADR 165) and story moments while writing (#321, ADR 166). Hardcover covers are **not done**: we have no formula for their sizes, only KDP's own calculator.
**Round 6, two more fresh reviews (25 Dec):** one for world, cast and numbers, one for imports, exports and covers. About 20 findings, each with a script that showed it; repaired in #323 to #326. Left open: star systems that move in a galaxy (needs a new field in the novel's files) and two Obsidian notes with nearly the same title (rare).

Do not invent work to fill time. A round that finds nothing is a good result: write it down and take the next area.

---

## 7. Progress and morning report

Keep this file as `docs/OVERNIGHT-PLAN.md` and tick items as their PRs merge. Update `docs/NEXT-SESSION.md` too ("one Now only").
**From 07:15, start nothing new.** Finish or park open PRs, make sure `main` is green, then write `docs/OVERNIGHT-REPORT.md`
in simple English, one page. Keep a short draft of it all night, in case the usage ends earlier.

1. **What is better now**, most important first, with PR numbers
2. **Bugs found:** fixed, still open, and "not a bug"
3. **What to try first:** five things, with the exact clicks
4. **Questions for the author**, each with your suggested answer
5. **Not finished**, and where to carry on
6. **Is a release sensible?** Yes or no and why. Do not make one.

### Progress (newest last)
Changed by the author at 20:03: installs and downloads may be asked for, but are skipped after five minutes without a yes. A release is allowed if it makes sense.

- Universe: 6.1 to 6.4 are done and ticked in `docs/PLAN-OPEN-NOTES.md`. Open there is only a try with a real Azgaar export, which needs the author.
- The next free ADR is 150, not 148: 148 (how names are spoken) and 149 (single changes) were made the same evening, before this plan arrived.
- T1 to T15 in `docs/PLAN-OPEN-NOTES.md` and sections 4 and 5 here overlap: T3 = book check, T4 = what the writer saw, T5 = who is where, T6 = map folders, T7 = skill tree,
  T8 = open promises, T9 = only point out, T10 = ornament and drop caps, T13 = scene rehearsal, T15 = lock for boards.
- 1.1 A **was a bug**, and worse than thought: a chapter with Windows line endings had no passages at all. Fixed at the root: `Novel.read` gives every reader the
  same text, without `\r` and without a byte order mark. That also covers B. The file itself changes only when the page is saved.
- 1.1 H **was a bug**: `cafe` now finds `café`, `Xaelith` finds `Xae’lith`, and "well" still does not find "we’ll". A newer search already ended the older one.
- 1.1 E **was a bug**: talks are now kept by the chapter's file. Old talks are read as before.
- 1.1 F **was slow**: 0.34 s with 500 chapters at every move of the slider. Now 0.34 s once, then 14 ms, because only changed chapters are read again.
- 1.1 C **was a bug**: after the first reading, new passages are now read in a quiet moment (update to ADR 146).
- 1.1 G **was a bug**: the numbers now follow a renamed novel, and those of a novel that is gone for a month are removed.
- 1.1 I **was a bug**: a second message took the first one away. Errors now stay until they are closed, and up to four messages show at once.
- 1.3 One long test walks through the whole app. It found one bug (drafts of a night stood in the wrong order), fixed. With 500 chapters and 1 million words, first opening:
  Roadmap 609 ms, Story graph 484 ms, Style 341 ms (over 300 ms); Images was 1,026 ms and is 108 ms; all others are at 108 ms or less. A second visit takes 0.3 s at most.
  Memory of all processes peaks while pages are opened quickly one after the other (860 MB) and falls back within seconds; nothing is kept for good.
- 2 Lint: 37 warnings, now none, and a new one stops the check. One hook, `useJobDone`, tells a page once when a job has finished. It uncovered eight bugs with old or foreign
  results, all fixed with tests.
- 2 Split: `main.cjs` has 993 lines instead of 2,801. The calls live in eight files in `electron/ipc`, and a test holds the list of all 428 names. Opening, saving and closing
  a novel stays in `main.cjs`.
- 2 `npm audit`: **not possible today.** The repaired `tar` is version 8 only, and the installer builder asks for version 7. It is used only while the installer is built, with
  archives from Electron's own servers, and is never part of the app. To do when `electron-builder` moves to `tar` 8.
- 2 Memory: after a visit to every page 372 MB instead of 451, because Images read the roadmap a thousand times. The Roadmap draws only the cards on the screen (26,500 page elements,
  now 4,400), and long lists show their first entries. **The goal of 50 MB below the budget is not reached:** with a long chapter open it is 355 to 400 MB. The two biggest holders
  are Chromium's graphics process (115 to 135 MB; 77 MB with an empty window) and Electron's main process (105 MB, only 16 MB of it our data). Neither can be made smaller without turning off the graphics card.
- 1.1 D (search reads the whole novel each time): **not a bug**. 1 million words take 0.35 s, and the window is never held for more than 25 ms.

### What the audit found (1.2), in the order of repair
Four readers, each with scripts that show the bug. Ticked = repaired with a test that failed before. "Not a bug" stays in the list with the reason.

**Privacy**
- [x] P1 Closing or switching the novel while a job runs takes away the protection of explicit chapters (and the tour could write its sample text into a chapter)
- [x] P2 "Write next chapter" sends Claude the summary, threads and plants of an explicit chapter that is not the last one
- [x] P3 The end of an explicit chapter goes to an Ollama or KoboldCpp on another computer when the next scene is not explicit
- [x] P4 Comments (`<!-- -->`) in a chapter are printed in every export
- [x] P5 Map for readers: places from front matter, link targets, parts of other names, and a second place with the same name count as known
- [x] P6 A chapter moved back out of "Deleted", or renamed outside, loses its explicit mark. Done after the night, with the author's yes (25 Dec, ADR 167)

**Text could get lost**
- [x] L1 Text changed outside while Inkwright was closed can be overwritten without a copy in History
- [x] L2 History keeps only the last text of ten minutes, also when a lot was deleted or an AI rewrite came in between
- [x] L3 "Revise chapter" overwrites what was typed while it ran
- [x] L4 A chapter deleted within a second of typing comes back
- [x] L5 Plan edits made while the planning AI thinks are lost
- [x] L6 Renaming a chapter with an empty heading deletes its first paragraph
- [x] L7 An outside change that was just merged is undone by the next autosave
- [x] L8 "Revise chapter" breaks a stat block at the end of a scene, and sends stat blocks to the model unlocked
- [x] L9 Closing the window ends an overnight run instead of pausing it

**Wrong result**
- [x] W1 Brackets and `<` typed in Write show as `\[` and `&lt;` in the book, and stat checks miss them
- [x] W2 EPUB: bold that ends in bold-italic is not valid
- [x] W3 Straight quotes turn the wrong way after a dash and at the start of italics
- [x] W4 Style check and revision passes skip everything between two `---`
- [x] W5 Heavy boxes, tables, links and images in exports; Markdown marks in plain text
- [x] W6 The EPUB is made without its cover when the file is gone
- [x] W7 Author's notes in the copied HTML are not made safe; AO3 gets plain lines
- [x] W8 The release plan counts "posted today" in world time, not in the author's
- [x] W9 "Forget the deleted chapters" misses chapters deleted with Inkwright's own button
- [x] W10 Renaming drops the number of files not named "NN - Title"; a change of capitals only is refused
- [x] W11 Putting a draft into a chapter twice after a failed step makes two chapters; while another job runs it shows an error although it worked
- [x] W12 Rename forgets: a waiting merge, the agent's review, the chapter of a picture, cards of the notes desk
- [x] W13 Data kept by chapter number does not move when an earlier chapter is deleted
- [x] W14 "Other words" late in a long part can throw the chosen word away
- [x] W15 Stop does nothing while an Ollama model loads
- [x] W16 The record of who wrote what names the wrong model for a picked version
- [x] W17 Read aloud can start after its bar was closed; "Listen" twice shows a false error; the voice program can be left running
- [x] W18 Three calls take a path from outside that nobody picked (Blender, cover, 3D files); `.margin` by its short name
