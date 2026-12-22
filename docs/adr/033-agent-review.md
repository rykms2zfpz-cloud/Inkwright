# ADR 033: The Claude agent works on a copy; every change goes through review

- Date: 2026-12-07
- Status: accepted

## Context
The Claude agent ran with file tools in the novel folder itself, and Inkwright only recorded the result afterwards
(`Novel.adoptExternal` for chapters). The 1.0.1 progress review found four problems with that:
- no accept/reject diff, which AGENTS.md rule 1 promises for all AI output;
- a chapter never saved in Inkwright had no recorded original, so it couldn't be restored;
- only chapters got a history step: changes to the Story Bible, Style Guide or other notes weren't recorded;
- agent text never reached the provenance tracker, so the AI share was undercounted.

## Decision
- `electron/core/agentReview.cjs` copies the novel's Markdown files to a temporary folder and the agent runs there
  (`cwd` is the copy). The novel folder doesn't change during the run, so the file watcher, the editor and Margin
  never see half-finished agent work.
- The copy leaves out every file the content firewall would block (flagged explicit chapters and any file carrying
  their text). Deny rules and the watchdog still apply; this is a third layer. A file the agent wasn't shown is never
  offered as a change.
- After the run, each changed, added or removed Markdown file becomes one change in
  `.margin/inkwright/agent-review.json` (Inkwright-only data). The copy is deleted; copies left by a crash are swept
  after a day.
- The Claude agent panel shows each change as a diff (paragraphs, then words; `src/diff.js`) with Accept/Reject,
  plus Accept all / Reject all. A new run waits until every change is decided.
- Accept goes through `Novel.write` (baseline step for a never-saved file, history step, provenance with model
  `claude`), or `Novel.removeChapter` for a removed file (moves to Reference Material/Deleted). Accept refuses if the
  file changed after the run started, so an edit the author made meanwhile is never overwritten.

## Consequences
- Only Markdown files are reviewed. Other files the agent creates in the copy are dropped with it; the agent's
  prompt and the panel say it works on Markdown only.
- The agent no longer sees `.margin` (it was told not to edit it anyway).
- The after-writing minor-protection check still doesn't run on accepted agent text; the export check catches it.

Update 2026-12-22: accepted agent text now passes the minor-protection check before it is written (ADR 005, update).
