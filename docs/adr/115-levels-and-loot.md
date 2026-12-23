# ADR 115: Levels and loot

- Date: 2026-12-23
- Status: accepted (from the comparison with other software the author asked for, point C3)

## Problem
A LitRPG lives on its numbers. LittleTool has calculators for experience and drops, but they are islands: neither a writer model nor a check knows them.

## Decision
1. **One module** (`electron/core/levels.cjs`), pure functions: three kinds of curve (steady, climbing, exploding), the table, the odds, the roll. No model.
2. **Kept in the novel's power system** as optional `leveling` and `loot`. Older versions keep the fields without showing them. Starting again from templates keeps them too.
3. **The writer gets one line per character** under the ledger: what the next level costs, with the wish not to make up others. Without a curve nothing changes in any prompt.
4. **The check after a chapter** compares level and experience, only for a character whose numbers that chapter changed, and "XP: 340 / 500" in a status window. A hint, never a block.
5. **Two readings of XP**: from 0 at each level (default) or everything ever gained. The author picks.
6. Numbers are rounded to two digits by default, and the page warns when a total passes a billion.

## Consequences
- Characters need numbers called Level and XP (or Lvl, Exp, Experience, Stufe, Erfahrung).
- The status of a finished level at the cap is not checked: experience may go on collecting there.
