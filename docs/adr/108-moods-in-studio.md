# ADR 108: Breathing, walking and moods in Studio

- Date: 2026-12-23
- Status: accepted (step 5.7 of `docs/PLAN-OPEN-NOTES.md`, M15 item 16)

## Problem
Characters stood on the stage like shop dummies, arms out, whatever their mood.

## Decision
1. **MetaHuman's own loops.** The plugin installs breathing, walking and five moods, for body and face. Studio plays them; nothing is copied or shipped.
2. **Played as MetaHuman's editor does it** (`moods.py`): a hidden template body plays the loop and the retargeter fits the pose to the character. Played directly on
   the character, a loop carries the template's bone lengths and tears the head off a dwarf.
3. **Started last.** Parts, bones and channels are placed on the body at rest and then follow the bones they hang on.
4. **Adults only, and it fails closed** (`electron/studio/moods.cjs`): without an age of 18 or more on the sheet the character stands still, and a sentence says why.
   The app decides; Studio gets no mood at all.
5. A snake, fish, horse or spider body has no steps of its own, so "Walking" breathes there.

## Found on the way
The stage was never emptied of characters: the editor's list of actors leaves out temporary ones, and MetaHuman's characters are temporary. Each "Show in Studio" left one
more body in the same place. The stage is now cleared by tag.

## Known limits
- **Faces keep still** until the character has a face rig. Epic makes it on their servers, after signing in, so the author has to press the button in MetaHuman. Blinking and
  expressions with a rig are wired but not tested.
- Unreal pauses its view while its window is in the background, so characters pause too.
