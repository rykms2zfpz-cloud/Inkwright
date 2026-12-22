# ADR 063: Reference library: passages from the author's own books for the writer and the brainstorm

- Date: 2026-12-22
- Status: accepted (author request, 22 Dec 2026)

## Context
The author owns several hundred EPUBs, sorted into folders by lead and genre, and wants the local writer and the
brainstorm to learn from scenes that readers liked, without going over the token or memory limits. Measured on that
library: about 580 million words; only about 1 % of chapters carry a scene-break mark; labelling everything with a local
model would take weeks. Royal Road, NovelUpdates and Webnovel refuse automated lookups; Open Library hardly knows web novels.

## Decision
- **One SQLite file**, `<userData>/library/library.db`, through Node's built-in `node:sqlite` (no new dependency; FTS5
  is included in Electron 45 and Node 22). Never in a novel folder, the repo or an export. Only the passages chosen for a
  scene are read into memory; the page cache is capped at 16 MB.
- **A sample, not every page**: at most 100 passages per book (300–1,500 words), spread evenly over the book. Chapters
  without scene-break marks are also split where a paragraph opens with a jump in time or place ("The next morning").
- **Two weights per book.** Ratings are pulled towards 4.2 of 5 with the strength of 500 ratings, so 5.0 from 10 counts
  less than 4.5 from 10,000. Ratings reward story more than prose, so a separate **prose score** counts signs that
  separated clean prose from rough translations in this library (exclamation marks, doubled punctuation, stock phrases,
  broken punctuation, narrow vocabulary, even sentence lengths). Each passage has its own prose score.
- **Picking**: full-text search with the words of the scene card, multiplied by prose quality, rating weight and
  genre; the best 16 are judged again by the excerpt the writer would read. At most two passages, by different authors, cut at paragraph ends to a **hard token budget** (default 1,500 together). The novel's
  own names are left out of the search.
- **Safety**: book text is only for the local writer and helper (claudeGuard purpose `voice-lab`, refused for Claude).
  A passage with explicit words is marked adult and only returned for scenes marked sexual; if the minor gate's word scan
  finds anything in it, it is not stored at all. The verbatim-copy check (`stylo.overlap`) runs on drafts that used passages.

## Consequences
- The library works without labels; labels from the local helper can sharpen it later.
- **In the app**: view *Reference books* (no open novel needed). Import runs on a worker thread in the background lane, a new
  thread every 15 books. The writer's prompt has a `references` part (at most 2,500 tokens, whole passages only), the first
  to be left out when space is short. Passages go only to a writer on this PC; for a scene marked sexual, each excerpt must
  also pass the minor gate's word scan. The Context Inspector lists the passages used.
- **Measured** (22 Dec, Rocinante-X 12B Q5, 12 scenes of about 350 words with and without passages, 24 books): Burrows'
  Delta to the books 1.49 with and 1.51 without (closer in 6 of 12), style flags 8.6 and 10.3 per 1,000 words, prose score
  0.83 and 0.90, 12.8 s and 12.0 s, nothing copied. So **no reliable gain yet**: showing passages is cheap and safe, but does
  not by itself make this writer sound more human. To try next: a short "how this scene works" note made from the
  passages by the helper, used in the scene plan, and more or shorter passages.
- Next: notes for the brainstorm, ratings by web search, labels. Whether Claude may see notes
  made from the books (never their text) is the author's decision and still open.
