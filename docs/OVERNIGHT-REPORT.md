# Report of the night of 24 to 25 December 2026

Every section of the plan has been worked through. A few points could not be done; they stand under 5. The app was closed at about 5 in the morning, so the last steps were done on the 25th from 13:15.

## 1. What is better now
- **Your text is safer.** Story outline no longer loses what you typed, and the Notes desk no longer changes a chapter (#316, #317), after the nine of the evening (#274 to #281). A damaged data file no longer leaves a white window (#315). Word files with Track Changes no longer lose chapters (#326).
- **Undo everywhere** (#294), **Back and Forward**, and every name can be clicked (#296).
- **New pages and views:** Today (#299), Who is where (#300), two pages side by side (#307), timeline lanes (#312).
- **For the story:** rehearse a scene (#305), try skills in a copy (#304), move a scene to another chapter (#306), what the writer saw (#298), only point out and never rewrite (#309), mark a story moment while writing (#321).
- **For the book and readers:** a check of every e-book (#302), scene signs and large first letters (#303), suggested release times (#313), a wide banner for Patreon (#320).
- **Design:** calmer menu, one look on every page, search in Settings (#289 to #293).
- **Tidier and faster:** `main.cjs` is a third of its size, no lint warnings are left, and pages open faster with 500 chapters (#280 to #288).

New pictures of the pages: `E:\Test Programs\Inkwright-Pictures\2026-12-25 after` (next to `2026-12-24 before`).

## 2. Bugs
- **Fixed:** everything the reviews found, with a test for each. The list is in What's new under 1.20.0.
- **Fixed today:** the review of a finished draft opened again each time you came back to Write (#322), and could get lost if you changed the page at that moment (#328). Then two fresh reviews found about 20 more. The most important:
  - Approving story numbers from two chapters gave a wrong total, and "1,000" was lost at the first change (#323).
  - Two people or places with the same name overwrote each other (#324).
  - A hidden comment could put a secret place on the map for readers (#325). If you have shared such a map, look at it again.
  - Long titles ran off the spine of the cover (#325).
- **Fixed after the night, with your yes:** a chapter marked explicit lost its mark when it was moved out of "Deleted" or renamed outside Inkwright, and the age check at export then skipped it (ADR 167).
- **Open:** in a galaxy, adding or removing a star system moves the others. See question 5.
- **Open, seen once:** in the last big test the app wrote all its files, but then did not end by itself. In 49 more runs it did not happen again, so I don't know the cause. If Inkwright ever does not start again after closing, end it in the Task Manager and tell me.
- **Open, rare:** two titles that differ only in a sign such as ":" share one note in the Obsidian folder.
- **Not a bug:** the search reads the whole novel each time, but a million words take a third of a second.

## 3. Try first
1. Open your novel: **Today** shows where you stopped. Click a line.
2. **Roadmap › Who is where**: click a square to correct it.
3. Delete something on the Roadmap, then press **Ctrl+Z**.
4. **Story outline › The scenes › Rehearse**: let two characters play a planned scene.
5. **Write › Notes**: type one sentence and press **Story moment**. Then look at Images.

## 4. Questions
1. *Answered on 25 December: yes, and done (ADR 167).* Shall a chapter keep its explicit mark when it comes back from "Deleted" or was renamed outside?
2. *Answered on 25 December: yes, and done (ADR 168).* Shall **Revise open chapter** show its changes one by one, like the agent does?
3. *Answered on 25 December: yes, and done (ADR 169).* In a rehearsal, shall you be able to whisper something to one person only?
4. Install Java and EPUBCheck for the official e-book check? Suggested: later; our own check runs after every export.
5. Shall star systems keep their places in a galaxy? Inkwright would have to store each place in your novel's files, so I did not change it. Suggested: yes.

## 5. Not finished
- **Memory** is not 50 MB below the budget. Most of it belongs to Chromium and Electron.
- **Write** still loads 665 kB at first.
- **`npm audit`:** `tar` can only be repaired when the installer builder supports version 8. It is used for building only.
- **Hardcover covers:** there is only KDP's calculator, no formula we could check against.
- **Not tried with the real thing:** rehearsal with a real model, the e-book on a real reader, a real Azgaar map, and Margin with the new book settings.

## 6. A release?
You allowed a release if it is right. 1.20.0 goes out only when every check on `main` and the whole test in the app are green. The installer is still not signed, so Windows shows its warning. If 1.20.0 is not on the Releases page, something was not green, and "Now" in `NEXT-SESSION.md` is the place to start.
