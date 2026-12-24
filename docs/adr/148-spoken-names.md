# ADR 148: How names are spoken

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point T1); extends ADR 139 and 147

## Context
A voice guesses how to say an invented name, and often guesses wrong. That makes a chapter tiring to listen to.

## Decision
1. **A list per novel**, `.margin/inkwright/spoken-names.json`: a name, and how it sounds in ordinary letters. No sound alphabet, as the voices of Windows and
   Kokoro read different ones, and few authors do.
2. **Only the voice gets it.** `spokenAs` changes the sentence on its way to the voice; the text, the mark and the word counts never change.
3. **A word with a capital letter is a name**: Rune, RUNE and Rune’s are found, "a rune" is not. A word in small letters is found however it is written.
   Whole words only, the longer name first, and what was put in is not looked at again.
4. **In the Read aloud bar, not in the codex form**: the author hears the mistake there, and skills and made-up words without an entry work too. Names of the
   codex are suggested. "Listen" says the new form before it is saved.

## Consequences
- How a spelling sounds depends on the voice. After changing the voice a name may need another spelling.
- A name that is also an ordinary word ("Hope") is changed at the start of a sentence too.
