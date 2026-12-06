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
- **Agent:** let Claude work in the novel folder (you review the changes).

Drag the panel's edge to resize it. **Ctrl+Shift+B** hides the chapter list, **Ctrl+Alt+B** the side panel. In a narrow window the chapter list opens from ☰.

## Draft with the local writer
In **Write next**, **Draft with the local writer** lets Claude plan the scene cards while the model on your PC (Ollama) writes the prose, a few hundred words at a time. Claude never sees that prose.

- Pick the writer model first in Settings › AI (see [Setting up the AI](ai-setup.md)).
- The job shows each step, and how long switching between the writer and helper model took.
- The result is a **draft**, not a chapter. Click **Review** to read it part by part: **Accept** or **Reject** each one (or Accept all / Reject all). **Put into a new chapter** adds only the accepted parts, as a new chapter with a History step.
- Close the review at any time; the draft waits. **Discard** throws it away.
- Scenes marked explicit are only written by the local model and are checked for any hint of a minor before and after writing. See [Privacy](privacy.md).

## Ultrawide
On a 21:9 monitor the Write view becomes four columns: chapters, the page, the scene's context and the AI tools. Switch it with **Layout** in the status bar.

## Explicit chapters
The 🔒 button on a chapter marks it as explicit: its text is never sent to Claude. See [Privacy](privacy.md).

See also: [Keyboard shortcuts](keyboard.md).
