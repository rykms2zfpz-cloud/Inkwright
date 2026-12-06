# ADR 025: Crash reports kept on this PC, redacted, shared only by hand

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 4 item 21 and M11: opt-in crash reporting only (GDPR and § 25 TDDDG), with a local preview, and paths,
user names and manuscript text redacted; if reports are sent, then to an EU-hosted service (Sentry EU, GlitchTip).
Sending needs an account with such a service, which is the author's decision. The crash-free check before a release
(HANDOFF Part 12) needs local diagnostics first.

## Decision
- `electron/core/crash.cjs` (pure, unit-tested) builds a report with only: kind, time, app/Electron/OS version, the
  error type and message (max 500 characters) and up to 25 stack lines (max 300 characters each).
- **Redaction before writing:** keys and tokens (Anthropic, Hugging Face, GitHub, Bearer, JWT, long hex), e-mail
  addresses, the novel folders (current, recent, the novels folder) → `<novel>` and file names inside them → `<file>`,
  any `.md` file name, the home folder → `<home>`, the user name → `<user>`, quoted text of a few words and runs of
  10+ plain words → `<text>`. Code-like messages and stack lines stay readable.
- **What is recorded:** uncaught errors in the main process (`uncaughtExceptionMonitor`, so Electron behaves as
  before), unhandled rejections, errors and unhandled rejections in the window (except ResizeObserver noise), a
  window process that stopped (it reloads, as before) and other child processes that stopped (GPU, utility).
- Saved as JSON in `<profile>/crash-reports/`: the newest 20, the same crash at most once a minute.
- **Nothing is sent.** Settings › Crash reports lists them; **Look at it** shows exactly the text that would be
  shared, **Copy** puts it on the clipboard, **Delete all reports** removes them. The next start says once that a
  problem happened (`crashSeen` in the settings).

## Consequences
- Automatic sending to an EU-hosted service stays open until the author picks one and creates the account; it can
  reuse `crash.shareText`/the stored reports, with an opt-in switch that is off by default.
- Redaction is pattern-based: an unusual message could still carry a word from the book. The preview is there so the
  author sees every report before sharing it.
