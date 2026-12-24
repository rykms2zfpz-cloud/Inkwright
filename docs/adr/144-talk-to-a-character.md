# ADR 144: Talk to a character as they are in a chapter

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S14)

## Context
Writers use chat programs to find out who a character is. There the character knows either nothing of the book or all of it, and has to be described by hand.

## Decision
1. **A Talk tab on the sheet in Cast**, for one character at the end of one chapter (0: before the book). Every chapter has a talk of its own.
2. **What they don't know is not in the prompt.** They get their sheet, their codex entry and numbers as of that chapter, relations that have begun, the
   summaries of the chapters they are in up to there, and a few of their own lines for the voice. Later chapters, and chapters without them, are left
   out, so a model can't let them slip. The planned change of the portrayal card is left out too. The page says how many chapters they know, and which have no summary.
3. **Only a model on this PC plays them**, as the summaries of explicit chapters are in the prompt.
4. **Nothing they say reaches the novel.** "Put in the notes" adds an answer to the sheet's notes, marked as AI and not canon; the author still presses Save.
5. **Nothing explicit, for anyone.** The model is told so, and messages with explicit words (`ai/explicitWords.cjs`) are refused in both directions and not
   kept. Explicit scenes have their own gates; a chat would go around them.

## Consequences
- A summary can say more than the character saw. The model is told that they know only what they saw, heard or were told, but it can get that wrong.
- The codex entry is given as the author wrote it. What a character must not know yet belongs into a progression from a later chapter.
- A model still makes up small things now and then; the page says that they can be wrong.
- A novel of a million words takes 0.2 seconds to look through.
