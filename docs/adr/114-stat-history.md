# ADR 114: Stat history

- Date: 2026-12-23
- Status: accepted (from the comparison with other software the author asked for, point C4)

## Problem
The ledger shows today's numbers. LitRPG writers also need the past ones: what level was she in chapter 12, and does the growth look right? Chronicle and WriteIDE show that.

## Decision
1. **Worked out, not stored** (`electron/core/statHistory.cjs`): forwards from the last value the story set, backwards from today through the changes of each chapter. No model.
   A number the story had not said yet stays empty. It is never guessed.
2. **A window from the progression ledger**, one character at a time, with a small line per number, and only the chapters with a change unless asked.
3. **CSV** in `Upload/Stats` (with a byte order mark, so Excel reads accents), and the status window of any chapter on the clipboard. A text that starts like a formula gets an apostrophe.

## Consequences
- A number changed by hand has no chapter: it moves the whole line, because the past is counted back from today.
- The Cast page keeps its own reading of the ledger (`sheets.ledgerAt`): it needs only the eight stats and the integration of a body.
