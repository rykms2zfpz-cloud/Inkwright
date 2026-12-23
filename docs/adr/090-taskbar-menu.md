# ADR 090: Recent novels in the taskbar menu

- Date: 2026-12-23
- Status: accepted (Phase 7, Windows, of `docs/PLAN-OPEN-NOTES.md`)

## Decision
1. Up to eight recent novels stand in the menu of the taskbar button. Each starts Inkwright with `--novel=<folder>`; a running Inkwright takes it over.
2. **Only novels in the recent list open this way.** A shortcut or a web page can't make Inkwright open some other folder.
3. Unsaved text is saved before the switch. While a job works on the open novel, Inkwright says so and doesn't switch.
4. What the author removes in the menu stays away until they open that novel again. A setting turns the menu off, because titles can be seen there.
5. Only the installed app fills the menu, never a test or dev copy.
