# ADR 146: Search by meaning

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S3); extends ADR 133

## Context
Ctrl+K finds words. "Where did somebody break a promise?" has no words to look for. That needs a small model that turns text into numbers
(an embedding), and the numbers have to be kept: working them out takes minutes for a long novel.

## Decision
1. **One line in Ctrl+K, chosen by the author.** The search for words stays as it is and comes first. "Find passages about …" asks the model.
2. **Nothing comes by itself.** The model (a download through Ollama) and the first reading of the novel each have a button that says what it costs.
3. **Only on this PC.** The whole novel goes to this model, explicit chapters too, so an Ollama on another computer is refused.
4. **Numbers, not text, outside the novel.** One file per novel in Inkwright's data folder (`meaning/`): a fingerprint and one byte per number for each passage.
   No database, no change to the novel's folder. A damaged file, or one of another model, counts as empty and is made again.
5. **Passages, not chapters:** whole paragraphs, about 120 to 220 words. Fingerprints tell what is new: up to 16 new passages are read while searching,
   more need the button. Passages that are gone are dropped at the next reading.
6. **The writer keeps the graphics card while searching:** a question is worked out on the processor. Only the reading of the novel uses the card, as a main task.
7. **It says that it guesses:** "The nearest passages, best first. They need not fit."

## Consequences
- 8,000 passages (a million words) need 8 MB on disk and about 0.15 s per search, plus the model's time for the question.
- The model is named in one place (`ai/meaningModel.cjs`); another one means reading the novel again.
- A novel that is moved to another folder outside Inkwright is read again.

## Update (2026-12-24): new passages are read by themselves
16 passages are less than one chapter, so the author was asked to have the novel read again after nearly every chapter. The first reading still
needs their button. After that, `meaningQuiet.cjs` reads new passages when nobody has touched the PC for a minute, it is plugged in and no task runs. It works on
the processor, four passages at a time, and stops as soon as the author comes back. More than 600 new passages wait for the button. It never starts Ollama.
Renaming a novel moves its numbers along. The numbers of a novel whose folder has been gone for 30 days are removed.
