# ADR 147: A more natural voice for reading aloud

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S9; author, 24 Dec: do it); extends ADR 139

## Context
The voices of Windows sound flat over a whole chapter. Kokoro (82 million parameters, Apache 2.0) sounds far more natural and runs without a graphics card.

## Decision
1. **KoboldCpp runs it.** Inkwright already starts and stops KoboldCpp (ADR 036), and it speaks Kokoro. A package of our own (kokoro-js with
   onnxruntime) would add more than 100 MB to the program.
2. **A KoboldCpp of its own**, with only the voice, on the processor, at 127.0.0.1:5011. The writer and the graphics card are left alone.
   It starts at the first sentence (about 30 s), stops after five minutes without reading (it needs 1.6 GB of memory) and when Inkwright closes. Closing now waits until
   Windows has stopped KoboldCpp; before, it could outlive Inkwright, the writer's one too.
3. **The author asks for it:** "A more natural voice…" in the Read aloud bar names the size; one fixed file, checked by its SHA-256.
4. **Only on this PC.** An address on another computer is refused, and so is a KoboldCpp without a voice at that address.
5. **What KoboldCpp 1.126.2 cannot do, Inkwright does:** it ignores the speed, so the player sets it (the pitch stays). A text of 136 words ended the
   program, so longer sentences are cut into pieces of at most 40 words, at a comma if possible, and joined to one sound. After a crash it starts once more.
6. **Three sentences ahead** are made while one is read; a jump drops that plan.
7. **The content rule allows `blob:` for media**, nothing else: the sounds are made in the window, and only the app's own scripts can create such an address.

## Consequences
- Measured on the author's PC: a sentence takes a third of its own length; at double speed there is a pause of 0.8 s after the second sentence, then none.
- A long sentence that is read first is heard only when all of it is made (45 s of sound: about 14 s).
- Without KoboldCpp the bar says where to get it. The voices of Windows stay, and stay the default until the author picks another.
- How it says invented names cannot be tested by a program; the author has to listen.
