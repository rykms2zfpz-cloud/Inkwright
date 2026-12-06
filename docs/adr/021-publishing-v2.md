# ADR 021: Publishing v2: tiers, buffer health, Stub Planner, rules file

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 3 item 14 and Part 4 item 12 (M10). Web-serial authors post on Royal Road, sell early access on
Patreon and later move books to Kindle. Royal Road has no API and bots risk the account, so Inkwright plans and
explains; it never posts. Platform rules change and two sites refuse automated reading.

## Decision
- **One pure module** `electron/core/release.cjs` on top of the existing schedule (`publish.plan`); settings live in
  the novel's `schedule.json` (`tiers`, `stub`).
- **Tiers:** a tier `ahead` chapters ahead gets, on each public release date, the chapter `ahead` places later; the
  first `ahead` unposted chapters should already be on Patreon. **Buffer health:** spare = unposted chapters minus
  the highest tier's offset; healthy at 2 weeks or more of spare releases, low below that, broken when a tier
  promise can't be kept or nothing is left.
- **Stub Planner:** keeps the first chapters while they stay within a sample share of the words (default 10 %),
  lists the rest to take down, writes a stub notice, lists 90-day terms with a reminder 7 days before each
  renewal. KDP's help (read 2026-12-06: overview and enrollment pages) requires exclusivity to Kindle and automatic
  renewal, and names **no** allowance for free chapters elsewhere; the planner says so and tells the author to check
  the KDP Select terms. The program is called "KDP Select" and "Kindle+" on those pages.
- **Rules file** `resources/platform-rules.json` with a `checked` date and a verify link per platform (HANDOFF
  risk table). The compliance card counts explicit chapters (the existing lock flag) and their word share, and adds
  notes: Royal Road (not the core of the story; mobile app hiding), Scribble Hub (real age 18+, mostly-AI warning
  above 50 %), KDP (no pornography), AO3 (rating, AI tag), self-hosting in Germany (JMStV, information only).
- **Stats import:** any CSV with a date column and a number column (Views preferred), comma, semicolon or tab,
  ISO or day.month.year dates; release days come from "Mark posted". The file is read on this PC only.
- **Golden files:** the paste-ready output per platform is compared with `test/fixtures/publish/*.html`
  (`UPDATE_GOLDEN=1` to rewrite; read the result before committing). Reading them found that fenced blocks
  (```` ``` ````) leaked their marks; `md.toHTML` now treats a fenced block as a System window.

## Consequences
- The Royal Road and Scribble Hub lines follow the HANDOFF notes until the author checks the sites (author's to-do).
- Rules go stale; the date is shown next to them, and changing them is a data-file edit.
