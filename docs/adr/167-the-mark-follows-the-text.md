# ADR 167: The explicit mark follows the text

- Date: 2026-12-25
- Status: accepted (a safety gate; the author said yes on 25 December)

## Context
Explicit marks are kept by file name (ADR 004). A rename inside Inkwright takes the mark along. A chapter moved out of "Deleted" in the Explorer, or renamed outside, had none: no lock, no rule for Claude's file tools, and the age check at export (ADR 005) skipped it. Its text was still blocked for Claude, by its fingerprints under the old name.

## Decision
1. **A chapter without a mark that is at least half the text of a marked one gets the same mark.** The text of a marked file is its last version in History, so this also works when the file is gone or Inkwright was closed. Half is counted on the smaller of the two.
2. **It happens where the list is loaded** (`guard.load`), so the firewall, the export, pictures and the lock all see it. It is written down at once: a later rewrite does not lose it.
3. **It only adds.** The old name keeps its mark, and with it the fingerprints of its versions.
4. **The author's word counts.** A mark taken off by hand is stored as `none` when the text would bring it back. Marking one chapter never marks another one that is already there.
5. **Texts under 50 words** only count when the marked file is gone and the words are the same: many new chapters hold the same placeholder.
6. **A marked chapter without a version gets one**, or nobody would know its text later.

## Consequences
- A chapter that was renamed and more than half rewritten, both outside Inkwright, is not recognised. Its old passages are still blocked for Claude.
- An unmarked, milder rewrite of a deleted explicit chapter can get a lock the first time a novel is opened with this version. One click takes it off for good.
- After an unmark, passages that also stand in the old marked file stay blocked for Claude, as before.
- 500 chapters with 20 marked: half a second the first time, about 15 ms after that.
