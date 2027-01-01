'use strict';
// Character files (M18 item 27, ADR 123): whoever stands on Studio's stage as a .glb with skeleton, skin and clothes in it,
// for Blender, game engines and 3D viewers; and as an .fbx, which Blender makes from it. Studio writes into a folder of the
// app's own; the app checks and repairs the file and puts it with the character. Fails closed: adults only, one at a time,
// and nothing is saved when the skin's picture is missing, because the clothing is painted into it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { safeName } = require('../core/novel.cjs');
const { refusal, MADE } = require('./pictures.cjs');

const RES = path.join(__dirname, '..', '..', 'resources');
const JSON_CHUNK = 0x4e4f534a, GLTF = 0x46546c67;
const HELPERS = /M_Hide|eye_occlusion|eye_lacrimal|Eyelashes_LowerLODs/i;
const LICENCE = 'Made with Epic\'s MetaHuman. Epic\'s licence decides what you may do with this file: https://www.unrealengine.com/eula';

/** The description inside a .glb and the rest of the file, or null when it is none. @param {Buffer} b @returns {{ json: any, rest: Buffer } | null} */
function open(b) {
  if (b.length < 28 || b.readUInt32LE(0) !== GLTF || b.readUInt32LE(4) !== 2 || b.readUInt32LE(8) !== b.length || b.readUInt32LE(16) !== JSON_CHUNK) return null;
  const end = 20 + b.readUInt32LE(12);
  if (end > b.length) return null;
  try { return { json: JSON.parse(b.toString('utf8', 20, end)), rest: b.subarray(end) }; } catch { return null; }
}

/** @param {any} json @param {Buffer} rest */
function close(json, rest) {
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  [GLTF, 2, 20 + text.length + rest.length, text.length, JSON_CHUNK].forEach((n, i) => head.writeUInt32LE(n, i * 4));
  return Buffer.concat([head, text, rest]);
}

/**
 * Unreal says "move the picture a little" beside the picture. Not every program listens, and then the clothing sits beside
 * its place; so the move goes into the model itself. @param {any} json @param {Buffer} rest the file's second chunk with its header
 */
function settle(json, rest) {
  const EXT = 'KHR_texture_transform', done = new Set();
  /** @param {any} m */
  const pictures = m => {
    /** @type {any[]} */
    const out = [];
    const walk = (/** @type {any} */ o) => { for (const v of Object.values(o || {})) if (v && typeof v === 'object') { if (typeof v.index === 'number') out.push(v); walk(v); } };
    walk(m);
    return out;
  };
  for (const mesh of json.meshes || []) for (const q of mesh.primitives) {
    const uv = q.attributes?.TEXCOORD_0, all = pictures(json.materials?.[q.material]), moves = all.map(t => t.extensions?.[EXT]), a = json.accessors?.[uv], view = json.bufferViews?.[a?.bufferView];
    const same = moves[0] && moves.every(m => JSON.stringify(m) === JSON.stringify(moves[0])) && all.every(t => !t.texCoord) && !moves[0].rotation && !moves[0].texCoord;
    if (!same || done.has(uv) || a?.componentType !== 5126 || a.type !== 'VEC2' || !view || view.buffer) continue;
    const others = json.meshes.some((/** @type {any} */ m) => m.primitives.some((/** @type {any} */ o) => o !== q && (o.material === q.material || o.attributes?.TEXCOORD_0 === uv)));
    const start = 8 + (view.byteOffset || 0) + (a.byteOffset || 0), step = view.byteStride || 8, { offset = [0, 0], scale = [1, 1] } = moves[0];
    if (others || start + step * (a.count - 1) + 8 > rest.length) continue;
    for (let i = 0; i < a.count; i++) for (const k of [0, 1]) { const at = start + i * step + k * 4; rest.writeFloatLE(rest.readFloatLE(at) * scale[k] + offset[k], at); }
    delete a.min; delete a.max;
    for (const t of all) { delete t.extensions[EXT]; if (!Object.keys(t.extensions).length) delete t.extensions; }
    done.add(uv);
  }
}

/** @typedef {[number, number, number]} Point */
/** One corner of a model as Studio counts it: cm, up is z. @param {Buffer} rest @param {number} at @returns {Point} */
const corner = (rest, at) => [rest.readFloatLE(at) * 100, rest.readFloatLE(at + 8) * 100, rest.readFloatLE(at + 4) * 100];
const smooth = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ t) => a + (b - a) * t;

/** A human ear drawn in to a spot on the head: the same sum as in studio/Content/Python/ear_hide.py. @param {Point} p @param {[number, number, number, number]} ear @returns {Point} */
function noEar(p, [ex, ey, ez, k]) {
  const dy = (p[1] - ey + 0.5 * k) / k, dz = (p[2] - ez - 0.2 * k) / k, r = Math.hypot(dy / 3.4, dz / 4.9), dd = dy ** 2 + dz ** 2;
  if (r >= 1.5 || Math.abs(p[0]) - Math.abs(ex) + 0.045 * k * dd <= -3 * k) return p;
  const r2 = r < 0.8 ? r * 0.03 / 0.8 : mix(0.03, 1.5, (r - 0.8) / 0.7), f = r > 0.001 ? r2 / r : 0.04, qy = dy * f, qz = dz * f, qq = qy ** 2 + qz ** 2;
  const spot = Math.abs(ex) + k * (0.1 - 0.045 * qq), skin = Math.abs(p[0]) + k * 0.045 * (dd - qq);
  return [Math.sign(p[0]) * mix(skin, spot, 1 - smooth(0.8, 1.2, r)), p[1] + (qy - dy) * k, p[2] + (qz - dz) * k];
}

/**
 * Takes out what Studio only paints away: legs under a goat's or a snake's, the head under a bull's, ears under a cat's.
 * @param {any} json @param {Buffer} rest @param {any} shape from Studio's character_files.py, cm at rest
 */
function carve(json, rest, shape) {
  const num = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v), done = new Set();
  const { legs, head } = shape || {}, ears = /** @type {[number, number, number, number][]} */ (Array.isArray(shape?.ears) ? shape.ears : []).filter((/** @type {any} */ e) => Array.isArray(e) && e.length === 4 && e.every(num) && e[3] > 0);
  for (const n of json.nodes) {
    const goes = n.name === 'Body' && num(legs?.below) && num(legs?.side) ? (/** @type {Point} */ p) => p[2] <= legs.below && Math.abs(p[0]) <= legs.side
      : n.name === 'Face' && num(head?.above) ? (/** @type {Point} */ p) => p[2] >= head.above : null;
    if (n.mesh == null || (!goes && !(n.name === 'Face' && ears.length))) continue;
    const mesh = json.meshes[n.mesh];
    mesh.primitives = mesh.primitives.filter((/** @type {any} */ q) => {
      const [place, order] = [q.attributes.POSITION, q.indices].map(i => { const a = json.accessors?.[i], v = json.bufferViews?.[a?.bufferView]; return a && v ? { a, i, at: 8 + (v.byteOffset || 0) + (a.byteOffset || 0), step: v.byteStride || 0 } : null; });
      if (!place || !order || place.a.componentType !== 5126 || ![5123, 5125].includes(order.a.componentType)) throw new Error('Studio\'s file is built differently than expected, so it was not saved.');
      const step = place.step || 12, wide = order.a.componentType === 5125 ? 4 : 2;
      if (goes) {
        const gone = Array.from({ length: place.a.count }, (_, i) => goes(corner(rest, place.at + i * step))), read = (/** @type {number} */ i) => (wide === 4 ? rest.readUInt32LE(order.at + i * 4) : rest.readUInt16LE(order.at + i * 2));
        let kept = 0;
        for (let i = 0; i + 2 < order.a.count; i += 3) {
          const t = [read(i), read(i + 1), read(i + 2)];
          if (t.every(x => gone[x])) continue;
          for (const x of t) { if (wide === 4) rest.writeUInt32LE(x, order.at + kept * 4); else rest.writeUInt16LE(x, order.at + kept * 2); kept++; }
        }
        order.a.count = kept;
        delete order.a.min; delete order.a.max;
        return kept > 0;
      }
      if (done.has(place.i)) return true;
      done.add(place.i);
      let low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < place.a.count; i++) {
        const at = place.at + i * step, p = corner(rest, at), ear = ears.find(e => e[0] > 0 === p[0] > 0) || ears[0], to = ear ? noEar(p, ear) : p;
        if (to !== p) [to[0], to[2], to[1]].forEach((v, k) => rest.writeFloatLE(v / 100, at + k * 4));
        const now = [0, 4, 8].map(k => rest.readFloatLE(at + k));
        low = now.map((v, k) => Math.min(low[k] ?? v, v)); high = now.map((v, k) => Math.max(high[k] ?? v, v));
      }
      Object.assign(place.a, { min: low, max: high });
      return true;
    });
    if (!mesh.primitives.length) delete n.mesh;
  }
}

/**
 * Studio's file, checked and repaired. Unreal treats the character as something temporary and leaves it out of the file's
 * scene, so other programs would show nothing; its names are Unreal's own. @param {Buffer} bytes @param {string} name @param {any} [shape] what has to go (carve)
 * @returns {{ bytes: Buffer, bones: number, pieces: number }}
 */
function repair(bytes, name, shape = null) {
  const f = open(bytes);
  if (!f) throw new Error('Studio saved a file that is not a complete 3D model.');
  const json = f.json, rest = Buffer.from(f.rest), nodes = json.nodes || [], meshes = json.meshes || [], mats = json.materials || [];
  for (const part of ['Body', 'Face']) {
    const mesh = meshes[nodes.find((/** @type {any} */ n) => n.name === part && n.mesh != null)?.mesh];
    if (!mesh) throw new Error(`The ${part === 'Body' ? 'body' : 'head'} is missing in Studio's file, so it was not saved. Try again.`);
    const skin = mats[mesh.primitives?.[0]?.material];
    if (!skin?.pbrMetallicRoughness?.baseColorTexture) throw new Error('The skin and the clothing painted on it are missing in Studio\'s file, so it was not saved. Try again.');
  }
  // Unreal's helpers for its own light: other programs would paint them as black or pink patches over the eyes
  const helper = (/** @type {any} */ q) => HELPERS.test(mats[q.material]?.name || '');
  for (const m of meshes) if (m.primitives.some((/** @type {any} */ q) => !helper(q))) m.primitives = m.primitives.filter((/** @type {any} */ q) => !helper(q));
  settle(json, rest);
  carve(json, rest, shape);
  const inside = new Set(nodes.flatMap((/** @type {any} */ n) => n.children || []));
  const roots = nodes.map((/** @type {any} */ _n, /** @type {number} */ i) => i).filter((/** @type {number} */ i) => !inside.has(i));
  json.scenes = [{ name, nodes: roots }];
  json.scene = 0;
  json.asset = { ...json.asset, copyright: LICENCE };
  return { bytes: close(json, rest), bones: Math.max(0, ...(json.skins || []).map((/** @type {any} */ s) => s.joints.length)), pieces: meshes.length };
}

/**
 * An .fbx with its pictures inside, made from the finished .glb. @param {string} exe Blender @param {Buffer} glb
 * @param {{ run?: typeof spawn, timeout?: number }} [deps] @returns {Promise<Buffer>}
 */
async function toFbx(exe, glb, { run = spawn, timeout = 5 * 60000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-fbx-'));
  try {
    const script = path.join(dir, 'to_fbx.py'), from = path.join(dir, 'in.glb'), to = path.join(dir, 'out.fbx');
    fs.writeFileSync(script, fs.readFileSync(path.join(RES, 'blender/to_fbx.py')));   // copied out: Blender cannot look inside the installed app's archive
    fs.writeFileSync(from, glb);
    await new Promise((resolve, reject) => {
      const p = run(exe, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', script, '--', from, to], { windowsHide: true, timeout, stdio: 'ignore' });
      p.on('error', (/** @type {any} */ e) => reject(new Error(`Blender could not be started (${e.message}).`)));
      p.on('close', (/** @type {number | null} */ code) => (code === 0 ? resolve(null) : reject(new Error('Blender could not make the .fbx file. Version 4.2 or newer is needed.'))));
    });
    return fs.readFileSync(to);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/**
 * Has Studio write the character on the stage and puts the files into `Art/Characters/<name>/3D`.
 * @param {{ novel: any, sheets: any[], temp: string, call: (fn: string, p: any, o?: any) => Promise<any>, blender?: string, wait?: (ms: number) => Promise<unknown>,
 *   now?: () => number, onStep?: (text: string) => void, fbx?: typeof toFbx }} o blender: also an .fbx, made by this program
 * @returns {Promise<{ files: string[], dir: string, left: string[], problem: string }>} left: what a 3D file can't hold
 */
async function take({ novel, sheets, temp, call, blender = '', wait = ms => new Promise(r => { setTimeout(r, ms); }), now = Date.now, onStep = () => {}, fbx = toFbx }) {
  const why = refusal(sheets);
  if (why) throw new Error(why.replace('Pictures are only taken of', '3D files are only made of').replace('take the pictures', 'make the file'));
  if (sheets.length > 1) throw new Error('A 3D file holds one character. Press Show in Studio for that character first.');
  const sheet = sheets[0], name = safeName(sheet.name), dir = `Art/Characters/${name}/3D`, raw = path.join(temp, 'character.glb');
  fs.mkdirSync(temp, { recursive: true });
  try {
    onStep('Studio is packing the character (one to three minutes)…');
    await call('export', { model: { folder: temp } });
    const until = now() + 15 * 60000;
    /** @type {any} */ let s;
    for (;;) {
      // the packing itself holds Studio up for a while: it only answers when it is done
      s = await call('export', { model: 'status' }, { timeoutMs: 10 * 60000 });
      if (s.state === 'done') break;
      if (s.state !== 'running') throw new Error(s.error ? `Studio could not make the file: ${s.error}` : 'Studio stopped before the file was done.');
      if (now() > until) throw new Error('Studio took too long. Is its window busy or asking something?');
      await wait(500);
    }
    let got;
    try { got = fs.readFileSync(raw); } catch { throw new Error('Studio did not save the file.'); }
    const r = repair(got, sheet.name, s.shape), left = (Array.isArray(s.left) ? s.left : []).map(String);
    const files = [`${dir}/${name}.glb`];
    novel.writeRaw(files[0], r.bytes);
    let problem = '';
    if (blender) {
      onStep('Blender is making the .fbx…');
      try { const b = await fbx(blender, r.bytes); files.push(`${dir}/${name}.fbx`); novel.writeRaw(files[1], b); } catch (e) { problem = /** @type {Error} */ (e).message; }
    }
    novel.writeRaw(`${dir}/${name}.json`, JSON.stringify({ version: 1, kind: 'studio-3d', character: sheet.name, sheet: sheet.schemaVersion, files: files.map(f => path.posix.basename(f)), bones: r.bones, pieces: r.pieces, left, made: MADE,
      licence: LICENCE, created: new Date(now()).toISOString() }, null, 2) + '\n');
    return { files, dir, left, problem };
  } finally {
    fs.rmSync(raw, { force: true });
    try { fs.rmdirSync(temp); } catch { /* not empty: not ours */ }
  }
}

module.exports = { LICENCE, open, close, settle, carve, repair, toFbx, take };
