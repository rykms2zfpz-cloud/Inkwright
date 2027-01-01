# Inkwright on your Mac

This is Inkwright for the Mac. It plans, writes and publishes with your own Claude plan, and it installs no AI models on your Mac.

## Take a novel to your PC
Both apps use the same novel folder, so there is nothing to convert.

1. Close the novel here, so that everything is saved.
2. Bring the **whole folder** to the PC, for example through iCloud Drive or a USB stick. The hidden `.margin` folder inside it belongs to the novel: your plan, cast, universe and history are in there. Settings › Files shows you where the folder is.
3. In Inkwright on Windows, choose **Library › Open folder…** and pick it.

The way back works the same. Open a novel on one computer at a time, and let iCloud finish before you change over.

## Your story bibles
**Story bibles** in the menu is a shelf for story bibles of books you own, to look things up and find ideas. It needs no AI, and nothing on it leaves your Mac. The bibles are your own files, so they are not part of this app: bring them over once.

1. Copy the folder with your story bibles to the Mac, for example through iCloud Drive or a USB stick. Only the files called `story-bible.json` are needed, each in the folder of its book.
2. Open **Story bibles** and choose **Add a folder of story bibles…**.
3. Pick that folder. Everything in it is copied onto the shelf. Add it again later and new bibles come in, and changed ones are updated.

## What is only in Inkwright on Windows
- Local models (Ollama, KoboldCpp): drafts by a local writer, overnight runs, talking to a character, rehearsing a scene, search by meaning, story summaries, and the Voice Lab. A draft that is waiting in the novel can be read and accepted here.
- Images, clips and painted covers, which need ComfyUI, and 3D titles, which need Blender. Pictures the novel already has can go into the book and on the cover.
- Passages from your own books as examples for the local writer, and Inkwright Studio.
- **Explicit chapters:** Claude never gets them, and the check they need before an export runs on a model on the PC. You can write them here; export a book with such chapters on the PC.

## Claude
Install the [Claude desktop app](https://claude.ai/download) or Claude Code and sign in once. Inkwright finds it by itself. Settings › AI shows if it is ready. The editor, the plan you type yourself, the book files and publishing work without it.

## Keys
- Search is **⌘K**, back and forward are **⌘[** and **⌘]**, undo is **⌘Z** and redo **⇧⌘Z**.
- F1, F6 and F11 may need the **fn** key. For focus mode, **⌘.** always works.
- All of them are under [Keyboard shortcuts](keyboard.md).

## Updates
This app does not update itself. A new version replaces the old one in Applications; your novels and settings stay.

## If you used Margin
Inkwright opens Margin's novels. Try it with a copy of a novel first. Margin's voice profiles stay in the novel for Margin; Inkwright makes its own under Style & voice. Margin's find-and-replace rules, learned cuts and saved reader comments are not used here, and they are not deleted.
