# ADR 067: The window has its own address, strict page rules and Electron Fuses

- Date: 2026-12-22
- Status: accepted (step 1.5b of `docs/PLAN-OPEN-NOTES.md`)

## Context
The window loaded from `file:`. A `file:` page may load any file on the PC, and Electron gives it more rights than a
browser would. The packaged program could also be started as plain Node or with a debugger, and would load changed code.

## Decision
1. **`app://inkwright/`** serves the built page and **`app://media/Art/…`** the pictures and clips of the open novel
   (`electron/core/appPage.cjs`). Nothing else has an address. Clips can be played from the middle (byte ranges).
   The feedback browser has its own session, which does not know `app://`.
2. **Page rules (CSP)** are sent with every answer: scripts only from the app, no `file:`, no web requests by the page.
   The rules in `index.html` are looser because `npm run dev` needs its server; the stricter of the two always wins.
3. **Fuses** (`build.electronFuses` in `package.json`): no run-as-Node, no `NODE_OPTIONS`, no debugger flags, code only
   from an unchanged `app.asar` (its hash is checked), and no extra rights for `file:` pages.
4. **Covers carry their fonts and artwork inside the page.** Without rights for `file:`, the packaged app fell back to a
   plain font without any error. If a font fails anyway, the cover stops with a message and nothing is saved.

## Consequences
- Playwright drives Electron through the debugger flags, so it cannot start the shipped program. To test a packaged build,
  copy it and switch `EnableNodeCliInspectArguments` on in the copy with `@electron/fuses`.
- Panel widths, folded side panels, recent commands and the chosen platform are remembered per address, so they start
  fresh once after the update. Nothing of a novel is stored there.
- Cookie encryption is left off: switching it on cannot be undone and would touch the feedback browser's sign-ins.
- The hidden windows for covers and print PDFs still load a temporary file. They have no bridge to the main process.
