// The author's Story Blueprint (ADR 057): what the Story Setup Wizard decided, in .margin/inkwright/blueprint.json.
// Inkwright-only data, so setup.json and Margin never see it. Reads never lose a file: a damaged one is moved aside by
// the storage layer (and restored from a backup when one is good); one from another version is copied aside before
// anything new is saved. `seeds` fill empty Story Bible fields; `compile` and `startBlock` are what the planner reads (A11).
const { Blueprint, SCHEMA_VERSION } = require('../builders/schemas.cjs');
const rules = require('./setupRules.cjs');
const { basisOf } = require('./storySoFar.cjs');
const price = require('./cost.cjs');
const feel = require('./feel.cjs');
const catalog = require('./catalog.cjs');
const storyCards = require('./storyCards.cjs');

const FILE = 'inkwright/blueprint.json';
const DEFAULT_WORDS = 2000000;      // a long serial: the most common shape in the research
const DEFAULT_CHAPTER = 2600;       // Western serial chapters; webnovel style is about 1,800

const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
const stamp = () => now().replace(/[-:]/g, '').replace('T', '-').replace('Z', '');

/** A new, empty Blueprint at the first step. @param {{ hash: string }} lib */
function fresh(lib) {
  return Blueprint.parse({
    schemaVersion: SCHEMA_VERSION, libraryHash: lib.hash, status: 'draft', step: 'step.start', updatedAt: now(),
    length: { words: DEFAULT_WORDS, chapterWords: DEFAULT_CHAPTER, volumes: Math.round(DEFAULT_WORDS / 220000) },
  });
}

/**
 * The novel's Blueprint, or null when there is none. `problem` is a sentence for the author when the file could not
 * be used; the file itself is never deleted.
 * @param {any} novel @param {string} [file] another place, for the draft of an edit (ADR 070) @returns {{ blueprint: any, problem: string | null }}
 */
function load(novel, file = FILE) {
  let damaged = false;
  const raw = novel.load(file, null, () => { damaged = true; return null; });
  if (damaged) return { blueprint: null, problem: 'Your story setup file was damaged and no good backup was found. It was moved aside next to it (blueprint.json.corrupt-…) and nothing was deleted. You can start the setup again.' };
  if (raw == null) return { blueprint: null, problem: null };
  const r = Blueprint.safeParse(raw);
  if (r.success) return { blueprint: r.data, problem: null };
  const copy = `inkwright/blueprint.unreadable-${stamp()}.json`;
  novel.writeData(copy, JSON.stringify(raw, null, 2));
  return { blueprint: null, problem: `Your story setup file could not be read (it may come from a newer Inkwright). A copy is kept as .margin/${copy}; starting again will not delete it.` };
}

/**
 * Validates and stores the Blueprint; returns what was stored.
 * @param {any} novel @param {any} bp @param {{ hash: string }} lib @param {string} [file]
 */
function save(novel, bp, lib, file = FILE) {
  const r = Blueprint.safeParse({ ...bp, schemaVersion: SCHEMA_VERSION, libraryHash: lib.hash, updatedAt: now() });
  if (!r.success) {
    const i = r.error.issues[0];
    throw Object.assign(new Error(`The story setup could not be saved: ${i?.path.join('.') || 'the setup'} is not valid (${i?.message}).`), { code: 'BLUEPRINT_INVALID' });
  }
  novel.store(file, r.data);
  return r.data;
}

/**
 * Everything the wizard shows next to the cards: warnings, the steps that apply, card scores per kind, the facts.
 * @param {any} bp @param {any} lib @param {string[]} [touched] settings the author changed by hand (auto rules leave them)
 */
function check(bp, lib, touched = []) {
  const facts = rules.facts(bp, lib);
  /** @type {Record<string, any[]>} */
  const scores = {};
  for (const kind of Object.keys(lib.byKind)) scores[kind] = rules.scores(lib, kind, facts);
  const basis = Object.fromEntries((lib.steps || []).filter((/** @type {any} */ s) => s.decks?.length || ['step.ladder', 'step.arcs', 'step.people', 'step.cast'].includes(s.id)).map((/** @type {any} */ s) => [s.id, basisOf(bp, lib, s)]));
  return { basis, warnings: rules.run(lib.rules, facts, Array.isArray(bp?.dismissed) ? bp.dismissed : [], touched), visibleSteps: rules.visibleSteps(lib.steps, facts), scores, facts, updated: updated(bp, lib) };
}

/**
 * Cards the Blueprint picked that have a newer version now (a library update or a re-saved template, ADR 049). The
 * Blueprint keeps what it copied; this only tells the author. @param {any} bp @param {any} lib
 * @returns {{ id: string, name: string, from: number, to: number }[]}
 */
function updated(bp, lib) {
  const refs = [...(bp?.genres || []).map((/** @type {any} */ g) => g.fromTemplate), ...(bp?.picks || []).flatMap((/** @type {any} */ p) => (p.items || []).map((/** @type {any} */ i) => i.fromTemplate)),
    bp?.ladder?.fromTemplate, bp?.structure, bp?.universe?.fromTemplate, ...(bp?.arcs || []).map((/** @type {any} */ a) => a.fromTemplate),
    ...(bp?.people || []).map((/** @type {any} */ p) => p.fromTemplate), ...(bp?.tropes || []).map((/** @type {any} */ t) => t.fromTemplate)];
  /** @type {Map<string, { id: string, name: string, from: number, to: number }>} */ const out = new Map();
  for (const r of refs) {
    const it = r?.id && lib.byId.get(r.id);
    if (it && typeof r.version === 'number' && it.version > r.version && !out.has(r.id)) out.set(r.id, { id: r.id, name: it.name, from: r.version, to: it.version });
  }
  return [...out.values()];
}

/** What the renderer needs from the library: the cards and steps (rules stay in main; check() runs them). @param {any} lib */
function library(lib) {
  return { hash: lib.hash, items: lib.items, steps: lib.steps, acts: storyCards.load(), parts: { ...require('./storyLibrary.cjs').load(), feel: { bars: feel.BARS, first: feel.FIRST } } };
}

// ---------- what the Blueprint gives the planner (PR A11; Part A §5) ----------

/** Token budgets (§5.2). Proposals until measured: constants so a later setting can change them. */
const BUDGET = { claude: 2500, local: 900, start: 400, brainstormClaude: 1200, brainstormLocal: 600, merge: 800 };
/** Catalog topics → the kinds of cards that matter to them (§5.2). */
const TOPIC_KINDS = /** @type {Record<string, string[]>} */ ({
  spark: ['genre', 'length', 'structure', 'trope'], core: ['genre', 'length', 'structure', 'trope'],
  scale: ['length', 'universe', 'arc'],
  world: ['universe', 'system', 'genre'], history: ['universe', 'system', 'genre'], places: ['universe', 'system', 'genre'],
  power: ['ladder', 'system'],
  cast: ['protagonist', 'theme', 'trope'], bonds: ['protagonist', 'theme', 'trope'], fates: ['protagonist', 'theme', 'trope'],
  opposition: ['antagonist', 'arc', 'ladder'], endgame: ['antagonist', 'arc', 'ladder'],
  spine: ['structure', 'arc', 'length'], arc: ['structure', 'arc', 'length'], chapters: ['structure', 'arc', 'length'],
  mysteries: ['genre', 'trope'],
  voice: ['genre', 'system', 'length'], craft: ['genre', 'system', 'length'], format: ['genre', 'system', 'length'],
});
/** The acts of the story cards → the catalog topics they matter to. */
const ACT_TOPICS = /** @type {Record<string, string[]>} */ ({
  power: ['power', 'world'], system: ['world', 'power', 'format'], universe: ['world', 'places', 'scale'], peoples: ['world', 'places', 'history'], love: ['bonds', 'arc', 'fates'], other: ['core', 'world'], casebook: ['arc', 'chapters'], cosy: ['core', 'chapters'],
  plan: ['spine', 'endgame', 'fates'], craft: ['voice', 'craft', 'format'],
  promise: ['spark', 'core', 'chapters'], hero: ['core', 'cast', 'bonds', 'arc'], world: ['world', 'history', 'power', 'places'], against: ['opposition', 'cast', 'bonds', 'places', 'mysteries', 'endgame'],
  road: ['spine', 'arc', 'fates', 'endgame'], voice: ['voice', 'craft'],
});
const tokens = (/** @type {string} */ t) => Math.ceil(t.length / 4);
const fmtWords = (/** @type {number} */ n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('en', { maximumFractionDigits: 2 })}M` : `${Math.round(n / 1000)}k`);

let cachedLib = /** @type {any} */ (null);
let userDir = '';
/** Where the author's own templates live (main sets <userData> at start-up; ADR 058). @param {string} dir */
const setUserDir = (dir) => { userDir = dir; };
/** The shipped library plus the author's templates. */
const defaultLib = () => { const S = require('./storySetup.cjs'); cachedLib ??= S.load(); return userDir ? S.withUser(cachedLib, S.loadUser(userDir).items) : cachedLib; };

/** The cards the author chose, in a stable order, each with the values the author gave its slots. @param {any} bp @param {any} lib */
function chosenItems(bp, lib) {
  /** @type {{ item: any, values: Record<string, string> }[]} */
  const out = [];
  const add = (/** @type {any} */ ref, /** @type {Record<string, string>} */ values = {}) => { const item = ref?.id && lib.byId.get(ref.id); if (item && !out.some(o => o.item === item)) out.push({ item, values }); };
  for (const g of bp.genres || []) add(g.fromTemplate);
  for (const p of bp.picks || []) for (const it of p.items || []) add(it.fromTemplate, Object.fromEntries((it.values || []).map((/** @type {any} */ kv) => [kv.key, kv.value])));
  add(bp.ladder?.fromTemplate, { tierNames: (bp.ladder?.tiers || []).map((/** @type {any} */ t) => t.name).join(' → '), cap: bp.ladder?.cap || '', costs: bp.ladder?.costs || '' });
  add(bp.structure);
  add(bp.universe?.fromTemplate, { worlds: String(bp.universe?.worlds ?? ''), regions: String(bp.universe?.regions ?? ''), floors: String(bp.universe?.floors ?? '') });
  add(bp.length?.tier ? { id: bp.length.tier } : null);
  for (const a of bp.arcs || []) add(a.fromTemplate);
  for (const p of bp.people || []) add(p.fromTemplate);
  for (const t of bp.tropes || []) if (t.stance !== 'avoid') add(t.fromTemplate);   // avoided tropes get their own line in compile
  return out;
}

/** Fills {slot} placeholders; a slot with no value becomes "not decided yet". @param {string} text @param {Record<string, string>} values @param {any} item */
function fill(text, values, item, /** @type {import('./cost.cjs').Marks} */ on = { cost: true, wins: true, costs: true }) {
  return price.say(text, on).replace(/\{(\w+)\}/g, (_m, k) => {
    const v = values[k] ?? item.slots?.find((/** @type {any} */ s) => s.key === k)?.default;
    return v === undefined || v === '' ? 'not decided yet' : Array.isArray(v) ? v.join(', ') : String(v);
  });
}

const low = (/** @type {string} */ t) => t.charAt(0).toLowerCase() + t.slice(1).replace(/\.$/, '');
const some = (/** @type {Record<string, string | undefined>} */ o) => /** @type {Record<string, string>} */ (Object.fromEntries(Object.entries(o).filter(([, v]) => v)));
/** Ideas as text: "Title. Text Title. Text". @param {any[] | undefined} items */
const told = items => (items || []).map(c => `${c.title}${/[.?!…"”]$/.test(c.title) ? '' : '.'}${c.text ? ` ${c.text}` : ''}`).join(' ');

const WHEN = /** @type {Record<string, string>} */ ({ early: 'early, in the first quarter', middle: 'around the middle', late: 'late, in the last third', gradual: 'bit by bit, over several arcs' });
const plainly = (/** @type {any[] | undefined} */ l) => (l || []).map(c => c.title.replace(/[.!]+$/, '')).join(', ');
/** How somebody is at the start, and how they change, in the fields of a character (F3, ADR 174). @param {any} c @returns {Record<string, string>} */
function changeFields(c) {
  if (!c) return {};
  const start = c.start?.length ? `At the start: ${told(c.start)}` : '';
  if (c.when === 'none') return some({ personality: start, arc: 'Does not change: who they are at the start is who they are at the end. The story tests it.' });
  const turn = c.when || c.cause?.length ? `The change comes ${WHEN[c.when] || 'when it has to'}${c.cause?.length ? `; what sets it off: ${low(told(c.cause))}` : ''}.` : '';
  return some({ personality: start, arc: turn || c.end?.length ? [start, turn, c.end?.length ? `At the end: ${told(c.end)}` : ''].filter(Boolean).join(' ') : '' });
}
/** Puts them in front of what is there. @param {Record<string, string>} fields @param {any} c */
const withChange = (fields, c) => { for (const [k, v] of Object.entries(changeFields(c))) fields[k] = [v, fields[k]].filter(Boolean).join(' '); return fields; };

/** What the author said about an arc, in the fields of the arc list (ADR 122). @param {any} a @param {string} summary the card's own line @param {(who: string) => string} nameOf */
function arcFields(a, summary, nameOf) {
  const p = a.parts || {}, events = (p.events || []).map((/** @type {any} */ c, /** @type {number} */ i) => `${i + 1}. ${told([c])}`).join(' ');
  return some({ question: told(p.questions), goal: [a.note || summary, events && `What happens: ${events}`, p.change?.length && `How they change: ${p.change.map((/** @type {any} */ c) => `${nameOf(c.who)}: ${told([c])}`).join(' ')}`].filter(Boolean).join(' '), antagonist: told(p.foes), newworld: told(p.places), relationships: told(p.bonds), progression: told(p.gains), climax: told(p.climaxes), hook: told(p.hooks) });
}

/** The people around the hero: the important ones as main characters, the others as supporting cast. @param {any} bp @returns {{ characters: any[], cast: any[] }} */
function company(bp) {
  /** @type {{ characters: any[], cast: any[] }} */ const out = { characters: [], cast: [] };
  const side = { ally: 'On the hero’s side.', foe: 'Against the hero.', other: '' };
  for (const m of bp.company || []) {
    const p = m.parts || {}, t = (/** @type {string} */ k) => told(p[k]), role = [t('role') || `${m.role}.`, side[/** @type {'ally'} */ (m.side)] || ''].filter(Boolean).join(' ');
    if (m.important) out.characters.push({ name: m.name, fields: withChange(some({ role, age: (p.age || []).map((/** @type {any} */ c) => c.title).join(', '), look: t('look'), want: t('want'), personality: t('way'), voice: t('voice'), power: t('skill'), relationships: t('tie'), arc: t('path'), secrets: t('secret') }), bp.changes?.[m.uid]) });
    else out.cast.push({ name: m.name, fields: some({ role: [role, p.want?.length ? `Wants: ${low(t('want'))}.` : '', p.tie?.length ? `Tie to the hero: ${low(t('tie'))}.` : '', p.secret?.length ? `Secret: ${low(t('secret'))}.` : '', p.skill?.length ? `Good at: ${low(t('skill'))}.` : ''].filter(Boolean).join(' '), look: [t('look'), t('way')].filter(Boolean).join(' '), voice: t('voice'), status: (p.age || []).map((/** @type {any} */ c) => c.title).join(', ') }) });
  }
  return out;
}

/**
 * Ties the parts together (ADR 122): who matters in which arc, how the hero stands with them, who presses in each arc, and
 * in which arc a step of the ladder is reached. Only where the author filled the arcs or the cast. @param {any} bp @param {Record<string, any[]>} lists
 */
function weave(bp, lists) {
  const arcs = lists.arcs || [], main = (bp.company || []).filter((/** @type {any} */ m) => m.important), told1 = bp.arcs.some((/** @type {any} */ a) => a.parts);
  const hero = (lists.characters || []).find(c => /^Protagonist/.test(c.fields?.role || ''))?.name;
  main.forEach((/** @type {any} */ m, /** @type {number} */ i) => {
    const p = m.parts || {};
    if (hero && hero !== m.name && p.tie?.length) (lists.relationships ||= []).push({ name: `${hero} & ${m.name}`, fields: some({ start: told(p.tie), end: told(p.path) }) });
    if (!arcs.length) return;
    // everybody important gets an arc of their own, spread over the story
    const f = arcs[Math.floor((i * arcs.length) / main.length)].fields;
    f.relationships = [f.relationships, `Important here: ${m.name}.`].filter(Boolean).join(' ');
  });
  if (!told1) return;
  const seen = new Set();
  bp.arcs.forEach((/** @type {any} */ a, /** @type {number} */ i) => { for (const f of a.parts?.foes || []) {
    if (seen.has(f.title)) continue;
    seen.add(f.title);
    (lists.antagonists ||= []).push({ name: f.title, fields: some({ arc: `Arc ${i + 1}`, method: f.text }) });
  } });
  (lists.tiers || []).forEach((t, i, all) => { t.fields.arcs ||= `Arc ${all.length < 2 ? 1 : 1 + Math.round((i * (arcs.length - 1)) / (all.length - 1))}`; });
}

const stepValue = (/** @type {any} */ bp, /** @type {string} */ step, /** @type {string} */ key) => (bp.picks || []).find((/** @type {any} */ p) => p.step === step)?.items?.[0]?.values?.find((/** @type {any} */ kv) => kv.key === key)?.value || '';

/**
 * Story Bible seeds (§5.1): catalog field values and list entries derived from the Blueprint, then the chosen cards'
 * own seeds for fields still empty. Only keys the catalog knows; nothing here writes anywhere.
 * @param {any} bp @param {any} lib @returns {{ values: Record<string, string>, lists: Record<string, { name: string, fields: Record<string, string> }[]>, price?: { powerCost: string, hardWins: boolean } }}
 */
function seeds(bp, lib) {
  const name = (/** @type {string | undefined} */ id) => (id && lib.byId.get(id)?.name) || '';
  /** @type {Record<string, string>} */ const values = {};
  /** @type {Record<string, { name: string, fields: Record<string, string> }[]>} */ const lists = {};
  const put = (/** @type {string} */ k, /** @type {string} */ v) => { if (v && catalog.field(k) && !values[k]) values[k] = v; };
  const genres = (bp.genres || []).map((/** @type {any} */ g) => lib.byId.get(g.fromTemplate.id)).filter(Boolean);
  if (genres.length) {
    const [main, ...rest] = genres;
    const parent = main.parent ? ` (a kind of ${name(main.parent)})` : '';
    put('core.genre', `${main.name}${parent}${rest.length ? `, with ${rest.map((/** @type {any} */ g) => g.name).join(' and ')}` : ''}`);
  }
  const crossover = stepValue(bp, 'step.crossover', 'crossover');
  if (crossover) put('core.mode', `Crossover: ${crossover}${stepValue(bp, 'step.crossover', 'knowledge') ? `; the hero knows: ${stepValue(bp, 'step.crossover', 'knowledge')}` : ''}`);
  const sys = (bp.picks || []).find((/** @type {any} */ p) => p.step === 'step.system')?.items?.[0];
  if (sys?.fromTemplate) {
    const v = Object.fromEntries((sys.values || []).map((/** @type {any} */ kv) => [kv.key, kv.value]));
    put('world.system', `${name(sys.fromTemplate.id)}; ${v.crunch || lib.byId.get(sys.fromTemplate.id)?.crunch || 'balanced'} crunch${v.modules ? `; shows: ${v.modules}` : ''}`);
  }
  const l = bp.ladder;
  if (l?.tiers?.length) {
    const tiers = l.tiers.map((/** @type {any} */ t) => t.name).join(' → ');
    const cap = { hard: 'hard caps: a wall until a breakthrough', soft: 'soft caps: slower and slower', open: 'no fixed ceiling' }[/** @type {'hard'} */ (l.cap)] || l.cap;
    put('world.progression', `${name(l.fromTemplate?.id) || 'Custom ladder'}: ${tiers} (${cap})${l.costs ? `. Getting further takes: ${l.costs}` : ''}`);
    put('plan.powerScale', tiers);
    lists.tiers = l.tiers.map((/** @type {any} */ t) => ({ name: t.name, fields: some({ abilities: [t.feat, t.sign && `Others notice: ${low(t.sign)}.`, t.sub?.length ? `Smaller steps: ${t.sub.join(', ')}.` : ''].filter(Boolean).join(' '), limit: t.cost ? `Takes: ${low(t.cost)}.` : '', others: t.share }) }));
    lists.rules = [{ name: 'Power caps', fields: some({ rule: `Between tiers: ${cap}.`, cost: l.costs }) }];
  }
  const u = bp.universe;
  if (u?.fromTemplate) {
    put('world.cosmology', `${name(u.fromTemplate.id)}: ${u.worlds} world(s) or realm tier(s), ${u.regions} distinct region(s)${u.floors ? `, ${u.floors} floors` : ''}${u.note ? `. ${u.note}` : ''}`);
    if (lib.byId.get(u.fromTemplate.id)?.scope === 'realms') (lists.rules ||= []).push({ name: 'Realm suppression', fields: { rule: 'A higher realm suppresses visitors from below to its local cap.' } });
  }
  if (bp.length?.words) {
    put('plan.length', `${name(bp.length.tier) || 'Custom'}, about ${bp.length.words.toLocaleString('en')} words in ~${bp.length.chapterWords.toLocaleString('en')}-word chapters`);
    put('plan.volumes', String(bp.length.volumes));
  }
  const nameOf = (/** @type {string} */ who) => (who && who !== 'hero' ? (bp.company || []).find((/** @type {any} */ m) => m.uid === who)?.name || 'Somebody' : (bp.cards || []).find((/** @type {any} */ p) => p.deck === 'hero-name')?.items?.[0]?.title || 'The hero');
  if (bp.arcs?.length) {
    put('plan.arcCount', String(bp.arcs.length));
    lists.arcs = bp.arcs.map((/** @type {any} */ a, /** @type {number} */ i) => ({ name: a.name, fields: { span: `Arc ${i + 1}, about ${fmtWords(a.words)} words`, ...arcFields(a, lib.byId.get(a.fromTemplate?.id)?.summary || '', nameOf) } }));
  }
  if (sys?.fromTemplate && (sys.values?.find((/** @type {any} */ kv) => kv.key === 'crunch')?.value || lib.byId.get(sys.fromTemplate.id)?.crunch) === 'crunchy') {
    lists.tracked = [{ name: 'Status screen', fields: { who: 'The protagonist', meaning: 'Level, stats and skills, shown when they change' } }];
  }
  // the author's word on what power costs stands first (F5)
  if (bp.powerCost) put('world.power', price.SAYS[bp.powerCost] || '');
  // the story cards (ADR 112): the author's own picks, so they come before what a genre or a System usually brings
  const c = storyCards.seeds(bp);
  for (const [k, v] of Object.entries(c.values)) { if (values[k]) values[k] = `${values[k]} ${v}`; else put(k, v); }
  for (const [k, es] of Object.entries(c.lists)) lists[k] = [...(lists[k] || []), ...es.filter(e => !lists[k]?.some(x => x.name === e.name))];
  if (Object.keys(changeFields(bp.changes?.hero)).length) {
    let hero = (lists.characters ||= []).find(e => /^Protagonist/.test(e.fields.role || ''));
    if (!hero) lists.characters.unshift(hero = { name: 'The hero', fields: { role: 'Protagonist.' } });
    withChange(hero.fields, bp.changes.hero);
  }
  const people = company(bp);
  for (const k of /** @type {('characters' | 'cast')[]} */ (['characters', 'cast'])) if (people[k].length) lists[k] = [...(lists[k] || []), ...people[k].filter(e => !lists[k]?.some(x => x.name === e.name))];
  weave(bp, lists);
  // the chosen cards' own seeds fill what is still empty
  for (const { item, values: v } of chosenItems(bp, lib)) for (const s of item.seeds || []) put(s.field, fill(s.text, v, item));
  for (const k of Object.keys(lists)) if (!catalog.list(k)) delete lists[k];
  const { wins } = price.marks(bp);
  return { values, lists, ...(bp.powerCost || wins ? { price: { powerCost: bp.powerCost || '', hardWins: wins } } : {}) };
}

/**
 * Puts the seeds into a planning state where the field or the list is still empty; never overwrites. Returns the
 * titles of what was filled, for the [START] message ("Already filled from the wizard").
 * @param {any} s planner state @param {{ values: Record<string, string>, lists: Record<string, any[]>, price?: any }} sd
 * @param {{ set: (s: any, k: string, v: string) => void, upsert: (s: any, list: string, name: string, rename: undefined, fields: any) => void }} planner
 */
function applySeeds(s, sd, planner) {
  /** @type {string[]} */ const filled = [];
  Object.assign(s, sd.price);
  for (const [k, v] of Object.entries(sd.values)) {
    if (String(s.values?.[k] || '').trim()) continue;
    planner.set(s, k, v);
    if (s.values[k]) filled.push(catalog.field(k)?.title || k);
  }
  for (const [list, es] of Object.entries(sd.lists)) {
    if ((s.lists?.[list] || []).length || !es.length) continue;
    for (const e of es) planner.upsert(s, list, e.name, undefined, e.fields);
    filled.push(catalog.list(list)?.title || list);
  }
  return filled;
}

/**
 * The prompt block (§5.2): the chosen cards' snippets plus lines derived from the Blueprint, by priority, cut at the
 * token budget. `topic` keeps only the cards that matter to it ("always" cards stay); "never" cards never appear.
 * @param {any} bp @param {any} lib @param {{ audience?: 'claude' | 'local', budget?: number, topic?: string, warnings?: boolean }} [o]
 * @returns {{ text: string, tokens: number, dropped: string[] }}
 */
function compile(bp, lib, { audience = 'claude', budget, topic, warnings = true } = {}) {
  const max = budget ?? (audience === 'local' ? BUDGET.local : BUDGET.claude);
  const kinds = topic ? TOPIC_KINDS[topic] : null, on = price.marks(bp);
  /** @type {{ id: string, priority: number, text: string }[]} */
  const parts = [];
  for (const { item, values } of chosenItems(bp, lib)) {
    if (item.ai.mode === 'never') continue;
    if (kinds && item.ai.mode === 'relevant' && !kinds.includes(item.kind)) continue;
    if (item.kind === 'arc') continue;                // the arc order line below carries the arcs, with the author's words
    parts.push({ id: item.id, priority: item.ai.priority, text: fill(item.ai.snippet, values, item, on) });
  }
  const mood = [...(bp.cards || []).filter((/** @type {any} */ p) => p.deck === 'feel').flatMap((/** @type {any} */ p) => p.items.map((/** @type {any} */ c) => `${c.title}.`)), feel.sentence(bp, storyCards.feelCards())].filter(Boolean).join(' ');
  if (mood && (!kinds || kinds.some(k => ['genre', 'structure', 'arc'].includes(k)))) parts.push({ id: 'derived.feel', priority: 92, text: `How it should feel to read: ${mood}` });
  if (bp.powerCost && (!kinds || kinds.some(k => ['ladder', 'system', 'genre', 'structure'].includes(k)))) parts.push({ id: 'derived.cost', priority: 91, text: price.SAYS[bp.powerCost] || '' });
  const wants = (/** @type {string} */ k) => !kinds || kinds.includes(k);
  if (bp.arcs?.length && wants('arc')) parts.push({ id: 'derived.arcs', priority: 75, text: `Arcs in order: ${bp.arcs.map((/** @type {any} */ a) => `${a.name} (~${fmtWords(a.words)})`).join(' → ')}.` });
  // the brainstorm sees what was picked for its topic; the planner has it in the plan itself
  if (topic) for (const l of storyCards.lines(bp)) if ((ACT_TOPICS[l.act] || []).includes(topic)) parts.push({ id: `derived.cards-${l.act}`, priority: 76, text: `Decided: ${l.text}` });
  if (bp.length?.words && wants('length')) parts.push({ id: 'derived.length', priority: 95, text: `Target: about ${bp.length.words.toLocaleString('en')} words, ${bp.length.volumes} volume(s), ~${bp.length.chapterWords.toLocaleString('en')}-word chapters.` });
  if (bp.romance?.heat > 0 && (!kinds || kinds.includes('protagonist'))) parts.push({ id: 'derived.romance', priority: 80, text: `Romance: heat ${bp.romance.heat} of 5, promise ${bp.romance.promise}; leads are ${bp.cast?.ages || 'adult'}.` });
  const turn = bp.changes?.hero;
  if (turn && (turn.when === 'none' || turn.end?.length) && (!kinds || kinds.includes('protagonist') || kinds.includes('arc'))) parts.push({ id: 'derived.change', priority: 79, text: turn.when === 'none' ? 'The hero does not change; the story tests who they are.'
    : `The hero changes: ${turn.start?.length ? `${plainly(turn.start)} → ` : 'ends as '}${plainly(turn.end)}${turn.when || turn.cause?.length ? ` (${[WHEN[turn.when], turn.cause?.length && `set off by: ${low(plainly(turn.cause))}`].filter(Boolean).join('; ')})` : ''}.` });
  // an ending card says more than the tone a genre usually has
  const endingCard = bp.cards?.some((/** @type {any} */ p) => p.deck === 'ending' && p.items.length);
  if ((bp.endingBy === 'author' || (bp.endingBy === 'genre' && !endingCard)) && (wants('arc') || wants('structure'))) parts.push({ id: 'derived.ending', priority: 78, text: `Ending tone: ${bp.endingTone}.` });
  if (bp.unresolved?.length) parts.push({ id: 'derived.unresolved', priority: 90, text: `Left to brainstorming (invent freely within the blueprint): ${bp.unresolved.map((/** @type {string} */ u) => lib.steps.find((/** @type {any} */ s) => s.id === u)?.title || u).join(', ')}.` });
  const avoid = (bp.tropes || []).filter((/** @type {any} */ t) => t.stance === 'avoid').map((/** @type {any} */ t) => lib.byId.get(t.fromTemplate.id)?.name).filter(Boolean);
  if (avoid.length) parts.push({ id: 'derived.avoid', priority: 85, text: `The author does NOT want: ${avoid.join(', ')}.` });
  // the brainstorm passes warnings: false, so no rule message ever reaches a card prompt (§5.3)
  if (warnings && bp.dismissed?.length) parts.push({ id: 'derived.accepted', priority: 60, text: `Warnings the author accepted: ${bp.dismissed.map((/** @type {string} */ id) => lib.rules.find((/** @type {any} */ r) => r.id === id)?.message || id).join(' ')}` });
  parts.sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
  /** @type {string[]} */ const kept = [];
  /** @type {string[]} */ const dropped = [];
  let used = 0;
  for (const p of parts) {
    const t = tokens(p.text + '\n');
    if (used + t > max) { dropped.push(p.id); continue; }
    kept.push(p.text); used += t;
  }
  const text = kept.join('\n');
  return { text, tokens: tokens(text), dropped };
}

/** "Hero: …; opposition: …; themes: …; tropes wanted: …; avoid: …" for the [START] block ('' when none). @param {any} bp @param {any} lib */
function peopleLine(bp, lib) {
  const names = (/** @type {string} */ k) => (bp.people || []).map((/** @type {any} */ p) => lib.byId.get(p.fromTemplate?.id)).filter((/** @type {any} */ x) => x?.kind === k).map((/** @type {any} */ x) => x.name);
  const tropes = (/** @type {string} */ st) => (bp.tropes || []).filter((/** @type {any} */ t) => t.stance === st).map((/** @type {any} */ t) => lib.byId.get(t.fromTemplate.id)?.name).filter(Boolean);
  const parts = [['Hero', names('protagonist')], ['opposition', names('antagonist')], ['themes', names('theme')], ['tropes wanted', tropes('want')], ['tropes to avoid', tropes('avoid')]]
    .filter(([, v]) => v.length).map(([k, v]) => `${k}: ${/** @type {string[]} */ (v).join(', ')}`);
  return parts.length ? parts.join('; ') + '.' : '';
}

/**
 * The block appended to the planner's [START] message (§5.2 example), at most 400 tokens: what is decided, what the
 * wizard already filled, and what to ask about first.
 * @param {any} bp @param {any} lib @param {string[]} [filled]
 */
function startBlock(bp, lib, filled = bp.filled || []) {
  const name = (/** @type {string | undefined} */ id) => (id && lib.byId.get(id)?.name) || '';
  const genres = (bp.genres || []).map((/** @type {any} */ g, /** @type {number} */ i) => `${name(g.fromTemplate.id)} (${i ? 'secondary' : 'primary'})`).join(', ');
  const sys = (bp.picks || []).find((/** @type {any} */ p) => p.step === 'step.system')?.items?.[0];
  const crunch = sys?.values?.find((/** @type {any} */ kv) => kv.key === 'crunch')?.value;
  const lines = [
    'STORY BLUEPRINT (the author chose this in the setup wizard; treat it as decided unless the author changes it):',
    `Genre: ${genres || 'not chosen'}. Target: ${name(bp.length?.tier) || 'custom length'}, about ${bp.length.words.toLocaleString('en')} words, ${bp.length.volumes} volume(s), ~${bp.length.chapterWords.toLocaleString('en')}-word chapters.`,
    sys?.fromTemplate || bp.ladder ? `${sys?.fromTemplate ? `System: ${name(sys.fromTemplate.id)}${crunch ? `; ${crunch} crunch` : ''}. ` : ''}${bp.ladder ? `Ladder: ${bp.ladder.tiers.map((/** @type {any} */ t) => t.name).join(' → ')} (${bp.ladder.cap} caps).` : ''}` : '',
    bp.structure ? `Structure: ${name(bp.structure.id)}.` : '',
    bp.arcs?.length ? `Arcs in order: ${bp.arcs.map((/** @type {any} */ a) => `${a.name} (~${fmtWords(a.words)})`).join(' → ')}.` : '',
    peopleLine(bp, lib),
    bp.universe?.fromTemplate ? `Universe: ${name(bp.universe.fromTemplate.id)}, ${bp.universe.worlds} world(s), ${bp.universe.regions} region(s).` : '',
    `Already filled from the wizard: ${filled.length ? filled.join(', ') : 'nothing'}. Refine them, don't re-ask them.`,
    `Ask first about (left to brainstorming): ${bp.unresolved?.length ? bp.unresolved.map((/** @type {string} */ u) => lib.steps.find((/** @type {any} */ s) => s.id === u)?.title || u).join('; ') : 'nothing in particular'}.`,
    `Warnings the author accepted: ${bp.dismissed?.length ? bp.dismissed.map((/** @type {string} */ id) => lib.rules.find((/** @type {any} */ r) => r.id === id)?.message || id).join(' ') : 'none'}.`,
  ].filter(Boolean);
  // over budget: shorten the arc line first (it grows with the story), then drop lines from the end
  const arcAt = lines.findIndex(x => x.startsWith('Arcs in order:'));
  if (arcAt >= 0 && tokens(lines.join('\n')) > BUDGET.start && bp.arcs.length > 4) {
    const a = bp.arcs.map((/** @type {any} */ x) => `${x.name} (~${fmtWords(x.words)})`);
    lines[arcAt] = `Arcs in order (${a.length}): ${[...a.slice(0, 3), '…', a.at(-1)].join(' → ')}.`;
  }
  let text = lines.join('\n');
  while (tokens(text) > BUDGET.start && text.includes('\n')) text = text.slice(0, text.lastIndexOf('\n'));
  return text;
}

/**
 * The STORY BLUEPRINT section of the planner's system prompt, for a novel whose Blueprint was applied ('' otherwise).
 * @param {any} novel @param {'claude' | 'local'} audience @param {any} [lib]
 */
function section(novel, audience, lib = defaultLib()) {
  const { blueprint } = load(novel);
  if (!blueprint || blueprint.status !== 'applied') return '';
  return compile(blueprint, lib, { audience }).text;
}

/** Wizard steps → the planner topics they settle, for "left to brainstorming" (§5.3). */
const STEP_TOPICS = /** @type {Record<string, string[]>} */ ({
  'step.genre': ['spark', 'core'], 'step.crossover': ['core'], 'step.system': ['power', 'world'], 'step.realms': ['world', 'places'],
  'step.romance': ['bonds'], 'step.case': ['mysteries'], 'step.stakes': ['endgame', 'opposition'], 'step.ladder': ['power'],
  'step.arcs': ['spine', 'arc'], 'step.universe': ['world', 'places', 'scale'], 'step.people': ['cast', 'bonds', 'fates', 'opposition'],
  'step.length': ['scale'],
});

/**
 * What the brainstorm gets from an applied Blueprint (§5.3). `claude` / `local` are inspiration for the card prompts
 * (topic slice, 1,200 / 600 tokens, never a rule message); `open` is true when the author left this topic to
 * brainstorming; `checks` are the messages of the setup rules that fire for this topic, for the post-hoc labels only.
 * @param {any} bp @param {any} lib @param {string} topic
 * @returns {{ claude: string, local: string, open: boolean, checks: string[] }}
 */
function forBrainstorm(bp, lib, topic) {
  if (!bp || bp.status !== 'applied') return { claude: '', local: '', open: false, checks: [] };
  const o = { topic, warnings: false };
  const fired = rules.run(lib.rules, rules.facts(bp, lib), bp.dismissed || []);
  return {
    claude: compile(bp, lib, { ...o, budget: BUDGET.brainstormClaude }).text,
    local: compile(bp, lib, { ...o, audience: 'local', budget: BUDGET.brainstormLocal }).text,
    open: (bp.unresolved || []).some((/** @type {string} */ st) => (STEP_TOPICS[st] || []).includes(topic)),
    checks: fired.filter((/** @type {any} */ e) => e.severity !== 'auto' && (e.topics || []).includes(topic)).map((/** @type {any} */ e) => e.message),
  };
}

module.exports = { FILE, BUDGET, setUserDir, defaultLib, updated, TOPIC_KINDS, STEP_TOPICS, forBrainstorm, fresh, load, save, check, library, seeds, applySeeds, compile, startBlock, section };
