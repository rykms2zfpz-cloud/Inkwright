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
- The library works without labels; labels from the local helper were tried and brought nothing (see above).
- The name filter is a word check: a well-known name that is also an ordinary word ("Rose") can pass.
- **In the app**: view *Reference books* (no open novel needed). Import runs on a worker thread in the background lane, a new
  thread every 15 books. The writer's prompt has a `references` part (at most 2,500 tokens, whole passages only), the first
  to be left out when space is short. Passages go only to a writer on this PC; for a scene marked sexual, each excerpt must
  also pass the minor gate's word scan. The Context Inspector lists the passages used.
- **Measured** (22 Dec, Rocinante-X 12B Q5, 12 scenes of about 350 words with and without passages, 24 books): Burrows'
  Delta to the books 1.49 with and 1.51 without (closer in 6 of 12), style flags 8.6 and 10.3 per 1,000 words, prose score
  0.83 and 0.90, 12.8 s and 12.0 s, nothing copied. So **no reliable gain yet**: showing passages is cheap and safe, but does
  not by itself make this writer sound more human. To try next: a short "how this scene works" note made from the
  passages by the helper, used in the scene plan, and more or shorter passages.
- **Scene notes** (`notes.cjs`): the local helper takes a passage apart into scene kind, setup, three to five moves and the
  one trick worth borrowing. **The author's decision (22 Dec 2026): Claude may see these notes, never book text.** So the
  app, not the model, refuses a note that contains a name from its passage, a word only one book of the library uses, six
  words in a row from the passage, or explicit words (adult passages are never studied), and filler ("builds tension").
  A refused note is asked for once more, then dropped. Notes carry no title or author into a prompt. The brainstorm cards
  get up to five fitting notes (900 tokens) as inspiration; the scene plan gets them below canon and outline, and the canon check does not see them.
- **Checked** with qwen3:14b on 24 real passages: 16 usable notes, 8 refused, 5.6 s each. Rocinante-X 12B kept using names
  (0 of 14 usable), so a storytelling model is the wrong helper for this.
- **Do the notes help? Not shown** (22 Dec 2026; 88 notes from 115 books, ideas and plans by Claude Sonnet, blind judge Claude Opus).
  Ideas, 19 questions, a win only when it held in both orders: 5 with notes, 2 without, 12 undecided (p 0.45); fresher ideas
  4 to 9. The judge leaned to the answer shown second, so the ideas were also shuffled into one list to pick the best four
  from: 85 of 152 picks had notes (56 %, p 0.29). Chapter plans, 9 pairs: 3 to 3. Nothing was copied from the notes and no
  call got slower. A small gain is possible, a large one is not likely. Finished chapters were not compared.
- **The question picks the notes.** Before the test, words of the premise drowned out the question (a slow romance got battle
  notes, a siege none). `ASKS` maps the question to scene kinds now; the premise only orders the notes that fit.
- **Ratings from the web** (`ratings.cjs`): the rating sites refuse programs, so Claude looks them up with web search as its
  only tool, from title and author, four books per call. The answer is not trusted: value and count must stand in the same
  sentence of a search made for that book, on a known site; averages of a whole author are dropped, and one rating per site
  counts. Volumes of a series share one lookup of the first volume (later volumes are rated by those who stayed). The
  author's own rating always wins. Checked live on 16 titles: all got ratings, 2 of 33 reported numbers refused, 75 s.
- **Scene browser** (`browse.cjs`): the author searches the passages by words, genre, lead and first or third person, sorted by match,
  reader rating or prose. No new column: who tells it is read from the narration of the passages that would be shown (at most 800
  per search). Over 53 of the author's books, 1,269 of 1,559 passages had under 1 % "I" words outside speech and first-person ones
  gathered at 4 to 9 %, so the line is at 2 %. Hidden passages can be listed and brought back. Adult passages are never shown.
- **Why this example?** A staged draft keeps, per scene, the passages that really fitted into the writer's prompt: id, title, author, matching
  words, and where the excerpt stands with a short SHA-256 of it. Never the text, so no book text enters a novel folder. The review reads the text from
  the library and shows it only if the hash still fits: SQLite can give a removed passage's number to another one.
- **A real chapter** (22 Dec 2026; sample novel, 90 books, planned by qwen3:14b, written by Rocinante-X 12B in KoboldCpp): three scenes, 2,737 words,
  378 s including the plan and loading the models, two passages per scene (about 1,450 tokens), none dropped, nothing copied, and the review listed what was in the prompts.
  It showed four faults. Fixed: notices of copy sites stood in 22 % of the passages (`clean.cjs` cuts the notice, at import and whenever a passage is
  read, so older libraries need no new import); names of the scene's cast that the codex does not know were searched for; a word was
  found inside another one; one book served all three scenes (a book already used in the draft now counts 0.6).
- **Weighting words by rarity: tried and left out.** The fourth fault, filler such as "first" and "whether" counting like "lighthouse": plainly empty words are on the stop list since step 2.3. Weights by
  rarity gave no measurable gain: Cydonia graded 48 passages for 24 scenes 2.06 with and 2.04 without (1.52 for the wrong scene). Asked to
  choose between two sets, it took the second one shown in 92 of 96 cases, also against the wrong scene, so that test says nothing. A better judge is needed first: people, not this model.
- **Scene labels: tried and left out** (22 Dec 2026). qwen3:14b labelled the 15 best passages of each of 44 books by what
  happens in them (660 of 4,305 passages, 0.7 s each). For 24 planned scenes, the picker with labels was compared with word
  search alone; local models graded each passage blind, 0 to 3. Cydonia 24B: 1.02 with labels, 1.00 without, 0.46 for
  passages picked for a different scene. Mistral Nemo: 1.69, 1.63 and 1.50 (it hardly tells them apart). So word search does
  as well. Not tried: labelling every passage, and the whole library. Labels such as "chapter opening" say where a
  passage stands, not what happens in it; leave them out if this is tried again.
