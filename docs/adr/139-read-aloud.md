# ADR 139: Read aloud

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S9)

## Context
Hearing a chapter finds what the eye skips: a word twice, a sentence without breath. Word, Scrivener and Atticus read aloud. Windows has voices already.

## Decision
1. **The voices of this PC**, through the browser's own speech interface (`speechSynthesis`). No package, no download. Checked on Windows 11 with
   Electron 45: nine voices, start and end of every text reported, silence at once when cancelled.
2. **Only voices that say they work locally** (`localService`). The text of a novel never goes to a voice in the cloud. In doubt a voice is not offered.
3. **Sentence by sentence.** Each is one text for the voice, and the editor marks it. So the mark is right with every voice, also with those that
   don't report words. System windows are read line by line without their frame.
4. **The chapter is cut anew for each sentence**, and the mark moves along with changes. The author can correct a word while listening.
5. **Pause cancels** and "Read on" starts the sentence again. The pause of the interface hangs with some voices.
6. It works in the Write view. The mark is a layer over the text: nothing is written into the chapter, and the cursor stays.

## Consequences
- The quality is that of Windows. A better voice (Kokoro) needs a download, so it waits for the author's answer.
- Reading ends when another chapter is opened.
