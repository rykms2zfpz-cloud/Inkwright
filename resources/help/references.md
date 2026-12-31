# Reference books

Your own books as examples for the local writer. For every scene, Inkwright finds one or two short passages of the same kind in your books and shows them to the writer next to your own writing.

- **Add a folder of books…** reads every EPUB in a folder and its subfolders. The folder a book is in becomes its genre; folders called "Male Lead" or "Female Lead" are noted too. Folders whose name starts with `_` are left out. Several hundred books take a few minutes, and you can keep working.
- Inkwright keeps up to 100 passages per book, spread over the whole book. Your book files are only read, never changed.
- **Prose** (0 to 100) counts signs of clean writing. Rough translations score low and are rarely used.
- **Rating**: type in what readers gave the book and how many of them rated it. A perfect score from ten people counts less than a good one from ten thousand.
- **Try it**: describe a scene to see what the writer would get. **Never use this passage** hides one for good.
- **At most … tokens per scene** is a hard limit. If the writer's memory gets tight, these passages are the first thing left out.

## Find scenes yourself

**Find scenes** searches the passages of your books. Type what should happen ("duel arena"), and narrow it down by genre, by lead, and by who tells it (first or third person). Sort by best match, by reader rating or by cleanest prose. Leave the words empty to browse the best passages.

- You see at most three passages per book, so one book can't fill the list.
- **Read the whole passage** opens the full text. **Never use this passage** hides it from the writer.
- **Only the ones I hid** lists what you hid; **Use it again** brings a passage back.
- First or third person is worked out from the narration, so it can be wrong now and then.
- Passages with explicit words are not shown.

## Story bibles

**Story bibles** is a shelf for story bibles of books you own: who is who, how the magic works, what happens when. Use it to look something up or to find an idea.

- **Add a folder of story bibles…** copies every `story-bible.json` in the folder and in the folders right in it. Add the same folder again later: what is new is added, and what you have is updated.
- **Search all** finds entries in all bibles that have every word you typed.
- **Open a story bible…** shows one book by section. Each entry names its chapter and the sentence it comes from.
- **Copy** puts an entry on the clipboard. Names and wording belong to the author of the book, so take the idea and make your own.
- **Remove** takes the copy off the shelf. Your own file is kept.

The shelf stays on this PC. No AI, novel or export gets anything from it.

## Why this example?

When you review a draft, **Why this example?** under a scene shows the passages the writer saw for it and the words that matched. If one didn't fit, press **Never use this passage**; the finished draft stays as it is, but later scenes won't get it. Drafts made before this version don't have the list.

## Ratings from the web

**Look up ratings online** lets Claude search the web for reader ratings on sites like Goodreads, Amazon, Royal Road and Webnovel. Claude gets the title and the author, nothing else. Inkwright keeps a rating only if its numbers really stand in the search results. Books with few ratings count less than books with many.

- All volumes of a series share the rating of the first one.
- 20 books take about two minutes and use part of your Claude plan's limit.
- A rating you type in yourself is always kept. If a found rating belongs to another book, remove it with ×.

## Scene notes

**Study more scenes** lets your local model take the best passages apart: what happens step by step, and the one trick worth borrowing. About ten notes a minute. The brainstorm and the chapter plan then get the notes that fit the question.

Claude may see these notes, but never the text of a book. A note that contains a name or a sentence from the book is thrown away. If most notes are thrown away, pick another helper model in Settings › AI: general models such as qwen3 do this better than storytelling models.

## Privacy

The text of the books stays on this PC and is never sent to Claude. Passages with explicit words are only used for scenes marked as explicit. After each draft, Inkwright warns you if a sentence was copied from a passage. The Context Inspector in Write shows which passages were used.

See also: [Style & voice](style.md), [Write](write.md), [Privacy](privacy.md).
