// Short clips (HANDOFF Part 5.4 "video", M10; ADR 022): image→video with Wan 2.2 in the local ComfyUI. A clip always
// starts from a picture Inkwright made (it passed the image safety rules and has a sidecar); the author describes the
// movement. Names never reach the prompt, the image safety words refuse as for portraits, and the result goes to
// Art/Clips/ with a sidecar. A queue lets several clips render one after another, e.g. after an overnight run.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { appError } = require('../storage/atomic.cjs');
const minorGate = require('../ai/minorGate.cjs');
const { safeName } = require('../core/novel.cjs');
const art = require('./art.cjs');

const TEMPLATE = 'clip-wan22-i2v';
// The files of the 4-step Wan 2.2 image-to-video set (ComfyUI's own example uses the same names).
const WAN = {
  high: { label: 'Wan 2.2 i2v high-noise model', re: /wan2\.2_i2v_high_noise.*\.(safetensors|gguf)$/i, list: 'diffusion_models' },
  low: { label: 'Wan 2.2 i2v low-noise model', re: /wan2\.2_i2v_low_noise.*\.(safetensors|gguf)$/i, list: 'diffusion_models' },
  highLora: { label: 'lightx2v 4-step LoRA (high noise)', re: /i2v.*lightx2v.*high_noise.*\.safetensors$/i, list: 'loras' },
  lowLora: { label: 'lightx2v 4-step LoRA (low noise)', re: /i2v.*lightx2v.*low_noise.*\.safetensors$/i, list: 'loras' },
  textEncoder: { label: 'UMT5-XXL text encoder', re: /umt5.*\.safetensors$/i, list: 'text_encoders' },
  vae: { label: 'Wan 2.1 VAE', re: /wan_?2\.1_vae.*\.safetensors$/i, list: 'vae' },
};
const LICENSE = { license: 'Apache-2.0', licenseUrl: 'https://huggingface.co/Wan-AI/Wan2.2-I2V-A14B', commercial: true };
const NEGATIVE = 'static, frozen, blurry, low quality, jpeg artifacts, text, subtitles, watermark, extra fingers, deformed hands, deformed face, morphing, nsfw, nude, child';
const FPS = 16;

function template() {
  const t = art.templates().find(x => x.id === TEMPLATE);
  if (!t) throw new Error('The workflow for moving pictures is missing. Install Inkwright again.');
  return t;
}

/**
 * Whether ComfyUI can make clips: the Wan 2.2 files and the video nodes. Lists what is missing in plain words.
 * @param {any} installed client.models()
 * @returns {{ ok: true, files: Record<string, string> } | { ok: false, missing: string[] }}
 */
function findWan(installed) {
  /** @type {Record<string, string>} */
  const files = {};
  const missing = [];
  for (const [k, w] of Object.entries(WAN)) {
    const f = (installed?.[w.list] || []).find((/** @type {string} */ x) => w.re.test(x.split(/[\\/]/).pop() || ''));
    if (f) files[k] = f; else missing.push(w.label);
  }
  const nodes = new Set(installed?.nodes || []);
  const lacking = (template()?.nodes || []).filter((/** @type {string} */ n) => !nodes.has(n));
  if (lacking.length) missing.push(`ComfyUI nodes ${lacking.join(', ')} (update ComfyUI)`);
  return missing.length ? { ok: false, missing } : { ok: true, files };
}

/** The clip size for a picture: its shape, the long side 704 px, both sides multiples of 16 (as Wan needs). @param {{ width?: number, height?: number } | undefined} px */
function clipSize(px) {
  const w = px?.width || 2, h = px?.height || 3;
  const long = 704, short = Math.max(320, Math.round((long * Math.min(w, h)) / Math.max(w, h) / 16) * 16);
  return w >= h ? { width: long, height: short } : { width: short, height: long };
}

const esc = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The movement prompt: names of the cast become "the person", then the image safety rules apply.
 * @param {any} novel @param {string} motion
 * @returns {{ ok: true, positive: string, negative: string } | { ok: false, message: string }}
 */
function motionPrompt(novel, motion) {
  if (!String(motion || '').trim()) return { ok: false, message: 'Describe the movement first, for example “she turns her head, the lantern swings, the camera slowly pushes in”.' };
  const text = withoutNames(novel, String(motion).trim());
  const why = art.refusal(text);
  if (why) return { ok: false, message: why.replace('The description', 'The movement') };
  return { ok: true, positive: `${text.replace(/[.\s]+$/, '')}. Smooth natural motion, consistent with the picture.`, negative: NEGATIVE };
}

/** A text for a picture model without the names of the cast. @param {any} novel @param {string} text @param {string} [who] what stands in their place */
function withoutNames(novel, text, who = 'the person') {
  // full names, aliases, and the first name of a full name ("Mara" of "Mara Venn"; not "The" of "The Keeper")
  const first = (/** @type {string} */ n) => { const [w = '', ...rest] = n.split(/\s+/); return rest.length && w.length > 2 && !/^(the|a|an|lord|lady|sir|dr|mr|mrs|ms)$/i.test(w) ? [w] : []; };
  const names = [...new Set(minorGate.bibleFrom(novel).flatMap(b => [b.name, ...(b.aliases || [])]).filter(n => !!n).flatMap(n => [n, ...first(n)]))].sort((a, b) => b.length - a.length);
  for (const n of names) text = text.replace(new RegExp(`\\b${esc(n)}\\b`, 'giu'), who);
  return text.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_m, p, c) => p + c.toUpperCase());
}

/** The picture a clip starts from: only Inkwright's own art with a sidecar, never a chapter marked explicit. @param {any} novel @param {string} file */
function source(novel, file) {
  if (!/^Art\/[^\\:]+\.png$/i.test(file) || file.includes('..') || file.startsWith('Art/Clips/')) throw appError('CLIP_SOURCE', 'Pick a picture from the Images gallery.');
  let side;
  try { side = JSON.parse(fs.readFileSync(novel.abs(file.replace(/\.png$/i, '.json')), 'utf8')); } catch { throw appError('CLIP_SOURCE', 'Only pictures Inkwright painted (with their safety checks) can become clips.'); }
  if (!['portrait', 'moment', 'cover'].includes(side.kind)) throw appError('CLIP_SOURCE', 'Only pictures Inkwright painted can become clips.');
  if (side.chapter) {
    let files;
    try { files = require('../ai/guard.cjs').load(novel).files; } catch { throw appError('CLIP_SOURCE', 'The list of explicit chapters is damaged, so no clip is made from the story.'); }
    if (files[side.chapter] === 'sexual') throw appError('CLIP_SOURCE', 'This picture belongs to a chapter marked explicit, so no clip is made from it.');
  }
  return side;
}

/**
 * Renders one clip. deps: { base, queue, signal?, onStage?, onProgress?, models?, seed?, now? }.
 * @param {any} novel @param {{ file: string, motion: string, seconds?: number }} o @param {any} deps
 */
async function renderClip(novel, { file, motion, seconds = 5 }, deps) {
  const client = require('./client.cjs');
  const side = source(novel, file);
  const p = motionPrompt(novel, motion);
  if (!p.ok) throw appError('IMAGE_BLOCKED', /** @type {any} */ (p).message);
  const wan = findWan(deps.models || await client.models(deps.base));
  if (!wan.ok) throw appError('CLIP_NO_MODEL', `ComfyUI can't make clips yet. Missing: ${/** @type {any} */ (wan).missing.join('; ')}. The Images help says what to install.`);
  const t = template();
  const secs = Math.min(8, Math.max(2, Math.round(seconds)));
  const frames = secs * FPS + 1;
  const size = clipSize(side.pixels || { width: side.width, height: side.height });
  const seed = (deps.seed || (() => crypto.randomInt(1, 2 ** 31)))();
  const bytes = fs.readFileSync(novel.abs(file));
  const r = await deps.queue.run('comfy', async () => {
    deps.onStage?.('Sending the picture to ComfyUI');
    const image = await client.upload(deps.base, bytes, `clip ${crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.png`);
    const wf = art.fill(t.workflow, { .../** @type {any} */ (wan).files, image, positive: /** @type {any} */ (p).positive, negative: /** @type {any} */ (p).negative, seed, frames, fps: FPS, ...size });
    // a 14B model on a 12 GB card takes minutes; it swaps between the two halves, so allow long quiet stretches
    return client.run(deps.base, wf, { signal: deps.signal, onProgress: deps.onProgress, onStage: deps.onStage, timeoutMs: deps.timeoutMs || 45 * 60000, lostMs: deps.lostMs || 180000 });
  });
  const vid = r.images.find((/** @type {any} */ x) => /\.(mp4|webm|mov)$/i.test(x.filename)) || r.images[0];
  if (!vid) throw appError('COMFY_FAILED', 'ComfyUI finished without a clip.');
  const ext = (vid.filename.match(/\.(mp4|webm|mov)$/i)?.[1] || 'mp4').toLowerCase();
  const date = (deps.now ? deps.now() : new Date()).toISOString();
  const base = safeName(path.basename(file, '.png')).slice(0, 60);
  let out = `Art/Clips/${base} clip seed ${seed}.${ext}`;
  for (let i = 2; fs.existsSync(novel.abs(out)); i++) out = `Art/Clips/${base} clip seed ${seed} (${i}).${ext}`;
  novel.writeRaw(out, vid.bytes);
  const sidecar = { version: 1, kind: 'clip', from: file, fromKind: side.kind, character: side.character || undefined, chapter: side.chapter || undefined, motion: String(motion), prompt: /** @type {any} */ (p).positive, negative: /** @type {any} */ (p).negative,
    seed, frames, fps: FPS, seconds: secs, width: size.width, height: size.height, models: /** @type {any} */ (wan).files, ...LICENSE, template: t.id,
    workflowSha256: crypto.createHash('sha256').update(JSON.stringify(t.workflow)).digest('hex'), sha256: crypto.createHash('sha256').update(vid.bytes).digest('hex'),
    provenance: 'ai-generated', created: date };
  novel.writeRaw(out.replace(/\.\w+$/, '.json'), JSON.stringify(sidecar, null, 2) + '\n');
  return { file: out, sidecar };
}

// ---------- the clip queue (inkwright/clips.json): rendered one after another, e.g. after the night's chapters ----------
const QUEUE = 'inkwright/clips.json';
/** @param {any} novel */
function queue(novel) { return novel.load(QUEUE, { items: [] }); }
/** Adds a clip to the queue after checking the picture and the movement. @param {any} novel @param {{ file: string, motion: string, seconds?: number }} o */
function enqueue(novel, { file, motion, seconds = 5 }) {
  source(novel, file);
  const p = motionPrompt(novel, motion);
  if (!p.ok) throw appError('IMAGE_BLOCKED', /** @type {any} */ (p).message);
  const q = queue(novel);
  q.items.push({ id: crypto.randomUUID(), file, motion, seconds, status: 'waiting', added: new Date().toISOString() });
  novel.store(QUEUE, q);
  return q;
}
/** @param {any} novel @param {string} id */
function dequeue(novel, id) { const q = queue(novel); q.items = q.items.filter((/** @type {any} */ x) => x.id !== id || x.status === 'rendering'); novel.store(QUEUE, q); return q; }

/**
 * Renders every waiting clip, one after another. A failed clip is marked and the next one goes on; a cancel stops.
 * @param {any} novel @param {any} deps renderClip's deps
 */
async function runQueue(novel, deps) {
  const done = [];
  for (;;) {
    const q = queue(novel);
    const item = q.items.find((/** @type {any} */ x) => x.status === 'waiting' || x.status === 'rendering');
    if (!item) break;
    const set = (/** @type {any} */ patch) => { const q2 = queue(novel); const x = q2.items.find((/** @type {any} */ y) => y.id === item.id); if (x) Object.assign(x, patch); novel.store(QUEUE, q2); };
    await deps.beforeEach?.();   // the overnight run's temperature guard
    set({ status: 'rendering', started: new Date().toISOString() });
    deps.onStage?.(`Clip ${done.length + 1}: ${path.basename(item.file, '.png')}`);
    try {
      const r = await renderClip(novel, item, deps);
      set({ status: 'done', result: r.file, finished: new Date().toISOString() });
      done.push(r.file);
    } catch (e) {
      const err = /** @type {any} */ (e);
      if (err.cancelled) { set({ status: 'waiting' }); throw e; }
      set({ status: 'failed', error: err.message, finished: new Date().toISOString() });
    }
  }
  return done;
}

/** The clips in Art/Clips with their sidecars, newest first. @param {any} novel */
function clips(novel) {
  const dir = novel.abs('Art/Clips');
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names.filter(n => /\.(mp4|webm|mov)$/i.test(n)).map(n => {
    let side = {};
    try { side = JSON.parse(fs.readFileSync(path.join(dir, n.replace(/\.\w+$/, '.json')), 'utf8')); } catch { /* a clip without sidecar: list it anyway */ }
    return { file: `Art/Clips/${n}`, ...side };
  }).sort((a, b) => String(/** @type {any} */ (b).created).localeCompare(String(/** @type {any} */ (a).created)));
}

module.exports = { findWan, clipSize, motionPrompt, withoutNames, source, renderClip, queue, enqueue, dequeue, runQueue, clips, WAN, FPS, LICENSE };
