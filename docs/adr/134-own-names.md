# ADR 134: The novel's own names are no style mistakes

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S4)

## Context
The style checks flagged "Storm Step" as a repeated word each time a fight used it twice, and the anti-AI check flagged a hero called Nova in every
sentence. "Never here" silenced a text for good, and nothing showed what was silenced or gave it back.

## Decision
1. **One list of names** (`core/ownNames.cjs`): codex, plan, roadmap and cast with their aliases, the author's own skills, and ready-made skills that
   stand on a sheet. Of a person's full name each part counts too.
2. **A flag that lies inside a name is dropped**, in the style checks, in Revise and in the anti-AI check of the Style tab.
   The word itself still counts elsewhere: "Lantern Guild" is a name, "lantern" is not.
3. **As written.** "Blink" the skill is not "blink" the verb. A name in small letters may start a sentence; a plural or possessive s belongs to it.
4. **The author's word wins.** Own rules and the Style Guide's banned words look at names too. Four sentences in a row that start with the same name are still flagged: that is about rhythm.
5. **"Never flag again" is a list** on the Style page. Taking a text back also takes back what the check learned from that press.

## Consequences
- With 400 codex entries and 60 cast sheets the checks take about 40 ms after a pause in typing (measured 24 December). Nothing is stored for it.
- A skill written in small letters in the prose is an ordinary word for the checks.
- What Claude and the local writer are told is unchanged; only what the author sees.
