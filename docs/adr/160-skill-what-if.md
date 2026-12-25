# ADR 160: Skills tried in a copy, and coloured by use

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4; T7 of PLAN-OPEN-NOTES; Path of Building was the example)

## Context
The tree says what one skill would mean (ADR 135). To see what three of them would mean together, or what is lost without one, the author had to change the sheet and change it back.

## Decision
- "What if…" works on a copy in the page's memory. It is never written, and closing it is enough to be rid of it.
- The numbers are those the data has: how many skills they know, how many they could learn next. Then what opens, what is no longer in reach, what loses a skill it stands on, costs, and clashes. **No stat gains**, because skills have requirements and not bonuses (ADR 135, point 4).
- "Suggest as change" uses the list of changes with ticks from "Fill from a description" (`SheetChanges.jsx`). It ends in the open sheet, and Save writes it. A learned skill is planned for the next chapter; one taken out is marked as lost, so its note stays.
- "Colour by use" counts skill names in the chapters, without a model (`electron/core/skillUse.cjs`). One common word at the start of a sentence does not count unless it is in brackets, as in the check for skills used too early. Each colour also has its words on the card.

## Consequences
- The count knows names, not deeds: a skill that is only described looks unused. The page says it counts names.
- It counts for the whole novel, not for one character.
