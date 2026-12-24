# ADR 143: Other words the writer considered

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S13); extends ADR 132

## Context
A part often goes wrong at one word, and everything after it follows from that. NovelAI and others show which words the model had in mind there. The
comparison asked for this on hover, recorded while writing.

## Decision
1. **Asked on demand, not recorded.** The author picks a word in the draft review (double click, or W and the arrow keys). The model gets the prompt of
   that part again (`redoBeat`, same gates) and the part's text up to the word, and says what it would write next. Nothing is stored, and it works for
   drafts that exist already and for any word. Hovering would start the model by accident, so it takes a double click.
2. **Whole words.** A model's tokens can be pieces of words. Each is carried on to the end of its word (`ai/nextWords.cjs`), the same words are added
   up, and punctuation is left out. At most six are shown, with their share.
3. **Choosing one makes a new version** (ADR 132): the text before the word stays, the rest is written anew. The old version stays too.
4. **Ollama and KoboldCpp.** Both were tried with a real model (0.40.25 and 1.126.2). KoboldCpp only names what its samplers leave, so it is asked without them.
5. **Explicit scenes** are asked about only on this PC, after the same checks as writing. A blocked scene gets no answer.

## Consequences
- It needs no setting: nothing happens until a word is picked. An answer takes about two seconds once the model is loaded.
- The shares are those without the samplers for prose, on the prompt as it is now. They can differ a little from the moment of writing.
- A draft from before ADR 132 has no scene plan, so its words can't be asked about.
