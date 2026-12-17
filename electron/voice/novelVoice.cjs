// A novel's preset voice (ADR 060, PR C8; HANDOFF C.3). The choice lives in `.margin/inkwright/voice.json`
// (`{schemaVersion: 1, preset: id | null, strength}`), not in setup.json; "Preset voice: <name>" goes into the Story
// Bible's `style.voice` only when that field is empty. When the writer drafts, `resolve` says what it can load:
//   - KoboldCpp started by Inkwright: the writer's GGUF with `--lora <adapter.gguf>` and `--loramult <strength>`;
//   - Ollama: the preset's own Ollama model, if one was made (Ollama 0.40 refuses adapters, so usually none);
//   - otherwise, or when the adapter is missing (another PC) or made for another base model ("needs retraining"), the
//     plain writer, with a notice the author sees.
// A scene (or the chapter note) that says "preset voice: no" is written without the voice.
const presets = require('./preset.cjs');

const FILE = 'inkwright/voice.json';
const DEFAULT = Object.freeze({ schemaVersion: 1, preset: null, strength: 1, used: [] });

/** @param {any} novel @returns {{ schemaVersion: number, preset: string | null, strength: number, used: { at: string, preset: string, name: string, chapter: string }[] }} */
function get(novel) {
  const v = novel.load(FILE, null) || {};
  return { ...DEFAULT, ...v, strength: clampStrength(v.strength), used: Array.isArray(v.used) ? v.used : [] };
}
const clampStrength = (/** @type {unknown} */ x) => { const n = Number(x); return Number.isFinite(n) && n > 0 ? Math.min(1, Math.max(0.3, Math.round(n * 100) / 100)) : 1; };

/**
 * Sets the novel's preset voice. Returns the new choice and whether `style.voice` was filled.
 * @param {any} novel @param {string} userData @param {{ preset: string | null, strength?: number }} choice
 */
function set(novel, userData, choice) {
  const cur = get(novel);
  const id = choice.preset ? String(choice.preset) : null;
  const p = id ? presets.list(userData).find(x => x.id === id) : null;
  if (id && !p) throw new Error('That preset voice is not in the Voice Lab on this PC.');
  const next = { ...cur, preset: id, strength: clampStrength(choice.strength ?? cur.strength) };
  novel.store(FILE, next);
  let filled = false;
  if (p) {
    const s = novel.load('setup.json', null);
    if (s && !String(s.values?.['style.voice'] || '').trim()) {
      s.values = { ...(s.values || {}), 'style.voice': `Preset voice: ${p.name}` };
      novel.store('setup.json', s);
      filled = true;
    }
  }
  return { choice: next, filled };
}

/**
 * What the writer can load for this novel now. `notice` is shown when the voice was chosen but can't be used.
 * @param {ReturnType<typeof get>} choice @param {ReturnType<typeof presets.list>} list presets.list(userData, writerModel)
 * @param {{ writerBackend?: string, koboldModel?: string, ollamaModel?: string }} s
 * @returns {{ active: boolean, name: string, preset: any, lora: string, loramult: number, ollamaModel: string, notice: string }}
 */
function resolve(choice, list, s) {
  const none = { active: false, name: '', preset: null, lora: '', loramult: 1, ollamaModel: '', notice: '' };
  if (!choice.preset) return none;
  const p = list.find(x => x.id === choice.preset);
  const plain = (/** @type {string} */ why) => ({ ...none, name: p?.name || choice.preset || '', preset: p || null, notice: `${why} This chapter is written with the plain writer.` });
  if (!p) return plain('The preset voice chosen for this novel is not in the Voice Lab on this PC.');
  if (!p.matches) return plain(`The preset voice “${p.name}” was trained for ${p.baseModel}, but the writer now uses another model: it needs retraining.`);
  if (s.writerBackend === 'koboldcpp') {
    if (!s.koboldModel) return plain(`The preset voice “${p.name}” needs Inkwright to start KoboldCpp (pick its model in Settings › AI › KoboldCpp).`);
    if (!p.ready) return plain(`The preset voice “${p.name}” has no adapter file on this PC (it was made on another PC, or deleted).`);
    return { ...none, active: true, name: p.name, preset: p, lora: p.adapter.path, loramult: choice.strength };
  }
  if (p.ollamaModel) return { ...none, active: true, name: p.name, preset: p, ollamaModel: p.ollamaModel };
  return plain(`The preset voice “${p.name}” works with KoboldCpp; this Ollama can’t load voice adapters.`);
}

/** True when a scene's card or the chapter note says to write without the preset voice. @param {string} text */
const optOut = text => /\b(use\s+)?(the\s+)?preset\s+voice(\s+for\s+this\s+(scene|chapter))?\s*:\s*no\b/i.test(String(text || ''));

/** Records that a draft was written with the voice (for the export reminder). @param {any} novel @param {{ preset: string, name: string, chapter: string }} u */
function recordUse(novel, u) {
  const v = get(novel);
  v.used = [...v.used, { at: new Date().toISOString(), ...u }].slice(-200);
  novel.store(FILE, v);
}

module.exports = { FILE, get, set, resolve, optOut, recordUse, clampStrength };
