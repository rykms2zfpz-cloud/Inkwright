# Write

The editor, with your chapters on the left and tools on the right.

## The page
- It saves by itself. The title bar shows "Saved".
- **Write / Markdown / E-book** switch how you see the chapter.
- **Rewrite selection** asks the AI to change a passage; you see before and after and choose.

## The side panel
- **Write next:** the AI writes the next chapter from your plan.
- **Style:** checks like "show, don't tell", repetition and typos, highlighted in the text.
- **Notes:** notes on a passage.
- **History:** every saved step; restore any of them.
- **Muse:** brainstorm with the AI.
- **Agent:** let Claude make changes across many files. It works on a copy; you accept or reject each changed file before anything is saved.

Drag the panel's edge to resize it. **Ctrl+Shift+B** hides the chapter list, **Ctrl+Alt+B** the side panel. In a narrow window the chapter list opens from ☰.

## Draft with the local writer
In **Write next**, **Draft with the local writer** lets Claude plan the scene cards while the model on your PC (Ollama) writes the prose, a few hundred words at a time. Claude never sees that prose.

- Pick the writer model first in Settings › AI (see [Setting up the AI](ai-setup.md)).
- The job shows each step, and how long switching between the writer and helper model took.
- The result is a **draft**, not a chapter. Click **Review** to read it part by part: **Accept** or **Reject** each one (or Accept all / Reject all). **Put into a new chapter** adds only the accepted parts, as a new chapter with a History step.
- Close the review at any time; the draft waits. **Discard** throws it away.
- Scenes marked explicit are only written by the local model and are checked for any hint of a minor before and after writing. See [Privacy](privacy.md).

## Draft overnight
**Draft overnight** in the side panel drafts several chapters one after another while you sleep.

- Say how many chapters, add a note for the whole night if you like ("keep it tense"), and click **Start overnight run**.
- Each chapter is planned with the chapters drafted earlier that night, so the story goes on from one to the next.
- Every finished beat is saved. If the PC crashes or restarts, start Inkwright again: it opens the novel and carries on where it stopped. At most one beat is written again.
- **GPU temperature limit** (default 83 °C): when the graphics card is that hot, the run pauses and checks every 30 seconds. It goes on when the card is 5 °C cooler. This needs an NVIDIA card.
- If a step fails 3 times in a row (for example Ollama stopped), the run stops and says why. Chapters finished before that are kept.
- **Stop the overnight run** keeps the finished chapters; a stopped run is not continued after a restart.
- Nothing goes into your book by itself: in the morning every chapter is a draft waiting for **Review**.

## Continuity
**Write next** has a **Continuity** box. After each chapter Inkwright checks the facts it tracks, without any AI:
numbers that don't add up (gold, levels, stats), values outside your rules, a dead or absent character who acts,
a name that is almost right ("Firebolt" instead of "Fire Bolt"), and days out of order.

- Changes to the ledger (someone gains a level, loses gold, dies) wait in the box until you **Approve** or **Reject**
  them. Each shows the sentence from the chapter that proves it.
- **Check the open chapter** runs the checks on the chapter you are reading. Tick "flashback" for a chapter set in
  the past, so the day order is not checked.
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
The **Context** tab shows what the local writer saw for each beat it wrote: every part of the prompt (rules, scene
card, codex, summary, your sample passages, recent prose) with its size in tokens, and why each codex entry was
picked or left out. No prose is kept there. **Show what would be included** previews the codex for the open
chapter. Use it when the writer forgets something: you'll see whether it was ever told.

## Ultrawide
On a 21:9 monitor the Write view becomes four columns: chapters, the page, the scene's context and the AI tools. Switch it with **Layout** in the status bar.

## Explicit chapters
The 🔒 button on a chapter marks it as explicit: its text is never sent to Claude. See [Privacy](privacy.md).

See also: [Keyboard shortcuts](keyboard.md).
