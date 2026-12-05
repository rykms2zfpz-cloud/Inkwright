# Next session: finish M3 (written 2026-12-05)

## Where things stand
| Branch | What | State |
|---|---|---|
| `main` | M0 + M1 (storage v2) + M2 (PR #3) + M3 part 1 (PR #4) | merged |
| `m3-shell-2` | rest of M3 (from `main`) | in progress |
| `m2-providers`, `m3-shell` | old branches, already merged | can be deleted |
| Margin `history-v2` | Margin side of history v2 | PR rykms2zfpz-cloud/margin#1; its own session, see `docs/MARGIN-FOLLOWUPS.md` |

`npm run check` is green on `main`: 82 tests, 0 lint errors. There are 20 old react-hooks warnings.

## Done in M3 so far
- **Dark mode is easy to reach:**
  - Theme "System" follows Windows and is the default.
  - A ☾/☀ button in the sidebar switches light and dark.
  - Settings › Look has Theme, UI size and Layout.
  - The title bar and menus follow the theme (`nativeTheme`). Code: `src/theme.js`.
- **Layout from 980 px to 3440 px:**
  - Below 1280 px the sidebar becomes an icon rail.
  - Below ~1040 px of content, the chapter list becomes a ☰ slide-out.
  - Ctrl+Shift+B hides the chapter list; Ctrl+Alt+B hides the side panel. Both are remembered.
  - Checked on the 1080×1920 portrait monitor (full and half height), at 980×640, 1920×1040 and 3440×1392, in light and dark.
- **Ultrawide mode** (`src/layout.js`):
  - Automatic: on at ≥ 2560 px and ≥ 2.1:1; always off below 2200 px. The status bar can force it on or off.
  - The Write view becomes the Writer's desk: chapters 13% · manuscript 40% (22 px, ≤ 75ch) · context tabs (Write next/Style/Notes) 23% · AI tools (History/Muse/Agent) 24%.
  - Other views get bigger text and more columns.
- **Status bar:** words today / goal, totals, running job, layout switch.
- **Text size:**
  - UI size (zoom 90–150%).
  - No text below 14 px.
  - Editor default 20 px.
- **Command palette (Ctrl+K):** views, chapters, notes and actions (theme, layout, UI size, close novel). Code: `src/palette.js`, `src/components/Palette.jsx`.

## Done on `m3-shell-2` (2026-12-05, not pushed yet)
- HANDOFF Parts 16 and 17 written.
- Items 2–7 of the list below: title bar (novel name, save state, search, native buttons, Mica, window position per
  monitor, checked at 100/125/150%), resizable side panel per view, job dock (taskbar progress, notification),
  focus mode (F11 / Ctrl+.), keyboard-only use (Tab everywhere, F6 areas, focus ring, reduced motion), first-run wizard.
- Playwright E2E for Electron: `npm run e2e` (14 tests, temp profile and temp novel). Not in CI yet.
- **Next:** item 8 (tutorial engine + sample novel + replay provider; the wizard's "Take the tour" button waits for it
  via the `onTour` prop), then 9–12. Then add `npm run e2e` to CI (Windows job needs the Electron binary, so no
  `--ignore-scripts` for that job) and update HANDOFF 0.5.

## Still to do for M3 (HANDOFF Part 7.2 row M3, Part 8)
1. **Write HANDOFF Parts 16 and 17 first.** Their text is missing (see the note under Part 14). For now the spec is Part 0.3 (Tutorial, Ultrawide and Text size rows), acceptance scenario 18 and the answer to #12. Record what was already built (above).
2. **Title bar:**
   - Use `titleBarStyle: 'hidden'` + `titleBarOverlay` (native buttons, Snap Layouts) and `backgroundMaterial: 'mica'`.
   - Show the novel name and save state in the title bar.
   - Save window bounds per display and check at start that they are on screen (Part 9: high-DPI row).
   - Test at 100/125/150% scaling.
3. **Inspector:** resizable; remember its width per view.
4. **Job dock:** one bottom sheet for jobs, with `win.setProgressBar` and a native notification when done. It replaces or extends `JobPanel`.
5. **Focus mode:** F11 / Ctrl+. hides everything except the page.
6. **Keyboard-only navigation:** the rail, tabs and panels reachable by Tab, visible focus rings, and `prefers-reduced-motion`. One of M3's "done" checks.
7. **First-run wizard:** AI setup (Claude / Ollama / both) → detect hardware → recommend models → create or open a novel. `AISetup.jsx` and the `onboarded` setting already exist; build on them.
8. **Tutorial engine:**
   - Use a bundled sample novel with recorded AI answers (works offline, no Claude usage).
   - Tour chapter 1 must run end to end in E2E.
9. **Help system:** help pages and "What's new" (Part 16.4). From M4 on, every milestone ships tour steps and help pages.
10. **Tests:**
    - Playwright E2E for Electron.
    - Ultrawide snapshot tests (acceptance scenario 18: four columns at 3440, ≤ 75 characters a line, fallback below ~2200 px without losing text, selection or job state, ≤ 8% empty area, no text < 14 px).
11. **Performance (Part 8.3):**
    - Lazy-load views with `React.lazy`. The bundle is 1.16 MB today; xyflow and the EPUB/PDF builders should be out of the first chunk.
12. **Smaller things noticed:**
    - The handoff says Ctrl+B for the chapter list, but Ctrl+B is Bold, so it is Ctrl+Shift+B. Write this down in Part 16/17.
    - After a code change the app reloads to the Library; reopening the last novel would be nicer.
    - Settings › AI could show Ollama discovery/residency (`llm.status().ollama.details`/`loaded`), left over from M2.

## How to work (same rules)
- Follow `AGENTS.md`:
  - a failing test before each fix;
  - small commits;
  - `npm run check` green before every push;
  - no new dependency without a reason;
  - check the official docs for external APIs.
- **Ask before anything that changes the author's novel folders, or publishes anything (push, PR).** Use the test novel `C:\Users\timlu\Documents\Novels\Untitled novel` only. Never touch "TBD".
- Running the dev app: `npm run dev`. Stopping the background task does not stop Vite. Before restarting, end the leftover dev processes with this PowerShell line:
  `Get-CimInstance Win32_Process | ? { ($_.Name -in 'node.exe','electron.exe') -and $_.CommandLine -like '*Test Programs*Inkwright*' } | % { Stop-Process -Id $_.ProcessId -Force }`
- Monitors:
  - main 3440×1440 (ultrawide) at x 0;
  - portrait 1080×1920 at x −1080, y −480.

  A small `SetWindowPos` script sizes the window (see the transcript; recreate it in the scratchpad).
- Explain in simple English.
