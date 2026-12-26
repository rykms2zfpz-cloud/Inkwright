# Write

The editor, with your chapters on the left and tools on the right.

## The page
- It saves by itself. The title bar shows "Saved".
- **If Inkwright stops before a save** (a crash, a power cut, a full disk), it offers the text it kept when you open that page again: **Show it**, **Put it back** or **Delete it**. Nothing changes until you choose. The kept text stays on this PC, in Inkwright's own folder, and is deleted after each good save.
- **Write / Markdown / E-book** switch how you see the chapter. If a file has formatting the Write view would change when saving (for example HTML), it opens in the Markdown view with a short note, so nothing changes by accident. Tables, quotes and lists in the Story Bible stay as they are in both views.
- **Show as** (in the E-book view): Screen, Phone, E-reader or Printed page. The printed page has the size and font you set on the Book page, and breaks where the PDF does. Turn pages with the buttons or the arrow keys.
- **▤ Stat block** inserts a LitRPG box: Status window, Skill, Item, Quest or Notice. Write `Label: value` rows, an optional `[Title]` on the first line, and `---` for a divider. In the file it is a block that starts with ```` ```stat-status ```` (Margin shows it as a code block). Each export shows it the right way: a table on Royal Road, bold lines on Patreon and Wattpad, a box in the e-book and print PDF, and spoken sentences in the narration script.
- **Revise open chapter** (side panel, **Write next**) goes through the open chapter part by part and fixes the style problems. A small model on your PC tends to rewrite nearly every sentence, so look at each change. Your chapter does not change: a window shows every change, and each one goes in unless you leave it out. Click a change, or use the keys: **J** next, **K** the one before, **A** yes, **R** no. **Accept** puts the changes you kept into the chapter; **Throw away** drops the revision. Close the window at any time: the revision waits under **Revisions waiting for you** and on **Today**. If you write on while the AI works, your words stay, and only the other places are offered.
- **Rewrite selection** asks the AI to change a passage; you see before and after, with each changed sentence coloured. Click a change to keep your own words there (or J and K to go on and back, A to take it, R to leave it out), then use the rest.
- **Read aloud** (the speaker) reads the chapter with a voice of your PC, from the sentence with the cursor, and marks the sentence it is at. Go back or on by a sentence, pause, or choose another voice and speed. You can correct the text meanwhile. Nothing is sent anywhere. More voices: Windows Settings › Time & language › Speech › Manage voices. For a voice that sounds more natural, press **A more natural voice…** in the same bar: Kokoro is free, a download of 198 MB, and reads on your PC without the graphics card. It needs KoboldCpp (Settings › AI › KoboldCpp) and about half a minute to get ready the first time. If a voice says an invented name wrong, select the name, press **Say names right…**, write it the way it should sound (Xae’lith: Zay-lith), listen, and save. Only the voice uses this; it counts for the whole novel.
- **Who was that?** Rest the mouse on a name, or put the cursor in it and press F2. A card shows the portrait and what the Codex knows by this chapter, so nothing from later chapters. Esc closes it.
- **Bring in chapters**: drag Word (.docx), Markdown or text files from the Explorer onto the window. A whole manuscript is cut at its headings (Heading 1), or at lines such as "Chapter 3: The Ledger". The chapters go after your last one, and nothing you have is changed. Bold, italic and scene breaks come along; pictures, comments and footnotes don't. The words count as yours in the authorship record.
- **Find text** in the whole novel with **Ctrl+K**: type at least three letters, and every place in your chapters and notes is listed under the names, with the words around it. Enter or a click goes there and selects it. If nothing has your exact words, you see the paragraphs that have all of them.
- **Find by meaning**, when you don't remember the words: type what happens, such as “somebody breaks a promise”, and choose **Find passages about …** below the list. A small model on your PC then lists the nearest passages, best first; they need not fit. The first time, Inkwright asks before it downloads the model (once) and before the model reads your novel (once, a few minutes for a long one). It keeps only numbers about your text, outside your novel, and nothing leaves your PC. Later, new chapters are read by themselves in a quiet moment.
- **Ask for a person or a chapter** in the same box: “Kael” offers the sheet, a talk and the story graph; “Kael at chapter 300” (or “Kael ch 300”) opens the stats, a talk or the relationships as they are in that chapter. “Chapter 212” goes there. This only shows things; it changes nothing.
- **Typewriter** and **dimmed paragraphs**: Settings › Editor, or search for them with Ctrl+K. The line you write stays in the middle; in focus mode only your paragraph is at full strength.

## The side panel
- **Write next:** the AI writes the next chapter from your plan.
- **Style:** checks like "show, don't tell", repetition and typos, highlighted in the text.
- **Notes:** notes on a passage. **Story moment** puts what you wrote on the Roadmap as an event of this chapter, and Images can paint it. Write one sentence and name who is in it and where: “Mara rings the bell at Saltmere.” No AI reads it.
- **History:** every saved step; restore any of them. Click a step, then **Compare with the version before** or **Compare with the text now** to see the two versions side by side: removed words are struck out on the left, added words are marked on the right, and unchanged paragraphs fold away.
- **Changed outside Inkwright while you typed** (Margin, sync, the agent): if you and the other change touched different paragraphs, Inkwright merges both and tells you. If the same paragraph was changed on both sides, the editor shows the other version and History says **Merge waiting**: press **Merge…**, pick *Yours*, *Changed outside* or *Keep both* for each such paragraph, and save. Every version stays in History.
- **Muse:** brainstorm with the AI.
- **Agent:** let Claude make changes across many files. It works on a copy; you accept or reject each changed file before anything is saved. Click a single change in a file to leave it out and accept the others.

Drag the panel's edge to resize it. **Ctrl+Shift+B** hides the chapter list, **Ctrl+Alt+B** the side panel. In a narrow window the chapter list opens from ☰.

## Who writes, who plans
At the top of **Write next** you pick once who writes your chapters; **Write chapter** then does the rest. **Write 3 chapters** next to it writes several in a row; set the number beside it (2 to 20).

- **Claude writes the whole chapter**: Claude plans, writes, revises and checks the chapter and saves it (needs Claude signed in). **Auto-write** keeps going until you stop it.
- **Your local writer** (Ollama, or KoboldCpp if you turned it on in Settings › AI): the writer on your PC writes the prose, a few hundred words at a time, from scene cards. Pick **who plans the scenes**:
  - **Claude**: Claude plans the scene cards but never sees the prose.
  - **The same local model**: everything stays on your PC, no switching.
  - **Another local model** (any model you have in Ollama), or **KoboldCpp's model**: Inkwright swaps the planner and the writer on the graphics card, so only one model is loaded at a time (a few seconds each switch).
- With Claude writing, **Draft with the local writer** (below the buttons) lets the local writer try one chapter anyway.
- The scene cards follow the **next card of your chapter plan** (Roadmap), so the chapter does what you planned. Accepting the draft uses that card up. With a [Story outline](outline.md) and **Writers follow this outline** on, they follow the outline's chapter instead, with the chapters around it in view.
- **Deleted chapters?** If you delete chapter files, Inkwright still remembers what happened in them (chapter log, roadmap, ledger) until you tell it otherwise. **Write next** says so; **Forget the deleted chapters…** removes what came from them, and brings back the plan cards they used up. Entries you or the planning session made stay. This also works for a chapter from the middle: the later ones move up.
- **Staying true to your Story Bible.** The scene planner and the writer read the writing brief, plus every change you made to the Story Bible or Series Planning yourself since the last planning session; your changes win where the two disagree. The planner also sees the next few cards of your plan, so it doesn't make them happen early. A second, short check compares the scene cards with all of that before any prose is written. If a card contradicts something (an age, a rule of the magic, who knows what), it goes back to the planner once to be fixed. The check never complains about new ideas: inventing what the Story Bible leaves open is what the planner is told to do.
- The review lists what the check fixed, and what the plan invented beyond the Story Bible (new characters, places, rules). Add the ones you keep to the Story Bible, so later chapters remember them.
- The result is a **draft**, not a chapter. It opens for review as soon as it is ready: **Accept** or **Reject** each part (or Accept all / Reject all), then **Put into a new chapter**. Close the review at any time; the draft waits. **Discard** throws it away.
- **Another version** writes one part again. The version you have stays: switch with **‹** and **›**, and only the one you see is put into the chapter. The parts after it stay as they are, so read the join. A new version has to be accepted again. Drafts made before Inkwright 1.18 can't do this. Click **2 of 3** to see all versions in a list, each from the place where it goes its own way. **Keep only the accepted one** tidies up: the others are set aside, and **Bring back** returns them.
- **Other words:** double-click a word in a draft to see up to six words the local writer considered there, with how likely each was. Choose one, and the part is written anew from that word on, as a new version; the text before it stays, and so does the version you had. By keyboard: **W** picks a word, the arrow keys move, **Enter** asks, **1** to **6** choose, **Esc** closes. The first time takes longer, while the model loads.
- **Keys in the review:** J next part, K the one before, A accept, R reject, N another version, ← and → switch versions.
- The job shows each step and how long each model switch took.
- Scenes marked explicit are only written by the local model and are checked for any hint of a minor before and after writing. See [Privacy](privacy.md).
- **Fade to black:** in Settings › AI, set **Sexual scenes** to *Fade to black*. The planner and the writer then close such a scene before it becomes explicit. If the writer goes on anyway, Inkwright cuts that part at the paragraph where it does; it looks for clearly sexual words, so read the draft yourself too. The chapter is still marked with the 🔒, and all checks still run; click the 🔒 to unmark it.

## Write several chapters (overnight)
**Write several chapters (overnight)** in the side panel lets the local writer draft several chapters one after another, for example while you sleep. It starts right away.

- Say how many chapters, add a note that counts for every chapter of the run if you like ("keep it tense"), and click **Start overnight run**. For a note about one chapter, use **Write chapter** instead.
- Each chapter takes the next card of your chapter plan and is planned with the chapters drafted earlier in the run, so the story goes on from one to the next. A draft you already put into the book counts as a normal chapter.
- Every finished part is saved. If the PC crashes or restarts, start Inkwright again: it opens the novel and carries on where it stopped. At most one part is written again.
- **GPU temperature limit** (default 83 °C): when the graphics card is that hot, the run pauses and checks every 30 seconds. It goes on when the card is 5 °C cooler. This needs an NVIDIA card.
- **If Claude’s usage limit is reached** (when Claude plans the scenes): the run waits until the limit resets and then goes on by itself. This does not count as a failure, and it also works after a restart. The task panel shows when the next try is, with **Continue with the local director** (your local model plans the rest of this run) and **Stop**. Choose **Let my local model plan the rest** before you start if you never want to wait. When Claude writes whole chapters itself, it waits too; keep Inkwright open then.
- If a step fails 3 times in a row (for example Ollama stopped), the run stops and says why. Chapters finished before that are kept.
- **Stop the overnight run** keeps the finished chapters; a stopped run is not continued after a restart.
- Nothing goes into your book by itself: in the morning every chapter is a draft waiting for **Review**.

## Continuity
**Write next** has a **Continuity** box. After each chapter Inkwright checks the facts it tracks, without any AI:
numbers that don't add up (gold, levels, stats), values outside your rules, a dead or absent character who acts,
a name that is almost right ("Firebolt" instead of "Fire Bolt"), days out of order, and a skill a character uses before the chapter in which they get it (or after they lost it), as set in their
[Cast](cast.md) sheet.

- Changes to the ledger (someone gains a level, loses gold, dies) wait in the box until you **Approve** or **Reject**
  them. Each shows the sentence from the chapter that proves it.
- **Sections for your genre** (see [Plan](plan.md)): after a chapter the AI also looks at what your sections follow, such as a death flag, a realm, or who knows the secret. What it thinks has changed waits here with its sentence, like every other change. It also looks for typical mistakes, such as a pill that costs much more than before; **Fine as it is** puts such a note away for good. After **Draft with the local writer** your local model does this, and a chapter marked explicit is only ever read on this PC. **Check it against your genre sections** does it again for the open chapter. Claude, or a local model that can think first (such as qwen3), does this well; small models miss things or get some wrong, so look before you approve.
- **Your genre sections** in the box shows how all of it stands now, or after an earlier chapter. **Change** sets a line yourself: the new value and the chapter it starts in.
- **Stat blocks** are read row by row. `Gold: 120 + 30 = 160`, `Strength: 12 → 15 (+2)` and `Agility: 15 (12 + 2)` are flagged
  because the sum is wrong. The numbers are compared with the ledger of the character in the block's `Name:` row, or of your main
  character when there is none. A row written in another way is left alone.
- **Check the open chapter** runs the checks on the chapter you are reading. Tick "flashback" for a chapter set in
  the past, so the day order is not checked.
- **Stat history… › Chapter by chapter** shows one chapter for everyone: each number before and after it, and the skills that start or end there. Move the slider to go through the book. With **What if…** you try a change ("in chapter 3, Mara's Level changes by 5") and see what it does to every later chapter. It is never saved; closing the window forgets it.
- **Stat history…** (in the progression ledger) shows a character's numbers after every chapter. Bold means: changed in that chapter. **Copy window**
  gives you the status window of that chapter for the text, and **Save as a table (CSV)** makes a file for Excel or Google Sheets in `Upload/Stats`.
- **Characters and things** lists everyone the ledger knows, with their status and numbers. **Main** marks your
  main character.
- Every new chapter also gets a short **summary** (3–6 sentences) written by your local helper model on this PC. For
  a chapter marked explicit, this summary is the only thing about it Claude ever sees; it never contains sexual
  detail. If the local model is not running, the old summary stays.

## Codex
The **Codex** tab holds what the writer must know about each character, place, item and piece of lore.

- **Aliases** are other names for the same entry ("Teo" for "Teodor Hale"). Separate them with commas.
- **Activation:** *mention* sends the entry to the writer only when its name or an alias comes up in the scene;
  *always* sends it every time; *manual* never sends it by itself.
- **Priority** decides what goes in first when space is short; **token budget** caps how long the entry may be.
- **Progressions** change an entry from a chapter on, one per line: `12: She has lost her left hand.`
- New characters and places from your plan and roadmap are added by themselves. Your own edits always win.

## Context Inspector
The **Context** tab shows what the local writer saw for each part of the draft: everything in the prompt (rules, scene
card, codex, summary, your sample passages, recent prose) with its size in tokens, and why each codex entry was
picked or left out. No prose is kept there. **Show what would be included** previews the codex for the open
chapter. Use it when the writer forgets something: you'll see whether it was ever told.

In the review of a draft, the thin bar over each part shows the same for that part alone. Click a colour to see that block.

## Ultrawide
On a 21:9 monitor the Write view becomes four columns: chapters, the page, the scene's context and the AI tools. Switch it with **Layout** in the status bar.

### Two pages side by side
In this layout, **Two pages** in the status bar puts a second page next to the one you have open: the outline beside the text, the roadmap beside the map, a character beside a chapter. Pick the page at its top.

- What you click stays in view, and what it opens appears on the other side: click a chapter in the outline, and the text beside it opens that chapter.
- A change on one side shows on the other.
- **Change sides** swaps the two. The menu on the left always opens the left page. **×** or **One page** goes back to one.
- Ctrl+Z and F1 belong to the side you used last. F6 also jumps to the second page.

In a narrower window you see one page again. Inkwright remembers the second one.

## Explicit chapters
The lock button on a chapter marks it as explicit: its text is never sent to Claude. See [Privacy](privacy.md).

See also: [Keyboard shortcuts](keyboard.md).
