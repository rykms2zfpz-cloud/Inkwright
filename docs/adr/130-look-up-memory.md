# ADR 130: A look-up memory for long stories

- Date: 2026-12-24
- Status: accepted (the author: "a big tendency to drift while outlining the story and also while writing", and the idea "like Obsidian, to just refer to it and the AI has to look it up")

## Problem
A model on this PC reads about 16,000 tokens at once; the plan of a long story alone can have 28,000. Until now a text that was too long lost its end: side characters, places, groups, open threads.
The AI did not know they exist, so it invented others. The planner on a local model got the plan only in its first message: from the second question on it knew nothing that was decided more than a few answers ago.
In a made-up novel with 200 chapters (one numbered fact per entry), the second planning step contained none of the plan's facts, and the outline knew no side character, place, group, thread or term.

## Decision
1. **Notes, like in Obsidian** (`core/recall.cjs`). The plan and the Story Bible are taken apart into one note per person, place, group, rule or decision. Nothing new is stored: the documents stay the only truth, so notes can't be out of date.
2. **What goes in, in this order:** what the AI asked for; what the task names; the heart of the story and its rules (a third of the room is kept for them, each in short before any at length); what the named notes mention; then what shares words with the task.
3. **The names of everything else** are listed as "not shown here, but canon".
4. **The AI looks things up itself.** Before a part of the outline, if something had to be left out, the AI sees the names with a few words each and asks for up to 12 notes. They go into the prompt and into the check after it. When everything fits (Claude, short plans), no question is asked. If the look-up fails, the prompt stays as it was.
5. **The planner** gets the plan in every step on a local model. Claude keeps a conversation, which gets compressed when it is long, so it is told the plan again every eight answers.
6. **The whole story** keeps its beginning, its end and the place the chapters are at. Before, only its beginning was kept, so the outline of a late chapter did not know the ending.
7. The brainstorm cards see the decisions that matter for the question, not the first 40.

No vector search: names and shared words are exact, need no second model on the graphics card, and can be tested.

## Also fixed
Headings and "To fill:" marks were not recognised in a Story Bible with Windows line endings, so gaps reached the AI as facts and the author's changes lost the name of their section.
