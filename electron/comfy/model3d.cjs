// 3D models from a description or a picture (M15 item 15a, ADR 124): Inkwright paints the thing alone in front of a plain wall,
// and TRELLIS.2 in the local ComfyUI turns the picture into a model with colours. Only pictures Inkwright painted become
// models, so the picture rules (adults, dressed, no real people) hold for them too. The result goes to Art/3D as a .glb.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { appError } = require('../storage/atomic.cjs');
const { safeName } = require('../core/novel.cjs');
const art = require('./art.cjs');

const ID = 'trellis2', TEMPLATE = 'model-trellis2', DIR = 'Art/3D';
const FILES = {
  model: { label: 'TRELLIS.2', re: /^trellis_?2_(int8|bf16|fp).*\.safetensors$/i, list: 'diffusion_models' },
  shapeVae: { label: 'TRELLIS.2 shape VAE', re: /^trellis_?2_shape_vae.*\.safetensors$/i, list: 'vae' },
  textureVae: { label: 'TRELLIS.2 texture VAE', re: /^trellis_?2_texture_vae.*\.safetensors$/i, list: 'vae' },
  vision: { label: 'DINOv3', re: /^dino_?v3.*\.safetensors$/i, list: 'clip_vision' },
  background: { label: 'BiRefNet', re: /^birefnet.*\.safetensors$/i, list: 'background_removal' },
};
/** Someone, not something: then the prompt says that they are grown up and dressed. */
const SOMEONE = /\b(m[ae]n|wom[ae]n|persons?|people|humans?|figures?|figurines?|statues?|dolls?|knights?|warriors?|soldiers?|guards?|heroe?s?|heroines?|kings?|queens?|princes?|princess(es)?|lords?|lad(y|ies)|mages?|wizards?|witch(es)?|sorcer\w*|priest\w*|monks?|assassins?|archers?|el(f|ves)|dwar(f|ves)|orcs?|goblins?|god(dess)?(es)?|angels?|demons?|devils?|fair(y|ies)|mermaids?|vampires?|succub\w*|incub\w*|nymphs?|dryads?|harp(y|ies)|centaurs?|lamias?|catgirls?|androids?)\b/i;

/** What belongs to someone is a thing: "angel wings", "a knight's helmet". */
const BELONGING = /\b[\p{L}-]+(['’]s|s['’])?\s+(wings?|horns?|tails?|ears?|antlers|claws?|masks?|helmets?|helms?|crowns?|armou?r|shields?|swords?|spears?|staffs?|staves|axes?|axe|bows?|boots?|gloves|gauntlets?|cloaks?|rings?|amulets?|lamps?|thrones?|chairs?|banners?)\b/giu;

const template = () => /** @type {any} */ (art.templates().find(t => t.id === TEMPLATE));
const catalog = () => art.catalog().find(m => m.id === ID);

/** Whether ComfyUI can make models, or what is missing. @param {any} installed client.models() @returns {{ ok: true, files: Record<string, string> } | { ok: false, missing: string[], old: boolean }} */
function find(installed) {
  /** @type {Record<string, string>} */ const files = {};
  const missing = [];
  for (const [k, w] of Object.entries(FILES)) {
    const f = (installed?.[w.list] || []).find((/** @type {string} */ x) => w.re.test(x.split(/[\\/]/).pop() || ''));
    if (f) files[k] = f; else missing.push(w.label);
  }
  const nodes = new Set(installed?.nodes || []), old = (template()?.nodes || []).some((/** @type {string} */ n) => !nodes.has(n));
  return missing.length || old ? { ok: false, missing, old } : { ok: true, files };
}

/**
 * The picture a thing is made from: alone, whole, evenly lit. @param {any} novel @param {string} what @param {{ style?: string, promptStyle?: 'natural' | 'tags' }} o
 * @returns {{ ok: true, positive: string, negative: string } | { ok: false, message: string }}
 */
function objectPrompt(novel, what, { style = 'painterly', promptStyle = 'natural' } = {}) {
  const text = require('./video.cjs').withoutNames(novel, String(what || '').trim().slice(0, 600), 'the hero').replace(/[.\s]+$/, '');
  if (!text) return { ok: false, message: 'Say what it should be, for example “a curved ram horn, dark brown, with deep ridges”.' };
  const why = art.refusal(text);
  if (why) return { ok: false, message: why };
  const dressed = SOMEONE.test(text.replace(BELONGING, 'thing')) ? 'An adult, fully dressed, standing upright with the arms a little away from the body' : text !== text.replace(BELONGING, '') ? 'only this, lying on its own, no head, no body, no person, no animal' : '';
  const look = { painterly: 'detailed fantasy game asset', anime: 'clean anime game asset', realistic: 'detailed realistic product picture' }[style] || 'detailed game asset';
  const parts = [look, text, dressed, 'the whole thing in the picture and nothing else', 'seen from the front and slightly from the side', 'even soft light, no strong shadows', 'plain light grey background'].filter(Boolean);
  return { ok: true, positive: promptStyle === 'tags' ? parts.join(', ') : `${parts.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join('. ')}.`, negative: `${art.NEGATIVE}, busy background, several objects, cropped, hands holding it` };
}

/** Paints the picture for a thing the author describes. @param {any} novel @param {string} what @param {any} o as for portraits @param {any} deps */
function paint(novel, what, o, deps) {
  return art.render(novel, { kind: 'object', build: ps => objectPrompt(novel, what, { style: o.style, promptStyle: ps }), dir: DIR, square: true, side: { title: String(what).trim().slice(0, 120) } }, o, deps);
}

/** Only a portrait or a painted thing has one subject to model; Studio's characters have better files of their own (ADR 123). @param {any} novel @param {string} file */
function source(novel, file) {
  const no = () => appError('MODEL_SOURCE', 'Only a portrait or a thing Inkwright painted can become a 3D model.');
  if (!/^Art\/[^\\:]+\.png$/i.test(file) || file.includes('..')) throw no();
  let side;
  try { side = JSON.parse(fs.readFileSync(novel.abs(file.replace(/\.png$/i, '.json')), 'utf8')); } catch { throw no(); }
  if (!['object', 'portrait'].includes(side.kind)) throw no();
  if (side.kind === 'portrait') {   // the age may have been changed since it was painted
    const p = art.portraitPrompt(novel, side.character);
    if (!p.ok) throw appError('MODEL_SOURCE', /** @type {any} */ (p).message);
  }
  return side;
}

/** Makes the model. `light`: without the finest stage, quicker and better for fur. @param {any} novel @param {string} file @param {any} deps as for clips, and light @returns {Promise<{ file: string, sidecar: any }>} */
async function make(novel, file, deps) {
  const client = require('./client.cjs'), side = source(novel, file), can = find(deps.models || await client.models(deps.base)), t = template();
  if (can.ok === false) throw appError('MODEL_NO_MODEL', can.old ? 'Your ComfyUI is too old for 3D models. Update it (version 0.34 or newer).' : `ComfyUI can't make 3D models yet. Missing: ${can.missing.join(', ')}. The Images page can download it.`);
  let light = !!deps.light;
  const bytes = fs.readFileSync(novel.abs(file)), seed = (deps.seed || (() => crypto.randomInt(1, 2 ** 31)))();
  const r = await deps.queue.run('comfy', async () => {
    deps.onStage?.('Sending the picture to ComfyUI');
    const image = await client.upload(deps.base, bytes, `model ${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.png`);
    const build = (/** @type {any} */ wf) => client.run(deps.base, art.fill(wf, { ...can.files, image, seed }), { signal: deps.signal, onProgress: deps.onProgress, onStage: deps.onStage, timeoutMs: 30 * 60000, lostMs: deps.lostMs || 240000 });
    try { return await build(light ? lighter(t) : t.workflow); } catch (e) {
      if (light || !/out of memory/i.test(/** @type {Error} */ (e).message)) throw e;   // bushy or lacy things: too much for a 12 GB card
      light = true;
      deps.onStage?.('Too much detail for this graphics card: trying again with less');
      await client.free(deps.base);
      return build(lighter(t));
    }
  });
  const got = r.images.find((/** @type {any} */ x) => /\.glb$/i.test(x.filename));
  if (!got || got.bytes.subarray(0, 4).toString('latin1') !== 'glTF') throw appError('COMFY_FAILED', 'ComfyUI finished without a 3D model.');
  const name = safeName(String(side.title || side.character || 'model')).slice(0, 60).trim() || 'model';
  let out = `${DIR}/${name}.glb`;
  for (let i = 2; novel.exists(out); i++) out = `${DIR}/${name} (${i}).glb`;
  novel.writeRaw(out, got.bytes);
  const m = catalog(), sidecar = { version: 1, kind: 'model', title: side.title || side.character, character: side.character, from: file, seed, triangles: triangles(got.bytes), lessDetail: light || undefined, models: can.files, license: m.license, licenseUrl: m.url, template: TEMPLATE,
    sha256: crypto.createHash('sha256').update(got.bytes).digest('hex'), provenance: 'ai-generated', created: (deps.now ? deps.now() : new Date()).toISOString() };
  novel.writeRaw(out.replace(/\.glb$/, '.model.json'), JSON.stringify(sidecar, null, 2) + '\n');
  return { file: out, sidecar };
}

/** The workflow without its finest stage; the template says which inputs then come from the stage before. @param {any} t */
const lighter = t => Object.fromEntries(Object.entries(t.workflow).map(([id, n]) => [id, t.light[id] ? { .../** @type {any} */ (n), inputs: { .../** @type {any} */ (n).inputs, ...t.light[id] } } : n]));

/** How many triangles a .glb has. @param {Buffer} b */
function triangles(b) {
  const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  return j.meshes.flatMap((/** @type {any} */ m) => m.primitives).reduce((/** @type {number} */ n, /** @type {any} */ p) => n + j.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0);
}

/** The models in Art/3D, newest first. @param {any} novel */
function list(novel) {
  let names;
  try { names = fs.readdirSync(novel.abs(DIR)); } catch { return []; }   // none made yet
  return names.filter(n => /\.glb$/i.test(n)).map(n => {
    let side = {};
    try { side = JSON.parse(fs.readFileSync(path.join(novel.abs(DIR), n.replace(/\.glb$/i, '.model.json')), 'utf8')); } catch { /* the author's own file, or its note is gone */ }
    return { title: n.replace(/\.glb$/i, ''), ...side, file: `${DIR}/${n}`, mb: fs.statSync(path.join(novel.abs(DIR), n)).size / 1e6 };
  }).sort((a, b) => String(/** @type {any} */ (b).created || '').localeCompare(String(/** @type {any} */ (a).created || '')));
}

/** The place of a model file, after a check that it is one. @param {any} novel @param {string} file */
function place(novel, file) {
  if (!/^Art\/3D\/[^\\/:]+\.glb$/i.test(String(file)) || !novel.exists(file)) throw appError('BAD_PATH', 'This 3D model is no longer there.');
  return novel.abs(file);
}

module.exports = { ID, find, objectPrompt, paint, source, make, list, place, catalog };
