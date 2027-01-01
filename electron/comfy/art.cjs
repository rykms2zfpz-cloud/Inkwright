// Character portraits through ComfyUI (HANDOFF Part 5.3–5.6; ADR 016). The prompt is built from the Story Bible
// appearance and the novel's style preset, never from chapter prose and never with the character's name. Images are
// SFW only, of adults only: a character needs a numeric Story Bible age of 18 or more, and the prompt is refused if it
// has sexual, minor-related or real-person wording (fail closed, like the minor gate for text). Each image is saved
// under Art/ with a sidecar JSON (prompt, seed, model, workflow, hash) so it can be reproduced and counts as provenance.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { appError } = require('../storage/atomic.cjs');
const minorGate = require('../ai/minorGate.cjs');
const { safeName } = require('../core/novel.cjs');

const RES = path.join(__dirname, '..', '..', 'resources');
const STYLES = /** @type {Record<string, { natural: [string, string], tags: [string, string] }>} */ ({
  painterly: {
    natural: ['Painterly fantasy concept art, an oil painting with visible brush strokes.', 'Head and shoulders portrait, looking at the viewer, dramatic soft rim light, rich muted colours, detailed atmospheric background.'],
    tags: ['masterpiece, best quality, painterly, oil painting, fantasy concept art', 'portrait, upper body, looking at viewer, rim light, detailed background'],
  },
  anime: {
    natural: ['Anime illustration in a clean light-novel style.', 'Upper body portrait, looking at the viewer, soft lighting, detailed background.'],
    tags: ['masterpiece, best quality, anime style, light novel illustration', 'solo, upper body, portrait, looking at viewer, detailed background'],
  },
  realistic: {
    natural: ['Cinematic realistic fantasy portrait, like a still from a film.', 'Head and shoulders, natural skin texture, shallow depth of field, moody lighting.'],
    tags: ['best quality, realistic, cinematic, fantasy', 'portrait, upper body, looking at viewer, depth of field'],
  },
});
/** The words of a style, or of the first one. @param {string} style */
const lookOf = style => STYLES[style] || /** @type {{ natural: [string, string], tags: [string, string] }} */ (STYLES.painterly);
const NEGATIVE = 'nsfw, nude, naked, sexual, cleavage, child, minor, teenager, young-looking, school uniform, text, watermark, signature, blurry, lowres, deformed hands, extra fingers';
const SEXUAL = /\b(nsfw|nude|nudity|naked|topless|lingerie|underwear|sexy|seductive|erotic|sexual|sex|breasts?|nipples?|cleavage|genitals?|nackt|erotisch|undress\w*|disrob\w*|strips? naked|ausziehen|zieht sich aus)\b|\b(takes?|taking|took|pulls?|pulling|pulled|slips?|slipping|slipped)\s+off\s+(her|his|their|its|the)\s+(clothes|clothing|dress|shirt|top|blouse|skirt|pants|trousers|robe|gown|bra|tunic)\b/iu;
// "Looks like <someone>", "photo of <First Last>": the no-real-people rule (HANDOFF Part 5.6). A heuristic, not a list.
const REAL_PERSON = [/\b(looks?\s+like|resembl\w*|look-?alike|in\s+the\s+likeness\s+of|played\s+by|as\s+played)\b/iu, /\b(photo|picture|image|portrait)\s+of\s+\p{Lu}\p{Ll}+\s+\p{Lu}\p{Ll}+/u];

/** The bundled API-format workflow templates. @returns {{ id: string, title: string, nodes: string[], customNodes?: { node: string, repo: string }[], checkNodes?: boolean, workflow: Record<string, any> }[]} */
function templates() {
  const dir = path.join(RES, 'comfy-workflows');
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}
/** @returns {any[]} */
function catalog() { return JSON.parse(fs.readFileSync(path.join(RES, 'image-models.json'), 'utf8')).models; }

/** Fills "{{key}}" inputs; a value that is only a placeholder keeps its type (numbers stay numbers). @param {Record<string, any>} workflow @param {Record<string, any>} values */
function fill(workflow, values) {
  /** @type {(v: any) => any} */
  const walk = v => {
    if (typeof v === 'string') {
      const whole = v.match(/^\{\{(\w+)\}\}$/);
      if (whole) { const key = String(whole[1]); if (!(key in values)) throw new Error(`Workflow value missing: ${key}`); return values[key]; }
      return v.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in values)) throw new Error(`Workflow value missing: ${k}`); return String(values[k]); });
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(workflow);
}

/** @typedef {{ checkpoints: string[], diffusion_models: string[], vae: string[], text_encoders: string[], nodes: string[] }} Installed */

/**
 * A catalog model with the installed files it needs, or null when it can't run here (files, nodes, template missing).
 * @param {any} m @param {Installed} installed
 */
function resolve(m, installed) {
  const t = m.template && templates().find(x => x.id === m.template);
  if (!t || t.nodes.some((/** @type {string} */ n) => (t.checkNodes || (t.customNodes || []).some((/** @type {any} */ c) => c.node === n)) && !installed.nodes.includes(n))) return null;
  const pool = t.nodes.includes('CheckpointLoaderSimple') ? installed.checkpoints : installed.diffusion_models;
  const file = pool.find(f => f.toLowerCase().includes(m.match) && f.toLowerCase().endsWith(m.ext));
  if (!file) return null;
  const textEncoder = m.needs?.textEncoder ? installed.text_encoders.find(f => new RegExp(m.needs.textEncoder, 'i').test(f)) : '';
  const vae = m.needs?.vae ? installed.vae.find(f => new RegExp(m.needs.vae, 'i').test(f)) : '';
  if ((m.needs?.textEncoder && !textEncoder) || (m.needs?.vae && !vae)) return null;
  return { ...m, file, textEncoder: textEncoder || '', vae: vae || '' };
}

/**
 * The installed catalog models that can paint a style (non-commercial ones hidden when monetizing). Models that take
 * reference pictures (kind "reference") are only listed with `reference`, and then only they are.
 * @param {Installed} installed @param {{ style?: string | undefined, monetizing?: boolean | undefined, reference?: boolean | undefined }} o
 */
function runnable(installed, { style = 'painterly', monetizing = true, reference = false } = {}) {
  return catalog().filter(m => (m.styles || []).includes(style) && !(monetizing && m.nonCommercial) && (m.kind === 'reference') === reference)
    .map(m => resolve(m, installed)).filter(Boolean);
}

/**
 * The best installed model for a style, with the files it needs; null if none fits. `prefer` (the image bake-off's
 * winner for this style) goes first when it can run; otherwise the catalog order decides.
 * @param {Installed} installed @param {{ style?: string | undefined, monetizing?: boolean | undefined, prefer?: string | undefined }} o
 */
function pickModel(installed, { style = 'painterly', monetizing = true, prefer = '' } = {}) {
  const all = runnable(installed, { style, monetizing });
  return all.find(m => m.id === prefer) || all[0] || null;
}

/**
 * The ComfyUI add-ons (custom nodes) a workflow may ask for. An add-on is a program that runs on the author's PC, so
 * Inkwright never installs one: it names it, links to it, and the author decides (HANDOFF Part 5.2, ADR 071).
 * @type {Record<string, string>} repo → name
 */
const ADD_ONS = { 'https://github.com/city96/ComfyUI-GGUF': 'ComfyUI-GGUF' };

/** The first add-on this model needs that ComfyUI does not have, or null. @param {any} m @param {string[]} nodes the node types ComfyUI has */
function missingAddOn(m, nodes) {
  const c = ((m.template && templates().find(x => x.id === m.template))?.customNodes || []).find((/** @type {any} */ x) => !nodes.includes(x.node));
  return c ? { name: ADD_ONS[c.repo] || c.node, url: c.repo } : null;
}

/**
 * The catalog models for a style, as the Images view lists them: installed or not, downloadable or by hand.
 * @param {{ checkpoints: string[], diffusion_models: string[], nodes: string[] }} installed @param {{ style?: string, monetizing?: boolean }} o
 */
function modelsFor(installed, { style = 'painterly', monetizing = true } = {}) {
  const all = [...installed.checkpoints, ...installed.diffusion_models].map(f => f.toLowerCase());
  return catalog().filter(m => (m.styles || []).includes(style) && !(monetizing && m.nonCommercial)).map(m => ({
    id: m.id, title: m.title, license: m.license, nonCommercial: m.nonCommercial, url: m.url, template: m.template, addOn: missingAddOn(m, installed.nodes),
    installed: all.some(f => f.includes(m.match) && f.endsWith(m.ext)) && (m.files || []).every((/** @type {any} */ x) => x.folder !== 'diffusion_models' || all.includes(x.filename.toLowerCase())),
    download: !m.gated && (m.files || []).length > 0,
    sizeGB: Math.round((m.files || []).reduce((/** @type {number} */ s, /** @type {any} */ x) => s + x.size, 0) / 1e8) / 10,
  }));
}

/** Why a prompt text may not be used, or '' if it may. @param {string} text */
function refusal(text) {
  if (SEXUAL.test(text)) return 'Images are safe-for-work only: the description has sexual or nude wording.';
  const minor = minorGate.scan(text);
  if (minor.length) return 'The description has wording about a minor or a young age (school, teen, child …). Inkwright only makes images of adults.';
  if (REAL_PERSON.some(re => re.test(text))) return 'The description seems to name or compare to a real person. Inkwright does not make images of real people.';
  return '';
}

/**
 * The portrait prompt for a Story Bible character, or why there is none.
 * @param {any} novel @param {string} name @param {{ style?: string, promptStyle?: 'natural' | 'tags', extra?: string, people?: any[] }} o
 * @returns {{ ok: true, positive: string, negative: string, age: number } | { ok: false, message: string }}
 */
function portraitPrompt(novel, name, { style = 'painterly', promptStyle = 'natural', extra = '', people = minorGate.bibleFrom(novel) } = {}) {
  const c = people.find(b => b.name.toLowerCase() === String(name).toLowerCase() || b.aliases.some((/** @type {any} */ a) => a.toLowerCase() === String(name).toLowerCase()));
  if (!c) return { ok: false, message: `“${name}” is not in the Story Bible or on the Cast page. Add them with an age and a look first.` };
  const age = minorGate.parseAge(c.age);
  if (age == null) return { ok: false, message: `${c.name} needs an age in the Story Bible written as a plain number (for example “30”). Inkwright only makes images of adults.` };
  if (age < 18) return { ok: false, message: `${c.name} is under 18 in the Story Bible. Inkwright only makes images of characters aged 18 or more.` };
  if (!c.appearance.trim()) return { ok: false, message: `${c.name} needs a look in the Story Bible (hair, face, clothes) so the picture matches them.` };
  const [lead, tail] = lookOf(style)[promptStyle];
  const look = c.appearance.trim().replace(/[.\s]+$/, '');
  const more = String(extra || '').trim().replace(/[.\s]+$/, '');
  const positive = promptStyle === 'tags'
    ? [lead, `adult, ${age} years old`, look, more, tail].filter(Boolean).join(', ')
    : [lead, `Portrait of a ${age}-year-old adult: ${look}.`, more && `${more}.`, tail].filter(Boolean).join(' ');
  const why = refusal(positive);
  if (why) return { ok: false, message: why };
  return { ok: true, positive, negative: NEGATIVE, age };
}

/** A file name under `dir` that does not exist yet. @param {any} novel @param {string} dir @param {string} base */
function freeName(novel, dir, base) {
  for (let i = 1; ; i++) {
    const rel = `${dir}/${base}${i === 1 ? '' : ` (${i})`}.png`;
    if (!novel.exists(rel)) return rel;
  }
}

/**
 * Picks the model, builds the prompt in the model's prompt style, renders through the GPU queue and saves the image
 * with its sidecar (never over an existing file).
 * @param {any} novel
 * @param {{ kind: string, build: (promptStyle: 'natural' | 'tags') => any, dir: string, landscape?: boolean | undefined, tall?: boolean | undefined, square?: boolean | undefined, side?: Record<string, any>, refs?: { character: string, file: string }[], needsRefs?: boolean | undefined }} what
 * @param {{ style?: string | undefined, monetizing?: boolean | undefined, prefer?: string | undefined }} o
 * @param {{ base: string, queue: { run: (kind: 'comfy', fn: () => Promise<any>) => Promise<any> }, models?: any, seed?: () => number, now?: () => Date, signal?: AbortSignal, onProgress?: (p: any) => void, onStage?: (m: string) => void, upscaleMs?: number }} deps
 */
async function render(novel, what, { style = 'painterly', monetizing = true, prefer = '' } = {}, deps) {
  const client = require('./client.cjs');
  const first = what.build('natural');
  if (!first.ok) throw appError('IMAGE_BLOCKED', first.message);
  const installed = deps.models || await client.models(deps.base);
  // With reference pictures and a model that reads them, the people keep their faces; otherwise they are described only.
  const refModel = what.refs?.length ? runnable(installed, { style, monetizing, reference: true })[0] : null;
  if (what.needsRefs && !refModel) throw appError('IMAGE_NO_MODEL', 'This needs an image model that reads pictures: FLUX.2 [klein] 4B. The Images page can download it (Models for this style).');
  const model = refModel || pickModel(installed, { style, monetizing, prefer });
  if (!model) throw appError('IMAGE_NO_MODEL', `No installed image model fits the “${style}” style${monetizing ? ' for a book you sell' : ''}. The Images view lists what to install.`);
  const p = what.build(model.promptStyle);
  if (!p.ok) throw appError('IMAGE_BLOCKED', p.message);
  const refs = refModel ? /** @type {{ character: string, file: string }[]} */ (what.refs).slice(0, refModel.maxReferences || 3) : [];
  if (refs.length) p.positive += refs.length === 1 ? ' The person looks exactly like the person in the reference picture.' : ' The people look exactly like the people in the reference pictures, in the same order.';
  const t = templates().find(x => x.id === model.template);
  if (!t) throw new Error(`Workflow template not found: ${model.template}`);
  const seed = (deps.seed || (() => crypto.randomInt(1, 2 ** 31)))();
  const d = model.defaults || {};
  const size = what.tall ? tallSize(d) : what.landscape ? { width: Math.max(d.width, d.height), height: Math.min(d.width, d.height) } : what.square ? { width: 1024, height: 1024 } : {};
  const values = { model: model.file, textEncoder: model.textEncoder, vae: model.vae, positive: p.positive, negative: p.negative, seed, ...d, ...size };
  let wf = fill(t.workflow, values);
  if (refs.length) {
    const names = [];
    for (const [i, r] of refs.entries()) names.push(await client.upload(deps.base, fs.readFileSync(novel.abs(r.file)), `reference ${i + 1}.png`));   // no names, as in prompts
    wf = withReferences(wf, names);
  }
  const upscaler = what.tall ? pickUpscaler(installed.upscale_models, style) : null;
  const r = await deps.queue.run('comfy', () => client.run(deps.base, wf, { signal: deps.signal, onProgress: deps.onProgress, onStage: deps.onStage }));
  const img = r.images[0];
  if (!img) throw appError('COMFY_FAILED', 'ComfyUI finished without an image.');
  const date = (deps.now ? deps.now() : new Date()).toISOString();
  const file = freeName(novel, what.dir, `${date.slice(0, 10)} seed ${seed}`);
  novel.writeRaw(file, img.bytes);   // kept even if the upscale below fails
  let bytes = img.bytes, upscaleError = '';
  if (upscaler) {
    // A second job on an emptied card: loading the upscaler next to the image model can freeze ComfyUI (seen with
    // 0.44 and dynamic VRAM). A freeze is stopped after the time limit and the painted picture is kept.
    try {
      deps.onStage?.(`Upscaling with ${upscaler}`);
      const up = await deps.queue.run('comfy', async () => {
        const ref = await client.upload(deps.base, img.bytes, `cover seed ${seed}.png`);
        return client.run(deps.base, upscaleWorkflow(ref, upscaler), { signal: deps.signal, onProgress: deps.onProgress, onStage: deps.onStage, timeoutMs: deps.upscaleMs || 180000 });
      });
      if (!up.images[0]) throw new Error('ComfyUI finished the upscale without an image.');
      bytes = up.images[0].bytes;
      novel.writeRaw(file, bytes);
    } catch (e) {
      if (/** @type {any} */ (e).cancelled) throw e;
      upscaleError = `The upscale didn't work, so the picture keeps its painted size: ${/** @type {Error} */ (e).message}`;
    }
  }
  const sidecar = { version: 1, kind: what.kind, ...what.side, style, prompt: p.positive, negative: p.negative, seed, model: model.file, modelId: model.id, license: model.license,
    references: refs.length ? refs.map(r => ({ character: r.character, file: r.file, sha256: crypto.createHash('sha256').update(fs.readFileSync(novel.abs(r.file))).digest('hex') })) : undefined,
    referencesSkipped: what.refs?.length && !refs.length ? 'No installed model reads reference pictures, so the people are described only.' : undefined,
    textEncoder: model.textEncoder || undefined, vae: model.vae || undefined, template: t.id, steps: values.steps, cfg: values.cfg, width: values.width, height: values.height,
    upscaler: upscaler && !upscaleError ? upscaler : undefined, upscaleError: upscaleError || undefined, pixels: pngSize(bytes) || undefined,
    workflowSha256: crypto.createHash('sha256').update(JSON.stringify(t.workflow)).digest('hex'), sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
    provenance: 'ai-generated', created: date };
  novel.writeRaw(file.replace(/\.png$/, '.json'), JSON.stringify(sidecar, null, 2) + '\n');
  return { file, sidecar };
}

/**
 * Adds reference pictures to a FLUX.2-type workflow: each uploaded picture is scaled to about one megapixel, encoded
 * with the VAE and chained onto both the positive and the negative conditioning (ComfyUI's ReferenceLatent), like
 * ComfyUI's own "Image Edit (Flux.2 Klein)" blueprint. Node ids 100+ are free in every bundled template.
 * @param {Record<string, any>} wf @param {string[]} images
 */
function withReferences(wf, images) {
  const out = { ...wf };
  const guider = Object.entries(out).find(([, n]) => n.class_type === 'CFGGuider');
  const vae = Object.keys(out).find(k => out[k].class_type === 'VAELoader');
  if (!guider || !vae) throw new Error('This workflow cannot take reference pictures.');
  let pos = guider[1].inputs.positive, neg = guider[1].inputs.negative;
  images.forEach((image, i) => {
    const id = (/** @type {number} */ k) => String(100 + i * 10 + k);
    out[id(0)] = { class_type: 'LoadImage', inputs: { image } };
    out[id(1)] = { class_type: 'ImageScaleToTotalPixels', inputs: { upscale_method: 'nearest-exact', megapixels: 1, resolution_steps: 1, image: [id(0), 0] } };
    out[id(2)] = { class_type: 'VAEEncode', inputs: { pixels: [id(1), 0], vae: [vae, 0] } };
    out[id(3)] = { class_type: 'ReferenceLatent', inputs: { conditioning: pos, latent: [id(2), 0] } };
    out[id(4)] = { class_type: 'ReferenceLatent', inputs: { conditioning: neg, latent: [id(2), 0] } };
    pos = [id(3), 0]; neg = [id(4), 0];
  });
  out[guider[0]] = { ...guider[1], inputs: { ...guider[1].inputs, positive: pos, negative: neg } };
  return out;
}

/** The reference pictures (Art/Characters/<name>/ref.png) of the given Story Bible characters that have one. @param {any} novel @param {string[]} names */
function referencesOf(novel, names, people = names.length ? minorGate.bibleFrom(novel) : []) {
  return names.map(n => character(novel, n, people)?.name).filter(Boolean)
    .map(name => ({ character: /** @type {string} */ (name), file: `Art/Characters/${safeName(/** @type {string} */ (name))}/ref.png` }))
    .filter(r => novel.exists(r.file));
}

/** The ESRGAN-type upscaler for cover art: an anime one for anime, otherwise a general one. @param {string[] | undefined} list @param {string} style */
function pickUpscaler(list, style) {
  const all = (list || []).filter(x => /[.](pth|safetensors)$/i.test(x));
  if (!all.length) return null;
  const anime = all.find(x => /anime/i.test(x));
  if (style === 'anime' && anime) return anime;
  return all.find(x => /ultrasharp|remacri|realesrgan_x4plus(?!_anime)|4x[_-]?nmkd/i.test(x)) || all.find(x => !/anime/i.test(x)) || all[0];
}

/** Upscales an uploaded picture with an ESRGAN-type model, with ComfyUI's own nodes. @param {string} image @param {string} name */
function upscaleWorkflow(image, name) {
  return {
    1: { class_type: 'LoadImage', inputs: { image } },
    2: { class_type: 'UpscaleModelLoader', inputs: { model_name: name } },
    3: { class_type: 'ImageUpscaleWithModel', inputs: { upscale_model: ['2', 0], image: ['1', 0] } },
    4: { class_type: 'PreviewImage', inputs: { images: ['3', 0] } },
  };
}

/** Width and height from a PNG header, or null. @param {Buffer} b */
function pngSize(b) {
  if (!b || b.length < 24 || b.readUInt32BE(12) !== 0x49484452) return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** A Story Bible character by name or alias. @param {any} novel @param {string} name */
function character(novel, name, people = minorGate.bibleFrom(novel)) {
  const k = String(name).toLowerCase();
  return people.find(b => b.name.toLowerCase() === k || b.aliases.some(a => a.toLowerCase() === k));
}

/** Renders one portrait of a Story Bible character. @param {any} novel @param {string} name @param {{ style?: string, monetizing?: boolean, extra?: string, prefer?: string }} o @param {any} deps */
function renderPortrait(novel, name, { style = 'painterly', monetizing = true, extra = '', prefer = '' } = {}, deps) {
  const who = character(novel, name)?.name || name;
  return render(novel, { kind: 'portrait', build: ps => portraitPrompt(novel, name, { style, extra, promptStyle: ps }), dir: `Art/Characters/${safeName(who)}`, side: { character: who } }, { style, monetizing, prefer }, deps);
}

// ---------- painted versions of Studio pictures (M15 item 18, ADR 119) ----------
const VIEWS = /** @type {Record<string, string>} */ ({ front: 'Full-length picture from the front', side: 'Full-length picture from the side', back: 'Full-length picture from behind', face: 'Head and shoulders portrait', view: 'Full-length picture' });
/**
 * Paints a Studio picture of one character again, in the novel's style and with clothes on: Studio's characters wear plain grey things. The same rules as a
 * portrait's, and only with a model that reads the picture; described only, it would be somebody else.
 * @param {any} novel @param {string} file @param {{ style?: string, monetizing?: boolean, extra?: string }} o @param {any} deps
 */
async function repaint(novel, file, { style = 'painterly', monetizing = true, extra = '' } = {}, deps) {
  if (!/^Art\/Characters\/[^/]+\/[^/]+\.png$/.test(file) || file.includes('..')) throw appError('BAD_PATH', 'Only a picture in Art/Characters can be painted.');
  const from = JSON.parse(fs.readFileSync(novel.abs(file.replace(/\.png$/, '.json')), 'utf8'));
  if (from.kind !== 'studio' || !from.character) throw appError('BAD_PATH', 'Only a picture from Studio with one character can be painted again.');
  const [lead] = lookOf(style).natural;
  const build = () => {
    const p = portraitPrompt(novel, from.character, { style });   // the age, the look and the refusals
    if (!p.ok) return p;
    const who = character(novel, from.character), clothes = String(extra).trim().replace(/[.\s]+$/, '');
    const positive = [lead, `${VIEWS[from.shot] || VIEWS.view}, the same pose and body as in the reference picture.`, `A ${p.age}-year-old adult: ${String(who?.appearance || '').trim().replace(/[.\s]+$/, '')}.`,
      `Fully dressed in ${clothes || 'complete, practical, detailed fantasy clothes that suit the character'}, nothing grey or plain from the reference picture is left.`, 'Dramatic soft light, detailed atmospheric background.'].join(' ');
    const why = refusal(positive);
    return why ? { ok: false, message: why } : { ...p, positive };
  };
  return render(novel, { kind: 'portrait', build, needsRefs: true, dir: file.slice(0, file.lastIndexOf('/')), side: { character: from.character, from: file }, refs: [{ character: from.character, file }] }, { style, monetizing }, deps);
}

// ---------- moments (HANDOFF Part 5.4 step 1) ----------
const esc = (/** @type {string} */ s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * What the prompts of story events are made from, read once: a novel can have a thousand events. `files` is null when the list of
 * explicit chapters is damaged. @param {any} novel
 */
function board(novel) {
  const map = novel.load('roadmap.json', null) || {};
  /** @type {Record<string, string> | null} */
  let files = null;
  try { files = require('../ai/guard.cjs').load(novel).files; } catch { /* the callers stop */ }
  /** @type {Map<string, any[]>} */
  const into = new Map();
  for (const l of map.links || []) { const list = into.get(l.to); if (list) list.push(l); else into.set(l.to, [l]); }
  const nodes = new Map((map.nodes || []).map((/** @type {any} */ n) => [n.id, n]));
  return { map, files, nodes, people: minorGate.bibleFrom(novel),
    linked: (/** @type {string} */ id, /** @type {string} */ kind) => (into.get(id) || []).filter(l => l.kind === kind).map(l => /** @type {any} */ (nodes.get(l.from))).filter(Boolean) };
}

/** Story events as picture suggestions: accepted roadmap events, never from a chapter marked explicit. @param {any} novel */
function moments(novel) {
  const b = board(novel), { map, files } = b;
  if (!files) return [];   // damaged flags: suggest nothing (fail closed)
  return (map.nodes || []).filter((/** @type {any} */ n) => n.kind === 'event' && !n.proposed && files[n.chapter] !== 'sexual').map((/** @type {any} */ e) => {
    const cast = b.linked(e.id, 'involves').filter((/** @type {any} */ n) => n.kind === 'character').map((/** @type {any} */ n) => n.title);
    const place = b.linked(e.id, 'at')[0];
    const p = momentPrompt(novel, e.id, { from: b });
    return { id: e.id, title: e.title, summary: e.summary || '', chapter: e.chapter || '', cast, references: referencesOf(novel, cast, b.people).map(r => r.character), place: place?.title || '', ok: p.ok, message: p.ok ? '' : /** @type {any} */ (p).message };
  });
}

/**
 * The prompt for a story event: people described (age and look), never named; the place from the roadmap; landscape.
 * @param {any} novel @param {string} id @param {{ style?: string | undefined, promptStyle?: 'natural' | 'tags' | undefined, from?: ReturnType<typeof board> }} o
 * @returns {{ ok: true, positive: string, negative: string, width: number, height: number } | { ok: false, message: string }}
 */
function momentPrompt(novel, id, { style = 'painterly', promptStyle = 'natural', from = board(novel) } = {}) {
  const e = from.nodes.get(id), { files } = from;
  if (e?.kind !== 'event') return { ok: false, message: 'This moment is no longer in the roadmap.' };
  if (!files) return { ok: false, message: 'The list of explicit chapters is damaged, so no pictures are made from the story.' };
  if (files[e.chapter] === 'sexual') return { ok: false, message: 'This moment is in a chapter marked explicit, so no picture is made from it.' };
  const linked = (/** @type {string} */ kind) => from.linked(e.id, kind);
  const people = [];
  let text = `${e.title}. ${e.summary || ''}`.trim();
  for (const n of linked('involves').filter((/** @type {any} */ n) => n.kind === 'character')) {
    const c = character(novel, n.title, from.people);
    if (!c) return { ok: false, message: `“${n.title}” is in this moment but not in the Story Bible. Add them with an age and a look.` };
    const age = minorGate.parseAge(c.age);
    if (age == null || age < 18) return { ok: false, message: `${c.name} is in this moment and is not a numeric 18 or more in the Story Bible. Inkwright only makes images of adults.` };
    if (!c.appearance.trim()) return { ok: false, message: `${c.name} needs a look in the Story Bible.` };
    for (const name of [c.name, ...c.aliases, ...(n.aliases || [])].sort((a, b) => b.length - a.length)) text = text.replace(new RegExp(`\\b${esc(name)}\\b`, 'giu'), `the ${age}-year-old`);
    people.push(`a ${age}-year-old adult: ${c.appearance.trim().replace(/[.\s]+$/, '')}`);
  }
  text = text.replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_m, p, c) => p + c.toUpperCase());   // a replaced name may start a sentence
  const place = linked('at')[0];
  const [lead] = lookOf(style)[promptStyle];
  const tail = promptStyle === 'tags' ? 'wide shot, scenery, dramatic lighting, detailed background' : 'Wide cinematic composition, dramatic light, detailed environment.';
  const parts = promptStyle === 'tags'
    ? [lead, text, ...people, place && `${place.title}${place.summary ? `, ${place.summary}` : ''}`, tail]
    : [lead, text, people.length ? `People: ${people.join('; ')}.` : '', place ? `Setting: ${place.title}${place.summary ? ` (${place.summary.replace(/[.\s]+$/, '')})` : ''}.` : '', tail];
  const positive = parts.filter(Boolean).join(promptStyle === 'tags' ? ', ' : ' ');
  const why = refusal(positive);
  if (why) return { ok: false, message: why };
  return { ok: true, positive, negative: NEGATIVE, width: 1216, height: 832 };
}

/** Renders a story moment into Art/Chapters/<chapter>/. @param {any} novel @param {string} id @param {{ style?: string | undefined, monetizing?: boolean | undefined, prefer?: string | undefined }} o @param {any} deps */
function renderMoment(novel, id, o = {}, deps) {
  const e = ((novel.load('roadmap.json', null) || {}).nodes || []).find((/** @type {any} */ n) => n.id === id) || {};
  const chapter = (String(e.chapter || 'Story').split('/').pop() || '').replace(/\.md$/i, '');
  const m = moments(novel).find((/** @type {any} */ x) => x.id === id);
  return render(novel, { kind: 'moment', landscape: true, refs: referencesOf(novel, m?.cast || []), build: ps => momentPrompt(novel, id, { style: o.style, promptStyle: ps }), dir: `Art/Chapters/${safeName(chapter)}`,
    side: { eventId: id, title: e.title, chapter: e.chapter, cast: m?.cast || [] } }, o, deps);
}

/** A cover-shaped size (about 1 : 1.6, like the Kindle cover) with the same pixel count the model was trained for, in steps of 64. @param {{ width?: number, height?: number }} d */
function tallSize(d) {
  const area = (Number(d.width) || 1024) * (Number(d.height) || 1024);
  const width = Math.max(512, Math.round(Math.sqrt(area / 1.6) / 64) * 64);
  return { width, height: Math.round(width * 1.6 / 64) * 64 };
}

const COVER_NEGATIVE = `${NEGATIVE}, letters, words, typography, title, caption, logo, frame, border, book mockup`;

/**
 * The prompt for cover art: the author's idea, as a picture with no text at all and an empty area where Inkwright
 * will set the title. Story Bible people named in the idea are described (age and look), never named; only adults.
 * @param {any} novel @param {{ idea?: string | undefined, style?: string | undefined, promptStyle?: 'natural' | 'tags' | undefined, titlePosition?: 'top' | 'bottom' | undefined }} o
 * @returns {{ ok: true, positive: string, negative: string, width: number, height: number } | { ok: false, message: string }}
 */
function coverPrompt(novel, { idea = '', style = 'painterly', promptStyle = 'natural', titlePosition = 'top' } = {}) {
  let text = String(idea).trim().replace(/\s+/g, ' ');
  if (!text) return { ok: false, message: 'Describe the picture for the cover first (what should be on it, no text).' };
  const people = [];
  for (const c of minorGate.bibleFrom(novel)) {
    const names = [c.name, ...c.aliases].filter(Boolean).sort((a, b) => b.length - a.length);
    if (!names.some(n => new RegExp(`\\b${esc(n)}\\b`, 'iu').test(text))) continue;
    const age = minorGate.parseAge(c.age);
    if (age == null || age < 18) return { ok: false, message: `${c.name} is not a numeric 18 or more in the Story Bible. Inkwright only makes images of adults.` };
    if (!c.appearance.trim()) return { ok: false, message: `${c.name} needs a look in the Story Bible.` };
    for (const n of names) text = text.replace(new RegExp(`\\b${esc(n)}\\b`, 'giu'), `the ${age}-year-old`);
    people.push(`a ${age}-year-old adult: ${c.appearance.trim().replace(/[.\s]+$/, '')}`);
  }
  text = text.replace(/^(\p{Ll})/u, c => c.toUpperCase());
  const room = titlePosition === 'bottom' ? 'bottom' : 'top';
  const [lead] = lookOf(style)[promptStyle];
  const parts = promptStyle === 'tags'
    ? [lead, 'book cover art', text, ...people, `calm empty area at the ${room} third`, 'no text, no letters, no logo', 'dramatic lighting, detailed']
    : [lead, `Book cover art: ${text.replace(/[.\s]+$/, '')}.`, people.length ? `People: ${people.join('; ')}.` : '', `Keep the ${room} third calm and simple, with no important detail, as space for a title.`, 'No text, no letters, no logo anywhere in the picture.', 'Dramatic light, rich detail, portrait format.'];
  const positive = parts.filter(Boolean).join(promptStyle === 'tags' ? ', ' : ' ');
  const why = refusal(positive);
  if (why) return { ok: false, message: why };
  return { ok: true, positive, negative: COVER_NEGATIVE, ...tallSize({ width: 832, height: 1216 }) };
}

/** Renders cover art into Art/Covers/<book>/. @param {any} novel @param {{ book: string, idea: string, style?: string | undefined, monetizing?: boolean | undefined, prefer?: string | undefined, titlePosition?: 'top' | 'bottom' | undefined }} o @param {any} deps */
function renderCover(novel, o, deps) {
  const book = String(o.book || '').trim() || 'Cover';
  return render(novel, { kind: 'cover', tall: true, build: ps => coverPrompt(novel, { idea: o.idea, style: o.style, promptStyle: ps, titlePosition: o.titlePosition }), dir: `Art/Covers/${safeName(book)}`,
    side: { book, idea: o.idea, titlePosition: o.titlePosition || 'top' } }, { style: o.style, monetizing: o.monetizing, prefer: o.prefer }, deps);
}

/** Every image under Art/ that has a sidecar, newest first. @param {any} novel */
function gallery(novel) {
  /** @type {any[]} */
  const out = [];
  const root = novel.abs('Art');
  const walk = (/** @type {string} */ dir) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }   // no Art folder yet
    for (const e of entries) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) { walk(abs); continue; }
      if (!/\.png$/i.test(e.name) || /^ref\.png$/i.test(e.name)) continue;
      let side;
      try { side = JSON.parse(fs.readFileSync(abs.replace(/\.png$/i, '.json'), 'utf8')); } catch { continue; }   // not one of ours
      let reference = false;
      try { reference = JSON.parse(fs.readFileSync(path.join(dir, 'ref.json'), 'utf8')).from === novel.rel(abs); } catch { /* no reference picked yet */ }
      out.push({ file: novel.rel(abs), shot: side.shot, character: side.character || '', title: side.title || '', book: side.book || '', kind: side.kind, style: side.style, seed: side.seed, model: side.model, license: side.license, created: side.created, reference });
    }
  };
  walk(root);
  return out.sort((a, b) => String(b.created).localeCompare(String(a.created)));
}

/** Makes a portrait the character's reference (Art/Characters/<name>/ref.png) and links it from the codex. @param {any} novel @param {string} file */
function setReference(novel, file) {
  if (!/^Art\/Characters\/[^/]+\/[^/]+\.png$/.test(file) || file.includes('..')) throw appError('BAD_PATH', 'Only a portrait in Art/Characters can be a reference (the path is outside it).');
  const side = JSON.parse(fs.readFileSync(novel.abs(file.replace(/\.png$/, '.json')), 'utf8'));
  const dir = file.slice(0, file.lastIndexOf('/'));
  novel.writeRaw(`${dir}/ref.png`, fs.readFileSync(novel.abs(file)));
  novel.writeRaw(`${dir}/ref.json`, JSON.stringify({ from: file, character: side.character, set: new Date().toISOString() }, null, 2) + '\n');
  const cx = require('../core/codex.cjs');
  const entries = novel.load(cx.STORE, null);
  if (Array.isArray(entries)) {
    const e = entries.find((/** @type {any} */ x) => String(x.name).toLowerCase() === String(side.character).toLowerCase());
    if (e) { e.image = `${dir}/ref.png`; novel.store(cx.STORE, entries); }
  }
  return `${dir}/ref.png`;
}

module.exports = { ADD_ONS, missingAddOn, withReferences, referencesOf, templates, catalog, modelsFor, fill, pickModel, resolve, runnable, portraitPrompt, refusal, render, renderPortrait, repaint, moments, momentPrompt, renderMoment, coverPrompt, renderCover, tallSize, pickUpscaler, pngSize, gallery, setReference, freeName, STYLES, NEGATIVE };
