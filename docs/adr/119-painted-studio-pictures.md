# ADR 119: Painted versions of Studio pictures

- Date: 2026-12-23
- Status: accepted (step 5.7 of `docs/PLAN-OPEN-NOTES.md`, M15 item 18, its second half)

## Problem
A picture from Studio shows the right body, horns and wings, but in plain grey underclothes and in front of a wall. A painted portrait looks good, but nobody knows whether the
horns come out right.

## Decision
1. **"Paint it…" on a Studio picture** gives the picture to a model that reads pictures (FLUX.2 [klein] 4B, ADR 029) and asks for the same person and pose in the novel's style.
2. **Always dressed.** The prompt names the clothes the author typed, or asks for complete, practical ones, and says that nothing of the grey things is left.
3. **The portrait's rules**: the age (18 or more) and the look come from the Story Bible or the sheet, sexual wording and real people are refused, the name never reaches the prompt.
4. **No other model as a fallback.** Without one that reads pictures it would be somebody else, so the app says what to install.
5. The result is a portrait that names its model: it counts as an AI picture for KDP, unlike the photograph.

## Checked with the real program
FLUX.2 [klein] 4B on the author's graphics card: a harpy with arm wings and talons from the front and the side, painterly and anime, with and without named clothes. About ten seconds each;
face, pose, wings and talons were kept, and she was dressed in all three.

## Also fixed
Studio's pictures were saved under a folder name made by a rule of their own. A name with a colon got another folder than its portraits, so its reference picture was not found.
