// The Story Setup Wizard's compatibility engine (ADR 057): conditions in json-rules-engine's shape, evaluated by this
// small file instead of a dependency. It turns a Blueprint into named facts, checks rules against them, scores cards
// and decides which steps show. Nothing here throws on odd input: a missing or unknown fact makes a condition false.
// Rules are advice; the author can dismiss any of them (an unusual combination can be the point of the story).

const { storyOf } = require('./storySoFar.cjs');

/** @typedef {import('../builders/schemas.cjs').Cond} Cond */
/** @typedef {Record<string, unknown>} Facts */

/** Fact names rules may use; keep them stable, the library depends on them. */
const FACTS = ['genre.primary', 'genre.all', 'tags', 'story', 'selected', 'system.id', 'system.crunch', 'system.modules', 'ladder.id',
  'ladder.cap', 'ladder.tiers', 'arcs.count', 'arcs.words', 'arcs.ids', 'arcs.tags', 'arcs.misplaced', 'arcs.expansions', 'arcs.wordsOff',
  'universe.id', 'universe.scope', 'universe.worlds', 'universe.regions', 'universe.floors', 'length.words', 'length.tier',
  'pov.count', 'cast.recurring', 'cast.ages', 'romance.heat', 'romance.promise', 'ending.tone', 'tropes.want', 'tropes.avoid',
  'arrival.kind', 'arrival.knows'];   // how the hero gets here and what they know (ADR 171)
/** Facts the cast psychology checks use (ADR 059, B3): `psych.dims.<dimension id>` is open-ended. */
const PSYCH_FACTS = ['psych.ids', 'psych.cues', 'age', 'cause'];
const KNOWN = new Set([...FACTS, ...PSYCH_FACTS]);
const known = (/** @type {string} */ fact) => KNOWN.has(fact) || /^psych\.dims\.[a-z0-9-]+$/.test(fact);
const warned = new Set();

const num = (/** @type {unknown} */ v) => typeof v === 'number' && Number.isFinite(v);
const list = (/** @type {unknown} */ v) => (Array.isArray(v) ? v.map(String) : []);
const arr = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : []);
const value = (/** @type {any} */ pick, /** @type {string} */ key) => pick?.values?.find((/** @type {any} */ kv) => kv?.key === key)?.value;

/**
 * Facts from a Blueprint and the library. Unknown template ids are skipped (a newer library may have dropped them).
 * @param {any} bp @param {{ byId: Map<string, any>, byKind?: Record<string, any[]> }} lib @returns {Facts}
 */
function facts(bp, lib) {
  const item = (/** @type {any} */ ref) => (ref?.id ? lib.byId.get(ref.id) : undefined);
  const pickOf = (/** @type {string} */ step) => arr(bp?.picks).find((/** @type {any} */ p) => p?.step === step)?.items?.find((/** @type {any} */ i) => i?.mode !== 'brainstorm');
  const answer = (/** @type {string} */ step, /** @type {string} */ key) => value(arr(bp?.picks).find((/** @type {any} */ p) => p?.step === step)?.items?.[0], key) || undefined;
  const genres = arr(bp?.genres).filter((/** @type {any} */ g) => g?.fromTemplate?.id);
  const arcs = arr(bp?.arcs).filter(Boolean);
  const systemPick = pickOf('step.system');
  const system = item(systemPick?.fromTemplate);
  const selected = [
    ...genres.map((/** @type {any} */ g) => g.fromTemplate.id),
    ...arr(bp?.picks).flatMap((/** @type {any} */ p) => arr(p?.items).map((/** @type {any} */ i) => i?.fromTemplate?.id)),
    bp?.ladder?.fromTemplate?.id, bp?.structure?.id, bp?.universe?.fromTemplate?.id,
    ...arcs.map((/** @type {any} */ a) => a.fromTemplate?.id),
    ...arr(bp?.people).map((/** @type {any} */ p) => p?.fromTemplate?.id),
    ...arr(bp?.tropes).filter((/** @type {any} */ t) => t?.stance === 'want').map((/** @type {any} */ t) => t.fromTemplate?.id),
  ].filter(id => typeof id === 'string' && lib.byId.has(id));
  // `story`: what the author decided, for scores and suggestions; `tags`: what was chosen, by the author or the wizard, for pages
  // and advice; cards that share a tag by chance open no page (F4, ADR 174)
  const story = storyOf(bp, lib), tags = new Set([...selected.flatMap(id => lib.byId.get(id).tags), ...story.firm]);

  const arcWords = arcs.map((/** @type {any} */ a) => (num(a.words) && a.words > 0 ? a.words : item(a.fromTemplate)?.words?.typical || 0));
  const total = arcWords.reduce((/** @type {number} */ s, /** @type {number} */ w) => s + w, 0);
  /** @type {string[]} */
  const misplaced = [];
  let before = 0;
  arcs.forEach((/** @type {any} */ a, /** @type {number} */ i) => {
    const t = item(a.fromTemplate);
    const at = total ? (before + arcWords[i] / 2) / total : 0;
    before += arcWords[i];
    // Arcs that repeat or may sit anywhere (time-skips, raids, tower floors) are never "misplaced".
    const anywhere = !t?.placement || t.repeatable || t.placement.to - t.placement.from >= 0.8;
    if (!anywhere && total && Math.abs(at - t.placement.typical) > 0.25) misplaced.push(t.id);
  });
  const words = bp?.length?.words;
  const tier = num(words) ? (lib.byKind?.length || []).find((/** @type {any} */ l) => (l.words.min ?? 0) <= words && words <= (l.words.max ?? Infinity)) : undefined;
  const u = bp?.universe;
  const modules = value(systemPick, 'modules');
  /** @type {Facts} */
  const f = {
    'genre.primary': genres.find((/** @type {any} */ g) => g.role === 'primary')?.fromTemplate.id ?? genres[0]?.fromTemplate.id,
    'genre.all': genres.map((/** @type {any} */ g) => g.fromTemplate.id),
    tags: [...tags], story: story.tags, because: story.because, selected,
    'system.id': system?.id, 'system.crunch': value(systemPick, 'crunch') ?? system?.crunch,
    'system.modules': typeof modules === 'string' && modules ? modules.split(',').map(s => s.trim()) : [],
    'ladder.id': bp?.ladder?.fromTemplate?.id, 'ladder.cap': bp?.ladder?.cap,
    'ladder.tiers': Array.isArray(bp?.ladder?.tiers) ? bp.ladder.tiers.length : undefined,
    'arcs.count': arcs.length, 'arcs.words': total,
    'arcs.ids': arcs.map((/** @type {any} */ a) => a.fromTemplate?.id).filter(Boolean),
    // unknown as soon as one arc is the author's own: nobody but the author knows what that one is about
    'arcs.tags': arcs.every((/** @type {any} */ a) => item(a.fromTemplate)) ? [...new Set(arcs.flatMap((/** @type {any} */ a) => item(a.fromTemplate).tags))] : undefined,
    'arcs.misplaced': misplaced,
    'arcs.expansions': arcs.filter((/** @type {any} */ a) => item(a.fromTemplate)?.expands).length,
    'arcs.wordsOff': num(words) && words > 0 && arcs.length ? Math.abs(total - words) / words : undefined,
    'universe.id': u?.fromTemplate?.id, 'universe.scope': item(u?.fromTemplate)?.scope,
    'universe.worlds': u?.worlds, 'universe.regions': u?.regions, 'universe.floors': u ? (u.floors ?? 0) : undefined,
    'length.words': words, 'length.tier': tier?.id,
    'pov.count': bp?.pov, 'cast.recurring': bp?.cast?.recurring, 'cast.ages': bp?.cast?.ages,
    'arrival.kind': answer('step.crossover', 'crossover'), 'arrival.knows': answer('step.crossover', 'knowledge'),
    'romance.heat': bp?.romance?.heat, 'romance.promise': bp?.romance?.promise, 'ending.tone': bp?.endingTone,
    'tropes.want': arr(bp?.tropes).filter((/** @type {any} */ t) => t?.stance === 'want').map((/** @type {any} */ t) => t.fromTemplate?.id).filter(Boolean),
    'tropes.avoid': arr(bp?.tropes).filter((/** @type {any} */ t) => t?.stance === 'avoid').map((/** @type {any} */ t) => t.fromTemplate?.id).filter(Boolean),
  };
  return f;
}

/**
 * True when the condition holds. Malformed conditions and missing facts are false, never an error.
 * @param {unknown} cond @param {Facts} f @returns {boolean}
 */
function evaluate(cond, f) {
  if (!cond || typeof cond !== 'object') return false;
  const c = /** @type {any} */ (cond);
  if (Array.isArray(c.all)) return c.all.length > 0 && c.all.every((/** @type {unknown} */ x) => evaluate(x, f));
  if (Array.isArray(c.any)) return c.any.some((/** @type {unknown} */ x) => evaluate(x, f));
  if ('not' in c) return !evaluate(c.not, f);
  if (typeof c.fact !== 'string') return false;
  if (!known(c.fact) && process.env.INKWRIGHT_DEV && !warned.has(c.fact)) { warned.add(c.fact); console.warn(`story setup: unknown fact "${c.fact}"`); }
  const v = Object.prototype.hasOwnProperty.call(f, c.fact) ? f[c.fact] : undefined;
  const want = c.value;
  if (c.op === 'exists') return (v != null) === (want !== false);
  if (v == null) return false;
  switch (c.op) {
    case 'eq': return v === want;
    case 'ne': return v !== want;
    case 'lt': return num(v) && num(want) && /** @type {number} */ (v) < /** @type {number} */ (want);
    case 'lte': return num(v) && num(want) && /** @type {number} */ (v) <= /** @type {number} */ (want);
    case 'gt': return num(v) && num(want) && /** @type {number} */ (v) > /** @type {number} */ (want);
    case 'gte': return num(v) && num(want) && /** @type {number} */ (v) >= /** @type {number} */ (want);
    case 'in': return Array.isArray(want) && want.includes(/** @type {any} */ (v));
    case 'nin': return Array.isArray(want) && !want.includes(/** @type {any} */ (v));
    case 'contains': return Array.isArray(v) && v.includes(want);
    case 'containsAny': return Array.isArray(v) && list(want).some(x => v.includes(x));
    case 'containsNone': return Array.isArray(v) && !list(want).some(x => v.includes(x));
    default: return false;
  }
}

/**
 * Events for the rules that fire. Dismissed rules are skipped. An `auto` rule only sets what the author has not
 * touched; when nothing is left for it to set, it stays quiet.
 * @param {any[]} rules @param {Facts} f @param {string[]} [dismissed] @param {string[]} [touched] settings the author changed by hand
 */
function run(rules, f, dismissed = [], touched = []) {
  const out = [];
  for (const r of rules) {
    if (dismissed.includes(r.id) || !evaluate(r.when, f)) continue;
    const e = { id: r.id, severity: r.severity, message: r.message, why: r.why, evidence: r.evidence, sources: r.sources, suggest: r.suggest, topics: r.topics };
    if (r.severity === 'auto') {
      const set = (r.set || []).filter((/** @type {any} */ kv) => !touched.includes(kv.key));
      if (set.length) out.push({ ...e, set });
    } else out.push(e);
  }
  return out;
}

/**
 * Cards of one kind, best first: affinity to the chosen tags, genre fit and length fit add up; `requires` and
 * `excludes` that fail become conflicts with a reason (greyed out, allowed in Advanced mode). At most 3 cards with a
 * positive score are "recommended".
 * @param {{ byKind: Record<string, any[]>, byId: Map<string, any> }} lib @param {string} kind @param {Facts} f
 */
function scores(lib, kind, f) {
  const tags = list(f.story || f.tags), selected = list(f.selected);
  // A sub-genre also fits cards meant for its parent (System apocalypse → LitRPG).
  const chosen = list(f['genre.all']);
  const genres = [...chosen, ...chosen.map(g => lib.byId.get(g)?.parent).filter(Boolean)];
  const words = num(f['length.words']) ? /** @type {number} */ (f['length.words']) : null;
  // length cards are judged by the main genre's range, not by the length already chosen (that would be circular):
  // +2 holds the genre's typical size, 0 is still inside its range, -2 is outside it
  const gw = lib.byId.get(/** @type {string} */ (f['genre.primary']))?.words;
  const has = (/** @type {string} */ ref) => (ref.startsWith('tag:') ? tags.includes(ref.slice(4)) : ref.startsWith('id:') ? selected.includes(ref.slice(3)) : false);
  const name = (/** @type {string} */ ref) => (ref.startsWith('id:') ? lib.byId.get(ref.slice(3))?.name || ref.slice(3) : ref.slice(4));
  const scored = (lib.byKind[kind] || []).map(it => {
    let score = it.affinity.reduce((/** @type {number} */ s, /** @type {any} */ a) => s + (tags.includes(a.tag) ? a.weight : 0), 0);
    if (it.genres.length && it.genres.some((/** @type {string} */ g) => genres.includes(g))) score += 2;
    if (kind === 'length') {
      if (gw?.typical != null) {
        const lo = it.words.min ?? 0, hi = it.words.max ?? Infinity;
        score += lo <= gw.typical && gw.typical <= hi ? 2 : hi >= (gw.min ?? 0) && lo <= (gw.max ?? Infinity) ? 0 : -2;
      }
    // an arc's words are its own size, not the story's, so arcs are never judged by the total length
    } else if (kind !== 'arc' && words != null && it.words && (it.words.min != null || it.words.max != null)) score += (it.words.min ?? 0) <= words && words <= (it.words.max ?? Infinity) ? 2 : -2;
    // structures fit by length: serial shapes from 1M words, standalone shapes below; the length default leads (§6)
    if (kind === 'structure' && words != null) {
      const long = words >= 1000000;
      if (it.fit.includes(long ? 'serial' : 'standalone')) score += 2;
      if (it.id === (long ? 'structure.serial-engine' : 'structure.three-act')) score += 1;
    }
    const conflicts = [
      ...it.excludes.filter(has).map((/** @type {string} */ r) => `Conflicts with ${name(r)}`),
      ...it.requires.filter((/** @type {string} */ r) => !has(r)).map((/** @type {string} */ r) => `Needs ${name(r)}`),
    ];
    return { id: it.id, score, conflicts };
  });
  // equal arcs come in story order (where they typically sit), so the recommended ones are the openers; other equal cards
  // keep the order of the library, which starts with the common ones
  const order = new Map((lib.byKind[kind] || []).map((it, i) => [it.id, i]));
  const at = (/** @type {string} */ id) => (kind === 'arc' ? lib.byId.get(id)?.placement?.typical ?? 0.5 : order.get(id) ?? 0);
  scored.sort((a, b) => (a.conflicts.length ? 1 : 0) - (b.conflicts.length ? 1 : 0) || b.score - a.score || at(a.id) - at(b.id) || a.id.localeCompare(b.id));
  let shown = 0;
  // only a card with a reason (a positive score) is recommended; ties at zero would be alphabetical, not advice
  return scored.map(s => ({ ...s, recommended: !s.conflicts.length && s.score > 0 && shown++ < 3, unusual: s.score < 0 }));
}

/** Steps whose `showIf` holds (steps without one always show), in order. @param {any[]} steps @param {Facts} f */
function visibleSteps(steps, f) {
  return steps.filter(s => !s.showIf || evaluate(s.showIf, f)).map(s => s.id);
}

module.exports = { FACTS, PSYCH_FACTS, known, facts, evaluate, run, scores, visibleSteps };
