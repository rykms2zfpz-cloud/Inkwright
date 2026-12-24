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
- A novel that moves to another folder is read again; the old file stays until it is deleted by hand.
