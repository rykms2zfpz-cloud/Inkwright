# ADR 164: One lane of the timeline per faction or region

- Date: 2026-12-25
- Status: accepted (from the overnight plan, section 5; LegendKeeper was the example)

## Context
The timeline showed all events in one row. In a story with several powers or places, it was hard to see what happens elsewhere at the same time, and who has been silent for long.

## Decision
1. **A choice on the timeline, not a new page:** no lanes, one per faction, one per region. It works with both orders of ADR 137.
2. **Nothing is entered twice.** An event stands in a lane when its title or summary names the faction or place, or when they are wired on the roadmap. The names are the same as everywhere (`storyNames.cjs`).
3. **A town counts for its region** in the world tree. A place outside of every region has its own lane.
4. **Being a member does not count.** The main character often belongs to a group, and then every event would stand in its lane.
5. **Only columns with an event** are shown, so a book with 300 chapters stays readable. What fits no lane stands in the last row, so no event is hidden.

## Consequences
- No new file. The lanes change when an event, a wire or a name changes.
- An event that never names its faction has to be wired or named first. The page says how.
