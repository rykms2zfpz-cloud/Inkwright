# Roadmap

Your story as a map: chapters, events and how they connect.

- **Graph** shows the map; drag to arrange, connect events by dragging between them.
- **Timeline** shows the same events in order.
- **Map chapters with AI** reads chapters and proposes events; nothing is added until you accept it.
- **Continuity** on the right lists contradictions found in the accepted roadmap.

## Outline the whole book
**Outline the whole book…** (under *Chapter plan* on the right) plans every chapter from the next one to the last, each with the 2–5 important things that must happen in it and why the chapter matters. It does not write scenes.

- Say how many chapters the whole book has (Inkwright fills in the number from your plan's *Total length* or your arcs), pick **who makes it**: Claude, or any model you have in Ollama (it stays on your PC), and add wishes if you like ("the twist at chapter 40").
- It works through your arcs ten chapters at a time, each part seeing the plan, the chapters you already wrote and the outline before it. With a local model a long book takes a while (about a minute per ten chapters on a 12 GB card).
- Read it, fix any chapter with ✎, or **Outline again**. Nothing changes until you press **Use as my chapter plan**: then every chapter becomes a chapter card, and **Write chapter** (Claude or the local writer) follows them one by one.
- The chapter cards it replaces are kept: **Bring back the old cards** restores them.

See also: [Write](write.md).

## Story so far
**Story so far…** (under *Chapter plan* on the right) shows a short summary of every finished arc and one of the whole book. Your helper model writes them on this PC from the chapter summaries (Settings › AI › helper model); nothing is sent anywhere.
- An arc counts as finished once you have written a chapter after it. Arcs come from your plan (spans like “Chapters 1–25”); without arcs in the plan, every ten chapters count as one.
- When the director plans the next chapter it reads the book summary and one paragraph per finished arc instead of one line per chapter, plus the last five chapters in full. That keeps a long serial small enough for it.
- They update by themselves after a chapter lands, and only what changed is redone. If you change an older chapter, its arc is marked out of date until **Update the summaries** runs (or the next chapter lands).
- Explicit chapters reach the helper only through their own local summary, and a summary that quotes an explicit chapter is kept on this PC only.
