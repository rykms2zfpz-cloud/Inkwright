# ADR 174: The flexible story setup

- Date: 2026-12-31
- Status: accepted (the author's list of 31 December 2026, steps F1 to F6 in PLAN-OPEN-NOTES.md)

## Context
The story setup (ADR 057, 122) asked for the genre first and led through its pages in one order; a tick meant "before the page you are on". Its suggestions looked at templates only, so a hero who turns into a villain changed nothing on the arcs page.

## Decision

### Start anywhere, in any order (F2)
1. **The first page asks "What do you already have?"** The answer puts its pages first in the order (`begin`, `order` in the Blueprint). Genre and story cards, and the quick start, stay as the short ways.
2. **A tick means answered:** the author changed something there or went on from it (`answered`), and something is on the page. Suggestions nobody looked at show a dot. "Left to the brainstorm" stays as it was.
3. **Continue** goes to the next page that is not dealt with, in the author's order, then to those left out, then to the review. A page left empty with Continue is not asked again.
4. **Pages can be moved** with arrows, by keyboard too. The order holds all pages, also those that do not show, so a page that starts to apply has its place. A page a later library adds comes after its neighbour there.
5. **The genre can wait.** The genre page ranks genres by the tags of what the author kept or wrote and says which cards speak for them. A tag that few genres share counts more. Suggestions of the wizard (`auto`) do not count, or it would only hear itself.
6. **Old setups open unchanged.** The three new fields are optional. Without them the library order holds, and everything with something on it counts as answered.

### A character who changes (F3)
1. **Start, end, when, and what sets it off**, for the hero and for every important person of the cast (`changes` in the Blueprint, by `hero` or the person's uid). All of it optional, from a library (`resources/story-library/character.txt`) or in the author's own words.
2. **Four simple values** stand for a person: cold or warm, cruel or kind, guarded or trusting, timid or bold, from -2 to 2. The library's cards carry them; own words are read by the words they share with a card, and the author can tap what is closest. No AI is needed. The distance between start and end is how steep the change is.
3. **The gap.** Only the start is said, it is a kind or warm one, and the genre or the kind of hero says "villain": the page asks "a hard turn early on?" Yes writes it down, No is remembered. Until then the arcs page takes it as yes.
4. **Arcs that change a person** carry `shift`, the way they turn somebody. They are suggested only when a change was said, one at a time, by direction and by when it comes; the arcs around it are sized so that "early" is over before a quarter of the story. The arc says why it is there. "Bit by bit" writes steps into three to five arcs instead. Somebody who does not change gets none.
5. **It reaches the plan** as the character's personality and arc in the Story Bible, as "How they change" in the arc, and as one line of the Blueprint for the planner. A suggested card about the hero's end gives way to it.

### Later suggestions follow from what was decided (F4)
1. **One "story so far"** (`electron/core/storySoFar.cjs`): tags from the genres, the templates, kept cards, own words, people of the cast and how the hero ends, each with the decision it comes from. Scores and suggestions use it. What the wizard suggested or picked by itself carries `auto` and does not count, or it would only hear itself. Advice and the pages that show still look at everything on the setup.
2. **One card says little.** A tag that only cards bring counts from three cards on, or two while there is no genre. The genre wins over cards kept before it (cozy cards in a grimdark story).
3. **A page remembers what its suggestions rested on** (`basis`: genres, tags, and for the arcs the length and who changes; never what stands on the page itself). When that differs, the page and the page list say "Your story changed. New suggestions?" New ones replace only what is untouched. "Leave them" is remembered. A page that no longer applies takes its untouched suggestions with it.
4. **Arcs are suggestions too:** dashed until the author keeps, renames, resizes or fills one. "Suggest again" leaves those where they stand, with their length, and fills the places between them.
5. **Reasons.** A suggestion says why when the reason is a person, the hero or a kept card; when it is only the genre, the tooltip says it.
6. **A kept card about the hero's end** ("From hero to villain") turns the arcs like a written change does; `character.txt` says which way each card goes.
7. **Relationships are arcs.** 16 arcs are about people: ten for a love story (from "How they meet" to "A promise in front of everybody") and six about rivals, teachers, friends and family, which come forward when such a person is kept in the cast. A love story always gets at least one of the ten, about one in five arcs, and in *every* arc a step between the two (`# beats` in `character.txt`), which only moves forward: meet, come closer, together, apart, stay. With a tragic ending it stops before the last. The step stays on "Suggest again" inside an arc.
8. **Every genre has at least five arcs of its own** (a test lists thin ones). An arc made for another genre is no filler any more: only arcs marked `anywhere` fill gaps, and the `serious` ones not in a cozy or funny story.
9. **A mood is not a kind of story.** A card can lean (`~dark`, `~cozy`, `~romance`): it still fits any story, best one with that mood, and not the opposite one.
10. **What a story needs:** a love story without an arc about the two, a mystery in which nothing is found out and a sports story without a contest get friendly advice. It stays quiet as soon as one arc is the author's own, because only the author knows what that is about.

### Power and victories may be free (F5)
1. **One question, "Does power cost something here?"** (`powerCost` in the Blueprint: no, effort, sometimes, always), on the pages where power is decided. Open is the default, and an open answer is treated like "no": nothing suggests, asks for or misses a price.
2. **Cost, limit and effort are three things.** What power can never do is a question of its own (`world-limit`), asked in every case; its cards become the rule itself. Effort (time, training) is marked `~effort` in the ladder library and used alone for "Only effort and time".
3. **Texts carry the price in marks:** `[[cost: … || … ]]`, `[[wins: … ]]` and `[[costs: … ]]` in templates and in the reference are resolved by `electron/core/cost.cjs`, so there is one text per genre and not two. `cost` holds for "sometimes" and "always", `wins` for "always".
4. **Cards, arcs, themes and tropes about a price** have the tag or leaning `cost` or `hard-wins`. They are suggested only when the answer says so (a kept card cannot set the tag) and can always be added by hand.
5. **The plan follows:** the answer is the first line of "Power & magic", required fields, the check "power-limit" and the audit speak of a cost only when the author wants one. The Powers page no longer asks "What is the price?".
6. **Changing the answer** takes the wizard's own costs along and leaves what the author wrote. Existing novels keep their texts and answers; only the warnings and the push in the prompts are gone until they answer the question.

### One clear question about the feel (F6)
1. **One question, "How should this story feel?"** with 28 named feels, one plain sentence each, one or two to pick. It replaces the two questions `feel` and `tone`. `tone` is marked `old`: it shows, and reaches the plan, only where a novel already has cards there.
2. **Five bars** (slow/fast, dark/light, safe/dangerous, serious/funny, and what comes first) follow the feels until the author moves one (`mood` in the Blueprint). The words for them live once, in `electron/core/feel.cjs`.
3. **It counts later.** A kept feel says a few tags plainly, like a genre does, so arcs, people and cards follow it. The plan gets it as the payoff and the tone, the planner as one line, and the writer reads the tone in the Story Bible.
4. **"Every win costs something"** is one feel among many. It is never suggested by itself; only picking it brings the costly victories of F5.
5. **Two suggested feels go together:** they never differ by more than two steps on a bar. Every genre has at least four fitting feels (a test).
6. **The other questions** were read with one test: would a reader understand it at once, and could it be true for a whole novel? Riddles, single scenes and doubles went (59 cards), 28 were reworded. Kept cards of older novels stay as they are.

## Consequences
- `src/setupOrder.js` holds the rules, `src/components/SetupRail.jsx` the list. The rules of which pages apply (`showIf`) stay in the library.
- The quick start still needs a genre: it asks nothing else.
