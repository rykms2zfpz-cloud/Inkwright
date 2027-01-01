# ADR 180: The styles stand in layers, and movement has two speeds

- Date: 2027-01-01
- Status: accepted (step U7)

## Context
`src/styles.css` had 1,298 lines in the order they were written. Which rule won depended on how exact it was and on its place, so a small change on one page could change another. Movement had nine lengths between 0.1 and 0.3 seconds, and six places that turned it off.

## Decision
1. **Four layers**, a later one always wins: `vendor` (styles of packages), `base` (colours, plain elements), `parts` (the app, page by page), `modes` (window size, ultrawide, two pages, focus mode, less movement). One file each in `src/styles/`; `src/styles.css` only names them.
2. **The states of buttons and fields** (hover, focus, disabled) stand at the beginning of `parts`. In `base` every part with a border of its own would hide them.
3. **The styles TipTap adds while the app runs stay outside the layers**, so they win over ours. They set nothing that we set otherwise, apart from line breaks in code, where they won before too.
4. **Two speeds:** `--fast` (0.12 s) for an answer to the mouse, `--move` (0.2 s) for something that comes, goes or changes its place. Endless movement (waiting) keeps its own rhythm. One rule in `modes` turns movement off when Windows asks for it.

`test/styles.test.mjs` keeps all of this.

## Checked
The layers change which rule wins, so this was compared and not only looked at:
- 1,531 states of the pages, collected from all app tests: for each pair of rules that meet on an element, the same one wins as before. Ten pairs did not at first; they were put right or can't be seen.
- 256 of those pages drawn with the old and the new styles at three window sizes, each with its own theme (300,225 elements): every computed value is the same, except in a label that only screen readers read.
- 211 rules were on no page of the tests. They were compared by name: none can meet a rule that would now win over them.

These comparisons were made before the speeds changed.
