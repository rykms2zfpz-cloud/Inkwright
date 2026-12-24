# ADR 003: History v2 — one append-only log per app and computer, gzipped texts stored once

- Date: 2026-12-05
- Status: accepted (Inkwright; Margin follows on its own branch, see below)

## Context
History v1 is one shared `.margin/history/index.json` plus one `.md` file per version. Inkwright and Margin both
read the whole index, add a step and write the whole index back. When both have the novel open (Part 14 #3: they
do) or the folder syncs between computers (Part 14 #2), whichever saves last erases the other's newest steps. Every
autosave also rewrites the whole index (Part 1 bug 5), and a long novel stores the same text many times.

## Decision
`.margin/history/v2/` (written by `electron/storage/history.cjs`; the folder's `README.md` documents the format for
Margin):
- `objects/ab/<sha256>.gz` — each distinct text once, gzipped, named by the SHA-256 of its UTF-8 bytes. Checked on
  read: a damaged object reads as "missing", never as wrong text; saving the same text again repairs it.
- `log/<device>.jsonl` — one append-only log per app and computer (`inkwright-<hash of hostname>`,
  `margin-<…>`). No two writers ever share a file, so sync and two open apps cannot overwrite each other.
  Events: `{"op":"version",at,id,path,date,kind,summary,hash,wordsAdded,wordsRemoved}` and
  `{"op":"move",at,from,to}` (rename, and delete = move into `Reference Material/Deleted`).
- Reading = fold all logs in `at` order (ties: log name, then line). The same `id` again is an update (autosave
  coalescing keeps the first date). Unknown ops (from a newer app) and damaged or half-synced lines are skipped.
- v1 is imported on open, idempotent by id, so steps an old app version still writes are picked up later. The v1
  index is copied once to `index.v1-backup.json`; v1 files are never changed or deleted.
- Saves pass the hash of the text the editor loaded. If the file changed meanwhile, the other version is recorded,
  the author's text becomes a `conflict` step, and the editor shows the file as it is (`FS_CONFLICT`).
- `.margin/locks/<device>.json` with a 30 s heartbeat (stale after 2 min) only warns that another app has the novel
  open. Sync conflict copies (Dropbox, OneDrive, iCloud, Google Drive) are listed, never merged or deleted.

## Differences from the plan (HANDOFF Part 3 / Part 9 "keyframes + diffs, retention")
- **No keyframes + diffs.** Whole texts, gzipped and de-duplicated, are simple, can't break in a chain, and are
  small enough (a 4,000-word chapter is ~8 KB gzipped; 1,000 versions ~8 MB). Revisit if Settings shows history
  size becoming a problem.
- **No retention / thinning.** The author's first wish is "never lose any writing"; nothing is deleted. A "compact"
  button may come later, only on request.
- **No 3-way merge UI yet.** A conflict keeps both versions in History; merging is a later milestone.

## Consequences
- Margin must learn v2 (read objects + all logs, append to its own log, move events on rename/delete, write a lock)
  before both apps are used on the same novel; until then Margin keeps writing v1 and Inkwright imports it on the
  next open. Margin's change is on its own branch and must be built and tested on a Mac.
- Logs grow with every step (~300 bytes each). Folding is cached by log size and mtime.
- Anything that moves a chapter must call `Novel.movePathEverywhere` (which appends the move event).

## Update 2026-12-22: an event counts once
An event that is exactly the same as one already read is skipped. A sync copy of a log used to apply its moves twice, which
could put a step under the wrong name when two renames had the same time. Margin needs the same rule (`MARGIN-FOLLOWUPS.md`).

## Addition, 2026-12-24
Autosaves within ten minutes stay one step only while words are added. A step of its own begins when a save takes away 40 words or more, when a step has lost more than 150 words
bit by bit, and at the first save after an AI rewrite. The step before then keeps the words. A text found on the disk that History doesn't have is written down before it is replaced.
