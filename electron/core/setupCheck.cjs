// First-start check (ADR 030): which programs Inkwright works best with are on this PC, and a one-click install for
// the missing ones. Reading never changes anything. Installing happens only when the author clicks, and only for the
// fixed list below: Windows Package Manager (winget) with an exact package id, Ollama's own model download, or
// Inkwright's checked (SHA-256) image-model download. Everything else opens the program's download page.
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { appError } = require('../storage/atomic.cjs');

/**
 * The programs, in the order they are shown. `winget` ids were checked with `winget show` on 2026-12-06.
 * @type {{ id: string, title: string, why: string, winget?: string, url: string, license: string, size?: string }[]}
 */
const PROGRAMS = [
  { id: 'ollama', title: 'Ollama', why: 'Runs a writer model on your own graphics card: private and free.', winget: 'Ollama.Ollama', url: 'https://ollama.com/download', license: 'MIT', size: 'about 1 GB' },
  { id: 'writer', title: 'A writer model', why: 'The model Ollama writes your prose with, picked for your graphics card.', url: 'https://ollama.com/library', license: 'Apache-2.0' },
  { id: 'claude', title: 'Claude Code', why: 'Claude plans, reviews and checks continuity, with your own Claude plan.', winget: 'Anthropic.ClaudeCode', url: 'https://claude.com/product/claude-code', license: 'Anthropic terms', size: 'about 200 MB' },
  { id: 'comfyui', title: 'ComfyUI', why: 'Paints portraits, story moments and cover art on your graphics card.', winget: 'Comfy.ComfyUI-Desktop', url: 'https://www.comfy.org/download', license: 'GPL-3.0', size: 'about 500 MB, more on first start' },
  { id: 'image', title: 'An image model', why: 'The model ComfyUI paints with. Z-Image Turbo is free to use for books you sell.', url: 'https://huggingface.co/Tongyi-MAI/Z-Image-Turbo', license: 'Apache-2.0' },
];
const IMAGE_MODEL = 'z-image-turbo';

/**
 * The check, from what the probes found. Pure, so it is tested without a PC.
 * `recommended` follows the PC: with an NVIDIA card of 8 GB or more, local writing and pictures are the best setup;
 * with less, Claude alone is the easier one and the local programs are optional.
 * @param {{ platform?: string, hw: { gpus: { vramMB: number }[] }, advice: { writer: { model: string, label: string, size: string } },
 *   ollama: { running: boolean, installed: boolean, models: string[] }, claude: { installed: boolean, loggedIn: boolean },
 *   comfy: { installed: boolean, root?: string, imageModels: string[] }, winget: boolean }} f
 */
function check(f) {
  const vram = Math.max(0, ...f.hw.gpus.map(g => g.vramMB));
  const strong = vram >= 7800;
  const win = (f.platform || process.platform) === 'win32';
  const how = (/** @type {typeof PROGRAMS[number]} */ p) => (win && f.winget && p.winget ? { kind: 'winget', id: p.winget } : { kind: 'link', url: p.url });
  /** @param {string} id */
  const program = id => /** @type {typeof PROGRAMS[number]} */ (PROGRAMS.find(p => p.id === id));
  const writer = f.advice.writer;
  const hasWriter = f.ollama.models.length > 0;   // any model the author already has counts
  /** @type {Record<string, { ok: boolean, detail: string, action?: any, need: 'recommended' | 'optional' }>} */
  const state = {
    ollama: f.ollama.installed || f.ollama.running
      ? { ok: true, detail: f.ollama.running ? 'Installed and running.' : 'Installed. Inkwright starts it when it needs it.', need: strong ? 'recommended' : 'optional' }
      : { ok: false, detail: 'Not found.', action: how(program('ollama')), need: strong ? 'recommended' : 'optional' },
    writer: hasWriter
      ? { ok: true, detail: `Installed: ${f.ollama.models.slice(0, 3).join(', ')}${f.ollama.models.length > 3 ? ' …' : ''}.`, need: strong ? 'recommended' : 'optional' }
      : { ok: false, detail: `Suggested for your PC: ${writer.label} (${writer.size}).`, action: f.ollama.running ? { kind: 'pull', model: writer.model } : { kind: 'after', what: 'Ollama' }, need: strong ? 'recommended' : 'optional' },
    claude: f.claude.installed
      ? { ok: f.claude.loggedIn, detail: f.claude.loggedIn ? 'Installed and signed in.' : 'Installed, not signed in yet.', action: f.claude.loggedIn ? undefined : { kind: 'login' }, need: 'recommended' }
      : { ok: false, detail: 'Not found.', action: how(program('claude')), need: 'recommended' },
    comfyui: f.comfy.installed
      ? { ok: true, detail: `Found at ${f.comfy.root}.`, need: strong ? 'recommended' : 'optional' }
      : { ok: false, detail: strong ? 'Not found.' : 'Not found. Painting needs an NVIDIA graphics card with 8 GB or more.', action: strong ? how(program('comfyui')) : { kind: 'link', url: program('comfyui').url }, need: strong ? 'recommended' : 'optional' },
    image: f.comfy.imageModels.length
      ? { ok: true, detail: `Found: ${f.comfy.imageModels.slice(0, 3).join(', ')}.`, need: strong ? 'recommended' : 'optional' }
      : { ok: false, detail: 'None found in ComfyUI’s models folder.', action: f.comfy.installed ? { kind: 'model', id: IMAGE_MODEL } : { kind: 'after', what: 'ComfyUI' }, need: strong ? 'recommended' : 'optional' },
  };
  const items = PROGRAMS.map(p => ({ id: p.id, title: p.title, why: p.why, license: p.license, size: p.id === 'writer' ? writer.size : p.id === 'image' ? 'about 12 GB' : p.size, ...state[p.id] }));
  const missing = items.filter(i => !i.ok && i.need === 'recommended').length;
  return {
    items, missing,
    summary: missing === 0 ? 'Everything Inkwright works best with is ready.'
      : `${missing} recommended ${missing === 1 ? 'part is' : 'parts are'} missing. Inkwright works without ${missing === 1 ? 'it' : 'them'}, with fewer features.`,
    pc: vram ? `NVIDIA graphics card with ${Math.round(vram / 1024)} GB` : 'No NVIDIA graphics card found',
  };
}

const MODEL_KINDS = ['checkpoints', 'diffusion_models', 'unet'];

/**
 * The extra model folders ComfyUI reads from extra_model_paths.yaml (a model folder shared with Forge or A1111).
 * Only the simple form ComfyUI documents: sections with base_path and `kind: folder` or a `|` list of folders.
 * @param {string} root @returns {string[]}
 */
function extraModelFolders(root) {
  let text;
  try { text = fs.readFileSync(path.join(root, 'extra_model_paths.yaml'), 'utf8'); } catch { return []; }
  /** @type {string[]} */ const out = [];
  /** @type {{ base: string, kinds: Record<string, string[]> }[]} */ const sections = [];
  /** @type {string[] | null} */ let list = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, '');
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) { sections.push({ base: '', kinds: {} }); list = null; continue; }   // a new section, e.g. "forge:"
    const sec = sections[sections.length - 1];
    if (!sec) continue;
    const m = line.match(/^\s+([\w-]+):\s*(.*)$/);
    if (m) {
      const key = m[1] || '', value = (m[2] || '').trim().replace(/^["']|["']$/g, '');
      if (key === 'base_path') { sec.base = value; list = null; }
      else { list = sec.kinds[key] = []; if (value && value !== '|') list.push(value); }
    } else if (list) list.push(line.trim());
  }
  for (const sec of sections)
    for (const kind of MODEL_KINDS)
      for (const p of sec.kinds[kind] || []) out.push(path.resolve(root, sec.base, p));
  return out;
}

/** Image model files ComfyUI can see (its own model folders and the extra ones) that the catalog knows. @param {string} root */
function imageModelsIn(root) {
  const catalog = require('../comfy/art.cjs').catalog().filter((/** @type {any} */ m) => m.kind === 'image');
  const out = new Set();
  for (const dir of [...MODEL_KINDS.map(sub => path.join(root, 'models', sub)), ...extraModelFolders(root)]) {
    /** @type {string[]} */ let names;
    try { names = fs.readdirSync(dir, { recursive: true }).map(String); } catch { continue; }   // folder not there
    for (const n of names) {
      const low = path.basename(n).toLowerCase();
      const m = catalog.find((/** @type {any} */ c) => low.includes(c.match) && low.endsWith(c.ext));
      if (m) out.add(m.title);
    }
  }
  return [...out];
}

/** Ollama's program on this PC (installed but not running is still "installed"). */
function ollamaInstalled() {
  const local = process.env.LOCALAPPDATA;
  const candidates = process.platform === 'win32'
    ? [local && path.join(local, 'Programs', 'Ollama', 'ollama.exe'), 'C:\\Program Files\\Ollama\\ollama.exe']
    : ['/usr/local/bin/ollama', '/opt/homebrew/bin/ollama', '/usr/bin/ollama', '/Applications/Ollama.app'];
  return candidates.some(p => p && fs.existsSync(p));
}

/** @param {string} exe @param {string[]} args @param {number} timeout @returns {Promise<{ code: number, out: string }>} */
function run(exe, args, timeout) {
  return new Promise(resolve => {
    try {
      execFile(exe, args, { windowsHide: true, timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) =>
        resolve({ code: err ? (typeof /** @type {any} */ (err).code === 'number' ? /** @type {any} */ (err).code : -1) : 0, out: `${stdout || ''}${stderr || ''}` }));
    } catch { resolve({ code: -1, out: '' }); }   // the program is not there
  });
}

/** Whether winget can be used (Windows 10/11 with App Installer). */
async function hasWinget() { return process.platform === 'win32' && (await run('winget', ['--version'], 15000)).code === 0; }

/**
 * Installs one program of the list with winget, silently, after the author clicked Install. Only the fixed ids
 * above can be installed; winget itself checks the installer's hash.
 * @param {string} id @param {{ runner?: typeof run, onStage?: (m: string) => void }} [o]
 */
async function install(id, { runner = run, onStage } = {}) {
  const p = PROGRAMS.find(x => x.id === id);
  if (!p?.winget) throw appError('SETUP_UNKNOWN', 'Inkwright can only install the programs on its own list.');
  onStage?.(`Installing ${p.title} with the Windows Package Manager. Windows may ask you to allow it.`);
  const r = await runner('winget', ['install', '--id', p.winget, '--exact', '--silent', '--disable-interactivity',
    '--accept-package-agreements', '--accept-source-agreements', '--source', 'winget'], 30 * 60 * 1000);
  // 0 = installed; -1978335189 (0x8A15002B) = already installed, nothing newer
  if (r.code !== 0 && r.code !== -1978335189 && !/already installed|No newer package/i.test(r.out)) {
    throw appError('SETUP_INSTALL', `${p.title} was not installed (winget said: ${r.out.trim().split(/\r?\n/).filter(Boolean).pop() || `code ${r.code}`}). You can install it from ${p.url}.`);
  }
  return { id, title: p.title };
}

module.exports = { PROGRAMS, IMAGE_MODEL, check, imageModelsIn, ollamaInstalled, hasWinget, install, run };
