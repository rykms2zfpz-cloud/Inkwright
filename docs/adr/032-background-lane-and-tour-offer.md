# ADR 032: Downloads run next to the main work; the tour is offered first

- Date: 2026-12-07
- Status: accepted

## Context
After the 1.0.0 reinstall the author started planning while the first-start check was downloading a writer model
(8.7 GB). The planner's Answer button stayed grey without a word of explanation: the job runner allowed one job at
a time, and every view treated any running job as "busy", so a download that uses neither Claude nor the graphics
card blocked planning, writing and pictures for as long as it ran.

The author also got no tour: the setup's last step offered it only as a small third button next to "Create a novel".

## Decision
- `electron/core/jobs.cjs` has two lanes. `download` and `setup` (model downloads, winget installs) run in the
  background lane; everything else stays in the main lane, one at a time as before (the GPU and the AI still do one
  big job at a time). One job per lane. `jobs.current` is the main job, `jobs.background` the other one;
  `cancel(id)` and `cancelAll()` reach both. Snapshots carry `lane` and `started`.
- The window keeps `job` (main) and `bgJob` (background) apart, so a download's progress events never hide the end
  of a planning or writing job. The setup check, the model advisor and the image-model downloads follow `bgJob`;
  the status bar shows a button for each running job, and the dock shows the one clicked (else the running main job,
  else a running download). The taskbar shows the main job first.
- When the planner does have to wait for another main job it says so ("Waiting for another task to finish: …").
- The setup's last step leads with the tour (recommended; sample novel, the author's novels untouched). If the
  author skips it, the Library shows a small tour card until the tour is taken or "Not now" is pressed
  (`settings.tourHint`).
- Downloads ask first everywhere (the model advisor's Download and AI setup's Get buttons, like the setup check).
- The taskbar id is the installer's appId only for the installed app; copies started from the project folder use
  `app.inkwright.dev`. On 2026-12-07 a leftover dev window shared the id, and Windows showed the author's Inkwright
  under one button named "Electron" with an atom icon.

## Consequences
- A download and a chapter can run at once. Both use the network and disk only lightly together; Ollama downloads
  and Claude calls don't compete for the GPU. A download into Ollama while the local writer generates is allowed
  too: Ollama handles both.
- Tests: `test/jobs.test.mjs` (lanes, cancel), `test/e2e/lanes.e2e.mjs` (the author's case), wizard E2E for the
  tour offer. E2E profiles start with `tourHint: false` so the card doesn't get in the way of other tests.
