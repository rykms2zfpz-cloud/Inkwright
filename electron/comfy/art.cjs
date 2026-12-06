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
const NEGATIVE = 'nsfw, nude, naked, sexual, cleavage, child, minor, teenager, young-looking, school uniform, text, watermark, signature, blurry, lowres, deformed hands, extra fingers';
const SEXUAL = /\b(nsfw|nude|nudity|naked|topless|lingerie|underwear|sexy|seductive|erotic|sexual|sex|breasts?|nipples?|cleavage|genitals?|nackt|erotisch)\b/iu;
// "Looks like <someone>", "photo of <First Last>": the no-real-people rule (HANDOFF Part 5.6). A heuristic, not a list.
const REAL_PERSON = [/\b(looks?\s+like|resembl\w*|look-?alike|in\s+the\s+likeness\s+of|played\s+by|as\s+played)\b/iu, /\b(photo|picture|image|portrait)\s+of\s+\p{Lu}\p{Ll}+\s+\p{Lu}\p{Ll}+/u];

/** The bundled API-format workflow templates. @returns {{ id: string, title: string, nodes: string[], customNodes?: { node: string, repo: string }[], workflow: Record<string, any> }[]} */
function templates() {
  const dir = path.join(RES, 'comfy-workflows');
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}
/** @returns {any[]} */
function catalog() { return JSON.parse(fs.readFileSync(path.join(RES, 'image-models.json'), 'utf8')).models; }

/** Fills "{{key}}" inputs; a value that is only a placeholder keeps its type (numbers stay numbers). @param {Record<string, any>} workflow @param {Record<string, any>} values */
function fill(workflow, values) {
  const walk = (/** @type {any} */ v) => {
    if (typeof v === 'string') {
      const whole = v.match(/^\{\{(\w+)\}\}$/);
      if (whole) { if (!(whole[1] in values)) throw new Error(`Workflow value missing: ${whole[1]}`); return values[whole[1]]; }
      return v.replace(/\{\{(\w+)\}\}/g, (_, k) => { if (!(k in values)) throw new Error(`Workflow value missing: ${k}`); return String(values[k]); });
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return walk(workflow);
}

/**
 * The best installed model for a style, with the files it needs; null if none fits.
 * @param {{ checkpoints: string[], diffusion_models: string[], vae: string[], text_encoders: string[], nodes: string[] }} installed
 * @param {{ style?: string, monetizing?: boolean }} o
 */
function pickModel(installed, { style = 'painterly', monetizing = true } = {}) {
  const tpl = new Map(templates().map(t => [t.id, t]));
  for (const m of catalog()) {
    if (!m.template || !(m.styles || []).includes(style)) continue;
    if (monetizing && m.nonCommercial) continue;
    const t = tpl.get(m.template);
    if (!t || t.nodes.some((/** @type {string} */ n) => (t.customNodes || []).some(c => c.node === n) && !installed.nodes.includes(n))) continue;
    const pool = t.nodes.includes('CheckpointLoaderSimple') ? installed.checkpoints : installed.diffusion_models;
    const file = pool.find(f => f.toLowerCase().includes(m.match) && f.toLowerCase().endsWith(m.ext));
    if (!file) continue;
    const textEncoder = m.needs?.textEncoder ? installed.text_encoders.find(f => new RegExp(m.needs.textEncoder, 'i').test(f)) : '';
    const vae = m.needs?.vae ? installed.vae.find(f => new RegExp(m.needs.vae, 'i').test(f)) : '';
    if ((m.needs?.textEncoder && !textEncoder) || (m.needs?.vae && !vae)) continue;
    return { ...m, file, textEncoder: textEncoder || '', vae: vae || '' };
  }
  return null;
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
 * @param {any} novel @param {string} name @param {{ style?: string, promptStyle?: 'natural' | 'tags', extra?: string }} o
 * @returns {{ ok: true, positive: string, negative: string, age: number } | { ok: false, message: string }}
 */
function portraitPrompt(novel, name, { style = 'painterly', promptStyle = 'natural', extra = '' } = {}) {
  const c = minorGate.bibleFrom(novel).find(b => b.name.toLowerCase() === String(name).toLowerCase() || b.aliases.some(a => a.toLowerCase() === String(name).toLowerCase()));
  if (!c) return { ok: false, message: `“${name}” is not in the Story Bible. Add them with an age and a look first.` };
  const age = minorGate.parseAge(c.age);
  if (age == null) return { ok: false, message: `${c.name} needs an age in the Story Bible written as a plain number (for example “30”). Inkwright only makes images of adults.` };
  if (age < 18) return { ok: false, message: `${c.name} is under 18 in the Story Bible. Inkwright only makes images of characters aged 18 or more.` };
  if (!c.appearance.trim()) return { ok: false, message: `${c.name} needs a look in the Story Bible (hair, face, clothes) so the picture matches them.` };
  const [lead, tail] = (STYLES[style] || STYLES.painterly)[promptStyle];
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
 * Renders one portrait and saves it (never over an existing file).
 * @param {any} novel @param {string} name @param {{ style?: string, monetizing?: boolean, extra?: string }} o
 * @param {{ base: string, queue: { run: (kind: 'comfy', fn: () => Promise<any>) => Promise<any> }, models?: any, seed?: () => number, now?: () => Date, signal?: AbortSignal, onProgress?: (p: any) => void, onStage?: (m: string) => void }} deps
 */
async function renderPortrait(novel, name, { style = 'painterly', monetizing = true, extra = '' } = {}, deps) {
  const client = require('./client.cjs');
  const first = portraitPrompt(novel, name, { style, extra });
  if (!first.ok) throw appError('IMAGE_BLOCKED', /** @type {any} */ (first).message);
  const installed = deps.models || await client.models(deps.base);
  const model = pickModel(installed, { style, monetizing });
  if (!model) throw appError('IMAGE_NO_MODEL', `No installed image model fits the “${style}” style${monetizing ? ' for a book you sell' : ''}. Settings › Images lists what to install.`);
  const p = portraitPrompt(novel, name, { style, extra, promptStyle: model.promptStyle });
  if (!p.ok) throw appError('IMAGE_BLOCKED', /** @type {any} */ (p).message);
  const t = templates().find(x => x.id === model.template);
  if (!t) throw new Error(`Workflow template not found: ${model.template}`);
  const seed = (deps.seed || (() => crypto.randomInt(1, 2 ** 31)))();
  const values = { model: model.file, textEncoder: model.textEncoder, vae: model.vae, positive: p.positive, negative: p.negative, seed, ...model.defaults };
  const wf = fill(t.workflow, values);
  const r = await deps.queue.run('comfy', () => client.run(deps.base, wf, { signal: deps.signal, onProgress: deps.onProgress, onStage: deps.onStage }));
  const img = r.images[0];
  if (!img) throw appError('COMFY_FAILED', 'ComfyUI finished without an image.');
  const char = minorGate.bibleFrom(novel).find(b => b.name.toLowerCase() === name.toLowerCase() || b.aliases.some(a => a.toLowerCase() === name.toLowerCase()));
  const who = char?.name || name;
  const date = (deps.now ? deps.now() : new Date()).toISOString();
  const file = freeName(novel, `Art/Characters/${safeName(who)}`, `${date.slice(0, 10)} seed ${seed}`);
  novel.writeRaw(file, img.bytes);
  const sidecar = { version: 1, kind: 'portrait', character: who, style, prompt: p.positive, negative: p.negative, seed, model: model.file, modelId: model.id, license: model.license,
    textEncoder: model.textEncoder || undefined, vae: model.vae || undefined, template: t.id, steps: values.steps, cfg: values.cfg, width: values.width, height: values.height,
    workflowSha256: crypto.createHash('sha256').update(JSON.stringify(t.workflow)).digest('hex'), sha256: crypto.createHash('sha256').update(img.bytes).digest('hex'),
    provenance: 'ai-generated', created: date };
  novel.writeRaw(file.replace(/\.png$/, '.json'), JSON.stringify(sidecar, null, 2) + '\n');
  return { file, sidecar };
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
      out.push({ file: novel.rel(abs), character: side.character || '', kind: side.kind, style: side.style, seed: side.seed, model: side.model, license: side.license, created: side.created, reference });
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

module.exports = { templates, catalog, fill, pickModel, portraitPrompt, refusal, renderPortrait, gallery, setReference, STYLES, NEGATIVE };
