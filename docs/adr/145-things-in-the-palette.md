# ADR 145: Ctrl+K with actions on a thing

- Date: 2026-12-24
- Status: accepted (from the author's second comparison with other software, point S15); extends ADR 133

## Context
Ctrl+K found pages, chapters and text. "How strong is Kael in chapter 300?" still meant: Cast, find the sheet, the Stats tab, type 300.

## Decision
1. **A name brings what can be done with it.** For a character with a sheet: the sheet, a talk (ADR 144), the story graph. For other names: the story graph.
2. **"at chapter 300" goes along** ("ch 300", "in chapter 300" and "@300" too): the stats, the talk and the relationships open as of that chapter, and
   the line shows what the codex says by then, nothing later. "Chapter 212" or just 212 goes to the chapter. Past the last chapter it takes the last one, and says so.
3. **They stand first only when they were meant:** the name or a whole word of it is typed, or a chapter is named. Otherwise pages and actions stay on top.
4. **Only looking.** No action here changes the novel. Unsaved changes to an open sheet stay; going to another sheet asks first, as in Cast.
5. **The page is asked, not remote-controlled** (`askPage.js`): the request waits for the page to open, for ten seconds at most.

## Consequences
- Stats and Talk now share the chapter that is picked on the sheet.
- With no relationships in that chapter, the graph shows everything around the name instead, and says so.
- Commands that write ("new scene after this one") are left out: they need a place to choose and a way back, which their own pages have.
