# ADR 177: Ideas appear one by one

- Date: 2027-01-01
- Status: accepted

## Context
The author's research report of 1 January 2027 asks for a quicker answer from Claude (U5), and to measure first how long starting Claude takes. Measured on the author's PC with made-up stories (Sonnet, a few runs each, so these are rough numbers):

- starting Claude takes 0.5 to 2.3 s, the first words come after 1.6 to 3.4 s, and six ideas are finished after 5.6 to 7.7 s;
- a Claude that is already running says its first words after 0.8 to 1.1 s and is finished after 4.3 to 5.5 s;
- after its answer the program needs another 0.4 to 0.7 s to go away, and Inkwright waited for that too.

So most of the wait is the writing itself. Claude sends its answer bit by bit, but Inkwright showed nothing until the last idea was there.

## Decision
1. **Every idea is shown as soon as it is complete**, in the brainstorm, in the story cards and the setup, and in the ideas for a place. `jsonItems.cjs` reads the answer while it comes in and hands over each finished object of its list. This works with Claude and with the local model. In the brainstorm the first of eight ideas now shows after about 4 s; all eight took 15 to 17 s (two runs).
2. **What counts is still the whole answer**, checked against its schema at the end. An early idea goes through the same filters as before (names that are taken, near copies, the gate for minors).
3. **An idea that was shown stays, in its place.** In the brainstorm the finished round begins with the ideas that were shown, in the same order. Claude rates how likely each idea is; the obvious ones (10 % or more) are not shown early and only used when there are too few others.
4. **Story cards can be kept at once.** They lie in a row of their own until all are there, so nothing on the table moves. "Stop" keeps what came. In the brainstorm the ideas can be read early, but picked only when the round is complete: picks belong to a saved round. A blind round hides the source here too.
5. **The answer does not wait for Claude to go away.** Only a conversation does, because the next question carries it on and it has to be on the disk.

## Not done
- **One Claude that keeps running.** It would save 1 to 2 s per question. But each question would carry the earlier ones along, the instructions and the schema are fixed when it starts, and it needs memory all the time, where the budget has almost none left.
- **Another format with one idea per line.** Not needed: the answer with a schema already comes bit by bit.
