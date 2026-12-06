# ADR 014: codex v2 and the Context Inspector

- Date: 2026-12-06
- Status: accepted

## Context
HANDOFF Part 4 P2 #10: a lorebook-style codex (aliases, activation, priority, token budgets, progressions) and a way
for the author to see what the local writer was given, so "it forgot X" can be checked instead of guessed.

## Decision
- `electron/core/codex.cjs`, stored in `.margin/inkwright/codex.json`: entries `{id, name, kind, aliases,
  activation: always | mention | manual, priority, tokenBudget (1–2000), text, progressions: [{fromChapter, text}]}`.
  Seeded from the roadmap and the plan's characters; the author's edits always win over the seed.
- One Aho–Corasick pass over the scene card and recent prose finds every name and alias (whole words, case-
  insensitive). `select` orders always-on entries, then mentioned ones by priority and hits, then manual picks; each
  is cut to its own budget and the whole codex to 1,500 tokens; every entry carries the reason it was included or
  left out.
- The director reports every beat call through `onContext` (block names, token counts, codex reasons; never prose).
  The last 60 are kept in `.margin/inkwright/context-log.json` and shown in Write › Context.

## Consequences
- Mentions are literal: a pronoun or a nickname not listed as an alias does not activate an entry.
- The context log holds no manuscript text, in line with the privacy rule (HANDOFF 0.4 rule 7).
