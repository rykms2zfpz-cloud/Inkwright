# ADR 121: The scenes of a chapter in the story outline

- Date: 2026-12-23
- Status: accepted (author's list of 23 December: "generate the story outlines in even more details so that the ai even generates proposed scenes", "then also shown on demand", "if they exist and the local ai should write, then it has to orient itself on those scenes aswell")

## Decision
1. **A fourth level.** A chapter in `outline.json` can have `scenes`: title, what happens, point of view, place, cast, goal, conflict, turn, end and 3–7 steps. The file stays version 2; older
   versions of Inkwright keep the field when they save.
2. **One call per chapter**, with the story, the arc, the chapter, its neighbours, the scenes of the chapter before, the Story Bible and what is written. Each chapter is saved at once, so stopping
   loses nothing. The author picks how many chapters and how many scenes.
3. **One place.** The Story outline page and the tab next to the editor show and change the same list.
4. **Writers follow them always.** A chapter with scenes counts as planned even when "Writers follow this outline" is off: whoever works out scenes wants them used. The director returns one scene
   card for each scene; another number is asked for once more, and if it still differs the review says so. The canon check also looks for scenes that were changed or left out.
5. When the chapter's plan changes after its scenes were made, they are marked, never overwritten.

## Not done
Dragging scenes between chapters. Scenes with ratings of their own: the director still decides what a scene is marked as, and the safety gates read the finished cards and text as before.
