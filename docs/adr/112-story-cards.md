# ADR 112: Story cards

- Date: 2026-12-23
- Status: accepted (author, 23 Dec: "i also want to have the option to do most of the 'brainstorming' work in this interactive way, so that by the time one is done with this, the storybible only needs to be filled with the details")

## Problem
The story setup asked about genre, size, System, arcs and universe. The story itself (who, what for, against whom, how it turns, how it sounds) was left to a
conversation with an AI, one question at a time. That needs an AI, takes long, and doesn't feel like playing with ideas.

## Decision
1. **Decks written by hand** (`resources/story-cards/`, six files): 54 questions, 859 cards. One line per card: `Title | text | genre tags`. A deck names the place in the
   plan its answer belongs to: a field, a list, or a trait of the hero or the opponent. `storyCards.load` refuses a deck that names a place the plan doesn't have.
2. **A step of the story setup**, not a new page. It works the same in the guided setup, and a third way in, "Genre and story cards", skips everything else.
3. **One question at a time, six cards dealt.** Chance with a weight for the genres; the order comes from the Blueprint, so going back shows the same hand. New hands, all
   cards, a surprise, an own card, "Fill the rest for me", undo.
4. **The picks are copied** into the Blueprint (`cards`: deck, title, text). Changing a deck later never changes a story.
5. **`seeds` writes them into the plan** before what a genre usually brings, together with a premise put together from the hero, the opening, the wish and the opponent.
   The review, the diff of "Edit story setup" (ADR 070) and "Start planning" needed no change.
6. **An AI is optional.** "New ideas from the AI" asks the planner's model for six more, through the same guard as every other call (`plan.cards`). With qwen3 14B on the
   author's PC it takes 2 to 12 seconds. Names that every AI picks are dropped.

## Consequences
- A planning check changed: a world rule with a cost now counts as the limit of the power system. It is advice, not a safety gate.
- An ending card replaces the ending tone a genre usually has in the prompts; a tone the author chose stays.

## Tests
`test/storyCards.test.mjs`, and "story cards" in `test/e2e/story-setup.e2e.mjs` (keys, own card, undo, fill, axe, the Story Bible, a later change).
