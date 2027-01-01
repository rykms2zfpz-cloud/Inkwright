// Blind comparisons of settings (ADR 068), built on the voice bake-off (ADR 012): the same scene or question is
// answered twice, with one setting on and off. The author reads the two without knowing which is which. What was
// compared shows only when every pair is decided, together with how sure the result is. Nothing leaves the PC.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const bo = require('./bakeoff.cjs');

/** Fewer decided pairs than this say nothing, whatever the score. */
const ENOUGH = 10;

/** @type {Record<string, { title: string, ask: string, sides: [{ id: string, label: string }, { id: string, label: string }], material: 'scenes' | 'questions', bookText?: boolean }>} */
const TOPICS = {
  words: { title: 'Word choice: Fresh or Classic', ask: 'Which one reads better?', material: 'scenes', sides: [{ id: 'fresh', label: 'Fresh (Adaptive-P)' }, { id: 'classic', label: 'Classic (DRY + XTC)' }] },
  notes: { title: 'Ideas with or without scene notes', ask: 'Which ideas would you rather write?', material: 'questions', sides: [{ id: 'with', label: 'With notes from your books' }, { id: 'without', label: 'Without notes' }] },
  rare: { title: 'Finding passages: rare words count more, or all words the same', ask: 'Which passages are the better example for this scene?', material: 'scenes', bookText: true, sides: [{ id: 'rare', label: 'Rare words count more' }, { id: 'same', label: 'All words count the same' }] },
};

/** What is written about: the scenes (with the bake-off's golden cards) or the planning questions. @param {string} resources @param {string} topic @returns {any[]} */
function material(resources, topic) {
  const c = JSON.parse(fs.readFileSync(path.join(resources, 'comparison.json'), 'utf8'));
  if (topicOf(topic).material === 'questions') return c.questions;
  return [...bo.cards(resources).cards, ...c.scenes].map(x => ({ ...x, question: x.card }));
}

/** @param {string} id */
function topicOf(id) {
  const t = Object.hasOwn(TOPICS, id) ? TOPICS[id] : null;
  if (!t) throw new Error('Unknown comparison.');
  return t;
}

/**
 * Makes the pairs one after the other. Each finished pair is saved at once, so a stopped run can still be read.
 * `sample` returns the text of one side, or '' when that side has nothing to show for this scene.
 * @param {string} dir the app profile folder @param {{ topic: string, pairs?: number }} o
 * @param {{ sample: (side: string, item: any, seed: number) => Promise<string>, resources: string, by?: string, onStage?: (m: string) => void, signal?: AbortSignal }} deps
 */
async function run(dir, o, deps) {
  const t = topicOf(o.topic);
  const items = material(deps.resources, o.topic);
  const count = Math.max(2, Math.min(40, Math.round(Number(o.pairs)) || 20));
  /** @type {any} */
  const r = { id: `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`, kind: 'compare', topic: o.topic, by: deps.by || '', created: new Date().toISOString(), entries: [], pairs: [], identical: 0, skipped: 0, done: false };
  for (let i = 0; i < count; i++) {
    if (deps.signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
    const item = items[i % items.length];
    const seed = item.seed + 1000 * Math.floor(i / items.length);
    if (t.bookText && i >= items.length) break;   // the same scene would only find the same passages again
    deps.onStage?.(`Pair ${i + 1} of ${count}`);
    /** @type {string[]} */
  const texts = [];
    for (const s of t.sides) texts.push(String(await deps.sample(s.id, item, seed) || '').trim());
    if (!texts[0] || !texts[1]) { r.skipped++; continue; }
    if (texts[0] === texts[1]) { r.identical++; continue; }
    const ids = t.sides.map((s, k) => { const id = `e${r.entries.length + 1}`; r.entries.push({ id, model: s.id, text: texts[k] }); return id; });
    const flip = crypto.randomInt(2) === 1;
    r.pairs.push({ a: ids[flip ? 1 : 0], b: ids[flip ? 0 : 1], winner: null, card: [item.premise, item.question].filter(Boolean).join(' ') });
    bo.save(dir, r);
  }
  if (!r.pairs.length) throw new Error(r.identical ? 'Both settings gave exactly the same texts, so there is nothing to compare.' : 'There was nothing to show for these scenes.');
  return r;
}

/** What the author sees while reading: no setting names, no hint which side is which. @param {any} r */
function blind(r) {
  const t = topicOf(r.topic);
  return { ...bo.blind(r), topic: r.topic, title: t.title, ask: t.ask };
}

/** One vote. Passages from the author's books are not kept once they have been judged. @param {string} dir @param {string} id @param {number} index @param {'a'|'b'|'tie'} pick */
function vote(dir, id, index, pick) {
  const r = bo.vote(dir, id, index, pick);
  if (r.done && topicOf(r.topic).bookText && r.entries.some((/** @type {any} */ e) => e.text)) { for (const e of r.entries) e.text = ''; bo.save(dir, r); }
  return r;
}

/** How likely a score at least this uneven is when both sides are equally good (two-sided sign test). @param {number} a @param {number} b */
function chance(a, b) {
  const n = a + b, low = Math.min(a, b);
  let term = 0.5 ** n, sum = 0;
  for (let k = 0; k <= low; k++) { sum += term; term = term * (n - k) / (k + 1); }
  return Math.min(1, 2 * sum);
}

/** @param {number} a @param {number} b @returns {'few' | 'clear' | 'leaning' | 'none'} */
function verdict(a, b) {
  if (a + b < ENOUGH) return 'few';
  const p = chance(a, b);
  return p < 0.05 ? 'clear' : p < 0.2 ? 'leaning' : 'none';
}

/**
 * The counts of every finished comparison, added up per topic and per model that wrote. Unfinished ones are left out:
 * looking at a score halfway would no longer be blind. Counts only, no text. @param {string} dir
 */
function results(dir) {
  /** @type {Map<string, any>} */
  const rows = new Map();
  for (const r of bo.all(dir, 'compare').filter(x => x.done && Object.hasOwn(TOPICS, x.topic))) {
    const t = topicOf(r.topic), key = `${r.topic}\n${r.by}`;
    const row = rows.get(key) || { topic: r.topic, title: t.title, by: r.by, sides: t.sides.map(s => ({ ...s, wins: 0 })), ties: 0, identical: 0, skipped: 0 };
    const side = new Map(r.entries.map((/** @type {any} */ e) => [e.id, e.model]));
    for (const p of r.pairs) {
      if (p.winner === 'tie') row.ties++;
      else row.sides.find((/** @type {any} */ s) => s.id === side.get(p.winner === 'a' ? p.a : p.b)).wins++;
    }
    row.identical += r.identical; row.skipped += r.skipped;
    rows.set(key, row);
  }
  return [...rows.values()].map(row => {
    const [x, y] = row.sides.map((/** @type {any} */ s) => s.wins);
    return { ...row, chance: Math.round(chance(x, y) * 100) / 100, verdict: verdict(x, y), ahead: x === y ? null : x > y ? row.sides[0].label : row.sides[1].label };
  });
}

/** The comparison being read now (or null) and all results. @param {string} dir */
function current(dir) {
  const open = bo.all(dir, 'compare').filter(r => !r.done).pop();
  return { open: open ? blind(open) : null, results: results(dir), topics: Object.entries(TOPICS).map(([id, t]) => ({ id, title: t.title })) };
}

/** Throws away a comparison that is not finished; finished ones count. @param {string} dir @param {string} id */
function drop(dir, id) {
  const r = bo.load(dir, id);
  if (r.kind !== 'compare' || r.done) throw new Error('Only an unfinished comparison can be thrown away.');
  bo.remove(dir, id);
}

module.exports = { TOPICS, ENOUGH, material, run, blind, vote, chance, verdict, results, current, drop };
