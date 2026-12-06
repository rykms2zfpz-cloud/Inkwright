# ADR 020: Overnight runs with beat checkpoints

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 4 item 15 and acceptance scenario 14 (M10): the author starts "draft the next N chapters" in the
evening and finds N drafts waiting for review in the morning. A PC can crash, reboot or get too hot overnight; a
restart must not lose finished work or pay for it twice (Claude plans cost money, beats cost hours).

## Decision
- **State on disk, in the novel:** `.margin/inkwright/overnight.json` holds the run (id, chapters wanted, note,
  temperature limit, status, finished chapters with their draft ids, events). `overnight-chapter.json` is the
  checkpoint of the chapter in progress: plan, scenes, finished beats, recent text. Both are written atomically.
- **Checkpoints per beat:** `director.draftChapter` takes `deps.checkpoint {load, save}`, saves after every beat and
  every scene, and on resume skips finished scenes and beats and asks for no new plan. At most the beat that was
  cut off is written again.
- **Night context:** each chapter is planned with the drafts of the night before it (they are not in the book yet):
  chapter numbers count on, the last draft is the "previous text", and the log marks them "drafted tonight, not
  reviewed yet". Nothing goes into the book by itself; every chapter is staged for review (Part 3.5), tagged
  `night: <run>#<n>` so a chapter is never staged twice.
- **Restart:** the app remembers the running novel in `settings.overnightNovel`. On the next start it opens that
  novel, says "Continuing the overnight run…" and resumes. Quitting the app (or a crash) leaves the run "running";
  pressing Stop marks it "stopped" and it is not resumed.
- **Temperature guard:** `nvidia-smi` is read at most every 30 s (decimals allowed). At or above the limit (default
  83 °C) the run pauses and checks every 30 s; it goes on at 5 °C below the limit. No NVIDIA card: no guard.
- **Failures:** a failed step is retried after 15 s; 3 failures in a row stop the run with a plain message ("failed
  3 times in a row: …"). A minor-gate block (ADR 005) drops the chapter's checkpoint, so nothing of it is reused.

## Consequences
- A restart after a reboot needs the author to start Inkwright (start-with-Windows is not switched on by us).
- The E2E test kills the app with its whole process tree: on Windows a plain kill leaves helper processes that
  keep the single-instance lock, and the next start quits at once.
