# ADR 077: Gaps in the Story Bible are marked in the file and are never facts for an AI

- Date: 2026-12-22
- Status: accepted (Builders M14b item 11b, step 4.5 of `docs/PLAN-OPEN-NOTES.md`)

## Context
The export (ADR 076) writes what the builders know. They don't know what a character wants or what makes a power system special.
The spec asks for "To fill" lines, a checklist in the Planner and a brainstorm for each gap.

## Decision
1. **A gap is a normal line:** `- **To fill:** Want (conscious goal): what are they after, and know it?` It uses the template's labels, so
   the answer becomes `- **Want (conscious goal):** …`, the line the plan would have written. The author may write such lines too.
2. **What is asked:** Want, Need and Wound for each exported character, unless the Psychology tab or the block already says it, and what
   makes a power system from a template the author's own. An answered or deleted gap does not come back.
3. **The list** is on the Plan page. Without a plan it also shows the template's empty lines of sections 1 and 2; with one, the planning
   session asks those itself.
4. **Answering:** write it there, or pick from the 8-card brainstorm. The author can edit the merged entry before "Use this" writes the
   line, with a step in History. A second review of that one line would only repeat this. If the file changed meanwhile, the answer is refused.
5. **The brainstorm** gets the block the gap stands in, without sexual lines. It works without a plan; then the Story Bible's facts serve
   as the rules the cards are checked against.
6. **No AI reads a gap as a fact.** `canon.known` takes the lines out wherever the Story Bible is read for the outline, the scene plan, the
   writing context and the planner's documents, and `canon.changes` skips them.
7. **"Show"** opens the file and selects the line (`src/jump.js`).

## Consequences
- Places, factions and cosmology bring their own gaps with their builders (M16, M17).
- Margin and the Claude agent, which open the file themselves, do see the lines. The wording says that something is missing.
