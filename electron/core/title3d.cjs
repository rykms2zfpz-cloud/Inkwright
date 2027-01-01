// The book title as real 3D lettering (ADR 113): Blender, a free program on this PC, renders the title in gold, steel,
// stone, ice, ember or bronze as a picture with a transparent background. The Cover studio lays it over the art in
// place of the flat type. The finished picture is the author's: it goes to Upload/Covers, where other programs can use it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const RES = path.join(__dirname, '..', '..', 'resources');
const MATERIALS = Object.freeze([{ id: 'gold', label: 'Gold' }, { id: 'steel', label: 'Steel' }, { id: 'bronze', label: 'Old bronze' },
  { id: 'stone', label: 'Stone' }, { id: 'ice', label: 'Ice' }, { id: 'ember', label: 'Glowing embers' }]);
const LOOK = 1;             // raise it when the script draws titles differently, so old ones are offered again
const OLDEST = [4, 2];      // the first Blender that knows every node the script uses
const BOX = { width: 1900, height: 1040 };   // 300 DPI across a 6 inch front

/** Blender's version folders, newest first: "Blender 5.3" → [5, 3]. @param {string} name */
const version = name => (/^Blender (\d+)\.(\d+)/i.exec(name) || []).slice(1).map(Number);
/** Above 0 when `a` is the newer version, 0 when they are the same. @param {number[]} a @param {number[]} b */
const newer = ([a = 0, b = 0], [c = 0, d = 0]) => a - c || b - d;

/**
 * The Blender to use: the one the author picked, or the newest in Program Files. '' when there is none (or only old ones).
 * @param {{ picked?: string, folders?: string[] }} [o]
 */
function find({ picked = '', folders = [process.env.ProgramFiles, process.env['ProgramW6432']].filter(Boolean).map(f => path.join(String(f), 'Blender Foundation')) } = {}) {
  if (picked && fs.existsSync(picked)) return picked;
  const found = [];
  for (const dir of new Set(folders)) {
    let names;
    try { names = fs.readdirSync(dir); } catch { continue; }   // not installed there
    for (const n of names) {
      const v = version(n), exe = path.join(dir, n, 'blender.exe');
      if (v.length && newer(v, OLDEST) >= 0 && fs.existsSync(exe)) found.push({ v, exe });
    }
  }
  return found.sort((a, b) => newer(b.v, a.v))[0]?.exe || '';
}

/** What a finished title belongs to: another title or material needs another picture. @param {string} title @param {string} material */
const key = (title, material) => crypto.createHash('sha256').update(JSON.stringify([LOOK, String(title).trim().toUpperCase(), material])).digest('hex').slice(0, 16);

/**
 * The finished title for this cover, or null when there is none, it is gone, or the title has changed since.
 * `cover.json` may come from anywhere, so only a PNG directly in Upload/Covers is read.
 * @param {any} novel @param {{ title?: string, titleLook?: string, title3d?: any }} spec
 */
function current(novel, spec) {
  const t = spec.title3d;
  if (!spec.titleLook || t?.material !== spec.titleLook || !/^Upload\/Covers\/[^/\\:]+\.png$/i.test(String(t.file)) || t.key !== key(spec.title || '', t.material)) return null;
  const abs = novel.abs(t.file);
  return fs.existsSync(abs) ? { abs, file: t.file, lines: Math.max(1, Math.min(4, Number(t.lines) || 1)), width: Number(t.width) || BOX.width, height: Number(t.height) || BOX.height } : null;
}

/**
 * Renders the title. The words travel in a file, never on the command line.
 * @param {string} exe @param {{ title: string, material: string }} o @param {{ signal?: AbortSignal, run?: typeof spawn, timeout?: number }} [deps]
 * @returns {Promise<{ png: Buffer, lines: number, width: number, height: number }>}
 */
async function render(exe, { title, material }, { signal, run = spawn, timeout = 15 * 60000 } = {}) {
  if (!MATERIALS.some(m => m.id === material)) throw new Error('Pick what the title is made of first.');
  if (!String(title || '').trim()) throw new Error('The book needs a title first. Set it under Details.');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-title-'));
  try {
    // copied out: Blender cannot look inside the installed app's archive
    for (const [from, to] of /** @type {[string, string][]} */ ([['blender/title3d.py', 'title3d.py'], ['fonts/Cinzel-Title.ttf', 'title.ttf']])) fs.writeFileSync(path.join(dir, to), fs.readFileSync(path.join(RES, from)));
    const out = path.join(dir, 'title.png'), job = path.join(dir, 'job.json');
    fs.writeFileSync(job, JSON.stringify({ title: String(title).trim(), material, ...BOX, font: path.join(dir, 'title.ttf'), out }));
    const said = await new Promise((resolve, reject) => {
      let log = '';
      const p = run(exe, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', path.join(dir, 'title3d.py'), '--', job], { windowsHide: true, signal, timeout });
      const hear = (/** @type {any} */ d) => { log = (log + d).slice(-20000); };
      p.stdout?.on('data', hear); p.stderr?.on('data', hear);
      p.on('error', (/** @type {any} */ e) => reject(e.name === 'AbortError' ? e : new Error(`Blender could not be started (${e.message}).`)));
      p.on('close', (/** @type {number | null} */ code) => (code === 0 ? resolve(log) : reject(new Error(code == null ? 'Blender was stopped before the title was done.' : 'Blender could not make the title. Version 4.2 or newer is needed.'))));
    });
    const m = /^TITLE3D (\{.*\})/m.exec(String(said));
    if (!m || !fs.existsSync(out)) throw new Error('Blender finished without a picture. Version 4.2 or newer is needed.');
    const r = JSON.parse(m[1] || '');
    return { png: fs.readFileSync(out), lines: r.lines.length, width: r.width, height: r.height };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

module.exports = { MATERIALS, BOX, find, key, current, render };
