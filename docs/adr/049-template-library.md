# ADR 049: Template library in resources/templates

- Date: 2026-12-15
- Status: Accepted (M12 PR 2)

## Context
The author asked for standard templates for races (male and female), power systems, skills and world-building, adjustable per novel.

## Decision
- Shipped as JSON in `resources/templates/` (13 files + one skill file per power system), next to the Markdown
  templates already there (Story Bible, Series Planning, Style Guide); the loader reads only `.json` files.
- The JSON in this repo is the source of truth and is edited directly. The Python generators that first wrote it
  (`tools/gen/*.py`) stay in the Builders handoff folder; they are not part of the app or its build.
- Strict schemas; a cross-reference check (traits, parts, biomes, affinities, ranks, organs, layouts); a Vitest test
  validates the whole library, and `node scripts/validate-templates.mjs` prints what it holds or every problem.
- Applying a template deep-copies it into the novel with `fromTemplate` stamped; shipped files are never changed at run time.
- Names are generic genre tropes; no names taken from specific games or books.

## Consequences
- About 940 kB of JSON in the installer (`resources/**` is already packaged); loaded only by the builder views.
- Template edits are reviewed like code.
