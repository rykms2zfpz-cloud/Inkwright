# Report of the night of 24 December 2026

The work stopped early, in the evening, because the usage limit was reached. Sections 1 and 2 of the plan are done as far as they can be, section 3 mostly. Sections 4, 5 and 6 were not started.

## 1. What is better now
- **Your text is safer** and exports are exact: #274 to #278, #281.
- **Take or leave single changes of the AI**: #273. Names sound right: #271. Search by meaning keeps up by itself: #272, #279.
- **Faster with 500 chapters**, checked by a walk through the whole app: #280, #282.
- **Tidier code**: `main.cjs` went from 2,801 to 993 lines (#283 to #287), and all 37 lint warnings are gone, with 8 bugs behind them (#288).
- **Design**: calmer menu with own icons, folding groups and favourites (#289); one look on every page (#290); empty pages that help you start (#291); search in Settings and folding forms (the pull request with this report).

#289 to #291 are merged. The one with this report was still waiting for its checks when this was written.

Pictures: `E:\Test Programs\Inkwright-Pictures\2026-12-24 before` and `2026-12-24 after`. The "after" pictures were taken at #290, before the empty pages and the long forms.

## 2. Bugs
- **Fixed:** the search model was offered as a writer in Story outline and other lists. The others are in What's new, under 1.20.0.
- **Fixed:** in Ctrl+K, a mouse that only lay there could pick another line just before Enter.
- **Open, not checked:** in Write, the review of the last finished draft seems to open again each time you come back to the page.
- **Open:** boxes drawn with heavy or double lines are not skipped by the style checks everywhere (`lint.cjs`, `voice.cjs`, `style.cjs`, `revision.cjs`).
- **Not reached:** memory 50 MB below the budget. Most of it belongs to Chromium and Electron.

## 3. Try first
1. Click **Planning** in the menu: it folds. Point at **Write** and click the star.
2. **Settings**, then type `dark` in the search field.
3. **Roadmap**: it opens at your newest chapters.
4. **Write › Rewrite selection**: click one marked sentence to keep your own words.
5. **Story outline**: only the next step has the coloured button.

## 4. Questions
- A chapter marked explicit, moved out of "Deleted" or renamed outside Inkwright, loses its mark. Restore it by itself? It changes a safety gate, so it waits for you. Suggested: yes.
- Install Java and EPUBCheck for the official e-book check? Suggested: later; an own check comes first.
- `npm audit`: `tar` can only be repaired when the installer builder supports version 8. It is used for building only. Suggested: wait.

## 5. Not finished
- Section 3: ultrawide pages with little in them still leave much of the width empty; portrait and plain words need one more look. New "after" pictures.
- Section 2: Write still loads 665 kB at first.
- All of sections 4 (interactive), 5 (gaps) and 6 (extra rounds). Carry on with section 4, "undo everywhere".

## 6. A release?
Not yet. First merge the open pull requests and run the whole app suite once on `main`. Then 1.20.0 makes sense.
