# Margin follow-ups (for a separate Margin session)

Written 2026-12-05 at the end of Inkwright M1. Margin is the author's Mac app (SwiftUI, SwiftPM, macOS 14,
repo `rykms2zfpz-cloud/margin`, local copy `E:\Test Programs\Mac Apps\margin`). It works on the **same novel
folders** as Inkwright, often at the same time (HANDOFF Part 14 #2 and #3), so the `.margin` folder is a shared
format. Anything Margin writes there must stay readable by Inkwright and the other way round.

Rules that carry over from Inkwright: never lose any writing; a failing test before every fix; small commits;
ask the author before pushing (the Margin repo is **public**) and before touching their real novel folders.
Swift can't be built on the Windows PC: the GitHub Actions workflow (`.github/workflows/ci.yml`, macOS 15,
Swift 6.1) is the compiler. The author tests on their Mac.

## Where things stand
- Branch `history-v2`, PR https://github.com/rykms2zfpz-cloud/margin/pull/1, **merged on 12 Dec 2026**. Margin's `main` is still
  0.7.0. Order of work now: "Separate session: Margin" in `docs/PLAN-OPEN-NOTES.md` (item 2 below comes first).
  - History v2 (`Sources/Margin/HistoryV2.swift`), the same format as Inkwright's ADR 003
    (`docs/adr/003-history-v2-logs.md` in Inkwright): gzipped texts by SHA-256 + one append-only log per app/Mac.
  - v1 import on open, move events on rename, "delete" step + move to a `Trash/<stamp>/<path>` label on delete,
    `.margin/locks/<device>.json` with a 30 s heartbeat, a toast when Inkwright has the novel open.
  - Build fixes for Swift 6.1 in `RoadmapStore.swift`, `ClaudeWriter.swift`, `Planning.swift`.
  - CI: build passes; all 13 `HistoryV2Tests` pass; **1 older test fails** (item 1 below).
- Not yet run on a real Mac.

## To do, in order

### 1. Fix the failing planning test (blocks a green PR)
`NovelSetupFlowTests.testNewNovelPlansThenFinishesCoherently` (`Tests/MarginTests/NovelSetupTests.swift:128`)
gets `["“Logline” is mentioned in core.logline but isn't in the cast, places or glossary."]` instead of `[]`.
The test fills every field with "Decided <field title>." and the unknown-name check in
`Sources/Margin/NovelChecks.swift` (~line 148, `PlanCheck.run`) takes "Logline" for a character name. The 5 later
failures in that test follow from it. It was already failing on Margin 0.7.0 (the check reads only the planning
answers). Decide whether the checker or only the test data is wrong; keep the checker catching misspelled canon names.

### 2. Accept dates with fractional seconds in every `.margin` JSON file (data-loss risk)
`ProjectStore.load` (and `ClaudeWriter.swift:198`, `RoadmapStore.swift:25`, `Sync.swift:174`) decode with
`dateDecodingStrategy = .iso8601`, which **rejects** `2026-12-05T20:01:37.123Z`. JavaScript writes dates like that.
When it fails, `load` returns nil, Margin keeps an "unreadable" copy and starts from an empty list, and the next
save can overwrite the author's notes.
- Inkwright now writes whole seconds in shared `.margin` files (commit "Shared .margin JSON: write dates without
  milliseconds", branch `m2-providers`). Files written by older Inkwright builds still contain milliseconds.
- Fix in Margin: one shared `JSONDecoder` factory with a `.custom` strategy that tries
  `ISO8601DateFormatter` with `[.withInternetDateTime, .withFractionalSeconds]`, then without. Use it everywhere.
  `HistoryV2Format.date(_:)` already does this and can be reused.
- Test: decode an `annotations.json` written by Inkwright (`created` with milliseconds).

### 3. History panel: labels for every step kind
`Views.swift` ~line 608 `icon(_:)` / `color(_:)` only know baseline, edit, rule, restore, external. Steps from
Inkwright (and Margin's own new ones) also use: `claude` (AI), `rename`, `delete`, `conflict`, `planning`, `builders` (Exported, ADR 076).
They show a plain circle now. Add icons/colours and a short label like Inkwright's
(`src/components/SidePanels.jsx` `KIND`: You, AI, Outside, First version, Restored, Renamed, Deleted, Planning,
Conflict). Also show which app/computer made a step if that's easy (the log file name says it).

### 4. Locks: a lasting banner instead of a toast
Inkwright shows a banner while another app has the novel open; Margin shows a toast once. A small banner in the
editor area with "Hide" would match. Also release the lock when the window closes (not only on quit/close novel).

### 5. Deleted chapters: one place for both apps
Inkwright moves a deleted chapter to `Reference Material/Deleted/<name>.md` (never deleted, visible in the
novel); Margin moves the file to the macOS Trash and labels its history `Trash/<stamp>/<path>`. Both are safe,
but they differ. Ask the author which they want; the simplest common rule is Inkwright's (a file in the novel
folder syncs to the other computer; the Mac Trash doesn't).

### 6. Sync conflict copies
Margin handles iCloud conflicts (`adoptICloudConflicts`). The novel folder may also be in Dropbox, OneDrive or
Google Drive (Part 14 #2). Inkwright's patterns are in `electron/storage/conflicts.cjs` (Dropbox
"(conflicted copy …)", OneDrive "-DESKTOP-XXXX", iCloud " 2" and Google Drive " (1)" when the original exists).
Margin should at least list those the same way and never merge or delete them by itself.

### 7. Paths that both apps keep in `.margin`
Margin's `migratePaths` rewrites every top-level `.margin/*.json` on rename, which also covers Inkwright's
path-keyed files (annotations, chapter-log, author-notes, schedule, roadmap). Keep it that way, and don't touch
`.margin/inkwright/` (Inkwright-only data, including backups that must keep their old contents).

### 8. History: skip an event that was already read
Inkwright skips a log event that is exactly the same as an earlier one (ADR 003, update of 22 Dec): a sync copy of a log
applied its moves twice. `HistoryV2.swift` should do the same, with the test `two renames at the same moment …` from
`test/storage-v2.test.mjs`.

### 9. Release
After 1–2 are done and the author has tested on the Mac: bump `VERSION` (0.8.0), `./build.sh publish`.
Installed copies update themselves. Inkwright imports any v1 steps an old Margin still writes, so the order of
updating the two apps doesn't matter.

## How to test on the Mac (for the author)
1. Build from `main`: `./build.sh`, then open `build/Margin.app`.
2. Open a novel with old history: History shows every old step.
3. Edit, save, reopen: the new step is there. Rename a chapter: its history follows.
4. Delete a chapter, create one with the same name: the new one starts with a clean history.
5. With Inkwright open on the same synced novel: each app shows the other's steps after switching back to it,
   and each says the other has the novel open.
6. Add a note in Inkwright, then open the novel in Margin: the note is there (item 2).
