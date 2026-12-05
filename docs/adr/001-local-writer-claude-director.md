# ADR 001: A local model writes the prose; Claude directs and reviews

- Date: 2026-12-05
- Status: accepted

## Context
Prose generation with Claude uses a lot of the author's plan, can't write explicit adult scenes, and makes every
chapter depend on a cloud service. A local model on the author's RTX 3080 Ti (12 GB) is free and private but weaker
at structure and continuity.

## Decision
Default mode "Claude directs, local writes" (HANDOFF Part 2.1 and Part 0.3): Claude produces chapter plans, scene
cards and structured reviews; the app assembles beat-sized prompts; the local writer generates 400–700-word beats.
Claude never receives explicit text (claudeGuard). Modes `local-only` and `claude-writes` remain available.

## Consequences
Claude usage drops sharply and writing works offline. The app must own prompt assembly, token budgets, model
residency on 12 GB, antislop at generation time, and a local review path for mature scenes.
