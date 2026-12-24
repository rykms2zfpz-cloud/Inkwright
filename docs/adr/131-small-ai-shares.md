# ADR 131: Small AI shares are never rounded away

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S1); extends ADR 008

## Context
Shares were rounded to 0.1 %. In a novel of a million words, a few AI sentences became 0, and the page said "No AI text is recorded here".
That is the very case Royal Road has a rule for: a negligible amount may go under "AI-Assisted", with a note on each chapter that has some.

## Decision
1. **A share above nothing is at least 0.1 %, and one below everything at most 99.9 %.** The page shows "under 1%" and "over 99%".
2. **The strict tag comes first.** Up to 5 % of the book, a second hint names the exception, the chapters, and a note to copy. Royal Road gives
   no number; 5 % only decides when Inkwright mentions the exception, and the hint says that there is no number.
3. **Chapters that are only an estimate are counted in a hint**, because "0%" there means "not seen", not "none".
4. **Rules carry their source.** Royal Road refuses automated reading (403), and Inkwright does not work around that. Its lines follow the
   author's report of 24 December and say so. That report and a web search disagree on the tag for unchecked AI translations, so the line only says that a tag is needed.

## Consequences
- The note says that a small part was written with an AI tool. It does not claim that the author revised it: the app cannot know.
- Text changed with other AI tools (Grammarly's AI) is not recorded; the page says so.
