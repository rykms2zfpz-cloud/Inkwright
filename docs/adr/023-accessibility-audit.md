# ADR 023: Automatic accessibility audit (axe-core)

- Date: 2026-12-06
- Status: accepted

## Context
M11 "done when" (HANDOFF Part 7.2, Part 11.5): no serious or critical accessibility problem in any main view, in
light and dark mode. Doing that by eye misses things; it has to be checked on every change.

## Decision
- `test/e2e/a11y.e2e.mjs` opens every main view (Plan, Write, Roadmap, Style & voice, Notes desk, Images, Publish and
  its tabs, Book, Settings, Help, Library) in **light, sepia and dark** mode and runs axe-core with the WCAG 2.0, 2.1
  and 2.2 A/AA rules. Any serious or critical finding fails the test (and CI).
- axe-core is injected with `page.evaluate`. The `@axe-core/playwright` wrapper opens extra pages, which Electron's
  Playwright connection does not allow (`Target.createTarget`), so it is not used. New devDependency: `axe-core`.
- The Mica class is removed before the check: axe can't see the Windows backdrop behind the transparent title bar and
  assumes white. Without Mica the app shows its plain theme colours, which is what Mica looks like on screen (checked
  with a real screen capture).
- `A11Y_DUMP=<file>` writes every failing colour pair, so theme colours are fixed rather than single elements.

## What the first run found, and the fixes
- Contrast: muted text, accent links and the ok/warn/bad colours were below 4.5 : 1. The theme colours were darkened
  (light and sepia) or lightened (dark); primary buttons in dark mode use dark text.
- The panel resizer (`role="separator"`, focusable) had no value: it now always says its width, min and max.
- The TipTap page had no name: it is a multi-line textbox called "Chapter text".
- Buttons inside buttons (chapter rows, library tiles): the row/tile and its small buttons are now siblings in a
  wrapper (`.file-row`, `.tile-wrap`); the keyboard order is unchanged.

## Consequences
- New views must pass the audit in all three themes.
- Moderate and minor findings are not enforced yet; a manual check with NVDA/Narrator is still to do.
