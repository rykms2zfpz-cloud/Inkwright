# ADR 122: Suggestions on every page of the story setup, from a library and a chooser without AI

- Date: 2026-12-24
- Status: accepted (author's list of 23 December: "there should be no limit of three cards", "redesign the power ladder tab", "give a general setting first and then go into depth of what might actually happen",
  "recommendations which show up immediately and can be adjusted", "not only work with AI but … an expansive library from which some kind of algorithm can choose", "add the cast", "same for world and rules and
  basically everything from the story bible")

## Decision
1. **The guided setup goes through the whole Story Bible**, in groups: the promise, power, world, people, plot, on the page. A page is a set of questions; each has ideas from a deck. Which pages show still
   follows from the genres (`showIf`).
2. **A page opens filled.** On the first visit the chooser puts ideas into every empty question and marks them `auto` (dashed). The author keeps, swaps, rewrites, adds or takes out. "Suggest again" only
   replaces what is still `auto`. `bp.suggested` remembers which pages were filled, so an emptied page stays empty. A setup in use (Edit story setup) is never filled by itself, and neither are the quick
   start and the path by cards.
3. **The chooser is arithmetic** (`src/suggest.js`): an idea is likelier the more tags it shares with the chosen cards, likelier again when it shares them with ideas picked before it, and nearly impossible
   when it only has a tag that contradicts the story (cozy against grimdark). Chance does the rest, so "again" gives something new. No AI, no network, and tests can fix the chance.
4. **The library** is text files in `resources/story-library/`, one idea per line (`title | text | tags`), checked by a loader that names every bad line: arcs in families (school, contest, war …) with
   places, questions, events in five phases, opponents, climaxes, gains, bonds and hooks; roles, looks, habits, wants, secrets, skills, voices, ties, names; names for ladder steps, feats for twelve levels in
   six styles, signs, costs and rarity. Decks stay in `resources/story-cards/`; those marked `more` belong to the guided pages only.
5. **No limits.** Genres, types and ideas take as many as the author likes; a question with one answer (`max` 1) still swaps. The deck's `max` only says how many are suggested at first.
6. **The power ladder** is built from four choices (names, what it is about, how high, how many steps) and stands there as steps with what each can do, what others notice, what it costs and how many get there.
   The known ladders are still there, folded away.
7. **An arc has a place first, then what happens in it, in order.** "Suggest" builds a whole story of arcs: by genre, by where such an arc usually sits, sized to the target length.
8. **Into the plan:** people become main characters or supporting cast, with their tie to the hero; important people get a part in an arc; opponents, ladder steps and arcs refer to each other.
9. **The AI is one button among others:** "Ask the AI" in every list of ideas, for any question.

## Safety
Nothing about the gates changes. A locked option stays locked (`lockedOption`), roles that are somebody to love never get a child's age, and tests check the libraries for sexual content and banned names.

## Not done
Sharing one's own ideas between novels. Learning from what the author keeps.
