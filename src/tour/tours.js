import { CLAUDE_ONLY } from '../edition.js';

// Tours are data (HANDOFF Part 16.2). Each step points at a `data-tour="…"` attribute in the UI. `view` switches to
// that view first. `waitFor` names an event the author has to do (the tour teaches by doing); otherwise "Next".
// Texts live here, never in components, so they can be translated later (Part 14 #11).

/** @typedef {{ id: string, target: string, title: string, body: string, view?: string, waitFor?: string }} Step */
/** @typedef {{ id: string, title: string, steps: Step[] }} Chapter */

/** @type {Chapter[]} */
const ALL = [
  {
    id: 'basics',
    title: 'Find your way around',
    steps: [
      { id: 'menu', target: 'nav', title: 'The main menu', body: 'Everything starts here, in three groups: Planning (your story and its characters), Writing (chapters, style and notes) and Publishing (pictures, the book file and releases). In a narrow window it shrinks to icons; hover one to see its name.' },
      { id: 'today', view: 'today', target: 'today', title: 'Today', body: 'A novel opens with this page. It says where you stopped, what is waiting for you, and one good next step. Every line is a button that leads there. You can choose to open with the chapter instead, in Settings.' },
      { id: 'chapters', view: 'write', target: 'binder', title: 'Your chapters', body: 'This sample novel has three short chapters. Click one to open it. Ctrl+Shift+B hides this list when you want more room. You can also drop Word or text files here from the Explorer.' },
      { id: 'page', view: 'write', target: 'page', title: 'The page', body: 'Write here. Everything saves by itself, and every saved step is kept in History, so nothing you write is ever lost. Try typing a sentence: this is a copy, you can’t break anything. The ▤ button inserts a LitRPG stat block. The E-book view shows the chapter as a phone, an e-reader or a printed page.' },
      { id: 'side', view: 'write', target: 'inspector', title: 'The side panel', body: 'Write next, Style checks, Notes, History, Muse and the Agent live here. In History, click a saved step to read it or compare it side by side with the version before or with the text now. If a chapter was changed outside Inkwright while you typed, History offers a Merge. Drag its edge to make it wider. Ctrl+Alt+B hides it.' },
      { id: 'search', target: 'search', waitFor: 'palette-tried', title: 'Find anything', body: 'Press Ctrl+K (or click Search) to find words anywhere in your novel, or to jump to any chapter, note or setting. A name with a chapter works too, such as “Kael at chapter 3”. Try it now, then close it with Esc.' },
      { id: 'back', target: 'back', title: 'Back again', body: 'Looked something up? The arrow, Alt+← or the side button of your mouse brings you back, with the same chapter open at the same place. Alt+→ goes forward again.' },
      { id: 'layout', target: 'layout', title: 'Layout', body: 'On a wide 21:9 monitor Inkwright switches to Ultrawide mode by itself: four columns while you write. You can force it on or off here. There, “Two pages” puts a second page beside the open one, such as the outline beside the text.' },
      { id: 'theme', target: 'theme', title: 'Light or dark', body: 'Switch between light and dark here. Settings › Look has more: Sepia, System, and a UI size for bigger text.' },
      { id: 'focus', view: 'write', target: 'page', title: 'Focus mode', body: 'Press F11 to hide everything except the page (Esc brings it back). Ctrl+. does the same without going full screen. Settings › Editor has two extras: the line you write stays in the middle, and the other paragraphs are dimmed. Rest the mouse on a name (or press F2) to see who it is. And the speaker button above the page reads the chapter to you, sentence by sentence.' },
      { id: 'help', target: 'help', title: 'Help', body: 'Press F1 for the help page of the view you are in. You can restart this tour from Help at any time. That’s it: open your own novel from the Library when you’re ready.' },
    ],
  },
  {
    id: 'local-writer',
    title: 'Write with your local model',
    steps: [
      { id: 'models', view: 'settings', target: 'local-models', title: 'Your local writer', body: 'Besides Claude, a model on this PC (through Ollama) can write the prose. Pick a writer model here. A helper model is optional: it runs the safety and continuity checks, and Inkwright shows how long each switch between the two takes.' },
      { id: 'who', view: 'write', target: 'who-writes', title: 'Who writes, who plans', body: 'Pick once who writes: Claude writes whole chapters, or your local writer (Ollama or KoboldCpp) drafts them for your review. With the local writer, pick who plans the scenes: Claude, the same local model, or another one (Inkwright swaps them on the graphics card). “Write chapter” then does the rest.' },
      { id: 'draft', view: 'write', target: 'local-draft', title: 'The local writer', body: 'The planner makes scene cards from the next card of your chapter plan; Claude never sees the prose. Your local model writes each scene in short parts. Sexual scenes stay on this PC (Settings › AI can let them fade to black), and every scene is checked for any hint of a minor before and after writing: if in doubt, it stops.' },
      { id: 'overnight', view: 'write', target: 'overnight', title: 'Write several chapters', body: 'Give your PC the night: say how many chapters to draft and start the run; each takes the next card of your chapter plan. Each chapter is saved part by part, so a crash or restart loses at most one part; Inkwright opens the novel and carries on when it starts again. If the graphics card gets too hot it pauses until it cools down, and if Claude’s usage limit is reached it waits for the reset. In the morning every chapter waits for your review.' },
      { id: 'open', view: 'write', target: 'local-draft', waitFor: 'draft-opened', title: 'Review a draft', body: 'Nothing goes into your book by itself. This sample novel has a draft waiting: click Review next to “The Plate Under the Weed”.' },
      { id: 'review', target: 'draft-review', title: 'Accept or reject each part', body: 'Accept the parts you like and reject the rest (Accept all and Reject all help). When every part is decided, “Put into a new chapter” adds only the accepted parts. In your own drafts, “Another version” writes a part again and keeps the one you have. Double-click a word to see which others the writer considered there, and go on from one of them. The thin bar over a part shows what the writer was told for it. You can close this and come back later; the draft waits.' },
      { id: 'disclosure', view: 'publish', target: 'ai-disclosure', title: 'Who wrote what', body: 'Inkwright counts, character by character, what came from AI and what you wrote or changed. Royal Road, Amazon KDP and Scribble Hub ask about AI use; this tab gives you the numbers. Inkwright never posts anything for you.' },
    ],
  },
  {
    id: 'brainstorm',
    title: 'Brainstorm with 8 cards',
    steps: [
      { id: 'start', view: 'plan', target: 'brainstorm', waitFor: 'brainstorm-ready', title: 'Eight ideas at once', body: 'For any planning question, Claude and your local model each offer four ideas. Wildness makes them tamer or wilder; Blind hides who wrote which. Click “Brainstorm 8 ideas” now.' },
      { id: 'pick', view: 'plan', target: 'brainstorm', waitFor: 'brainstorm-merged', title: 'Pick, then merge', body: 'Pick one card or several: click them or press their numbers (try 5 and 6). Star or edit any card, add a comment like “combine them, but darker”. Then press Enter to merge. “8 more” brings new ideas and skips the ones you passed over; type a direction above it (“more political”) to steer them.' },
      { id: 'merged', view: 'plan', target: 'brainstorm', title: 'One entry, nothing lost', body: 'The merge keeps every name from your picks. Anything it left out is listed, with Restore. Contradictions are listed, not quietly fixed. “Use this” puts the entry into your plan word for word.' },
      { id: 'rules', view: 'plan', target: 'reconcile', title: 'Your rules come last', body: 'Ideas are made without your rules, so a rule never kills a good idea. “Check against my rules” then finds each conflict and offers two fixes: change the new idea a little, or change the old rule. Nothing changes until you pick.' },
      { id: 'cards', view: 'plan', target: 'story-cards', title: 'Build a story from cards', body: 'Story cards settle the broad strokes: 54 questions about the promise, your hero, the world, friends and enemies, the road and the voice. Keep the cards you like, deal new ones, write your own, or let the rest be filled in. It works without any AI, and you can come back to them here at any time.' },
    ],
  },
  {
    id: 'characters',
    title: 'Build your characters and their powers',
    steps: [
      { id: 'powers', view: 'powers', target: 'powers', title: 'How power works', body: 'Magic, cultivation, a LitRPG System: pick a template, or combine several, and change everything you like. You get ranks, affinities, rules, costs and the experience for every level in one place, a picture of the whole system, and a check that says what doesn’t fit.' },
      { id: 'world', view: 'world', target: 'world', title: 'A universe around the story', body: 'Universe makes the place your story happens in, from planes and stars down to a town. Pick how it is built and which laws hold. You get a planet with continents and weather, and with the peoples you choose it gets states, towns and roads. Everything made for you is an idea: keep what you like, change what you want. Every place lists the scenes that play there. Path, at the top, notes where your story goes and warns when a trip can’t be that quick. Ideas, on every place, shows what could happen there. Offline map saves it all as one file to zoom through in a browser. Map for readers holds only the places they know by a chapter.' },
      { id: 'universe-studio', view: 'world', target: 'world', title: 'Fly through your universe', body: 'With Inkwright Studio (Unreal Engine) set up, “Show in Studio” builds your universe in 3D. “Fly to” takes you from the stars down to a town without a stop, and you can steer yourself. Magic and states are layers you switch on.' },
      { id: 'cast', view: 'cast', target: 'cast', title: 'A sheet for everyone', body: 'The Cast keeps each character’s race, body, look, stats, skills, relations and psychology together. The stats follow the race and what your chapters say. Saving a sheet also tells the writer their age and look. On the Talk tab you can ask them anything, as they are in any chapter.' },
      { id: 'figure', view: 'cast', target: 'cast', title: 'See them while you write the sheet', body: 'Open an adult character, and a figure stands next to the tabs. Change height, weight, age or hair and it changes with them. Drag to turn it. You need no other program for this.' },
      { id: 'studio-pictures', view: 'cast', target: 'cast', title: 'Photographs from Studio', body: 'With Unreal Engine installed, “Show in Studio” puts an adult character on a stage. “Pictures…” then photographs them from all sides with studio light, or films them once around. The Images page keeps both.' },
      { id: 'poster', view: 'cast', target: 'cast', title: 'A poster for your readers', body: '“Poster…” on a saved sheet puts the character’s picture, stats, traits and skills on one page. Pick up to which chapter, so it gives nothing away.' },
      { id: 'import', view: 'cast', target: 'cast-new', title: 'You don’t start from zero', body: '“Import cast…” makes draft sheets for the people your novel already knows. Or make a new character and press “Fill from a description…”: tell it in your own words, and Claude or your local model sorts it into the sheet. You always decide what is kept.' },
      { id: 'skills', view: 'cast', target: 'cast', title: 'Skills that grow with the story', body: 'On a sheet’s Skills tab you choose what a character can do and from which chapter. The tree shows what leads to what, the timeline shows it against your arcs, and “Suggest skills…” offers ideas that fit. Nothing changes until you save. In the Tree, “What if…” tries skills in a copy that is never saved. Rest the mouse on a skill: could they learn it now, and what does it open? On the Stats tab, “Compare…” puts two characters, or two chapters, side by side.' },
      { id: 'bible', view: 'cast', target: 'bible-export', title: 'Into the Story Bible', body: '“Export to Story Bible…” writes your characters, power system and skills into the Story Bible, which the AI reads. You see every line first, and what you wrote there yourself stays. The same window offers sections for your genre. What is still missing is marked “To fill”; the Plan page lists it, with a brainstorm for each.' },
      { id: 'early', view: 'write', target: 'continuity', title: 'Used too early?', body: 'If someone seems to use a skill before the chapter in which they get it, the Continuity box says so after the chapter, with the sentence. It is a hint: you decide whether the chapter or the sheet is wrong.' },
    ],
  },
  {
    id: 'models',
    title: 'Pick and compare models',
    steps: [
      { id: 'programs', view: 'settings', target: 'setup-check', title: 'Programs on this PC', body: 'Inkwright checks which free programs it works best with are installed: Ollama and a writer model, Claude Code, ComfyUI and an image model. Missing ones install with one click (Windows Package Manager), or open their download page. Nothing is installed without your click.' },
      { id: 'recommend', view: 'settings', target: 'recommend', title: 'What fits on this PC', body: 'Inkwright looks at your graphics card and suggests a writer and a helper that fit, with room for the story so far. Bigger models are marked “slow”. One click downloads a model with its best settings. If you earn money with your book, models with a non-commercial license are hidden.' },
      { id: 'bakeoff', view: 'settings', target: 'bakeoff', title: 'Choose by reading', body: 'The voice bake-off has 2 to 4 models write the same scene twice. You read them in pairs without knowing which model wrote which (keys A, B, T for a tie). The names show at the end, with a rating that builds up over all your bake-offs. One click makes the winner your writer.' },
      { id: 'compare', view: 'settings', target: 'compare', title: 'Does a setting help?', body: 'A blind comparison answers that with your own eyes: the same scene or question, once with a setting and once without, side by side. You pick the better one, or “about the same”. At the end you see the score and whether it could just be luck. You can stop and go on another day.' },
      { id: 'kobold', view: 'settings', target: 'kobold', title: 'KoboldCpp (optional)', body: 'KoboldCpp can write the prose instead of Ollama: it stops repeated phrases and bans typical AI phrases while it writes. Tick it, press Download, pick one of your Ollama models, and Inkwright starts and stops KoboldCpp by itself. Ollama still runs the helper. Explicit scenes only go to a KoboldCpp on this PC.' },
      { id: 'prose', view: 'write', target: 'prose-check', title: 'Prose check', body: 'The Style tab now shows a prose check for the open chapter: a slop score (typical AI words and phrases per 1,000 words; under 8 is fine), how much repeats, and the phrases it found. It is a hint, not a grade.' },
      { id: 'style-checks', view: 'style', target: 'style-checks', title: 'Checks that learn', body: 'Each style check learns from what you fix and what you ignore. The names in your codex and your skills are never flagged. If you press “Never here” on a flag in the Write page, the text is listed here, and Flag again takes it back.' },
    ],
  },
  {
    id: 'continuity',
    title: 'Keep the story straight',
    steps: [
      { id: 'continuity', view: 'write', target: 'continuity', title: 'Continuity', body: 'After each chapter, Inkwright checks the facts it tracks: numbers that don’t add up, a dead character who acts, a name that is almost right, days out of order. Changes to the ledger, and to the sections for your genre, wait here until you approve them, each with the sentence that shows it. Every chapter also gets a short summary written by your local model on this PC; for explicit chapters it is the only thing Claude ever sees.' },
      { id: 'stat-history', view: 'write', target: 'ledger', title: 'Numbers over time', body: 'The progression ledger keeps levels, gold and stats. Stat history shows them chapter by chapter, with a small line for each number. Save it as a table, or copy the status window of any chapter. “Chapter by chapter” shows everyone before and after one chapter, and lets you try a “what if” that is never saved.' },
      { id: 'outline', view: 'outline', target: 'story-outline', title: 'Story outline', body: 'Optional: work the story out from big to small before it is written. First the whole story, then each arc, then each chapter with what must happen in it, by Claude or one of your local models, and all of it editable. Turn on Writers follow this outline, and every chapter is written to its outline, so the book does not drift.' },
      { id: 'outline-talk', view: 'outline', target: 'outline-talk', title: 'Talk the outline through', body: 'Each part has a button with a speech bubble: the whole story, every arc, and every arc\'s chapters. It opens a chat with the AI picked under Who works it out. Say where you want that part to go; it answers, asks when it is unsure, and proposes a change. Nothing changes until you press Apply this change.' },
      { id: 'outline-scenes', view: 'write', target: 'outline-scenes', title: 'Scenes next to the editor', body: 'The most detailed level of the Story outline: the scenes of a chapter, proposed by the AI or written by you. This tab shows them while you write, with a box to tick for each. If a chapter has scenes, every writer follows them. Not sure what would happen? “Rehearse a scene…” in the Story outline lets your characters play it, and gives you the beats.' },
      { id: 'memory', view: 'roadmap', target: 'memory-open', title: 'Story so far', body: 'Once an arc is finished, your local model on this PC sums it up in one paragraph, and the whole book in a longer one, from the chapter summaries. The director reads these instead of every chapter, so a long serial never gets too big for it. They update by themselves after a chapter lands.' },
      { id: 'plot-lines', view: 'roadmap', target: 'plots-open', title: 'Plot lines', body: 'Every setup and mystery as a row, with the chapters across: where it is set up, where it comes up again, where it is paid off. A red dashed line marks where it has been quiet for long. Click a coming chapter to come back to it there; that goes into your outline.' },
      { id: 'who-is-where', view: 'roadmap', target: 'who-open', title: 'Who is where', body: 'Every scene as a row, with your people, places and groups across, filled in from your chapters. Is someone only talked about there? Click the square to say so. Click a name at the top to see only its scenes.' },
      { id: 'two-orders', view: 'roadmap', target: 'timeline-open', title: 'Flashbacks and side stories', body: 'The Timeline shows your events as told, chapter by chapter, or as they happen. Is one a flashback? Click it and choose under “Happens” what it comes before. The checks and the writer then know that it lies in the past.' },
      { id: 'undo-pages', view: 'roadmap', target: 'timeline-open', title: 'Changed your mind?', body: 'Ctrl+Z also works outside the editor: here, on the Story outline, in the Cast, the Universe and the other planning pages it takes back what you deleted, moved or changed, step by step. After a deletion the message has an Undo button. Ctrl+Y does it again.' },
      { id: 'revise', view: 'revise', target: 'revise-list', title: 'One question at a time', body: 'When a part is written, go through it with one question: are the openings good, do the threads lead somewhere, who is speaking? Inkwright shows what stands out in each chapter, and you tick it off. No AI reads along.' },
      { id: 'codex', view: 'write', target: 'codex', title: 'Codex', body: 'The codex holds what the writer must know about each character, place and thing, with other names (aliases) for it. An entry is sent to the writer only when its name or an alias comes up, or always if you pin it. Progressions change an entry from a given chapter on.' },
      { id: 'inspector', view: 'write', target: 'context-inspector', title: 'What the writer saw', body: 'The Context tab shows, for each part the local model wrote, which of your notes went into its prompt, how many tokens each took and why each codex entry was picked. Use it when the writer forgets something: you’ll see whether it was ever told.' },
      { id: 'graph', view: 'graph', target: 'story-graph', title: 'Story graph', body: 'Every chapter, character, place, event and thread as one map, like Obsidian’s graph view. Lines show who appears where (the thicker, the more often) and how events connect. Relationships only shows just people and factions, and how they stand with each other in each chapter. In a long book the chapters are folded into their arcs; double-click an arc to open it. Click a point to see it; drag to move, scroll to zoom. Its points are locked, like the cards of the Roadmap: press E when you want to move them.' },
      { id: 'story-notes', view: 'graph', target: 'story-notes', title: 'Notes for Obsidian', body: 'Save the same map as linked notes in the Story Notes folder of your novel. Open the novel folder in Obsidian and its graph shows your story. What you write below a note’s end line is kept when Inkwright updates it.' },
    ],
  },
  {
    id: 'images',
    title: 'Make pictures of your story',
    steps: [
      { id: 'comfy', view: 'images', target: 'images-status', title: 'ComfyUI on this PC', body: 'Pictures are painted by ComfyUI, a free program on your own PC. Inkwright finds it, can start it for you, and picks the best installed model for your style. Your writer model is unloaded first, so the two never fight over the graphics card.' },
      { id: 'bakeoff', view: 'images', target: 'images-bakeoff', title: 'Which model paints best?', body: 'The image bake-off lets your installed models paint the same picture. You pick the better one in pairs without seeing the names, and the winner becomes the model for your style.' },
      { id: 'cast', view: 'images', target: 'images-cast', title: 'Portraits of your cast', body: 'Each character in the Story Bible gets a Paint portrait button. The picture comes from their age and look, never from your chapters. Only adults, only safe for work, never a real person: if a character can’t be painted, it says why.' },
      { id: 'moments', view: 'images', target: 'images-moments', title: 'Story moments', body: 'Events from your Roadmap can become pictures too. You can also mark one while you write: Write › Notes › Story moment. People are described, not named, and chapters marked explicit are left out. Characters with a reference picture keep their face when FLUX.2 [klein] is installed. Nothing is painted until you click.' },
      { id: 'clips', view: 'images', target: 'images-clips', title: 'Clips', body: 'A picture can move for a few seconds: pick one, describe what moves, and Wan 2.2 makes the clip on your PC. It takes a few minutes, so you can queue several and let them run overnight. Names are left out and the same safety rules apply as for pictures.' },
      { id: 'models3d', view: 'images', target: 'images-models3d', title: '3D models', body: 'Describe a thing or a creature, and Inkwright paints it and builds a 3D model from the picture, on your PC. Turn it around right here, or use the file in Blender, for 3D printing, or as a start for a part in Studio. It needs the free model TRELLIS.2.' },
      { id: 'gallery', view: 'images', target: 'images-gallery', title: 'The gallery', body: 'Every picture is saved in the novel’s Art folder with a note of how it was made and with which model and license. Use as reference makes a portrait the face of that character in the Codex. “Paint it…” turns a picture from Studio into a painting with clothes on.' },
    ],
  },
  {
    id: 'covers',
    title: 'Make a cover',
    steps: [
      { id: 'art', view: 'book', target: 'cover-art', title: 'A picture without text', body: 'Describe the picture and click Paint cover art, or pick one from your Art folder. AI models write letters badly, so the picture never has text: Inkwright sets the title and author itself, with fonts that are free for commercial use.' },
      { id: 'title3d', view: 'book', target: 'cover-title3d', title: 'A title in gold or stone', body: 'Under Lettering, pick gold, steel, stone, ice, embers or old bronze. Blender, a free program on your PC, makes real 3D letters out of your title, with light and shadow. Flat lettering stays the default.' },
      { id: 'series', view: 'book', target: 'cover-series', title: 'One look for the whole series', body: 'Save this cover’s look as a series preset, then click Use for this book in the next book: same title style and art style, its own accent colour. Series overview shows all your covers side by side.' },
      { id: 'size', view: 'book', target: 'cover-size', title: 'The size KDP wants', body: 'Pick the trim size and paper and enter the page count of your interior. How the inside looks, such as the sign between scenes or a large first letter, is up under Layout. Inkwright works out the spine and the full wrap with bleed, with KDP’s own formulas. Spine text only appears above 79 pages.' },
      { id: 'preview', view: 'book', target: 'cover-preview', title: 'Check the thumbnail', body: 'Most readers see your cover about 100 pixels tall in Amazon’s search results. The preview shows it at that size, and warns you when the title is too small or too faint.' },
      { id: 'export', view: 'book', target: 'cover-export', title: 'Export for KDP', body: 'Saves the Kindle cover (1600 × 2560 JPEG) and the paperback cover (PDF) in Upload/Covers and measures both. Art from a model that doesn’t allow commercial use is refused. Below it, “Wide banner” cuts a banner for your Patreon page from the same picture. Inkwright never uploads anything for you.' },
      { id: 'pictures', view: 'book', target: 'book-pictures', title: 'Pictures and the cover in the e-book', body: 'Put portraits and story moments under a chapter title, with a caption if you like. They go into the EPUB and the PDF. And with Use the Cover studio, up at Cover image, the e-book gets the cover you made here. After each EPUB export, Inkwright checks the file and lists what is wrong in it.' },
      { id: 'aplus', view: 'book', target: 'aplus', title: 'A+ content', body: 'Further down your Amazon page there is room for extra pictures and text. Pick a module and one of your pictures: Inkwright cuts it to the exact size KDP wants. Paste your A+ text to check it against KDP’s rules. You upload it yourself once the book is live.' },
    ],
  },
  {
    id: 'releases',
    title: 'Plan your releases',
    steps: [
      { id: 'health', view: 'publish', target: 'release-health', title: 'Is your buffer healthy?', body: 'Inkwright counts the chapters you have written beyond what is public. Two weeks or more to spare is healthy; less is running low. If a Patreon tier can’t get as far ahead as you promised, it says so.' },
      { id: 'tiers', view: 'publish', target: 'release-tiers', title: 'Patreon tiers', body: 'Add a tier and say how many chapters ahead it is. Each tier shows what should be on Patreon now and what to post to it on each release day. Below are texts to paste, for your public readers and for each tier.' },
      { id: 'stub', view: 'publish', target: 'stub-planner', title: 'Going exclusive with Kindle', body: 'For KDP Select (Kindle+), the eBook must be exclusive to Kindle. The Stub Planner lists the chapters to take down elsewhere, writes a notice for your readers and shows when each 90-day term renews.' },
      { id: 'rules', view: 'publish', target: 'compliance', title: 'Platform rules', body: 'How many of your chapters are explicit, and what each platform says about that and about AI. Every rule has the date it was checked and a link to check it yourself. Inkwright never posts for you.' },
    ],
  },
];

const LOCAL_TOURS = ['local-writer', 'images'];
const LOCAL_STEPS = ['universe-studio', 'studio-pictures', 'programs', 'recommend', 'bakeoff', 'compare', 'kobold', 'memory', 'inspector', 'title3d'];
const DISCLOSURE = ALL.flatMap(t => t.steps).filter(s => s.id === 'disclosure');   // it stands in the local writer's tour, and is about every AI
/** The tours without what the Claude edition leaves out (ADR 173). @param {boolean} claudeOnly @returns {Chapter[]} */
export const toursOf = claudeOnly => (!claudeOnly ? ALL : ALL.filter(t => !LOCAL_TOURS.includes(t.id)).map(t => ({
  ...t, title: t.id === 'models' ? 'Checks for your prose' : t.title,
  steps: [...t.steps.filter(s => !LOCAL_STEPS.includes(s.id)), ...(t.id === 'releases' ? DISCLOSURE : [])],
})));
export const TOURS = toursOf(CLAUDE_ONLY);

/**
 * Checks every step's target. A missing target is an error, never a silent skip (Part 16.2).
 * @param {{ id: string, target: string }[]} steps @param {(target: string) => boolean} has
 */
export function walk(steps, has) {
  const missing = steps.filter(s => !has(s.target)).map(s => s.id);
  return { ok: missing.length === 0, missing };
}

/** @param {string} id */
export function chapter(id) { return TOURS.find(c => c.id === id) || null; }
