// Voice bake-off (HANDOFF 2.2b, Part 4 P2 #14; ADR 012): the same scene card and seeds on 2–4 installed models,
// 2 samples each, judged as blind A/B pairs (the author reads, the model names stay hidden until every pair is
// decided). Ratings are a local Elo kept in the app's profile (the models are this PC's, not one novel's), shown
// next to the prose-eval numbers. Nothing leaves the PC.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pe = require('./proseEval.cjs');

const K = 32;
const START = 1000;
const folder = (/** @type {string} */ dir) => { const d = path.join(dir, 'bakeoff'); fs.mkdirSync(d, { recursive: true }); return d; };
const write = (/** @type {string} */ file, /** @type {any} */ v) => { fs.writeFileSync(`${file}.tmp`, JSON.stringify(v, null, 2)); fs.renameSync(`${file}.tmp`, file); };

/** @param {string} resources */
function cards(resources) { return JSON.parse(fs.readFileSync(path.join(resources, 'golden-cards.json'), 'utf8')); }

/**
 * Writes every sample (one model load per model, then its samples) and makes the blind pairs.
 * @param {string} dir the app profile folder
 * @param {{ cardId?: string, card?: string, models: string[], samples?: number, seed?: number }} o
 * @param {{ generate: (o: { model: string, prompt: string, options: any, signal?: AbortSignal | undefined }) => Promise<string>, ensure: (model: string) => Promise<any>, resources: string, template?: (model: string) => string, onStage?: (m: string) => void, signal?: AbortSignal | undefined }} deps
 */
async function run(dir, o, deps) {
  const models = [...new Set(o.models || [])];
  if (models.length < 2 || models.length > 4) throw new Error('Pick 2 to 4 models for a bake-off.');
  const g = cards(deps.resources);
  const golden = o.cardId ? g.cards.find((/** @type {any} */ c) => c.id === o.cardId) : null;
  if (o.cardId && !golden) throw new Error('Unknown scene card.');
  const card = golden || { id: 'custom', seed: o.seed || 4242, words: 350, card: String(o.card || '').trim(), next: '', recent: '' };
  if (!card.card) throw new Error('Write a scene card for the bake-off first.');
  const samples = Math.max(1, Math.min(3, o.samples || 2));
  const tpl = deps.template || require('../ai/promptBuilder.cjs').templateFor;
  const entries = [];
  for (const [mi, model] of models.entries()) {
    if (deps.signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
    deps.onStage?.(`Loading ${model} (${mi + 1} of ${models.length})`);
    await deps.ensure(model);
    const p = pe.promptFor(g, card, tpl(model));
    for (let s = 0; s < samples; s++) {
      deps.onStage?.(`${model}: sample ${s + 1} of ${samples}`);
      const seed = card.seed + s;
      const text = (p.prefill + await deps.generate({ model, prompt: p.prompt, options: pe.optionsFor(p.generate, seed), signal: deps.signal })).trim();
      entries.push({ id: `e${entries.length + 1}`, model, sample: s, seed, text, metrics: pe.metrics(text, { targetWords: card.words, codex: g.codex }) });
    }
  }
  const pairs = [];
  for (let s = 0; s < samples; s++) for (let i = 0; i < models.length; i++) for (let j = i + 1; j < models.length; j++) {
    const x = entries.find(e => e.model === models[i] && e.sample === s), y = entries.find(e => e.model === models[j] && e.sample === s);
    if (!x || !y) continue;
    const flip = crypto.randomInt(2) === 1;   // which side each model lands on is random
    pairs.push({ a: (flip ? y : x).id, b: (flip ? x : y).id, winner: null });
  }
  for (let i = pairs.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [pairs[i], pairs[j]] = /** @type {[any, any]} */ ([pairs[j], pairs[i]]); }
  const r = { id: `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`, created: new Date().toISOString(), card, models, samples, entries, pairs, done: false };
  write(path.join(folder(dir), `${r.id}.json`), r);
  return r;
}

/** @param {string} dir @param {string} id */
function load(dir, id) {
  if (!/^[\w-]+$/.test(id)) throw new Error('Unknown bake-off.');
  return JSON.parse(fs.readFileSync(path.join(folder(dir), `${id}.json`), 'utf8'));
}

/** Every run of one kind, oldest first: 'models' (the bake-off) or 'compare' (settings, ADR 068). @param {string} dir @param {'models' | 'compare'} kind @returns {any[]} */
function all(dir, kind) {
  return fs.readdirSync(folder(dir)).filter(x => x.endsWith('.json') && x !== 'elo.json').map(f => { try { return load(dir, f.replace(/\.json$/, '')); } catch { return null; } })
    .filter(r => r && (r.kind || 'models') === kind).sort((a, b) => (a.created < b.created ? -1 : 1));
}
/** The most recent bake-off, or null. @param {string} dir */
const latest = dir => all(dir, 'models').pop() || null;
/** @param {string} dir @param {any} r */
const save = (dir, r) => write(path.join(folder(dir), `${r.id}.json`), r);
/** @param {string} dir @param {string} id */
const remove = (dir, id) => { load(dir, id); fs.unlinkSync(path.join(folder(dir), `${id}.json`)); };

/** What the author sees: texts only, no model names, until every pair is decided. @param {any} r */
function blind(r) {
  const text = (/** @type {string} */ id) => ({ id, text: r.entries.find((/** @type {any} */ e) => e.id === id).text });
  return { id: r.id, card: r.card, done: r.done, count: r.models?.length, samples: r.samples, pairs: r.pairs.map((/** @type {any} */ p) => ({ a: text(p.a), b: text(p.b), winner: p.winner, ...(p.card ? { card: p.card } : {}) })) };
}

/** @param {{ ratings: Record<string, number>, games: number }} e @param {string} a @param {string} b @param {number} scoreA 1 = a won, 0.5 = tie */
function updateElo(e, a, b, scoreA) {
  const ra = e.ratings[a] ?? START, rb = e.ratings[b] ?? START;
  const ea = 1 / (1 + 10 ** ((rb - ra) / 400));
  return { ratings: { ...e.ratings, [a]: Math.round(ra + K * (scoreA - ea)), [b]: Math.round(rb + K * ((1 - scoreA) - (1 - ea))) }, games: e.games + 1 };
}

/** @param {string} dir */
function elo(dir) { try { return JSON.parse(fs.readFileSync(path.join(folder(dir), 'elo.json'), 'utf8')); } catch { return { ratings: {}, games: 0 }; } }

/** @param {string} dir @param {string} id @param {number} index @param {'a'|'b'|'tie'} pick */
function vote(dir, id, index, pick) {
  const r = load(dir, id);
  const p = r.pairs[index];
  if (!p) throw new Error('Unknown pair.');
  if (!['a', 'b', 'tie'].includes(pick)) throw new Error('Pick A, B or a tie.');
  if (p.winner) return r;   // one vote per pair: the Elo counts it once
  p.winner = pick;
  if (r.kind !== 'compare') {   // settings are not models: they have no rating
    const ma = r.entries.find((/** @type {any} */ e) => e.id === p.a).model, mb = r.entries.find((/** @type {any} */ e) => e.id === p.b).model;
    write(path.join(folder(dir), 'elo.json'), updateElo(elo(dir), ma, mb, pick === 'a' ? 1 : pick === 'b' ? 0 : 0.5));
  }
  r.done = r.pairs.every((/** @type {any} */ x) => x.winner);
  write(path.join(folder(dir), `${id}.json`), r);
  return r;
}

/** Per model: wins in this run, the local Elo, and the prose-eval averages. @param {string} dir @param {any} r */
function standings(dir, r) {
  const e = elo(dir);
  const rows = r.models.map((/** @type {string} */ m) => {
    const mine = r.entries.filter((/** @type {any} */ x) => x.model === m);
    const ids = new Set(mine.map((/** @type {any} */ x) => x.id));
    const wins = r.pairs.filter((/** @type {any} */ p) => (p.winner === 'a' && ids.has(p.a)) || (p.winner === 'b' && ids.has(p.b))).length;
    const s = pe.summarize(mine.map((/** @type {any} */ x) => x.metrics));
    return { model: m, wins, elo: e.ratings[m] ?? START, slopScore: s.slopScore, rep4: s.rep4, lengthRatio: s.lengthRatio };
  }).sort((/** @type {any} */ a, /** @type {any} */ b) => b.wins - a.wins || b.elo - a.elo);
  return { rows, winner: r.done && rows[0] && (!rows[1] || rows[0].wins > rows[1].wins) ? rows[0].model : null };
}

/** Settings for the winner: its catalog sampler preset when the catalog knows it. @param {string} model @param {{ models: any[] }} catalog */
function winnerPatch(model, catalog) {
  const m = catalog.models.find(x => x.pullRef === model || `${x.pullRef}:latest` === model);
  return m ? require('./recommender.cjs').patchFor(m, 'writer') : { ollamaModel: model };
}

module.exports = { run, load, all, save, remove, latest, blind, vote, standings, elo, updateElo, winnerPatch, cards };
