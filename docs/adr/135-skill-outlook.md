# ADR 135: What a skill would mean, and the cast side by side

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S5; Path of Building and Talent Calculator were the examples)

## Context
The skill tree showed what leads to what, but not whether a character could learn a skill now, or what it is good for later. And to see how someone
grew, or who is stronger, the author had to open sheets one after the other.

## Decision
1. **A card on the skill under the mouse** (or reached with Tab): could they learn it now; if not, every reason in one sentence; what it costs; which
   skills it opens the way to, and which need others besides. Those light up in the tree. A click keeps it open, as before.
2. **"Now" is the next chapter to be written.** A skill that is only planned, comes later, has ended or is lost does not count yet.
3. **What can't be checked is said, not guessed**: without a rank on the sheet, the rank is "not checked".
4. **No invented stat gains.** Skills have requirements, not bonuses, so the card promises none. Numbers change in the ledger, when the story says so.
5. **Compare** on the Stats tab: two characters, or one at two chapters. Stats with the difference, and the skills only one side has. It reads the same
   numbers as the sheet (`cast.preview`) and the unsaved edits of the open sheet. Nothing is written.

## Consequences
- Race, traits and rank have no chapters on the sheet, so a comparison uses them as they are now, and says so.
- The rules are plain functions (`src/skillRules.js`, `src/castCompare.js`) that S6 (step through the chapters) can use.
