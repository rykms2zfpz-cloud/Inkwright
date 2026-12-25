# ADR 165: A wide banner from the cover picture

- Date: 2026-12-25
- Status: accepted (HANDOFF 6.4 "Extras", an open Phase 7 wish)

## Context
A serial author needs a wide picture for the top of a Patreon page. Until now the Cover studio made only the two files for KDP.

## Decision
1. **Same picture, same type.** The banner is a cut of the cover picture, with the title and author set by Inkwright as on the cover. Nothing new is painted.
2. **2500 × 625 pixels, JPEG, under 3 MB.** Patreon's help pages do not agree: [one](https://support.patreon.com/hc/en-us/articles/203913369-Change-my-cover-image) shows 1600 × 400, another names 2500 × 625, a third 2500 × 1000. The first two have the same shape (4:1), so one file fits both. The help page tells the author to compare. Seen in search results on 2026-12-25, not on the pages themselves.
3. **Words only in the middle**, because phones cut off the sides. They can be left out.
4. **The license check of the cover holds here too:** a Patreon page earns money.
5. **The slider and the tick are not saved.** A banner is made once, so there is no new field in the novel's files.

## Consequences
- One new call, `cover.banner`. It shows a preview, and saves into `Upload/Covers` only when asked.
- Not done: hardcover covers. KDP gives no formula for them, only its calculator.
