// Story Setup Wizard (ADR 057): pure helpers for the renderer. Every function returns a new Blueprint and never
// changes the one it gets, so the undo stack can keep old states as they are.

/** @param {{id: string, version: number}} it */
const ref = it => ({ id: it.id, version: it.version });
const clone = (/** @type {any} */ x) => structuredClone(x);

/** Where a step's choice lives in the Blueprint (null: the step has no single-card pick yet). */
export const SLOT_OF = { system: 'picks', ladder: 'ladder', universe: 'universe', length: 'length', structure: 'structure' };

/**
 * The step ids the author can walk through, in order, and where `id` sits among them.
 * @param {string[]} visible @param {string} id
 */
export function nav(visible, id) {
  const i = Math.max(0, visible.indexOf(id));
  return { index: i, prev: visible[i - 1] || null, next: visible[i + 1] || null, count: visible.length };
}

/** Footer buttons are named after where they go ("Continue to Universe"), never "Next". */
export function nextLabel(/** @type {{title: string} | null} */ next) {
  return next ? `Continue to ${next.title}` : 'Start planning';
}
export function backLabel(/** @type {{title: string} | null} */ prev) {
  return prev ? `Back to ${prev.title}` : '';
}

/** The groups of the genre step (38 cards are more than two screens; the size question sits below them). */
export const GENRE_GROUPS = /** @type {[string, string][]} */ ([['system', 'LitRPG and Systems'], ['power', 'Power growth'], ['fantasy', 'Fantasy'], ['romance', 'Romance'], ['sf', 'Science fiction'], ['mystery', 'Mystery and horror']]);
/** The groups with how many genres each has. @param {any[]} genres */
export const genreGroups = genres => GENRE_GROUPS.map(([id, title]) => ({ id, title, count: genres.filter(g => g.group === id).length }));
/** The genres of one group ('' = all), and the chosen ones. @param {any[]} genres @param {string} group @param {string[]} chosenIds */
export const inGroup = (genres, group, chosenIds) => genres.filter(g => !group || g.group === group || chosenIds.includes(g.id));

export const ENDINGS = /** @type {[string, string][]} */ ([['happy', 'Happy'], ['bittersweet', 'Bittersweet'], ['ambiguous', 'Ambiguous'], ['tragic', 'Tragic']]);
/** The decided ending tone, or '' while it is open. @param {any} bp */
export const endingOf = bp => (['genre', 'author'].includes(bp.endingBy) ? bp.endingTone : '');
/** The author's choice ('' leaves it to the planner). @param {any} bp @param {string} tone */
export const setEnding = (bp, tone) => (tone ? { ...bp, endingTone: tone, endingBy: 'author' } : { ...bp, endingTone: 'bittersweet', endingBy: 'open' });

/**
 * Adds or removes a genre, as many as the author likes; the first one is the main genre. The main genre's own ending tone (grimdark:
 * ambiguous) is taken over until the author decides it.
 * @param {any} bp @param {{id: string, version: number}} it @param {Map<string, any>} [byId]
 */
export function toggleGenre(bp, it, byId = new Map()) {
  const ids = bp.genres.map((/** @type {any} */ g) => g.fromTemplate.id);
  const has = ids.includes(it.id);
  const list = has ? bp.genres.filter((/** @type {any} */ g) => g.fromTemplate.id !== it.id) : [...bp.genres, { fromTemplate: ref(it) }];
  const next = { ...bp, genres: list.map((/** @type {any} */ g, /** @type {number} */ i) => ({ fromTemplate: g.fromTemplate, role: i ? 'secondary' : 'primary' })) };
  if (bp.endingBy === 'author' || bp.endingBy === 'open') return next;
  const tone = byId.get(list[0]?.fromTemplate.id)?.endingTone;
  return { ...next, endingTone: tone || 'bittersweet', endingBy: tone ? 'genre' : undefined };
}

/** The template id chosen for a step, or null. @param {any} bp @param {string} kind @param {string} step */
export function chosen(bp, kind, step) {
  if (kind === 'length') return bp.length.tier || null;
  if (kind === 'structure') return bp.structure?.id || null;
  if (kind === 'ladder' || kind === 'universe') return bp[kind]?.fromTemplate?.id || null;
  return bp.picks.find((/** @type {any} */ p) => p.step === step)?.items[0]?.fromTemplate?.id || null;
}

/**
 * Chooses one card for a step, copying its editable parts (ADR 049) and stamping `fromTemplate`.
 * @param {any} bp @param {string} step @param {any} it  a library item
 */
export function pick(bp, step, it) {
  const from = ref(it);
  const out = { ...bp, unresolved: bp.unresolved.filter((/** @type {string} */ u) => u !== step) };
  const def = (/** @type {string} */ k) => it.slots?.find((/** @type {any} */ x) => x.key === k)?.default;   // the author's templates keep their own values here
  if (it.kind === 'ladder') return { ...out, ladder: { fromTemplate: from, tiers: clone(it.tiers), cap: it.cap, costs: String(def('costs') ?? '') } };
  if (it.kind === 'universe') return { ...out, universe: { fromTemplate: from, worlds: it.worlds, regions: it.regions, floors: Number(def('floors') ?? 0) || 0, note: '' } };
  if (it.kind === 'length') return { ...out, length: sized(bp.length, it) };
  if (it.kind === 'structure') return { ...out, structure: from };
  if (it.kind === 'arc') return { ...out, arcs: [...bp.arcs, { uid: freeUid(bp.arcs, it.id), fromTemplate: from, name: it.name, words: it.words.typical, note: '' }] };
  const values = (it.slots || []).filter((/** @type {any} */ s) => s.default !== undefined).map((/** @type {any} */ s) => ({ key: s.key, value: Array.isArray(s.default) ? s.default.join(', ') : String(s.default) }));
  return { ...out, picks: [...bp.picks.filter((/** @type {any} */ p) => p.step !== step), { step, items: [{ fromTemplate: from, values, mode: 'chosen' }] }] };
}

/** A length tier sets the target words and, from those, chapters stay the same size and volumes follow. */
function sized(/** @type {any} */ length, /** @type {any} */ tier) {
  const words = tier.words.typical;
  return { ...length, tier: tier.id, words, volumes: Math.max(1, Math.round(words / 220000)), auto: false };
}

/** "Let the brainstorm decide": the step stays open and the planner asks about it later. */
export function leaveOpen(/** @type {any} */ bp, /** @type {string} */ step) {
  return bp.unresolved.includes(step) ? bp : { ...bp, unresolved: [...bp.unresolved, step] };
}

/** The wizard's own pick, until the author touches it (F4). @param {any} bp @param {string} step @param {string} kind */
function suggested(bp, step, kind) {
  if (kind === 'ladder' || kind === 'universe') return { ...bp, [kind]: { ...bp[kind], auto: true } };
  return { ...bp, picks: bp.picks.map((/** @type {any} */ p) => (p.step === step ? { ...p, items: p.items.map((/** @type {any} */ i) => ({ ...i, auto: true })) } : p)) };
}

/**
 * Pre-selects the top recommended card when the step has no choice yet and was not left to the brainstorm.
 * Genres are never pre-selected (there is nothing to base it on); the size follows the main genre.
 * @param {any} bp @param {any} step @param {Record<string, any[]>} scores @param {Map<string, any>} byId
 */
export function preselect(bp, step, scores, byId) {
  if (bp.unresolved.includes(step.id)) return bp;
  let next = bp;
  for (const kind of step.pick) {
    if (kind === 'genre' || !(kind in SLOT_OF)) continue;
    if (kind === 'length') {
      // an automatic size follows the main genre until the author picks one
      if (next.length.tier && !next.length.auto) continue;
      const main = byId.get(next.genres[0]?.fromTemplate.id);
      const tier = main?.words?.typical && [...byId.values()].find(x => x.kind === 'length' && (x.words.min ?? 0) <= main.words.typical && main.words.typical <= (x.words.max ?? Infinity));
      if (tier && tier.id !== next.length.tier) { next = pick(next, step.id, tier); next = { ...next, length: { ...next.length, auto: true } }; }
      continue;
    }
    if (chosen(next, kind, step.id)) continue;
    if (kind === 'structure') {
      // long stories default to the Serial Arc Engine, shorter ones to Three-Act (§6)
      const def = byId.get(next.length.words >= 1000000 ? 'structure.serial-engine' : 'structure.three-act');
      if (def) next = pick(next, step.id, def);
      continue;
    }
    const top = (scores[kind] || []).find(s => s.recommended);
    if (top && byId.get(top.id)) next = suggested(pick(next, step.id, byId.get(top.id)), step.id, kind);
  }
  return next;
}

/** In-memory undo, last 50 states (not saved; ADR 057 §4.5). */
export function history(limit = 50) {
  /** @type {any[]} */ const past = [];
  return {
    push(/** @type {any} */ state) { past.push(state); if (past.length > limit) past.shift(); },
    undo() { return past.pop(); },
    get size() { return past.length; },
  };
}

/**
 * Runs `fn` once after a quiet spell. When it fails (a file held by another program), it runs again with the same values after each
 * of the `again` waits, unless newer ones came; `failed` hears of the first failure only. `close` runs what waits and tries nothing
 * again: another novel may be open by then. @param {(...a: any[]) => any} fn @param {number} [ms]
 * @param {{ again?: number[], failed?: (e: Error) => void }} [o]
 */
export function debounce(fn, ms = 400, { again = [], failed = () => {} } = {}) {
  /** @type {any} */ let t = null; /** @type {any[] | null} */ let args = null;
  let turn = 0, tries = 0, closed = false;
  const run = () => {
    t = null; const a = args, mine = ++turn; args = null;
    if (!a) return;
    Promise.resolve(fn(...a)).then(() => { if (mine === turn) tries = 0; }, e => {
      if (!tries) failed(e);
      if (mine !== turn || args || closed || tries >= again.length) return;
      args = a; t = setTimeout(run, again[tries++]);
    });
  };
  const d = (/** @type {any[]} */ ...a) => { args = a; tries = 0; clearTimeout(t); t = setTimeout(run, ms); };
  d.flush = () => { clearTimeout(t); run(); };
  d.close = () => { closed = true; d.flush(); };
  d.cancel = () => { turn++; clearTimeout(t); t = null; args = null; };
  return d;
}

/** "Friendly and bubbly → Ruthless". @param {any} c */
const heroChange = c => { const t = (/** @type {any[]} */ l) => (l || []).map(x => x.title).join(', '); return [t(c.start), c.when === 'none' ? 'does not change' : t(c.end)].filter(Boolean).join(' → ') || null; };
/** Plain words for the summary on the review step. @param {any} bp @param {Map<string, any>} byId */
export function summary(bp, byId) {
  const name = (/** @type {string | null | undefined} */ id) => (id && byId.get(id)?.name) || null;
  const rows = [
    ['Genres', bp.genres.map((/** @type {any} */ g) => name(g.fromTemplate.id)).filter(Boolean).join(', ') || null],
    ['Size', `${name(bp.length.tier) || 'Custom'}, ${(bp.length.words / 1e6).toLocaleString('en', { maximumFractionDigits: 2 })}M words`],
    ['System', name(chosen(bp, 'system', 'step.system'))],
    ['Power ladder', bp.ladder ? `${name(bp.ladder.fromTemplate?.id) || 'Custom'}: ${bp.ladder.tiers.map((/** @type {any} */ t) => t.name).join(' → ')}` : null],
    ['Arcs', bp.arcs.map((/** @type {any} */ a) => a.name).join(' → ') || null],
    ['Universe', name(bp.universe?.fromTemplate?.id)],
    ['Ending', ENDINGS.find(([k]) => k === endingOf(bp))?.[1] || null],
    ['How the hero changes', bp.changes?.hero ? heroChange(bp.changes.hero) : null],
    ['The cast', bp.company?.length ? bp.company.map((/** @type {any} */ m) => `${m.name} (${String(m.role).toLowerCase()})`).join(', ') : null],
    ['Types and themes', bp.people.map((/** @type {any} */ p) => name(p.fromTemplate?.id)).filter(Boolean).join(', ') || null],
    ['Ideas', bp.cards?.length ? `${bp.cards.length} question${bp.cards.length === 1 ? '' : 's'} answered` : null],
    ['Tropes wanted', bp.tropes.filter((/** @type {any} */ t) => t.stance === 'want').map((/** @type {any} */ t) => name(t.fromTemplate.id)).filter(Boolean).join(', ') || null],
    ['Tropes to avoid', bp.tropes.filter((/** @type {any} */ t) => t.stance === 'avoid').map((/** @type {any} */ t) => name(t.fromTemplate.id)).filter(Boolean).join(', ') || null],
  ];
  return rows.filter(([, v]) => v).map(([label, value]) => ({ label, value }));
}

/** The summary rows that differ. @param {{ label: string, value: string }[]} before @param {{ label: string, value: string }[]} after */
export function summaryDiff(before, after) {
  const of = (/** @type {{ label: string, value: string }[]} */ rows, /** @type {string} */ label) => rows.find(r => r.label === label)?.value || '';
  return [...new Set([...after, ...before].map(r => r.label))].map(label => ({ label, now: of(before, label), next: of(after, label) })).filter(r => r.now !== r.next);
}

/** Step slots whose key names a Blueprint field (same list as electron/core/storySetup.cjs BP_FIELDS). */
export const BP_FIELDS = ['romance.heat', 'romance.promise', 'cast.ages'];

/** The stored answer of a step slot, as a string ('' when open). @param {any} bp @param {string} step @param {string} key */
export function slotValue(bp, step, key) {
  if (BP_FIELDS.includes(key)) { const [a, b] = key.split('.'); const v = bp[a]?.[b]; return v === undefined || v === null ? '' : String(v); }
  const kv = bp.picks.find((/** @type {any} */ p) => p.step === step)?.items[0]?.values.find((/** @type {any} */ x) => x.key === key);
  return kv ? kv.value : '';
}

/**
 * Stores one answer: a Blueprint field for the keys in BP_FIELDS, else a value on the step's pick (a card's pick keeps
 * its card; a step without cards gets a pick with no template). '' removes the value.
 * @param {any} bp @param {string} step @param {string} key @param {string} value
 */
export function setSlot(bp, step, key, value) {
  if (BP_FIELDS.includes(key)) {
    const [a, b] = key.split('.');
    return { ...bp, [a]: { ...bp[a], [b]: key === 'romance.heat' ? Number(value) || 0 : value } };
  }
  const cur = bp.picks.find((/** @type {any} */ p) => p.step === step)?.items[0] || { fromTemplate: null, values: [], mode: 'chosen' };
  const values = [...cur.values.filter((/** @type {any} */ x) => x.key !== key), ...(value === '' ? [] : [{ key, value }])];
  const others = bp.picks.filter((/** @type {any} */ p) => p.step !== step);
  return { ...bp, unresolved: bp.unresolved.filter((/** @type {string} */ u) => u !== step), picks: [...others, { step, items: [{ ...cur, values }] }] };
}

/**
 * Inkwright never writes sexual content involving anyone under 18 (electron/ai/minorGate.cjs; rule R21): heat 4–5
 * and teen or mixed-age leads exclude each other. Returns the reason an option is locked, or ''.
 * @param {any} bp @param {string} key @param {string} option
 */
export function lockedOption(bp, key, option) {
  const young = ['teen', 'mixed'].includes(bp.cast?.ages);
  if (key === 'romance.heat' && Number(option) >= 4 && young) return 'Not with teenage leads';
  if (key === 'cast.ages' && option !== 'adult' && (bp.romance?.heat ?? 0) >= 4) return 'Not with heat 4 or 5';
  return '';
}

/** A copy of `list` with the item at `from` moved to `to` (both clamped). */
export function move(/** @type {any[]} */ list, /** @type {number} */ from, /** @type {number} */ to) {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

/** Ladder edits keep `fromTemplate` (ADR 049) and mark the copy as changed. @param {any} bp @param {any} patch */
export function editLadder(bp, patch) {
  if (!bp.ladder) return bp;
  return { ...bp, ladder: { ...bp.ladder, ...patch, customized: true } };
}

/** An arc uid not used yet: the template id and the lowest free number. @param {any[]} arcs @param {string} id */
function freeUid(arcs, id) {
  const used = new Set(arcs.map(a => a.uid));
  let n = 1;
  while (used.has(`${id}-${n}`)) n++;
  return `${id}-${n}`;
}

/** Changes one arc (name, words, note). @param {any} bp @param {string} uid @param {any} patch */
export function editArc(bp, uid, patch) {
  return { ...bp, arcs: bp.arcs.map((/** @type {any} */ a) => {
    if (a.uid !== uid) return a;
    const { auto: _a, ...own } = a;   // an arc the author changed is no suggestion any more
    return { ...own, ...patch };
  }) };
}
export function removeArc(/** @type {any} */ bp, /** @type {string} */ uid) {
  return { ...bp, arcs: bp.arcs.filter((/** @type {any} */ a) => a.uid !== uid) };
}
/** Moves an arc; the sentence is what the live region announces. @param {any} bp @param {number} from @param {number} to */
export function reorder(bp, from, to) {
  const t = Math.max(0, Math.min(bp.arcs.length - 1, to));
  if (from === t || !bp.arcs[from]) return { bp, said: '' };
  return { bp: { ...bp, arcs: move(bp.arcs, from, t) }, said: `${bp.arcs[from].name} moved to position ${t + 1} of ${bp.arcs.length}` };
}

/**
 * The length bar: each arc as a segment of the larger of target and sum, the quarter marks of the target, and the
 * arcs that sit far from where they usually go (same test as the rule facts: more than a quarter off, unless the arc
 * repeats or may sit anywhere).
 * @param {any} bp @param {Map<string, any>} byId
 */
export function lengthBar(bp, byId) {
  const target = bp.length.words;
  const total = bp.arcs.reduce((/** @type {number} */ n, /** @type {any} */ a) => n + a.words, 0);
  const scale = Math.max(target, total) || 1;
  let at = 0;
  const segments = bp.arcs.map((/** @type {any} */ a) => {
    const from = at / scale; at += a.words;
    const t = byId.get(a.fromTemplate?.id);
    const mid = total ? (at - a.words / 2) / total : 0;
    const anywhere = !t?.placement || t.repeatable || t.placement.to - t.placement.from >= 0.8;
    return { uid: a.uid, name: a.name, from, to: at / scale, placement: t?.placement || null,
      misplaced: !anywhere && Math.abs(mid - t.placement.typical) > 0.25, at: mid };
  });
  return { total, target, ratio: target ? total / target : 0, segments, marks: [0.25, 0.5, 0.75].map(m => (m * target) / scale) };
}

/** The length tier whose range holds `words`. @param {number} words @param {Map<string, any>} byId */
export function tierFor(words, byId) {
  return [...byId.values()].find(x => x.kind === 'length' && (x.words.min ?? 0) <= words && words <= (x.words.max ?? Infinity)) || null;
}

/** Changes the length by hand; new words also pick the matching tier (the author chose it, so it stops following the genre). */
export function setLength(/** @type {any} */ bp, /** @type {any} */ patch, /** @type {Map<string, any>} */ byId) {
  const length = { ...bp.length, ...patch };
  // new words pick the matching tier and keep volumes near 220k words unless volumes change in the same edit
  if (patch.words !== undefined) Object.assign(length, { tier: tierFor(patch.words, byId)?.id, auto: false, ...(patch.volumes === undefined ? { volumes: Math.max(1, Math.round(patch.words / 220000)) } : {}) });
  return { ...bp, length };
}

/** Changes the universe copy (worlds, regions, floors, note). */
export function setUniverse(/** @type {any} */ bp, /** @type {any} */ patch) {
  return bp.universe ? { ...bp, universe: { ...bp.universe, ...patch } } : bp;
}

/**
 * Plan the complete series up front? The author's own answer wins; else what the rules switch on (R7, from 400k words).
 * @param {any} bp @param {any[]} warnings
 */
export function deepOf(bp, warnings) {
  if (typeof bp.deep === 'boolean') return bp.deep;
  return (warnings || []).some(w => w.severity === 'auto' && w.set?.some((/** @type {any} */ kv) => kv.key === 'deep' && kv.value === 'true'));
}

/** What the chosen length implies: the tier's suggestions and the chapter and volume arithmetic. @param {any} bp @param {Map<string, any>} byId */
export function lengthAdvice(bp, byId) {
  const l = bp.length;
  const tier = byId.get(l.tier) || tierFor(l.words, byId);
  const chapters = Math.round(l.words / l.chapterWords);
  return {
    tier, chapters, perVolume: Math.round(l.words / l.volumes),
    weeks: l.perWeek ? Math.ceil(chapters / l.perWeek) : null,
    settings: tier?.settings || null, arcs: tier?.arcs || null, wordsPerTier: tier?.wordsPerTier || null,
    arcCount: bp.arcs.length,
  };
}

// ---------- Characters and tropes (A15) ----------
/** Ids the author picked for a people kind (protagonist, antagonist, theme). @param {any} bp @param {string} kind @param {Map<string, any>} byId */
export function peopleOf(bp, kind, byId) {
  return bp.people.map((/** @type {any} */ p) => p.fromTemplate?.id).filter((/** @type {string} */ id) => id && byId.get(id)?.kind === kind);
}

/** Adds or removes a hero, villain or theme card (deep-copied reference, ADR 049). @param {any} bp @param {any} it */
export function togglePerson(bp, it) {
  if (bp.people.some((/** @type {any} */ p) => p.fromTemplate?.id === it.id)) return { ...bp, people: bp.people.filter((/** @type {any} */ p) => p.fromTemplate?.id !== it.id) };
  return { ...bp, people: [...bp.people, { fromTemplate: { id: it.id, version: it.version }, values: [], mode: 'chosen' }] };
}

/** Tropes the author wants or avoids. @param {any} bp @param {'want' | 'avoid'} stance */
export function tropesOf(bp, stance) {
  return bp.tropes.filter((/** @type {any} */ t) => t.stance === stance).map((/** @type {any} */ t) => t.fromTemplate.id);
}

/** Toggles a trope in one stance; picking it in one list takes it out of the other. @param {any} bp @param {any} it @param {'want' | 'avoid'} stance */
export function setTrope(bp, it, stance) {
  const had = bp.tropes.find((/** @type {any} */ t) => t.fromTemplate.id === it.id);
  const rest = bp.tropes.filter((/** @type {any} */ t) => t.fromTemplate.id !== it.id);
  return { ...bp, tropes: had?.stance === stance ? rest : [...rest, { fromTemplate: { id: it.id, version: it.version }, stance }] };
}

/**
 * The cards to show before "Show all": those that fit (score > 0), the chosen ones, then the best of the rest up to
 * `min`, in library order. @param {any[]} items @param {any[] | undefined} scores @param {string[]} selected
 */
export function shortList(items, scores, selected, min = 9) {
  const score = new Map((scores || []).map(s => [s.id, s.score]));
  const keep = new Set(items.filter(it => (score.get(it.id) ?? 0) > 0 || selected.includes(it.id)).map(it => it.id));
  for (const it of [...items].sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0))) { if (keep.size >= min) break; keep.add(it.id); }
  return items.filter(it => keep.has(it.id));
}

/** The cards a page shows first: the best ones, the chosen one and the author's own; the rest is behind "Show all". @param {any[]} items @param {{ id: string, score: number }[] | undefined} scores @param {string[]} selected @param {number} [max] */
export function bestCards(items, scores, selected, max = 10) {
  const score = new Map((scores || []).map(s => [s.id, s.score])), mine = (/** @type {any} */ it) => selected.includes(it.id) || String(it.id).startsWith('mine.');
  const top = new Set([...items].sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0)).slice(0, max).map(it => it.id));
  return items.filter(it => top.has(it.id) || mine(it));
}

// ---------- the author's own templates (A16, ADR 058: shared by all novels) ----------
/** Card kinds that can be saved as a template (the ones with editable parts). */
export const TEMPLATE_KINDS = ['system', 'ladder', 'universe'];
const slugOf = (/** @type {string} */ t) => t.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'template';

/**
 * A template from what the author made of the chosen card on this step: the card with the author's values as its
 * defaults (System dials, ladder tiers / cap / costs, universe size). Main validates it and sets the version.
 * @param {any} bp @param {string} kind @param {string} step @param {Map<string, any>} byId @param {string} name
 */
export function templateFrom(bp, kind, step, byId, name) {
  const base = byId.get(chosen(bp, kind, step));
  if (!base || !TEMPLATE_KINDS.includes(kind)) return null;
  const title = String(name || '').trim().slice(0, 60) || `My ${base.name}`.slice(0, 60);
  const { source: _s, version: _v, ...copy } = base;
  /** @type {Record<string, any>} */ const values = {};
  if (kind === 'system') for (const sl of base.slots || []) { const v = slotValue(bp, step, sl.key); if (v !== '') values[sl.key] = sl.type === 'multiselect' ? v.split(/\s*,\s*/).filter(Boolean) : v; }
  if (kind === 'ladder') Object.assign(values, { tierNames: bp.ladder.tiers.map((/** @type {any} */ t) => t.name), cap: bp.ladder.cap, costs: bp.ladder.costs });
  if (kind === 'universe') Object.assign(values, { worlds: bp.universe.worlds, regions: bp.universe.regions, floors: bp.universe.floors });
  const slots = (base.slots || []).map((/** @type {any} */ sl) => (sl.key in values && values[sl.key] !== '' ? { ...sl, default: values[sl.key] } : sl));
  return {
    ...copy, id: `mine.${kind}.${slugOf(title)}`, name: title, details: `Your template, based on "${base.name}". ${base.details || ''}`.trim().slice(0, 1500), slots,
    ...(kind === 'ladder' ? { tiers: clone(bp.ladder.tiers), cap: ['hard', 'soft', 'open'].includes(bp.ladder.cap) ? bp.ladder.cap : base.cap } : {}),
    ...(kind === 'universe' ? { worlds: Math.max(1, bp.universe.worlds), regions: Math.max(1, bp.universe.regions) } : {}),
  };
}

/** Marks updated cards as seen: their references move to the new version (the Blueprint's own values stay). @param {any} bp @param {{ id: string, to: number }[]} updated */
export function acceptUpdates(bp, updated) {
  const to = new Map(updated.map(u => [u.id, u.to]));
  const bump = (/** @type {any} */ r) => (r && to.has(r.id) ? { ...r, version: to.get(r.id) } : r);
  return {
    ...bp, genres: bp.genres.map((/** @type {any} */ g) => ({ ...g, fromTemplate: bump(g.fromTemplate) })),
    picks: bp.picks.map((/** @type {any} */ p) => ({ ...p, items: p.items.map((/** @type {any} */ i) => ({ ...i, fromTemplate: bump(i.fromTemplate) })) })),
    ladder: bp.ladder && { ...bp.ladder, fromTemplate: bump(bp.ladder.fromTemplate) }, structure: bump(bp.structure),
    universe: bp.universe && { ...bp.universe, fromTemplate: bump(bp.universe.fromTemplate) },
    arcs: bp.arcs.map((/** @type {any} */ a) => ({ ...a, fromTemplate: bump(a.fromTemplate) })),
    people: bp.people.map((/** @type {any} */ p) => ({ ...p, fromTemplate: bump(p.fromTemplate) })),
    tropes: bp.tropes.map((/** @type {any} */ t) => ({ ...t, fromTemplate: bump(t.fromTemplate) })),
  };
}
