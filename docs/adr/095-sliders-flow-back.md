# ADR 095: Body sliders moved in Studio come back into the sheet

- Date: 2026-12-23
- Status: accepted (step 5.4 of `docs/PLAN-OPEN-NOTES.md`; extends ADR 056)

## Problem
A slider moved in MetaHuman Creator changed only Studio's copy. The next "Show in Studio" set it back. Studio had `poll_changes`, but nothing called it.

## Decision
1. **Same link, same rule as the Choices panel (ADR 056).** While a character is linked, Inkwright asks once a second, checks the change and saves the sheet.
   Studio writes no novel file.
2. **Saved when the slider stands still:** once a second ask finds no more movement. A choice that reshapes the body first saves the sliders.
3. **Height, muscle and body fat** become the sheet's own fields; every other slider is kept as an exact value (`body.metahuman`). The sheet works other
   measurements out from the height, so those that would move along are pinned to what Studio shows (`electron/studio/sliders.cjs`). Sent again, the
   character looks the way it was left.
4. **Asking must not cost anything.** Reading the sliders stops Unreal for 0.18 s. Studio reads them only when Unreal says the character was changed since it was
   saved (0.1 ms), and saves the character once the sliders stand still.
5. **The sheet is read fresh for every change.** Before, a change in Studio was applied to the sheet as it was when the link began, and undid whatever the
   Cast view had saved since.

## Known limits
- Skin, eyes and face sliders do not come back: the sheet has words for them ("copper"), not positions.
- Turning a slider off in Studio does not remove it from the sheet.
- Parts on the stage keep their size until the next "Show in Studio".
