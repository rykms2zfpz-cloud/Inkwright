# ADR 045: Chapters and scene plans that follow the Story Bible

- Date: 2026-12-15
- Status: accepted

## Context
The author (2026-12-15): when writing chapters and planning the scenes of a chapter, the AI must follow the Story
Bible and not invent things that conflict with the planning, without becoming less creative. Found:
1. The scene planner (director) and the local writer read `.margin/brief.md`, which the planning session writes. It
   changes only when planning runs. The author's own edits to `Story Bible.md` afterwards (kept since ADR 043) never
   reached them. The Claude pipeline had the same gap.
2. The director saw this chapter's plan card but not the cards after it, so it could make a later plot point happen
   early.
3. Nothing checked the scene cards. The prompt said only "Keep canon."

## Decision
- `electron/core/canon.cjs` `changes(novel)`: the author's edits to the Story Bible and Series Planning since the
  planning session's last rendering (`planning-base/`, or the last planning History step), as facts with the headings
  they sit under. Removed lines are marked "no longer true". At most 4,000 characters. It is empty when there is no
  brief, because then the AI reads the Story Bible itself.
- The director gets these changes ("these win over the brief") and up to four later plan cards ("don't make these
  happen early, and don't make them impossible"). The local writer's rules get the changes (up to 1,500 characters).
  The Claude pipeline gets them as a priority-0 reference block.
- The director's instructions separate what is binding from what is free. Canon is binding: names, ages, looks,
  relationships, powers and their costs, places, numbers, who knows what, past events and the plan's order. Everything
  canon leaves open is free, and the director is told to invent boldly and prefer the surprising-but-earned choice.
  New inventions that matter later go in `inventions`.
- The canon check is a second, short director call (`purpose: 'canon-check'`). It reports only contradictions with
  something canon states, and is told that inventions are wanted. Contradictions go back to the director once, with
  the first plan, to be fixed while keeping the rest. A failed check never stops the chapter.
- The draft review shows what was fixed (`canonFixed`) and what was invented beyond the Story Bible (`canonRisks`:
  the plan's `inventions` plus cast names the codex doesn't know).

## Consequences
- One more short call per chapter, two when something is fixed. No change to the beats or the prose sampler, so the
  writing is no less creative. Freedom is now stated explicitly where before it was only implied.
- Inventions are not written into the Story Bible by themselves; the author decides which to keep.
