# ADR 103: Hair, brows, lashes and beards in Studio

- Date: 2026-12-23
- Status: accepted (step 5.6 of `docs/PLAN-OPEN-NOTES.md`)

## Problem
Every character in Studio was bald. The note in the code said that MetaHuman hair needs assets we did not have.

## Decision
1. **Use MetaHuman's own styles.** The plugin's optional content on the author's PC has over 35 hairstyles, beards, brows and lashes. Nothing is copied into the
   project or this repository; Studio puts the style in the character's slot (`human_hair.py`) and says so when a style is not installed.
2. **Inkwright picks from the words** (`electron/studio/hair.cjs`, tested without Unreal): the hair field, and in the description only what is said about hair or a
   beard ("long legs and short hair" is short hair). Without words: the usual length for the sex, in the race's first colour.
3. **Natural colours** use MetaHuman's melanin, redness and whiteness, set by eye from renders. Green, blue and other colours are a dye on pale strands.
4. **No human hair** with an animal head, fur, feathers, a water or slime body, a mushroom cap, leaf or flame hair, or for a race whose list starts with "none", fur
   or leaves (unless the sheet speaks of hair).

## Known limits
- The first use of a style takes Unreal some minutes. Until then the head looks bald or has a painted scalp.
- Hair and beard share one colour.
- Horns and animal ears stand in the hair; the strands do not bend around them.
- The words are English.
