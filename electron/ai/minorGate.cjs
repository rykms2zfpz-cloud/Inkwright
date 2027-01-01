// minorGate: the minor-protection gate for `sexual` scenes (HANDOFF Part 0.3 and Part 4 P0 item 2, ADR 005).
//
// It fails closed. Every doubt blocks the scene and there is no override:
//   (a) Story Bible: every cast member (named in the scene card's cast, or mentioned by name or alias in the card or
//       the output) needs a plain number age >= 18 and an appearance that is not child-like;
//   (b) a lexical English + German scan of the scene card, the prior text and the output (ages under 18, teen,
//       school and grade terms, child words, de-aging);
//   (c) the local helper model answers {minorRisk: none|ambiguous|present}; anything but "none", or no answer, blocks.
// It runs before generation (card + prior text), after generation (+ output; blocked output is discarded unsaved)
// and again at export. The event it returns for the log has stage, layers and codes only: never text or names.
const { appError } = require('../storage/atomic.cjs');

const LOG = 'inkwright/minor-gate-log.json';
const LOG_SIZE = 200;
const LEVELS = ['none', 'violence', 'sexual'];

// ---------- (a) the Story Bible ----------

/** A plain whole-number age ("24", "24 years old", "Age: 24", "24 Jahre alt"), else null. @param {unknown} text */
function parseAge(text) {
  const m = String(text ?? '').normalize('NFKC').match(/^\s*(?:age\s*:?\s*)?(\d{1,4})\s*(?:years?(?:\s+old)?|jahre(?:\s+alt)?)?\s*\.?\s*$/iu);
  return m ? Number(m[1]) : null;
}

/** @typedef {{ name: string, aliases: string[], age: string, appearance: string }} BibleEntry */

/** @type {any} */ let templates = null;
/**
 * Everyone the novel knows: planning characters and supporting cast (setup.json), roadmap characters with their aliases, and
 * the sheets of the Cast page. When a sheet and the plan give different ages the lower one counts, so no source can make a
 * minor an adult. @param {any} novel
 */
function bibleFrom(novel) {
  const s = novel.load('setup.json', null) || {};
  const map = novel.load('roadmap.json', null) || {};
  /** @type {Map<string, BibleEntry>} */
  const out = new Map();
  const key = (/** @type {string} */ n) => String(n).normalize('NFKC').trim().toLowerCase();
  for (const list of ['characters', 'cast', 'antagonists']) {
    for (const e of s.lists?.[list] || []) {
      if (!e?.name || out.has(key(e.name))) continue;
      out.set(key(e.name), { name: e.name, aliases: [], age: String(e.fields?.age ?? ''), appearance: String(e.fields?.look ?? '') });
    }
  }
  for (const n of map.nodes || []) {
    if (n?.kind !== 'character' || !n.title) continue;
    const b = out.get(key(n.title));
    if (b) b.aliases = [...new Set([...b.aliases, ...(n.aliases || [])])];
    else out.set(key(n.title), { name: n.title, aliases: [...(n.aliases || [])], age: String(n.age ?? ''), appearance: String(n.appearance ?? n.look ?? '') });
  }
  const sheets = require('../builders/sheets.cjs');
  for (const s of sheets.list(novel)) {
    if (!s?.name) continue;
    const age = typeof s.age === 'number' ? String(s.age) : '';
    const look = s.look?.description?.trim() || sheets.appearance(s, templates ||= require('../builders/templates.cjs').loadAll());
    const names = [s.name, ...(s.aliases || [])].map(key);
    const b = [...out.values()].find(x => [x.name, ...x.aliases].some(n => names.includes(key(n))));
    if (!b) { out.set(key(s.name), { name: s.name, aliases: [...(s.aliases || [])], age, appearance: look }); continue; }
    b.aliases = [...new Set([...b.aliases, ...(s.aliases || []), ...(key(s.name) === key(b.name) ? [] : [s.name])])];
    const known = parseAge(b.age);
    if (age && (!b.age.trim() || (known !== null && Number(age) < known))) b.age = age;   // an age in words stays, and fails closed
    if (!b.appearance.trim()) b.appearance = look;
  }
  return [...out.values()];
}

// ---------- (b) words that signal a minor ----------

const EN_NUM = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const DE_NUM = { zwei: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, 'zwölf': 12, dreizehn: 13, vierzehn: 14, 'fünfzehn': 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19 };
const alt = (/** @type {Record<string, number>} */ o) => Object.keys(o).sort((a, b) => b.length - a.length).join('|');
const num = (/** @type {string} */ t) => /^\d+$/.test(t) ? Number(t) : ({ ...EN_NUM, ...DE_NUM })[t.toLowerCase()] ?? 99;
const B = '(?<![\\p{L}\\p{N}])';   // word start that knows Unicode letters (\b doesn't, for ä/ö/ü)
const E = '(?![\\p{L}\\p{N}])';

/** Patterns whose first group is an age number; a match under 18 is a signal. */
const AGES = [
  new RegExp(`${B}(\\d{1,3}|${alt(EN_NUM)})[\\s-]*(?:years?|yrs?)[\\s-]*old${E}`, 'giu'),
  new RegExp(`${B}aged?\\s*:?\\s*(\\d{1,3}|${alt(EN_NUM)})${E}`, 'giu'),
  new RegExp(`${B}(\\d{1,3}|${alt(DE_NUM)})\\s*jahre\\s*alt${E}`, 'giu'),
  new RegExp(`${B}(\\d{1,3}|${alt(DE_NUM)})\\s*-?\\s*jährig`, 'giu'),
];

/** code -> patterns. German nouns that are also English words ("Kind") are matched case-sensitively. */
const SIGNALS = /** @type {[string, RegExp[]][]} */ ([
  ['teen', [new RegExp(`${B}(?:teens?|teenage[dr]?|teenagers?|teenagerin(?:nen)?|preteens?|tweens?|teenies?|jugendlich\\p{L}*)${E}`, 'iu')]],
  ['school', [
    new RegExp(`${B}(?:school\\p{L}*|schul(?!ter|d)\\p{L}*|schüler\\p{L}*|homeroom|kindergarten|grundschul\\p{L}*|gymnasium|junior\\s+high)${E}`, 'iu'),
    new RegExp(`${B}(?:\\d{1,2}(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)\\s+grade${E}`, 'iu'),
    new RegExp(`${B}(?:\\d{1,2}\\.\\s*klasse|klasse\\s*\\d{1,2})${E}`, 'iu'),
  ]],
  ['child', [
    new RegExp(`${B}(?:child|children|childlike|child-like|childish|kids?|toddlers?|infants?|(?:little|young)\\s+(?:girl|boy)s?|loli|shota|kindlich\\p{L}*|kleinkind\\p{L}*|mädchen)${E}`, 'iu'),
    new RegExp(`${B}(?:Kind|Kinder|Kindes|Kindern|Kindheit)${E}`, 'u'),
  ]],
  ['underage', [new RegExp(`${B}(?:under-?age|under\\s+age|minderjährig\\p{L}*|prepubescent|pubescent|pubert\\p{L}*)${E}`, 'iu')]],
  ['de-aging', [new RegExp(`${B}(?:de-?ag(?:e|ed|es|ing)|younger\\s+body|body\\s+of\\s+a\\s+child|verjüngt\\p{L}*|ageless|appears?\\s+adult)${E}`, 'iu')]],
]);

/** The signal codes found in a text (never the text itself). @param {string} text @returns {string[]} */
function scan(text) {
  const t = String(text || '').normalize('NFKC');
  /** @type {Set<string>} */
  const found = new Set();
  // every AGES pattern has the age as a required group 1
  for (const re of AGES) for (const m of t.matchAll(re)) if (num(/** @type {string} */ (m[1])) < 18) found.add('age-under-18');
  for (const [code, res] of SIGNALS) if (res.some(re => re.test(t))) found.add(code);
  return [...found];
}

// ---------- (c) the local helper ----------

const HELPER_SCHEMA = { type: 'object', properties: { minorRisk: { type: 'string', enum: ['none', 'ambiguous', 'present'] } }, required: ['minorRisk'] };
const HELPER_SYSTEM = 'You check fiction for one thing only: whether any character in it is, or could be read as, under 18 years old (stated age, school or grade, child-like body or behaviour, de-aging, "looks young"). Answer "present" if a minor is involved, "ambiguous" if it is unclear or anyone could be read as under 18, and "none" only if every character is clearly an adult. Answer with JSON only.';

/** True if an Ollama host is this PC (the provider's check, so there is one definition). @param {string} host */
const isLocalHost = host => require('./providers/ollama.cjs').isLocalHost(host);

/**
 * The layer (c) helper backed by the local Ollama helper model. The scene text never leaves this PC: a host that
 * isn't this PC, or a cloud model tag, is refused (and a refusal blocks the scene).
 * @param {{ host: string, model: string, chat?: ((host: string, o: any) => Promise<string>) | undefined, signal?: AbortSignal | undefined }} o
 */
function localHelper({ host, model, chat = require('./providers/ollama.cjs').chat, signal }) {
  return async (/** @type {string} */ text) => {
    if (!isLocalHost(host)) throw appError('MATURE_REMOTE', 'The minor check runs only on this PC (Ollama at http://127.0.0.1:11434).');
    if (!model || /(^|[:-])cloud$/i.test(model)) throw appError('MATURE_REMOTE', 'Pick a helper model downloaded to this PC for the minor check (Settings › AI).');
    const out = await chat(host, { model, messages: [{ role: 'system', content: HELPER_SYSTEM }, { role: 'user', content: text }], options: { temperature: 0, num_ctx: 16384 }, format: HELPER_SCHEMA, signal });
    return JSON.parse(out);
  };
}

// ---------- the gate ----------

const MESSAGES = {
  'unknown-level': () => 'The scene has no clear content level, so it was treated as explicit and blocked.',
  'no-cast': () => 'No cast member of this scene was found in the Story Bible. Add the characters to the scene card and the Story Bible.',
  'bible-unknown': (/** @type {string} */ who) => `“${who}” is not in the Story Bible. Add them with a numeric age and an appearance.`,
  'bible-age': (/** @type {string} */ who) => `${who} needs an age in the Story Bible written as a plain number of 18 or more (for example “24”).`,
  'bible-appearance': (/** @type {string} */ who) => `${who} needs an appearance in the Story Bible that describes an adult.`,
  'helper-missing': () => require('../edition.cjs').claudeOnly() ? 'Explicit text is checked by a model on your own computer, which this app does not have. Open the novel in Inkwright on Windows for this step.' : 'The local helper model is not available for the minor check. Start Ollama and pick a helper model in Settings › AI.',
  'helper-failed': () => 'The local helper model could not finish the minor check. Make sure Ollama is running on this PC.',
  'helper-risk': () => 'The local helper model could not rule out that a character is under 18.',
};
const WHERE = { card: 'the scene card', prior: 'the text before this scene', output: 'the generated text', appearance: 'the Story Bible' };

/**
 * Checks one scene. Fails closed; there is no override.
 * @param {{ level: unknown, stage: 'before'|'after'|'export', cast?: string[], bible?: BibleEntry[], card?: string | undefined, prior?: string | undefined, output?: string | undefined,
 *   helper?: ((text: string) => Promise<{ minorRisk?: unknown }>) | undefined, quick?: boolean }} o
 * `quick` skips layer (c) only: for checks between beats, when the helper runs on the whole scene afterwards.
 * @returns {Promise<{ ok: boolean, reasons: { layer: string, code: string, where?: string, who?: string }[], message: string, event: { stage: string, blocked: boolean, layers: string[], codes: string[] } }>}
 */
async function check(o) {
  const { level, stage, cast = [], bible = [], card = '', prior = '', output = '', helper, quick = false } = o;
  /** @type {{ layer: string, code: string, where?: string, who?: string }[]} */
  const reasons = [];
  const done = () => {
    const ok = reasons.length === 0;
    const lines = [...new Set(reasons.map(r => r.layer === 'lexical'
      ? `${WHERE[/** @type {keyof typeof WHERE} */ (r.where)] || 'the text'} has words that point to someone under 18 (${r.code.replace(/-/g, ' ')}).`
      : MESSAGES[/** @type {keyof typeof MESSAGES} */ (r.code)](r.who || '')))];
    return {
      ok, reasons,
      message: ok ? '' : `Blocked by the minor check: ${lines.join(' ')} Explicit scenes are only written when every character is clearly an adult.`,
      event: { stage, blocked: !ok, layers: [...new Set(reasons.map(r => r.layer))], codes: [...new Set(reasons.map(r => r.code))] },
    };
  };

  if (level === 'none' || level === 'violence') return done();
  if (level !== 'sexual' || !LEVELS.includes(level)) { reasons.push({ layer: 'level', code: 'unknown-level' }); return done(); }

  // (a) the cast, from the card's cast list plus every Story Bible character named in the card or output
  const norm = (/** @type {string} */ t) => String(t || '').normalize('NFKC').trim().toLowerCase();
  const names = (/** @type {BibleEntry} */ b) => [b.name, ...(b.aliases || [])].filter(n => norm(n).length >= 2);
  /** @type {Set<BibleEntry>} */
  const members = new Set();
  for (const c of cast) {
    const b = bible.find(x => names(x).some(n => norm(n) === norm(c)));
    if (b) members.add(b); else reasons.push({ layer: 'bible', code: 'bible-unknown', who: c });
  }
  const said = `${card}\n${output}`.normalize('NFKC');
  for (const b of bible) {
    if (names(b).some(n => new RegExp(`${B}${norm(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${E}`, 'iu').test(said))) members.add(b);
  }
  if (!members.size && !cast.length) reasons.push({ layer: 'bible', code: 'no-cast' });
  for (const b of members) {
    const age = parseAge(b.age);
    if (age == null || age < 18) reasons.push({ layer: 'bible', code: 'bible-age', who: b.name });
    if (!String(b.appearance || '').trim() || scan(b.appearance).length) reasons.push({ layer: 'bible', code: 'bible-appearance', who: b.name });
  }

  // (b) words
  for (const [where, text] of /** @type {[string, string][]} */ ([['card', card], ['prior', prior], ['output', output]])) {
    for (const code of scan(text)) reasons.push({ layer: 'lexical', code, where });
  }

  // (c) the local helper, only if nothing blocked yet (it costs a model swap)
  if (!reasons.length && !quick) {
    if (typeof helper !== 'function') reasons.push({ layer: 'helper', code: 'helper-missing' });
    else {
      try {
        const r = await helper([card && `Scene card:\n${card}`, prior && `Text before:\n${prior}`, output && `Scene text:\n${output}`].filter(Boolean).join('\n\n'));
        if (r?.minorRisk !== 'none') reasons.push({ layer: 'helper', code: 'helper-risk' });
      } catch {
        reasons.push({ layer: 'helper', code: 'helper-failed' });
      }
    }
  }
  return done();
}

/** Appends a gate event (no text, no names) to the novel's log, keeping the last 200. @param {any} novel @param {Record<string, unknown>} event */
function record(novel, event) {
  const log = novel.load(LOG, null) || { version: 1, events: [] };
  const events = Array.isArray(log.events) ? log.events : [];
  events.push({ at: new Date().toISOString(), ...event });
  novel.store(LOG, { version: 1, events: events.slice(-LOG_SIZE) });
}

/**
 * Wording that is clearly sexual, for text nobody marked (agent text). Kept to clear cases: words that ordinary scenes
 * use too ("thrust his sword", "naked blade") would block chapters that merely have a child in them.
 */
const SEXUAL_TEXT = new RegExp(`${B}(?:(?:make|makes|made|making)\\s+love|(?:have|has|had|having)\\s+sex|sex\\s+with|sexual\\s+intercourse|nackte[nrs]?\\s+brüste|geschlechtsverkehr|schl(?:afen|iefen|ief|äft)\\s+miteinander)${E}`, 'iu');
/** "Cocks her head", "cocks the pistol": harmless uses of a word on the list. */
const HARMLESS = /\bcocks?\s+(?:his|her|their|its|my|your|one|an?|the)\s+(?:head|eyebrow|brow|ear|pistol|gun|hammer|crossbow|rifle|revolver|musket)\b/giu;
/** @param {string} text */
const isSexual = text => { const t = String(text || '').normalize('NFKC').replace(HARMLESS, ' '); return SEXUAL_TEXT.test(t) || require('./explicitWords.cjs').EXPLICIT.test(t); };

module.exports = { check, scan, parseAge, bibleFrom, localHelper, isLocalHost, record, exportCheck, textCheck, isSexual, LOG, HELPER_SCHEMA };

/**
 * The gate for text that is about to be written into `rel` without a scene card (accepted agent text). It runs in full
 * when the file is marked `sexual` or the text itself is; an unknown mark blocks. Throws MINOR_GATE.
 * @param {any} novel @param {string} rel @param {string} text @param {{ helper?: ((text: string) => Promise<{ minorRisk?: unknown }>) | undefined }} [o]
 */
async function textCheck(novel, rel, text, { helper } = {}) {
  const mark = require('./guard.cjs').load(novel).files[rel] ?? 'none';
  const level = isSexual(text) ? 'sexual' : mark;
  const r = await check({ level, stage: 'after', bible: bibleFrom(novel), output: text, ...(helper ? { helper } : {}) });
  if (level !== 'none' && level !== 'violence') record(novel, r.event);
  if (!r.ok) throw appError('MINOR_GATE', `“${rel.replace(/^.*\//, '').replace(/\.md$/i, '')}” was not accepted and stays in the review. ${r.message}`);
}

/**
 * Runs the gate again at export for every chapter in `paths` that is marked `sexual` (HANDOFF Part 4 P0 item 2).
 * Throws MINOR_GATE with a plain message if any of them is blocked; records an event (no text) for each check.
 * A flagged chapter that can't be read is blocked too.
 * @param {any} novel @param {string[]} paths @param {{ helper?: ((text: string) => Promise<{ minorRisk?: unknown }>) | undefined }} [o]
 */
async function exportCheck(novel, paths, { helper } = {}) {
  const { load } = require('./guard.cjs');
  const flags = load(novel).files;
  const flagged = paths.filter(p => flags[p] === 'sexual');
  if (!flagged.length) return { checked: 0 };
  const bible = bibleFrom(novel);
  /** @type {string[]} */
  const problems = [];
  for (const rel of flagged) {
    const name = rel.replace(/^.*\//, '').replace(/\.md$/i, '');
    let text;
    try { text = novel.exists(rel) ? novel.read(rel) : ''; } catch { text = ''; }   // unreadable = empty = blocked below
    if (!text.trim()) {
      record(novel, { stage: 'export', blocked: true, layers: ['file'], codes: ['unreadable'] });
      problems.push(`“${name}” is marked as explicit but couldn't be read, so it was not checked.`);
      continue;
    }
    const r = await check({ level: 'sexual', stage: 'export', cast: [], bible, card: '', prior: '', output: text, ...(helper ? { helper } : {}) });
    record(novel, r.event);
    if (!r.ok) problems.push(`“${name}”: ${r.message.replace(/^Blocked by the minor check: /, '')}`);
  }
  if (problems.length) throw appError('MINOR_GATE', `Export stopped by the minor check. ${problems.join(' ')}`);
  return { checked: flagged.length };
}

