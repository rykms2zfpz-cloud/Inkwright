# ADR 159: Pins in groups, and the scenes of a place

- Date: 2026-12-25
- Status: accepted (from the author's plan for the night of 24 December, section 4; T6 of PLAN-OPEN-NOTES)

## Context
A region map shows every town, the author's own among dozens of ideas. And a place did not say which scenes play there.

## Decision
- The towns of a region map come in groups: Yours, and the ideas as Cities, Towns and Villages. Each group can be hidden, and one box leaves only the towns where a scene plays. This computer remembers it (`localStorage`), because it is about looking and not about the story.
- A town that is chosen always shows, also from a hidden group.
- Each place lists its scenes, in About and under the map. They come from "Who is where" (ADR 156), so a correction there counts here.
- A scene in a town also belongs to its region, planet and universe.

## Consequences
- Towns that are only ideas have no scenes: their names are not part of the story until the author keeps them.
- The map for the book, the offline map and the map for readers don't change.
