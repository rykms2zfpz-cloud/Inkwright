// Image bake-off (HANDOFF Part 5.3: "run an image bake-off like the voice bake-off"; ADR 027). The same picture
// description and seeds on 2–4 installed image models of one art style, 1–3 pictures each, judged as blind A/B pairs.
// Ratings are a local Elo in the app profile (the models belong to this PC, not to a novel), shown with the seconds
// per picture (Ampere cards have no FP8 speed-up, so speed matters) and the license. The winner can go first for that
// style (settings.imageModels). The pictures are test pictures: they stay in the profile, never in a novel's Art/.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const art = require('./art.cjs');
const { updateElo } = require('../core/bakeoff.cjs');

// Built-in subjects, so a bake-off needs no typing. Adults only, no names, safe for work (checked in tests).
const SUBJECTS = [
  { id: 'warrior', title: 'A character', text: 'Portrait of a 35-year-old adult woman, a scarred mercenary captain with short dark hair and a weathered leather coat, standing on a ship deck' },
  { id: 'lighthouse', title: 'A landscape', text: 'A lighthouse on a black cliff in a storm, one lit window, huge waves breaking on the rocks below' },
  { id: 'market', title: 'A busy place', text: 'A crowded night market in a fantasy harbour town, paper lanterns, stalls of spices and fish, people in cloaks' },
  { id: 'dragon', title: 'A creature', text: 'A great grey dragon circling a snowy mountain peak at dawn, tiny riders on the ridge below for scale' },
];

const folder = (/** @type {string} */ dir) => { const d = path.join(dir, 'image-bakeoff'); fs.mkdirSync(d, { recursive: true }); return d; };
const write = (/** @type {string} */ file, /** @type {any} */ v) => { fs.writeFileSync(`${file}.tmp`, JSON.stringify(v, null, 2)); fs.renameSync(`${file}.tmp`, file); };
const safeId = (/** @type {string} */ id) => { if (!/^[\w-]+$/.test(String(id))) throw new Error('Unknown bake-off.'); return id; };

/** The models a bake-off can use for a style. @param {any} installed @param {{ style?: string, monetizing?: boolean }} o */
function choices(installed, o) {
  return art.runnable(installed, o).map((/** @type {any} */ m) => ({ id: m.id, title: m.title, license: m.license, file: m.file }));
}

/** The prompt for one model, in the way it likes to be prompted. @param {any} model @param {string} style @param {string} subject */
function promptFor(model, style, subject) {
  const ps = model.promptStyle === 'tags' ? 'tags' : 'natural';
  const lead = /** @type {any} */ (art.STYLES[style] || art.STYLES.painterly)[ps][0];
  const s = subject.trim().replace(/[.\s]+$/, '');
  return ps === 'tags' ? `${lead}, ${s}` : `${lead} ${s}.`;
}

/** @param {string} dir @param {string} id @param {string} entry */
function imagePath(dir, id, entry) { return path.join(folder(dir), safeId(id), `${safeId(entry)}.png`); }

/**
 * Paints every picture (one model after the other, so each loads once) and makes the blind pairs.
 * @param {string} dir the app profile folder
 * @param {{ style?: string, models: string[], subjectId?: string, subject?: string, samples?: number }} o
 * @param {{ base: string, queue: { run: (kind: 'comfy', fn: () => Promise<any>) => Promise<any> }, models?: any, monetizing?: boolean, seed?: () => number, signal?: AbortSignal, onStage?: (m: string) => void, onProgress?: (p: any) => void }} deps
 */
async function run(dir, o, deps) {
  const client = require('./client.cjs');
  const style = o.style && art.STYLES[o.style] ? o.style : 'painterly';
  const ids = [...new Set(o.models || [])];
  if (ids.length < 2 || ids.length > 4) throw new Error('Pick 2 to 4 image models for a bake-off.');
  const subject = o.subjectId ? SUBJECTS.find(s => s.id === o.subjectId)?.text : String(o.subject || '').trim();
  if (!subject) throw new Error(o.subjectId ? 'Unknown picture for the bake-off.' : 'Describe the picture for the bake-off first.');
  const why = art.refusal(subject);
  if (why) throw new Error(why);
  const installed = deps.models || await client.models(deps.base);
  const can = art.runnable(installed, { style, monetizing: deps.monetizing !== false });
  const models = ids.map(id => {
    const m = can.find((/** @type {any} */ x) => x.id === id);
    if (!m) {
      const title = art.catalog().find((/** @type {any} */ x) => x.id === id)?.title || id;
      throw new Error(`${title} can’t paint the “${style}” style on this PC (not installed, not made for this style, or its license doesn’t allow selling).`);
    }
    return m;
  });
  const samples = Math.max(1, Math.min(3, o.samples || 2));
  const seed0 = (deps.seed || (() => crypto.randomInt(1, 2 ** 31 - 4)))();
  const id = `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString('hex')}`;
  fs.mkdirSync(path.join(folder(dir), id), { recursive: true });
  const entries = [];
  for (const [mi, m] of models.entries()) {
    const t = art.templates().find(x => x.id === m.template);
    if (!t) throw new Error(`Workflow template not found: ${m.template}`);
    const positive = promptFor(m, style, subject);
    for (let s = 0; s < samples; s++) {
      if (deps.signal?.aborted) throw Object.assign(new Error('Cancelled'), { cancelled: true });
      deps.onStage?.(`Model ${mi + 1} of ${models.length}: picture ${s + 1} of ${samples}`);   // no names: the bake-off is blind
      const seed = seed0 + s;
      const wf = art.fill(t.workflow, { model: m.file, textEncoder: m.textEncoder, vae: m.vae, positive, negative: art.NEGATIVE, seed, ...(m.defaults || {}) });
      const started = Date.now();
      const r = await deps.queue.run('comfy', () => client.run(deps.base, wf, { signal: deps.signal, onProgress: deps.onProgress }));
      const ms = Date.now() - started;
      if (!r.images[0]) throw new Error('ComfyUI finished without an image.');
      /** @type {any} */
      const e = { id: `e${entries.length + 1}`, model: m.id, title: m.title, license: m.license, file: m.file, sample: s, seed, ms, prompt: positive };
      fs.writeFileSync(imagePath(dir, id, e.id), r.images[0].bytes);
      entries.push(e);
    }
  }
  const pairs = [];
  for (let s = 0; s < samples; s++) for (let i = 0; i < models.length; i++) for (let j = i + 1; j < models.length; j++) {
    const x = entries.find(e => e.model === models[i].id && e.sample === s), y = entries.find(e => e.model === models[j].id && e.sample === s);
    if (!x || !y) continue;
    const flip = crypto.randomInt(2) === 1;
    pairs.push({ a: (flip ? y : x).id, b: (flip ? x : y).id, winner: null });
  }
  for (let i = pairs.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [pairs[i], pairs[j]] = /** @type {[any, any]} */ ([pairs[j], pairs[i]]); }
  const r = { id, created: new Date().toISOString(), style, subject, models: models.map(m => m.id), samples, entries, pairs, done: false };
  write(path.join(folder(dir), `${id}.json`), r);
  return r;
}

/** @param {string} dir @param {string} id */
function load(dir, id) { return JSON.parse(fs.readFileSync(path.join(folder(dir), `${safeId(id)}.json`), 'utf8')); }

/** The most recent run, or null. @param {string} dir */
function latest(dir) {
  const f = fs.readdirSync(folder(dir)).filter(x => x.endsWith('.json') && x !== 'elo.json').sort().pop();
  return f ? load(dir, f.replace(/\.json$/, '')) : null;
}

/** What the author sees while judging: picture ids only, no model names. @param {any} r */
function blind(r) {
  return { id: r.id, style: r.style, subject: r.subject, done: r.done, count: r.models.length, samples: r.samples,
    pairs: r.pairs.map((/** @type {any} */ p) => ({ a: p.a, b: p.b, winner: p.winner })) };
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
  const ma = r.entries.find((/** @type {any} */ e) => e.id === p.a).model, mb = r.entries.find((/** @type {any} */ e) => e.id === p.b).model;
  write(path.join(folder(dir), 'elo.json'), updateElo(elo(dir), ma, mb, pick === 'a' ? 1 : pick === 'b' ? 0 : 0.5));
  r.done = r.pairs.every((/** @type {any} */ x) => x.winner);
  write(path.join(folder(dir), `${id}.json`), r);
  return r;
}

/** Per model: wins in this run, the local image Elo, seconds per picture and the license. @param {string} dir @param {any} r */
function standings(dir, r) {
  const e = elo(dir);
  const rows = r.models.map((/** @type {string} */ m) => {
    const mine = r.entries.filter((/** @type {any} */ x) => x.model === m);
    const ids = new Set(mine.map((/** @type {any} */ x) => x.id));
    const wins = r.pairs.filter((/** @type {any} */ p) => (p.winner === 'a' && ids.has(p.a)) || (p.winner === 'b' && ids.has(p.b))).length;
    const seconds = Math.round(mine.reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.ms, 0) / Math.max(1, mine.length) / 100) / 10;
    return { model: m, title: mine[0]?.title || m, license: mine[0]?.license || '', wins, elo: e.ratings[m] ?? 1000, seconds };
  }).sort((/** @type {any} */ a, /** @type {any} */ b) => b.wins - a.wins || b.elo - a.elo);
  return { rows, winner: r.done && rows[0] && (!rows[1] || rows[0].wins > rows[1].wins) ? rows[0].model : null };
}

module.exports = { SUBJECTS, choices, promptFor, run, load, latest, blind, vote, standings, elo, imagePath };
