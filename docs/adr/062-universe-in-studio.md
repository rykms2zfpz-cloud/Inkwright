# ADR 062: The universe in Studio

- Date: 2026-12-24
- Status: accepted (step 6.4 of `docs/PLAN-OPEN-NOTES.md`, M16a). The number was reserved on 16 December.

## Problem
The author wants to fly through the novel's universe like in SpaceEngine: from everything there is down to a galaxy, a star system, a planet and a town, without a stop. Unreal can't hold that at
true size: a town of 2 km in a galaxy of 10^17 km is beyond even its double precision, and large levels need streaming.

## Decision
1. **Inkwright stays the only source.** The app sends the places, pictures and heights of the offline map (ADR 086), made by the same code, to `<userData>/studio/world-cache/`. Studio adds nothing
   that isn't there. Bare lights mark a town, because how it is built is the author's to say.
2. **Every place is measured in the radius of the place around it**, and the camera belongs to the smallest place around it (`src/studioWorld.js`, `space_math.py`). Numbers stay small everywhere.
3. **Nothing is loaded and nothing is far away.** Everything is drawn around the camera at the size and in the direction it would have; behind a planet's horizon it is left out. A flight closes the
   same share of the distance each moment, nine seconds at most. Flying by hand uses Unreal's own view: its movement is multiplied by how empty space is, and the ground stops it.
4. **Materials are built by the script once** (about half a minute) and use Inkwright's pictures: day and night, relief, sea, clouds, air, ley lines, states. A flat world is a disc, realms are bubbles joined by
   their ways, stars are the ones of the app's galaxy.
5. **The level is left alone.** The things shown can't be saved with it, and the level's own things are hidden like with the eye icon and come back with **Leave the universe** or when a character is sent.
6. **True distances** (open question E-D3): the app already uses them, and names and rings mark what is too small to see.

## Left out
A landscape to walk on, volumetric clouds and Niagara particles (close up the ground is the region's map with some grain), an own shape for a world tree, and effects for gates. The path of the main character is not drawn yet.
The laws of a place are sent, but shown in the app only.

## Checked with the real program
Unreal 5.9, a universe with four realms, a galaxy, two star systems, a planet, a region and its towns, and one with a flat world, a second inhabited planet and a gas giant: open in 15 to 19 seconds with new materials,
flights 1 to 9 seconds at 76 to 91 pictures a second, by script; steering was tried by moving Unreal's camera from a script, not with a mouse.
