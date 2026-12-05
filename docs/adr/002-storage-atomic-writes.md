# ADR 002: All file writes are atomic, retried, and never reset data silently

- Date: 2026-12-05
- Status: accepted

## Context
On Windows, antivirus, the indexer and OneDrive briefly lock files, so `rename` fails with EPERM/EBUSY. JSON in
`.margin` used to be written in place, and a damaged file was silently replaced by an empty default (this wiped the
history index in testing).

## Decision
`electron/core/novel.cjs` owns all writes: temp file in the same folder → fsync → rename with retry (~2 s backoff).
If the lock never clears, the original stays untouched and the new text is saved as `<file>.recovered-<stamp>`.
Damaged JSON is moved aside as `<file>.corrupt-<stamp>`; the history index is rebuilt from the version files.

## Consequences
Saves can take up to ~2 s in the worst case (sync retry). Recovered/corrupt files may accumulate and need a cleanup
UI later. Any new write path must use these helpers (enforced later by a lint rule).
