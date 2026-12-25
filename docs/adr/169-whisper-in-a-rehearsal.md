# ADR 169: A whisper to one character in a rehearsal

- Date: 2026-12-25
- Status: accepted (question 3 of the night report; the author said yes)

## Context
In a rehearsal (ADR 161) every direction is heard by everyone, and all know what the scene is about. A scene in which one of them hides something could not be played: the author had to give the secret away or leave it out.

## Decision
1. **A direction can go to one character.** The line keeps `to`, the id of that character's sheet. Without `to` it is for everyone, as before.
2. **The others never get the line**, not even a hint that something was whispered. The code leaves it out of their call; no model is asked to keep a secret.
3. **A secret is not forgotten.** A character sees the last 24 lines. Whispers older than that stay in their instructions, under "only you know".
4. **The beats know it.** The list is for the author, so the model that writes it is told who alone knew what.
5. After a whisper the choice goes back to everyone. The box says who hears it, and the button is called Whisper.
6. The same limits as every direction: nothing explicit, only a model on this PC.

## Consequences
- What the character then says aloud is heard by all, as in a real scene.
- An older version of Inkwright shows a whisper as a direction, and would tell it to everyone.
