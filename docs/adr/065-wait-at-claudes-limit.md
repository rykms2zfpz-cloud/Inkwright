# ADR 065: Wait at Claude's usage limit

- Date: 2026-12-22
- Status: accepted (author's answer D3 in `docs/PLAN-OPEN-NOTES.md`: wait; the local director is a setting and a button)

## Context
The usage limit was only a text message. An overnight run counted it as a failure, tried again after 15 seconds and gave
up after three tries. Claude Code's current wording ("You've hit your session limit · resets 3:45pm") was not recognised
at all, while "temporarily limiting requests (not your usage limit)" was wrongly shown as the plan limit.

## Decision
1. **`electron/ai/claudeLimit.cjs`** recognises the limit and reads the reset time from the message, following
   https://code.claude.com/docs/en/errors. The error has the code `CLAUDE_LIMIT` and `resetAt`. Busy servers (429, 529)
   are not a plan limit and keep the old behaviour.
2. **The next try** is one minute after the reset, or every 30 minutes when no time is given. The wait looks at the clock
   every 30 seconds, so a PC that was asleep goes on at once.
3. **Overnight run:** each call to the director waits by itself and is then made again, so a finished plan is not paid for
   twice. The run's status is `waiting`; it counts no failure and is resumed after a restart like a running one.
4. **The local director** can take over for the rest of the run: the button in the job dock, or the setting
   `claudeLimit: 'local'` ("If Claude's usage limit is reached"). Its calls go through the same firewall as before.
5. **Chapters that Claude writes, and mapping chapters into the roadmap,** wait too (`onLimit` in `llm.complete`), with
   Stop only: there is no local director there. This wait lives in memory; closing the app ends it, as it always ended
   these jobs. Short questions (notes, planner, brainstorm) still fail at once with the message, because someone is waiting.

## Consequences
- If Anthropic changes the wording, the run falls back to the old rule (three failures end it). The wording list and its
  tests are in one place.
- While a run waits, it holds the main job lane: other AI work needs Stop first.
