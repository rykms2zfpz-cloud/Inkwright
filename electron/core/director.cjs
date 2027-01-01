// "Claude directs, local writes" (HANDOFF Part 0.3, Part 2.1, Part 4 P0 items 2, 3, 5; ADR 006).
//
// One chapter = one director call (Claude, or the local model in local-only mode) that returns scene cards with
// beats, then 2–4 raw-mode beat calls per scene to the local writer. The app builds every beat prompt
// (promptBuilder). The director never sees the writer's prose: it is called once, before any prose exists.
// The minor gate runs before and after every beat of a `sexual` scene; blocked output is thrown away unsaved.
// Nothing here writes a chapter: the draft comes back for the author's review (diff review, M4 step 4).
const { appError } = require('../storage/atomic.cjs');
const pb = require('../ai/promptBuilder.cjs');
const minorGate = require('../ai/minorGate.cjs');
const guard = require('../ai/guard.cjs');

const DIRECTOR_SYSTEM = `You are the director of a web novel. You plan the next chapter scene by scene for a local writer model that writes the prose. You never write prose yourself. Every scene card is concrete: what happens, who is there, what each wants, what turns.
Canon is binding: the writing brief, the author's changes to the Story Bible (they win over the brief), what has happened so far, this chapter's plan card and what is planned for later. Never contradict it: names, ages, looks, relationships, powers and their rules, places, numbers, who knows what, what already happened. Never make a later plan point happen early, and never make it impossible.
Inside canon, be bold: invent the concrete obstacles, minor characters, places, objects, details and surprises that canon leaves open, and prefer the surprising choice that still follows from the characters over the obvious one. List what you invented that later chapters must remember (a new named character, place, rule or object) in "inventions".
A line marked "Secret:" in the canon is for you alone, because the writer sees only your cards. Plan with it, but write into a card only what can be seen, heard or felt in that scene: never the secret itself, unless the author's plan reveals it in this chapter. Return JSON only.`;

// The canon check (ADR 045): a second, short call that reports only contradictions, never new ideas.
const CHECK_SYSTEM = `You check a web novel's scene cards against its canon before the prose is written. Report only real contradictions: a card that goes against something the canon states (a fact, a rule of a power, a relationship, who knows what, an event, the order of the plan). If a story outline gives THIS CHAPTER AS PLANNED, a point it says must happen that no card makes happen is a conflict too, and so is a card that changes or leaves out what a worked-out scene of this chapter says, and a card that makes the next chapter's events happen now. Something new that the canon does not rule out is not a problem: inventions are wanted, never report them. Return JSON only.`;
const CHECK_SCHEMA = { type: 'object', properties: { conflicts: { type: 'array', items: { type: 'object', properties: { scene: { type: 'integer' }, problem: { type: 'string' }, fix: { type: 'string' } }, required: ['problem', 'fix'] } } }, required: ['conflicts'] };

const CARD_SCHEMA = { type: 'object', properties: {
  title: { type: 'string' },
  scenes: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'object', properties: {
    summary: { type: 'string' }, pov: { type: 'string' }, place: { type: 'string' }, goal: { type: 'string' }, conflict: { type: 'string' }, turn: { type: 'string' },
    cast: { type: 'array', items: { type: 'string' } }, mature: { type: 'string', enum: ['none', 'violence', 'sexual'] }, words: { type: 'integer' },
    beats: { type: 'array', minItems: 2, maxItems: 4, items: { type: 'object', properties: { goal: { type: 'string' }, words: { type: 'integer' } }, required: ['goal', 'words'] } } },
  required: ['summary', 'cast', 'mature', 'words', 'beats'] } },
  inventions: { type: 'array', items: { type: 'string' } } },
required: ['title', 'scenes'] };

// Sampler defaults for prose (Part 0.3): temp 0.85–1.0, min_p 0.05, top_p 1, top_k 0, repeat penalty 1.0–1.05.
const SAMPLER = { temperature: 0.9, min_p: 0.05, top_p: 1, top_k: 0, repeat_penalty: 1.03 };
const recall = require('./recall.cjs');
const NUM_CTX = 16384;
const STOP = ['[INST]', '</s>', '<|im_end|>', '<|im_start|>'];

const countWords = (/** @type {string} */ t) => (String(t).match(/[\p{L}\p{N}’']+/gu) || []).length;
const cancelled = () => Object.assign(new Error('Cancelled'), { cancelled: true });

/**
 * What the local writer needs from the novel folder. `pending`: drafts made earlier in the same overnight run, still
 * waiting for review; they count as the chapters before this one.
 * @param {any} novel @param {{ title: string, text: string, scenes?: { summary?: string }[] }[]} [pending]
 */
function context(novel, pending = []) {
  const setup = novel.load('setup.json', null) || {};
  const map = novel.load('roadmap.json', null) || {};
  const canon = require('./canon.cjs'), planned = novel.readData('brief.md');
  // Without a brief, the Story Bible itself. The director reads the author's secrets, the writer never does (ADR 171).
  const read = (/** @type {boolean} */ secrets) => planned || require('./md.cjs').toText(novel.exists('Story Bible.md') ? canon.known(novel.read('Story Bible.md'), { secrets }) : '');
  const brief = read(true), facts = require('./moduleFacts.cjs'), forWriter = canon.changes(novel, { skip: facts.isOurs(novel) });   // the lines of the sections for the genre come scene by scene (ADR 171)
  const changes = canon.changes(novel, { secrets: true });   // the author's own Story Bible edits since the brief (ADR 045)
  const voice = require('./voice.cjs').active(novel);
  // Explicit chapters appear only through their local, non-explicit summary (HANDOFF Part 4 P0 item 1).
  const log = require('./summary.cjs').forClaude(novel, novel.load('chapter-log.json', []) || []);
  const chapters = novel.chapters();
  const last = chapters.at(-1);
  const lastPending = pending.at(-1);
  const prevText = lastPending ? String(lastPending.text || '').trim() : last ? novel.read(last.path).replace(/^#.*\n+/, '').trim() : '';

  // Style rules: POV/tense/spelling lines of the brief and the voice description; never the ban list.
  const povLines = read(false).split('\n').filter((/** @type {string} */ l) => /\b(POV|point of view|tense|spelling|person)\b/i.test(l)).slice(0, 6).join('\n');
  const rules = [`You are the writer of the novel "${setup.title || novel.title()}". You write vivid, concrete prose in the author's voice.`,
    povLines, 'Show, with sensory detail and subtext. Keep every fact consistent with the canon given; anything the canon leaves open is yours to invent. Never add headings, notes or commentary.',
    voice?.description ? `The author's voice: ${pb.head(voice.description, 330)}` : ''].filter(Boolean);

  // Codex: Story Bible characters plus roadmap entries, each with its aliases (matched per scene).
  const fields = new Map((setup.lists?.characters || []).concat(setup.lists?.cast || []).map((/** @type {any} */ e) => [e.name.toLowerCase(), e.fields || {}]));
  /** @type {{ name: string, aliases: string[], text: string, kind?: string }[]} */
  const codex = [];
  for (const n of map.nodes || []) {
    if (!['character', 'place', 'item', 'lore'].includes(n.kind) || n.proposed) continue;
    const f = fields.get(String(n.title).toLowerCase()) || {};
    codex.push({ name: n.title, aliases: n.aliases || [], text: [n.summary, ...Object.entries(f).filter(([k]) => ['look', 'voice', 'role', 'age', 'personality'].includes(k)).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join('\n') });
  }
  for (const [name, f] of fields) if (!codex.some(c => c.name.toLowerCase() === name)) codex.push({ name: [...(setup.lists?.characters || []), ...(setup.lists?.cast || [])].find((/** @type {any} */ e) => e.name.toLowerCase() === name).name, aliases: [], text: Object.entries(f).filter(([k]) => k !== 'secrets').map(([k, v]) => `${k}: ${v}`).join('\n') });

  // Places, groups and terms of the plan too (ADR 130): the writer used to know only the people, and made up the rest. What the plan calls secret stays with the director.
  for (const [list, kind] of /** @type {[string, string][]} */ ([['places', 'place'], ['factions', 'lore'], ['terms', 'lore']])) for (const e of setup.lists?.[list] || []) {
    if (codex.some(c => c.name.toLowerCase() === String(e.name).toLowerCase())) continue;
    const text = Object.entries(e.fields || {}).filter(([k, v]) => k !== 'secrets' && v).map(([k, v]) => `${k}: ${v}`).join('\n');
    if (text) codex.push({ name: e.name, aliases: [], text, kind });
  }

  // Exemplars: the author's own writing from the active voice profile, two passages of 300–500 words.
  /** @type {string[]} */
  const exemplars = [];
  let cur = '';
  for (const p of String(voice?.sample || '').split(/\n\s*\n/)) {
    cur = cur ? `${cur}\n\n${p}` : p;
    if (countWords(cur) >= 300) { exemplars.push(cur); cur = ''; }
    if (exemplars.length === 2) break;
  }

  // The author's codex (aliases, activation, priority, budgets, progressions; ADR 014), new names added from the seed.
  const cx = require('./codex.cjs');
  const codexEntries = cx.merge(novel.load(cx.STORE, []), cx.seed(codex));

  // the last chapter counts more than the one before it: that one is shortened first
  const told = log.slice(-2).map((/** @type {any} */ e) => `Chapter ${e.number} (${e.title}): ${e.summary}`);
  const newest = pb.head(told.at(-1) || '', 450), summary = [told.length > 1 ? pb.head(told[0] || '', pb.LIMITS.summary - 10 - pb.estTokens(newest)) : '', newest].filter(Boolean).join('\n');
  const drafted = pending.map((p, i) => `- Ch ${chapters.length + i + 1} – ${p.title} (drafted tonight, not reviewed yet): ${(p.scenes || []).map(x => x.summary).filter(Boolean).join(' ')}`);
  const logText = [...log.map((/** @type {any} */ e) => `- Ch ${e.number} – ${e.title}: ${e.summary}${e.openThreads ? ` Open: ${e.openThreads}` : ''}`), ...drafted].join('\n');
  // The chapter plan (roadmap cards, from planning or the whole-book outline): the next unused card for this chapter.
  // Drafts waiting for review use up the cards before it (an overnight run's later chapters take the later cards).
  const cards = (map.cards || []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => (a.order ?? 0) - (b.order ?? 0));
  const nextNumber = chapters.length + pending.length + 1;
  // The story outline (ADR 046), when the author has it on, says what this chapter is; else the next unused card.
  const ol = require('./outline.cjs');
  const guide = ol.guide(novel, nextNumber);
  const card = guide ? { id: `outline-${nextNumber}`, title: guide.chapter.title, synopsis: ol.synopsis(guide.chapter) } : cards[pending.length] || null;
  // The next few cards after it: the director must not make them happen early (nor make them impossible).
  const later = guide ? '' : cards.slice(pending.length + 1, pending.length + 5).map((/** @type {any} */ c) => `- “${c.title}”${c.synopsis ? `: ${String(c.synopsis).slice(0, 300)}` : ''}`).join('\n');
  // what this chapter is about, to look up what belongs to it (ADR 130)
  const guideText = ol.guideText(guide), focus = [guideText, card && `${card.title}\n${card.synopsis || ''}`, summary].filter(Boolean).join('\n');
  const laws = (setup.lists?.rules || []).map((/** @type {any} */ r) => `- ${r.name}: ${r.fields?.rule || ''}${r.fields?.cost ? ` (cost: ${r.fields.cost})` : ''}`).join('\n');
  if (forWriter) rules.push(`The author's latest changes to the Story Bible (these are true now, whatever else says otherwise):\n${recall.fit(forWriter, { room: 1200, focus, names: false }).text}`);
  if (laws) rules.push(`Rules of this world (never break them):\n${recall.fit(laws, { room: 1200, focus, names: false }).text}`);
  const digest = setup.lists ? require('./planner.cjs').digest(setup) : '';
  const longLog = [require('./memory.cjs').logText(novel, log), ...drafted].join('\n');
  const sections = facts.entries(novel, nextNumber - 1), standing = facts.changed(novel, nextNumber - 1, { secrets: true });
  return { focus, digest, longLog, card, later, changes, sections, standing, guide: guideText, planned: guide?.chapter.scenes || [], title: setup.title || novel.title(), brief, rules: rules.join('\n\n'), codex: codexEntries, exemplars, summary, logText, prevText, nextNumber };
}

/**
 * Cuts a beat at the last paragraph break that keeps it at most `max` words (never below half of it; a beat without a
 * break in reach stays whole). @param {string} text @param {number} max
 */
function trimBeat(text, max) {
  if (countWords(text) <= max) return text;
  const parts = text.split(/(\n\s*\n)/);
  let keep = '';
  for (let k = 0; k < parts.length; k += 2) {
    const next = keep + (k ? parts[k - 1] : '') + parts[k];
    if (countWords(next) > max) break;
    keep = next;
  }
  return countWords(keep) >= max / 2 ? keep.replace(/\s+$/, '') : text;
}

/** Fade to black (ADR 069): only what the planner and the local writer are told changes; the scene stays marked "sexual". */
const FADE_PLAN = 'SEXUAL SCENES FADE TO BLACK (the author\'s wish): a scene that leads to sex closes before anything explicit happens. Its beats show what leads there, the feelings and what changes between the characters, then the moment the scene cuts away, and after it (the morning, the consequences) if the chapter needs it. The "mature" value of such a scene is still "sexual".';
const FADE_WRITE = 'FADE TO BLACK: never describe sex or sexual touch. When the scene gets there, end it with a closing door, a cut away or the next morning.';

/** The text up to the paragraph that becomes explicit, or null when nothing does. @param {string} text */
function fadeCut(text) {
  const parts = text.split(/(\n\s*\n)/);
  const at = parts.findIndex(p => minorGate.isSexual(p));
  return at < 0 ? null : parts.slice(0, at).join('').trimEnd();
}

/** The chapter length the author set in the novel's settings (default 2,500–3,500) and its middle. @param {any} novel */
function lengthOf(novel) {
  const ns = novel.settings || {};
  const lo = Number(ns.chapterMin) || 2500, hi = Math.max(lo, Number(ns.chapterMax) || 3500);
  return { lo, hi, total: Math.round((lo + hi) / 2 / 100) * 100 };
}

/**
 * Scales the beats so the chapter adds up to its length when the plan is outside it (live check 2026-12-14: the
 * director asked for 8 × 600 words for a 3,000-word chapter, and the writer followed). Each beat stays 250–1,500 words.
 * @param {{ goal: string, words: number }[][]} sceneBeats @param {{ lo: number, hi: number, total: number }} len
 */
function fitLength(sceneBeats, { lo, hi, total }) {
  const sum = sceneBeats.flat().reduce((a, b) => a + b.words, 0);
  if (!sum || (sum >= lo && sum <= hi)) return sceneBeats;
  const k = total / sum;
  return sceneBeats.map(bs => bs.map(b => ({ ...b, words: Math.max(250, Math.min(1500, Math.round(b.words * k / 10) * 10)) })));
}

/** @param {any} s @param {number} i @param {number} n */
function cardText(s, i, n) {
  return [`Scene ${i + 1} of ${n}: ${s.summary}`, s.pov && `POV: ${s.pov}`, s.place && `Place: ${s.place}`, (s.cast || []).length && `Cast: ${s.cast.join(', ')}`,
    s.goal && `Goal: ${s.goal}`, s.conflict && `Conflict: ${s.conflict}`, s.turn && `Turn: ${s.turn}`].filter(Boolean).join('\n');
}

/**
 * Drafts the next chapter. Returns the draft; saves nothing in the book. With `deps.checkpoint`, the state is saved
 * after every beat, and a later call resumes after the last saved beat without a new plan (overnight runs survive a
 * crash or a restart; HANDOFF Part 4 item 15).
 * @param {any} novel
 * `only` (redoBeat): the checkpoint's next beat is written and returned alone; `rest` is what follows it in its scene.
 * `head`: how the part begins already, and `peek`: only look which words could come next (ADR 143).
 * @param {{ note?: string, pending?: any[], only?: { rest: string, head?: string, peek?: boolean } | null }} opts
 * @param {{ direct: (o: any) => Promise<any>, write: (req: any) => Promise<string>, helper?: ((t: string) => Promise<any>) | undefined, model: string,
 *   template?: string | undefined, signal?: AbortSignal | undefined, onStage?: ((msg: string) => void) | undefined, onContext?: ((c: any) => void) | undefined, checkpoint?: { load: () => any, save: (s: any) => void },
 *   references?: { forScene: (s: { text: string, names: string[], adult: boolean }) => { title: string, author: string, text: string, tokens: number, why: string }[] } | null,
 *   fade?: boolean | undefined, craft?: ((o: { text: string, names: string[] }) => string) | undefined,
 *   peek?: (req: any) => Promise<{ word: string, share: number }[]>, window?: number | undefined, voice?: string | undefined, phase?: (role: 'writer' | 'helper' | 'director', o?: { voice?: boolean }) => Promise<{ swapped: boolean, ms: number, model: string }> }} deps
 */
async function draftChapter(novel, { note = '', pending = [], only = null } = {}, deps) {
  const { direct, write, helper, model, signal, onStage } = deps;
  const ctx = context(novel, pending);
  const template = deps.template || pb.templateFor(model);
  // ADR 044: what this writer model keeps repeating (learned from its earlier drafts) is banned too; the novel's names never are.
  const learn = require('../ai/slopLearn.cjs');
  const learned = learn.bans(novel, model);
  const names = ctx.codex.flatMap((/** @type {any} */ c) => [c.name, ...(c.aliases || [])]).filter(Boolean);
  const cp = deps.checkpoint;
  /** @type {any} */
  let state = cp?.load() || null;
  const plan = state?.plan || await makePlan();
  if (!state) { state = { version: 1, plan, cardId: ctx.card?.id || null, scenes: [], beats: [], recent: ctx.prevText ? `${ctx.prevText}\n\n` : '', sceneStart: '' }; cp?.save(state); }
  else if (!only) onStage?.(`Resuming after ${state.scenes.length} scene(s) and ${state.beats.length} beat(s)`);
  return writeScenes(plan);

  async function makePlan() {
  await deps.phase?.('director');
  onStage?.('Planning the scenes');
  // the chapter length the author set (Settings of the novel), so the beats add up to it (live check 2026-12-14)
  const { lo, hi, total } = lengthOf(novel);
  const sc = [Math.max(1, Math.round(total / 1800)), Math.max(2, Math.ceil(total / 1100))];
  const en = (/** @type {number} */ x) => x.toLocaleString('en');
  // how strong scenes like these work (ADR 063); not canon, so the canon check does not see it
  const notes = deps.craft?.({ text: [ctx.guide, ctx.card && `${ctx.card.title}\n${ctx.card.synopsis || ''}`, note].filter(Boolean).join('\n'), names }) || '';
  const craft = notes && `HOW STRONG SCENES LIKE THESE WORK (craft notes from published web novels). Use what fits in the goals, turns and beats; everything above wins:\n${notes}`;
  const rest = [    ctx.changes && `THE AUTHOR'S OWN CHANGES TO THE STORY BIBLE (newer than the brief; where they disagree, these win):\n${ctx.changes}`,
    ctx.standing && `HOW THINGS STAND BEFORE THIS CHAPTER (newer than the Story Bible; what is secret there is secret here):\n${ctx.standing}`,
    ctx.guide && `THE AUTHOR'S STORY OUTLINE (the guideline, so the book doesn't drift). Every scene card together must make everything THIS CHAPTER AS PLANNED says must happen, happen in this chapter, in a way and order that feel natural from where the story really is (what has happened so far wins over the plan). ${ctx.planned.length ? 'Its scenes are already worked out: return exactly one scene card for each of them, in their order, keep what happens, who is there, where, the turn and the steps, and spread the steps over the beats. Only details, small obstacles and texture are yours.' : 'The scenes, obstacles and details are yours.'} Leave the next chapter's events for the next chapter, but make them possible:\n${ctx.guide}`,
    !ctx.guide && ctx.card && `THIS CHAPTER'S PLAN CARD (follow it: the scenes must make these things happen, in this chapter): “${ctx.card.title}” — ${ctx.card.synopsis || ''}`,
    ctx.later && `PLANNED FOR LATER CHAPTERS (don't make these happen in this chapter, and don't make them impossible):\n${ctx.later}`,
    note.trim() && `AUTHOR'S NOTE FOR THIS CHAPTER: ${note.trim()}`,
    craft,
    deps.fade && FADE_PLAN,
    `LENGTH: about ${en(total)} words in total (${en(lo)}–${en(hi)}), so ${ctx.planned.length || `${sc[0]}–${sc[1]}`} scene${ctx.planned.length === 1 ? '' : 's'}; the beats' words must add up to that.`,
    'Return JSON: "title"; "scenes": the scene cards, each with "summary", "pov", "place", "goal", "conflict", "turn", "cast" (names as in the Story Bible), "mature" ("none", "violence" or "sexual"), "words" (target), and "beats": 2–4 beats, each {"goal": what happens in it, "words": 400–700}; and "inventions": what you invented that later chapters must remember (may be empty).'].filter(Boolean).join('\n\n');
  // The brief, the log and the notes about this chapter share the room that is left (ADR 130); 2,500 tokens stay free for the plan itself, which goes back in for the canon check.
  const room = Math.max(6000, Math.floor(((deps.window || NUM_CTX) - 4096 - 2500 - pb.estTokens(DIRECTOR_SYSTEM) - pb.estTokens(rest)) * 3.5));
  const focus = [note, ctx.focus].join('\n');
  const sheets = ctx.digest && ctx.brief.length + ctx.digest.length + ctx.logText.length > room ? recall.about(ctx.digest, focus, Math.floor(room * 0.25)) : ctx.digest;
  const logRoom = Math.floor(room * 0.3), log = ctx.logText.length <= logRoom || ctx.logText.length + ctx.brief.length + sheets.length <= room ? ctx.logText : recall.fit(ctx.longLog, { room: logRoom, focus, recent: 5, names: false }).text;
  const brief = recall.fit(ctx.brief, { room: Math.max(2000, room - sheets.length - log.length), focus, heart: ['Voice'] }).text;
  const prompt = [`Plan chapter ${ctx.nextNumber} of "${ctx.title}".`, `WRITING BRIEF:\n${brief}`, sheets && `THE PLAN'S FULL NOTES ON WHO AND WHAT THIS CHAPTER IS ABOUT (canon; secrets in them are for you, not for the reader yet):\n${sheets}`,
    `WHAT HAS HAPPENED SO FAR:\n${log || '(nothing yet: this is the first chapter)'}`, rest].filter(Boolean).join('\n\n');
  // room for as many cards as the author's outline has scenes
  const schema = ctx.planned.length ? { ...CARD_SCHEMA, properties: { ...CARD_SCHEMA.properties, scenes: { ...CARD_SCHEMA.properties.scenes, minItems: ctx.planned.length, maxItems: ctx.planned.length } } } : CARD_SCHEMA;
  let first = await direct({ guard: { purpose: 'scene-cards' }, system: DIRECTOR_SYSTEM, prompt, schema, kind: 'plan', signal });
  const valid = (/** @type {any} */ p) => p && Array.isArray(p.scenes) && p.scenes.length;
  // The author's scenes are followed one by one (ADR 121): a plan with another number of scenes is asked for once more.
  if (valid(first) && ctx.planned.length && first.scenes.length !== ctx.planned.length) {
    onStage?.('The plan left the scenes of your outline; asking again');
    const again = await direct({ guard: { purpose: 'scene-cards' }, system: DIRECTOR_SYSTEM, schema, kind: 'plan', signal,
      prompt: `${prompt}\n\nYour last plan had ${first.scenes.length} scene cards. The author's outline has ${ctx.planned.length} scenes: return exactly one card for each, in their order.` });
    if (valid(again)) first = again;
  }
  if (!valid(first)) throw new Error('The director returned no scene cards. Try again, or plan the chapter by hand.');
  // The canon check (ADR 045): contradictions are sent back once to be fixed; the rest of the plan stays as it was.
  const conflicts = await checkCanon(first, craft ? prompt.replace(`${craft}\n\n`, '') : prompt);
  let plan = first;
  if (conflicts.length) {
    onStage?.(`Fixing ${conflicts.length} canon conflict(s) in the scene plan`);
    const fixed = await direct({ guard: { purpose: 'scene-cards' }, system: DIRECTOR_SYSTEM, kind: 'plan', signal, schema,
      prompt: `${prompt}\n\nYOUR FIRST PLAN:\n${JSON.stringify({ title: first.title, scenes: first.scenes })}\n\nA CANON CHECK FOUND THESE CONTRADICTIONS IN IT:\n${conflicts.map((/** @type {any} */ c) => `- ${c.scene ? `Scene ${c.scene}: ` : ''}${c.problem} Fix: ${c.fix}`).join('\n')}\n\nReturn the whole plan again with these fixed. Keep everything else, including your inventions.` });
    if (valid(fixed)) plan = fixed;
  }
  if (ctx.planned.length && plan.scenes.length !== ctx.planned.length) plan.inventions = [`the plan has ${plan.scenes.length} scene${plan.scenes.length === 1 ? '' : 's'}, your outline has ${ctx.planned.length}: check that nothing is missing`, ...(Array.isArray(plan.inventions) ? plan.inventions : [])];
  plan.canonFixed = conflicts.map((/** @type {any} */ c) => c.problem);
  return plan;
  }

  /** The contradictions a second call finds between the scene cards and canon; none when the check fails. @param {any} plan @param {string} canonPrompt */
  async function checkCanon(plan, canonPrompt) {
  onStage?.('Checking the scene plan against the Story Bible');
  try {
    const r = await direct({ guard: { purpose: 'canon-check' }, system: CHECK_SYSTEM, kind: 'plan', signal, schema: CHECK_SCHEMA,
      prompt: `THE CANON:\n${canonPrompt.replace(/\n\nReturn JSON:[\s\S]*$/, '')}\n\nTHE SCENE CARDS TO CHECK:\n${JSON.stringify(plan.scenes.map((/** @type {any} */ s, /** @type {number} */ i) => ({ scene: i + 1, summary: s.summary, pov: s.pov, place: s.place, cast: s.cast, goal: s.goal, conflict: s.conflict, turn: s.turn, beats: (s.beats || []).map((/** @type {any} */ b) => b.goal) })))}\n\nReturn JSON: {"conflicts": [{"scene": its number, "problem": which card contradicts which canon fact, "fix": the smallest change that keeps the scene}]}; an empty list when nothing contradicts the canon.` });
    return Array.isArray(r?.conflicts) ? r.conflicts.filter((/** @type {any} */ c) => c && c.problem).slice(0, 8) : [];
  } catch (e) {
    if (/** @type {any} */ (e).cancelled || signal?.aborted) throw e;
    onStage?.('The canon check failed; going on with the plan as it is');
    return [];
  }
  }

  /** @param {any} plan */
  async function writeScenes(plan) {
  const bible = minorGate.bibleFrom(novel);
  const sceneBeats = fitLength(plan.scenes.map((/** @type {any} */ s) => pb.beats(s)), lengthOf(novel));
  /** @type {{ role: string, model: string, ms: number }[]} */
  const swaps = [];
  // One model at a time (HANDOFF Part 4 P0 item 4): only switch when the role changes.
  let role = '';
  // "preset voice: no" in the chapter note or a scene's card: that scene is written without the voice (C8)
  const { optOut } = require('../voice/novelVoice.cjs');
  let plainVoice = false;
  const switchTo = async (/** @type {'writer' | 'helper'} */ want) => {
    const key = want === 'writer' && plainVoice ? 'writer:plain' : want;
    if (role === key) return;
    role = key;
    const r = await deps.phase?.(want, want === 'writer' && deps.voice ? { voice: !plainVoice } : {});
    if (r?.swapped) swaps.push({ role: want, model: r.model, ms: r.ms });
  };
  let recent = state.recent;
  const scenes = [...state.scenes];
  // a harmless scene can follow an explicit chapter, and the writer reads the end of it: then the call is private too
  const firewall = guard.Firewall.forNovel(novel);
  for (const [i, s] of plan.scenes.entries()) {
    if (i < state.scenes.length) continue;   // finished before a restart
    const level = s.mature, goals = sceneBeats[i] || [];
    const card = cardText(s, i, plan.scenes.length);
    plainVoice = !!deps.voice && (optOut(note) || optOut([card, ...(s.beats || []).map((/** @type {any} */ b) => b?.goal || '')].join('\n')));
    if (plainVoice) onStage?.(`Scene ${i + 1}: written without the preset voice, as asked`);
    const about = [card, ...goals.map((/** @type {any} */ b) => b.goal), pb.tail(recent, 2500)].join('\n'), own = require('./moduleFacts.cjs').select(ctx.sections, { text: about, names: ctx.codex });
    const picked = [...require('./codex.cjs').select(ctx.codex, { text: about, chapter: ctx.nextNumber, budget: pb.LIMITS.codex - own.tokens }), ...own.rows.map(r => ({ ...r, text: '' }))];
    const codex = [...picked.filter(r => r.included && r.text).map(r => ({ name: r.name, text: r.text.replace(/^### .*\n/, '') })), ...own.codex];
    const isPrivate = level !== 'none' && level !== 'violence';
    const fade = !!deps.fade && isPrivate;
    const told = fade ? `${FADE_WRITE}\n\n${card}` : card;   // the gates keep reading the card itself
    // passages from the author's reference library that fit this scene, chosen once per scene (ADR 063)
    /** @type {{ id?: number, title: string, author: string, text: string, tokens: number, why: string }[]} */
    let refs = [];
    try { refs = deps.references?.forScene({ text: [card, ...goals.map((/** @type {any} */ b) => b.goal)].join('\n'), names: [...names, ...(s.cast || []).map(String)], adult: isPrivate && !fade }) || []; } catch (e) { onStage?.(`Writing without reference passages: ${/** @type {Error} */ (e).message}`); }
    const references = refs.map(r => r.text);
    // What the writer really saw, for the review ("Why this example?"): only passages that fitted, never their text
    /** @type {Map<any, any>} */
    const shown = new Map((state.beats.length ? state.shown || [] : []).map((/** @type {any} */ r) => [r.id, r]));
    const show = (/** @type {number[]} */ at) => { for (const k of at) { const ref = refs[k]; if (!ref) continue; const { text: _t, ...r } = ref; shown.set(r.id, r); } };
    if (!state.beats.length) state.sceneStart = recent;
    const before = state.sceneStart;
    const gate = async (/** @type {'before'|'after'} */ stage, output = '', quick = false, prior = recent) => {
      const r = await minorGate.check({ level, stage, cast: s.cast || [], bible, card, prior: pb.tail(prior, 2000), output, helper, quick });
      if ((isPrivate && !quick) || !r.ok) minorGate.record(novel, r.event);
      if (!r.ok) throw appError('MINOR_GATE', r.message);
    };
    // Helper work is batched around the writer phase: the full check (with the helper) once before the scene and
    // once after it on the whole scene; between beats the bible and word checks run without the helper.
    if (isPrivate) { await switchTo('helper'); await gate('before'); }
    await switchTo('writer');
    /** @type {any[]} */
    const beats = [...state.beats];
    for (const [j, b] of goals.entries()) {
      if (j < beats.length) continue;   // written before a restart
      if (signal?.aborted) throw cancelled();
      await gate('before', '', true);
      const next = goals[j + 1]?.goal || sceneBeats[i + 1]?.[0]?.goal || 'The end of the chapter.';
      const generate = Math.max(1500, Math.min(2500, Math.ceil(b.words * 2.5)));
      const built = pb.build({ rules: ctx.rules, card: `${told}\n\nThis beat (${j + 1} of ${goals.length}): ${b.goal}. About ${b.words} words.`, nextBeat: next,
        codex, summary: ctx.summary, exemplars: ctx.exemplars, references, recent, template, numCtx: NUM_CTX, generate });
      show(built.shown);
      onStage?.(`Scene ${i + 1} of ${plan.scenes.length}, beat ${j + 1} of ${goals.length}`);
      // Context Inspector (ADR 014): every block of this call, its tokens and why it is there
      const saw = { tokens: built.tokens, generate, numCtx: NUM_CTX, sections: built.sections, dropped: built.dropped, references: refs.filter((_r, k) => built.shown.includes(k)).map(({ text: _t, ...r }) => r) };
      deps.onContext?.({ call: `Scene ${i + 1}, beat ${j + 1}`, model, ...saw, codex: picked.map(({ text: _t, ...r }) => r) });
      const head = only?.head || '', prompt = built.prompt + (head.startsWith(built.lead) ? head.slice(built.lead.length) : head);
      if (only?.peek) return /** @type {any} */ (await deps.peek?.({ prompt, private: isPrivate || firewall.match(prompt) != null, signal, options: { num_ctx: NUM_CTX } }));
      let out = String(await write({ prompt, tokens: built.tokens, raw: true, private: isPrivate || firewall.match(prompt) != null, signal, bans: learned, names,
        options: { num_ctx: NUM_CTX, num_predict: Math.max(300, generate - pb.estTokens(head)), ...SAMPLER, stop: STOP } }) || '');
      if (head) { if (!out.trim()) throw appError('DRAFT_EMPTY', 'The writer had nothing to add after that word. The version you had is still there.'); out = head + out; }
      else if (out.trim()) out = built.lead + out.replace(/^\s+/, built.lead ? '' : out.match(/^\s+/)?.[0] || '');
      await gate('after', out, true);   // a blocked beat throws here: its text is never kept
      let faded = false;
      const fadeOut = () => {
        const kept = fade ? fadeCut(out) : null;
        if (kept === null) return;
        out = kept; faded = true;
        onStage?.(`Scene ${i + 1}, beat ${j + 1}: faded to black where it became explicit`);
      };
      fadeOut();
      // Local models often end a beat early (an end token after a paragraph or two), which made chapters come out at a
      // third of their length (live check, ADR 037). A beat well short of its length is continued from where it
      // stopped, at most twice; each part goes through the gate like a beat of its own.
      for (let more = 0; !faded && more < 2 && countWords(out) < b.words * 0.6; more++) {
        if (signal?.aborted) throw cancelled();
        const want = b.words - countWords(out);
        const again = pb.build({ rules: ctx.rules, card: `${told}\n\nThis beat (${j + 1} of ${goals.length}): ${b.goal}. About ${want} more words; carry on from where the text stops.`, nextBeat: next,
          codex, summary: ctx.summary, exemplars: ctx.exemplars, references, recent: recent + out, template, numCtx: NUM_CTX, generate });
        show(again.shown);
        onStage?.(`Scene ${i + 1} of ${plan.scenes.length}, beat ${j + 1}: carrying on (${countWords(out)} of about ${b.words} words)`);
        const part = String(await write({ prompt: again.prompt, tokens: again.tokens, raw: true, private: isPrivate || firewall.match(again.prompt) != null, signal, bans: learned, names,
          options: { num_ctx: NUM_CTX, num_predict: generate, ...SAMPLER, stop: STOP } }) || '');
        await gate('after', part, true, recent + out);
        if (countWords(part) < 20) break;   // the writer has nothing more for this beat
        out += again.lead ? again.lead + part.replace(/^\s+/, '') : /^\s/.test(part) || /\s$/.test(out) ? part : ` ${part}`;
        fadeOut();
      }
      // Local writers often run on past the beat (a 3,000-word chapter came out at 5,000; live check 2026-12-14): a beat
      // far over its length ends at the last paragraph break before 1.35 × its words; the next beat carries on from there.
      // With a head (other words, ADR 143) only the new text may be cut: the author kept what stands before it. A fade has set the end already.
      if (!head) out = trimBeat(out, b.words * 1.35);
      else if (!faded) out = head + trimBeat(out.slice(head.length), Math.max(b.words / 3, b.words * 1.35 - countWords(head)));
      if (level === 'sexual') guard.registerExplicit(novel, out);
      recent += out;
      beats.push({ goal: b.goal, text: out, words: countWords(out), model, provenance: 'ai-generated',
        saw: { ...saw, codex: picked.filter(r => r.included).map(({ text: _t, ...r }) => r) } });   // for the review: what this part was written from (ADR 154)
      Object.assign(state, { beats, recent, shown: [...shown.values()] });
      cp?.save(state);   // atomic: a crash from here on loses nothing up to this beat
      if (only) break;
    }
    const sceneText = (beats.map(b => b.text).join('') + (only?.rest || '')).trim();
    if (isPrivate) { await switchTo('helper'); await gate('after', sceneText, false, before); }   // blocked: the whole draft is dropped
    if (only) return { beat: beats.at(-1), voice: deps.voice || '', title: String(plan.title || '') };
    recent = `${recent.trimEnd()}\n\n`;   // the next scene starts a new paragraph (nothing pre-filled)
    scenes.push({ summary: s.summary, mature: level, ...(fade ? { fade } : {}), cast: s.cast || [], beats, text: sceneText, ...(shown.size ? { references: [...shown.values()] } : {}) });
    Object.assign(state, { scenes, beats: [], shown: [], recent });
    cp?.save(state);
  }
  const text = scenes.map(s => s.text).join('\n\n* * *\n\n');
  try { learn.record(novel, model, text); } catch { /* learning is a nicety: never fail a draft for it */ }
  // What the plan added beyond canon, for the author's review: its own list and cast names the codex doesn't know.
  const known = ctx.codex.flatMap((/** @type {any} */ c) => [c.name, ...(c.aliases || [])]).map((/** @type {string} */ n) => String(n).toLowerCase());
  const isKnown = (/** @type {string} */ n) => known.some((/** @type {string} */ k) => k === n.toLowerCase() || k.split(' ')[0] === n.toLowerCase().split(' ')[0]);
  const newNames = [...new Set(plan.scenes.flatMap((/** @type {any} */ s) => s.cast || []).map(String).filter((/** @type {string} */ n) => n.trim() && !isKnown(n)))];
  const canonRisks = [...(Array.isArray(plan.inventions) ? plan.inventions.map(String) : []), ...newNames.map(n => `new character: ${n}`)];
  return { title: String(plan.title || `Chapter ${ctx.nextNumber}`), scenes, text, words: countWords(text), model, voice: deps.voice || '', swaps, cardId: state.cardId ?? ctx.card?.id ?? null, canonRisks, canonFixed: plan.canonFixed || [],
    plan: { title: plan.title, scenes: plan.scenes }, note };   // kept with the draft, so one part can be written again (ADR 132)
  }
}

/**
 * Writes one part of a staged draft again (ADR 132): the draft's own plan, the text before the part as the author has
 * it now (without rejected parts), and the same gates as the first time. Changes nothing; staging.addVersion keeps it.
 * @param {any} novel @param {any} draft @param {string} beatId @param {{ pending?: any[], from?: { start: number, word: string }, peek?: boolean }} opts
 *   from: keep the part up to this word and go on after another one (ADR 143) @param {any} deps as for draftChapter
 */
async function redoBeat(novel, draft, beatId, { pending = [], from, peek = false } = {}, deps) {
  const i = draft.scenes.findIndex((/** @type {any} */ s) => s.beats.some((/** @type {any} */ b) => b.id === beatId));
  if (i < 0) throw appError('BAD_DRAFT', 'That part of the draft could not be found.');
  if (!draft.plan?.scenes?.[i]) throw appError('DRAFT_OLD', 'This draft was made with an older version of Inkwright, which did not keep its scene plan. Its parts can’t be written again; draft the chapter again instead.');
  const text = (/** @type {any[]} */ beats) => beats.filter(b => b.decision !== 'rejected').map(b => b.text).join('');
  const beats = draft.scenes[i].beats, j = beats.findIndex((/** @type {any} */ b) => b.id === beatId);
  const head = from ? cutAt(beats[j].text, from.start).before + from.word : '';
  if (from && !peek && !/^[\p{L}\p{N}](?:[\p{L}\p{N}’'-]{0,38}[\p{L}\p{N}])?$/u.test(from.word)) throw appError('BAD_WORD', 'That is not a single word.');
  const { prevText } = context(novel, pending);
  const sceneStart = [prevText, ...draft.scenes.slice(0, i).map((/** @type {any} */ s) => text(s.beats).trim())].filter(Boolean).map(t => `${t}\n\n`).join('');
  const state = { version: 1, plan: draft.plan, cardId: draft.cardId || null, scenes: draft.scenes.slice(0, i), beats: beats.slice(0, j), shown: [], sceneStart, recent: sceneStart + text(beats.slice(0, j)) };
  return draftChapter(novel, { note: draft.note || '', pending, only: { rest: text(beats.slice(j + 1)), head, peek } }, { ...deps, checkpoint: { load: () => state, save: () => {} } });
}

/** The text before a word, and the word that begins there. @param {string} text @param {number} start */
function cutAt(text, start) {
  const word = Number.isInteger(start) && start >= 0 && !/[\p{L}\p{N}]/u.test(text[start - 1] || '') ? text.slice(start).match(/^[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/u)?.[0] : '';
  if (!word) throw appError('BAD_WORD', 'There is no word at that place. The part may have changed; pick the word again.');
  return { before: text.slice(0, start), word };
}

/**
 * Other words the writer considered at a place in a part (ADR 143): the same prompt as when the part is written, then its text up to there.
 * @param {any} novel @param {any} draft @param {string} beatId @param {number} start @param {any} deps @param {{ pending?: any[] }} [opts]
 * @returns {Promise<{ word: string, list: { word: string, share: number }[] }>}
 */
async function wordsAt(novel, draft, beatId, start, deps, opts = {}) {
  const b = draft.scenes.flatMap((/** @type {any} */ s) => s.beats).find((/** @type {any} */ x) => x.id === beatId);
  const { word } = cutAt(String(b?.text || ''), start);
  return { word, list: await redoBeat(novel, draft, beatId, { ...opts, from: { start, word: '' }, peek: true }, deps) };
}

/**
 * The local writer: Ollama raw completion. A private (sexual) beat only goes to Ollama on this PC with a model whose
 * weights are installed here (Part 4 P0 item 5).
 * @param {{ host: string, model: string, generate?: typeof import('../ai/providers/ollama.cjs').generate | undefined, tags?: ((host: string) => Promise<any[]>) | undefined, onToken?: ((t: string) => void) | undefined }} o
 */
function localWriter({ host, model, generate, tags, onToken }) {
  const ollama = require('../ai/providers/ollama.cjs');
  return async (/** @type {{ prompt: string, options: any, private?: boolean, signal?: AbortSignal }} */ req) => {
    await onlyHere(req, { host, model, tags });
    const r = await (generate || ollama.generate)(host, { model, prompt: req.prompt, options: req.options, signal: req.signal, onToken });
    return r.text;
  };
}
/** The words the local writer considers next; an explicit scene is as private here (ADR 143). @param {{ host: string, model: string, tags?: ((host: string) => Promise<any[]>) | undefined }} o */
const localPeek = ({ host, model, tags }) => async (/** @type {{ prompt: string, options: any, private?: boolean, signal?: AbortSignal }} */ req) => {
  await onlyHere(req, { host, model, tags });
  return require('../ai/providers/ollama.cjs').nextWords(host, { model, prompt: req.prompt, options: req.options, signal: req.signal });
};
/** Refuses an explicit scene unless the model runs on this PC. @param {{ private?: boolean | undefined }} req @param {{ host: string, model: string, tags?: ((host: string) => Promise<any[]>) | undefined }} o */
async function onlyHere(req, { host, model, tags }) {
  const ollama = require('../ai/providers/ollama.cjs');
  if (req.private) {
    if (!ollama.isLocalHost(host)) throw appError('MATURE_REMOTE', `This scene, or the text it follows, is explicit, and Ollama is set to ${host}, which is not this PC. Explicit scenes are only written by Ollama on this PC (http://127.0.0.1:11434).`);
    if (/cloud/i.test(model) || !ollama.isLocalModel(await (tags || ollama.tags)(host), model)) throw appError('MATURE_REMOTE', `This scene, or the text it follows, is explicit, and “${model}” isn't a model downloaded to this PC. Pick a downloaded writer model in Settings › AI.`);
  }
}

/** Refuses an explicit scene unless KoboldCpp runs on this PC. @param {{ private?: boolean | undefined }} req @param {string} host */
function koboldHere(req, host) {
  if (req.private && !require('../ai/providers/ollama.cjs').isLocalHost(host)) throw appError('MATURE_REMOTE', `This scene, or the text it follows, is explicit, and KoboldCpp is set to ${host}, which is not this PC. Explicit scenes are only written on this PC (http://127.0.0.1:5001).`);
}
/** The words KoboldCpp considers next (ADR 143). @param {{ host: string }} o */
const koboldPeek = ({ host }) => async (/** @type {{ prompt: string, options: any, private?: boolean, signal?: AbortSignal }} */ req) => {
  koboldHere(req, host);
  return require('../ai/providers/koboldcpp.cjs').nextWords(host, { prompt: req.prompt, options: req.options, signal: req.signal });
};
/**
 * The KoboldCpp writer (optional backend): DRY, XTC and the slop-phrase ban while it writes. Explicit beats only go
 * to a KoboldCpp on this PC (it runs a GGUF file from this PC's disk, so the model is local by construction).
 * Learned bans and the novel's names come with each request; `sampler` is the author's choice ('auto' = Adaptive-P when
 * KoboldCpp has it, 'classic' = DRY + XTC; ADR 044).
 * @param {{ host: string, sampler?: string | undefined, generate?: typeof import('../ai/providers/koboldcpp.cjs').generate | undefined, onToken?: ((t: string) => void) | undefined }} o
 */
function koboldWriter({ host, sampler = 'auto', generate, onToken }) {
  const kobold = require('../ai/providers/koboldcpp.cjs');
  return async (/** @type {{ prompt: string, options: any, private?: boolean, signal?: AbortSignal, bans?: string[], names?: string[] }} */ req) => {
    koboldHere(req, host);
    const options = { ...req.options, extra_bans: req.bans || [], names: req.names || [], sampler };
    return (await (generate || kobold.generate)(host, { prompt: req.prompt, options, signal: req.signal, onToken })).text;
  };
}

/**
 * Who plans the scene cards (ADR 037): 'auto' follows the backend (Claude when signed in, else this PC's Ollama),
 * 'claude', or 'local' with its own model ('' = the writer model, 'koboldcpp' = KoboldCpp's model).
 * @param {any} s settings @returns {{ via: 'claude' | 'local', model?: string, kobold: boolean }}
 */
function directorOf(s) {
  const want = s.director === 'claude' || s.director === 'local' ? s.director : s.backend === 'ollama' ? 'local' : 'claude';
  if (want === 'claude') return { via: 'claude', kobold: false };
  if (s.directorModel === 'koboldcpp' && s.writerBackend === 'koboldcpp') return { via: 'local', model: 'KoboldCpp', kobold: true };
  return { via: 'local', model: (s.directorModel !== 'koboldcpp' && s.directorModel) || s.ollamaModel, kobold: false };
}

/** The same settings with a director on this PC, for when Claude's usage limit is reached (ADR 065). @param {any} s */
const localDirectorSettings = s => ({ ...s, director: 'local', directorModel: s.directorModel || (s.writerBackend === 'koboldcpp' && !s.ollamaModel ? 'koboldcpp' : '') });

/** A chat prompt in the model's template, for KoboldCpp's raw completion. @param {string} template @param {string} system @param {string} prompt */
function chatPrompt(template, system, prompt) {
  return template === 'chatml'
    ? `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${prompt}<|im_end|>\n<|im_start|>assistant\n`
    : `[INST] ${system}\n\n${prompt} [/INST]`;
}

/**
 * The real dependencies from the app settings: the director through llm.complete (Claude, or Ollama in local-only
 * mode, both behind claudeGuard), the writer and helper on this PC's Ollama, one model loaded at a time.
 * The inject object is for tests.
 * @param {any} s settings
 * `kobold` is the KoboldCpp runner (ADR 036); `localDirector` says the director runs on this PC's Ollama (not Claude).
 * @param {{ ensure?: any, generate?: any, chat?: any, tags?: any, unloadAll?: (host: string) => Promise<string[]>, complete?: (o: any) => Promise<{ value: any }>, onStage?: (m: string) => void, onSwap?: (x: any) => void, onToken?: ((t: string) => void) | undefined, onContext?: (c: any) => void, signal?: AbortSignal, kobold?: any, localDirector?: boolean, voice?: { active: boolean, name: string, lora: string, loramult: number, ollamaModel: string } | null, references?: any, craft?: any }} [inject]
 */
function realDeps(s, { ensure, generate, chat, tags, complete, unloadAll, onStage, onSwap, onToken, onContext, signal, kobold, localDirector, voice, references, craft } = {}) {
  // a preset voice (ADR 060, C8): KoboldCpp loads the adapter with --lora; an Ollama voice is its own model
  const v = voice?.active ? voice : null;
  if (v?.ollamaModel && s.writerBackend !== 'koboldcpp') s = { ...s, ollamaModel: v.ollamaModel };
  const host = s.ollamaHost;
  const fade = s.matureScenes === 'fade';
  const dir = directorOf(s);
  const onLocal = localDirector ?? (dir.via === 'local' && !dir.kobold);
  const ask = complete || require('../ai/llm.cjs').complete;
  const window = dir.via === 'local' ? Number(s.numCtx) || NUM_CTX : 180000;   // how much the planning model reads
  const directLLM = async (/** @type {any} */ o) => (await ask({ ...o, onStage, via: dir.via, ...(dir.via === 'local' ? { model: dir.model } : {}) })).value;
  if (s.writerBackend === 'koboldcpp') {
    // KoboldCpp holds the writer; Ollama only runs the helper, and is emptied while KoboldCpp writes (one model on the card)
    const helperModel = s.helperModel || s.ollamaModel;
    const residency = require('../ai/residency.cjs');
    const ensureH = ensure || residency.ensureOnly;
    const free = unloadAll || residency.unloadAll;
    // A KoboldCpp model picked in Settings means Inkwright runs KoboldCpp itself: started for the writer, stopped
    // whenever Ollama needs the card. Without one, KoboldCpp is the author's own and is left alone.
    const managed = !!s.koboldModel;
    const kr = managed ? (kobold || require('../ai/koboldRun.cjs').shared()) : null;
    const kHost = s.koboldHost || 'http://127.0.0.1:5001';
    const name = managed ? require('path').basename(String(s.koboldModel)) : 'KoboldCpp';
    const stopKobold = async () => { if (kr && await kr.stop(kHost)) { onStage?.('Stopped KoboldCpp to free the graphics card'); return true; } return false; };
    return {
      window: dir.kobold ? Number(s.koboldContext) || NUM_CTX : window,
      model: managed ? `KoboldCpp (${name}${v?.lora ? ` + ${v.name}` : ''})` : 'KoboldCpp', voice: v?.lora ? v.name : '', template: s.koboldTemplate === 'chatml' ? 'chatml' : 'mistral', signal, onStage, onContext, references, craft, fade,
      phase: async (/** @type {'writer'|'helper'|'director'} */ role, /** @type {{ voice?: boolean }} */ po = {}) => {
        const lora = v?.lora && po.voice !== false ? { lora: v.lora, loramult: v.loramult } : {};
        const t = Date.now();
        if (role === 'director') {
          // KoboldCpp plans too: it is started (no swap later); a director on this PC's Ollama needs the card; Claude doesn't
          if (dir.kobold) { await free(host); const k = kr ? await kr.ensure({ exe: s.koboldExe, model: s.koboldModel, ...lora, host: kHost, contextsize: Number(s.koboldContext) || NUM_CTX, gpu: s.koboldGpu || 'cuda', onStage, signal }) : null; return { swapped: !!k?.started, ms: Date.now() - t, role, model: 'KoboldCpp', gpu: null }; }
          const stopped = onLocal ? await stopKobold() : false;
          return { swapped: stopped, ms: Date.now() - t, role, model: dir.via === 'local' ? String(dir.model) : 'Claude', gpu: null };
        }
        if (role === 'helper' && helperModel) {
          const stopped = await stopKobold();
          const r = await ensureH(host, helperModel, { onStage, signal });
          return { swapped: stopped || r.loadedMs > 0 || r.unloaded.length > 0, ms: Date.now() - t, role, model: helperModel, gpu: r.gpu };
        }
        const gone = await free(host);
        if (gone.length) onStage?.(`Freed the card for KoboldCpp (unloaded ${gone.join(', ')})`);
        const k = kr ? await kr.ensure({ exe: s.koboldExe, model: s.koboldModel, ...lora, host: kHost, contextsize: Number(s.koboldContext) || NUM_CTX, gpu: s.koboldGpu || 'cuda', onStage, signal }) : null;
        return { swapped: gone.length > 0 || !!k?.started, ms: Date.now() - t, role, model: lora.lora ? `KoboldCpp with the voice “${v?.name}”` : 'KoboldCpp', gpu: null };
      },
      direct: dir.kobold ? async (/** @type {any} */ o) => {
        const k = require('../ai/providers/koboldcpp.cjs');
        const tpl = s.koboldTemplate === 'chatml' ? 'chatml' : 'mistral';
        const prompt = chatPrompt(tpl, o.system || '', `${o.prompt || ''}\n\nReply with the JSON object only.`);
        let last;
        for (let i = 0; i < 2; i++) {
          const r = await (generate || k.generate)(kHost, { prompt, options: { num_ctx: Number(s.koboldContext) || NUM_CTX, num_predict: 3000, temperature: 0.7, min_p: 0.05, stop: STOP, sampler: 'classic' }, signal: o.signal || signal });
          try { return require('../ai/llm.cjs').parseJSON(r.text); } catch (e) { last = e; }
        }
        throw last;
      } : directLLM,
      write: koboldWriter({ host: s.koboldHost || 'http://127.0.0.1:5001', sampler: s.koboldSampler, generate, onToken }),
      peek: koboldPeek({ host: s.koboldHost || 'http://127.0.0.1:5001' }),
      helper: minorGate.localHelper({ host, model: helperModel, chat, signal }),
    };
  }
  if (!s.ollamaModel) throw new Error('Pick a writer model in Settings › AI (Ollama) first: the local model writes the prose.');
  const models = { writer: s.ollamaModel, helper: s.helperModel || s.ollamaModel, ...(dir.via === 'local' ? { director: dir.model } : {}) };
  return {
    window, model: models.writer, voice: v?.ollamaModel ? v.name : '', signal, onStage, onContext, references, craft, fade,
    phase: require('../ai/residency.cjs').phases(host, models, { ensure, onStage, onSwap, signal }),
    direct: directLLM,
    write: localWriter({ host, model: models.writer, generate, tags, onToken }),
    peek: localPeek({ host, model: models.writer, tags }),
    helper: minorGate.localHelper({ host, model: models.helper, chat, signal }),
  };
}

/** What the story says about who and what a text names, with the world's rules but without the plan's secrets: for a rewrite, which used to know nobody (ADR 130). @param {any} novel @param {string} text */
function factsFor(novel, text) {
  const c = context(novel), entries = c.codex.map((/** @type {any} */ e, /** @type {number} */ i) => ({ id: String(i), activation: 'mention', ...e }));
  const known = require('./codex.cjs').select(entries, { text, chapter: 0, budget: 1000 }).filter((/** @type {any} */ e) => e.included).map((/** @type {any} */ e) => e.text);
  const M = require('./moduleFacts.cjs'), ours = M.select(M.entries(novel), { text, names: c.codex }).codex.map(e => `### ${e.name}\n${e.text}`);   // which chapter it is isn't known here, so nothing that changes over the story
  return [...known, ...ours, c.rules.match(/Rules of this world[\s\S]*$/)?.[0] || ''].filter(Boolean).join('\n\n');
}

module.exports = { factsFor, lengthOf, draftChapter, redoBeat, wordsAt, localWriter, localPeek, koboldPeek, koboldWriter, realDeps, directorOf, localDirectorSettings, chatPrompt, context, CARD_SCHEMA, SAMPLER };
