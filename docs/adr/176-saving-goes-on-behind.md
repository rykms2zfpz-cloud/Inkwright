# ADR 176: Saving a chapter does not stop the app

- Date: 2027-01-01
- Status: accepted

## Context
The editor saves a chapter 1.2 s after the last key. One save puts five files safely on the disk: the chapter, its text in History, the line in the
History log, and the record of who wrote what with its backup. Each waits until the disk says "safe". That is mostly quick, but every few seconds the disk
takes 200 to 300 ms, and the main process stood still for as long (ADR 175). Who types on right then feels it.

The order inside a save is what protects the text (AGENTS.md, rule 1): the text that is replaced is in History first, and the check whether another
program changed the file happens in the same moment as the change. Making each step wait by itself would open gaps between them.

## Decision
1. **Write ahead, then decide in one go** (`writeAhead`). What the save will probably write goes into temp files next to the real ones, and only this
   waits for the disk. Then the unchanged `Novel.write` runs without a pause. A file that turns out exactly as expected only takes its place; any other is
   written as before. So a wrong guess, a full disk or a change by Margin in between costs time, never text.
2. **The History log** is added to inside `write`, and made safe right after it. The editor hears "saved" only when everything is safe, as before.
3. **Calls of the window wait for a running save**, so a rename, another chapter or closing the novel sees the page as it was saved. Only the copy for a
   crash (ADR 064) goes on: words typed during a slow save have their copy, and the end of that save leaves it alone.
4. **A page that loads leaves typed words alone.** Loading can wait for a save now, so there is more time to type meanwhile. Words typed then were taken off
   the screen when the open chapter was clicked again (the gap was there before, only shorter; GitHub's slow PC found it). Now they are saved first, and a page
   that shows them already is not set again. The same holds when something else saves them while the page loads, such as the Markdown button: a text that was
   read before the last save is read again.
5. Only the editor's save works this way. Everything else keeps the plain `write`.

Measured with a chapter of 15 000 words in a novel of a million: no stop of the main process above 60 ms in nine saves. Before: up to 320 ms.

## How it is checked
`test/saveLater.test.mjs` lets every single call to the disk fail once, alone and with all calls after it: the chapter is always the old or the new one,
whole, the old text is in History, and trying again works. It also compares all files with those of a plain `write`.

## Left as it is
A file that another program holds (antivirus, OneDrive) is still waited for inside `write`, up to 2 s. It did not happen in the measurements, and waiting there
without stopping would open the gap between the check and the change.
