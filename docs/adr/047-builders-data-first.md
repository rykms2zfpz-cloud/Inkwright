# ADR 047: Builders are data first

- Date: 2026-12-15
- Status: Proposed

## Context
The author wants a 3D character creator, a power system editor and a zoomable universe. 3D is the most expensive and riskiest part; the story only needs the data.

## Decision
- Character sheets, races, power systems, skills and world nodes are zod-validated JSON under `.margin/inkwright/{cast,powers,world}/`, written through `Novel.store`.
- Every view (forms, @xyflow graphs, three.js, Inkwright Studio) is computed from that data and writes back only through Inkwright.
- The builders feed the codex, ledger, stat blocks, canon guard and brainstorm cards that exist today.

## Consequences
- Builders help the writing within M12–M14, before any 3D exists.
- 3D can be swapped (three.js, Unreal) without changing the data.
- Two editors of one sheet (Inkwright and Studio) need a clear rule: Inkwright writes, Studio proposes.
