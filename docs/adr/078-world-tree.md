# ADR 078: The universe is a tree of small files; laws come down it and generated detail is never stored

- Date: 2026-12-23
- Status: accepted (Builders M16 item 19, step 6.1 of `docs/PLAN-OPEN-NOTES.md`; the author approved the folder, the five parts and D12 on 22 Dec)

## Context
M16 needs a place for worlds, from a universe to a tower, with laws that differ by place and detail made from a seed.

## Decision
1. **One file per place** in `.margin/inkwright/world/<id>.json`, with its parent's id. A place can only stand inside a larger scale; scales may
   be left out (a star system directly in a plane). A file that can't be read is named and left alone.
2. **Seeds:** a child's seed comes from the parent's seed and its own scale and order (`electron/world/rng.cjs`, never `Math.random`). The first
   seed comes from the novel's title. `generator` names the version that makes the detail (`planet@1`); old versions stay callable.
3. **Only decisions are stored.** Generated detail is made again when needed; the author's changes to it are `edits`.
4. **Laws** are the parent's, minus `without`, plus `laws`, with changed numbers in `params` (`seasons.tiltDeg`). Laws that exclude each other
   (gravity, resurrection) replace each other. The page says where each law comes from.
5. **The start** takes a cosmology and a set of laws and makes the planes, one star system and one world (D12: one star system).
6. **Removing** takes everything inside along, with copies in the novel's backups.
7. **No AI reads the universe.** That waits for the export of places (ADR 076) and needs the author's click there.

## Consequences
- Moving a place to another parent is not possible yet; it would change what its laws are.
- The views of space, planets, regions and peoples (items 20–23) add tabs to the page and generators beside the store.
