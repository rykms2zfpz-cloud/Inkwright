# ADR 161: Rehearse a scene

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4; T13)

## Context
Talking to one character (ADR 144) shows who they are. It does not show what happens when two of them want different things in the same room.

## Decision
1. **Two to four characters with a sheet, a place, and what it is about**, as of one chapter. They take turns; the author can choose who is next, and steers with directions (to one of them alone: ADR 169).
2. **Each turn is a call of its own.** It holds only that character's background (`characterTalk.cjs`) and what was said and done aloud here. So nobody can use another's secret.
3. **The same limits as Cast › Talk:** only a model on this PC, nothing explicit in either direction, nothing kept that was refused.
4. **The result is a list of beats, never prose.** The model is asked for plain sentences. Then the code leaves out lines with speech, lines over 240 characters, and lines that repeat seven words in a row from the rehearsal. If nothing is left, it says so.
5. The author changes the list and puts it into a planned chapter as one more scene (ADR 121). A written chapter can't be chosen.
6. One rehearsal per novel, in `.margin/inkwright/rehearsal.json`. It feeds nothing else.

## Consequences
- A small model gives flat turns. Directions help more than a longer description.
- A rehearsal has no share in the record of who wrote what (ADR 131), because no text of it reaches a chapter.
