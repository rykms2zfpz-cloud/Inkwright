# ADR 179: Typed words stay in the chapter they were typed in

- Date: 2027-01-01
- Status: accepted

## Context
Two installer builds stopped because one app test failed on GitHub's slow PC, each time at the same line: words typed into a chapter were gone. Twice a likely cause was found and fixed (ADR 176), and the test failed again. So the steps were repeated on the author's PC with a slowed processor and slow file reads, and every key was recorded. This showed two faults:

1. **A click on the chapter that is open already** read it again and replaced the editor with a new one, although nothing had changed. The cursor was gone, and the next words went nowhere.
2. **Keys pressed in the instant between two chapters.** The page had decided on the next chapter, but the old editor was still on the screen for a moment. Its last words came back under the name of the old chapter and were put on the page of the new one. The next save then wrote the old chapter's text into the new chapter's file.

A test that types at every moment while the chapters change lost or misplaced hundreds of words in 40 seconds. **Version 1.24.0 does the same**, and loses more. In normal use it takes a key in just the wrong instant, so it is rare. But it can damage a chapter. The text before it is in History.

## Decision
1. **Every text that is put on the screen gets a name of its own** (`show` in `Write.jsx`), and typed words carry the name of the text they were typed in. Words for the text on the screen go there. Words for one that is just going away are saved into their own file at once, checked against the file as that text knew it, and never put on the page.
2. **The open chapter is shown again only if its file changed**, or if a save had failed. A click on it leaves the editor and the cursor alone.
3. **Nothing waiting is thrown away when a chapter opens**, unless its save failed; then the recovery copy has it, as before. Of several quick clicks the last one counts.

## Checked
With the processor at full speed, a third, a fifth and an eighth, and quick and slow file reads: about 9 400 words typed during chapter changes, none lost, none in another chapter. A shorter form of this runs with the app tests.
