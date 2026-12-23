// Turns MakeHuman's CC0 body files into src/figure/body.bin, the figure of the Cast view (ADR 110). Run by hand, rarely:
//   node tools/makehuman-to-figure/convert.mjs <folder with 3dobjs/ and targets/ of makehuman/data>
// Only adult shapes go in, and the body under the clothes is left out of the file, so there is nothing below them to show.
//
// The file is gzip over: uint32 length of a JSON header, the header, then little-endian arrays in the header's order:
// positions int16×3 (0.1 mm), triangles uint16×3, then for each shape uint16 vertex numbers and int16×3 moves (0.1 mm).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const src = process.argv[2];
if (!src) { console.error('Folder with 3dobjs/ and targets/ is missing.'); process.exit(1); }
const STEP = 0.001;   // MakeHuman's unit is a decimetre
const read = f => fs.readFileSync(path.join(src, f), 'utf8').split('\n');

/** @type {number[][]} */ const V = [];
/** @type {Record<string, number[][]>} */ const G = {};
let group = '';
for (const l of read('3dobjs/base.obj')) {
  if (l.startsWith('v ')) V.push(l.slice(2).trim().split(/\s+/).map(Number));
  else if (l.startsWith('g ')) group = l.slice(2).trim();
  else if (l.startsWith('f ')) (G[group] ??= []).push(l.slice(2).trim().split(/\s+/).map(t => parseInt(t, 10) - 1));
}

// Clothes: a T-shirt and shorts, cut from MakeHuman's "tights" around the body. Above 0 is inside, in decimetres from the edge.
const SHOULDER = [1.67, 5.25], ALONG = [0.64, -0.77];
function wears([x, y, z]) {
  const a = Math.abs(x), dx = a - SHOULDER[0], dy = y - SHOULDER[1], down = dx * ALONG[0] + dy * ALONG[1], aside = Math.abs(dx * ALONG[1] - dy * ALONG[0]);
  const collar = Math.hypot(x, z - 0.05) - 0.85 + Math.max(0, 5.4 - y) * 1.5, leg = y + 2.4;
  return Math.min(collar, leg, 5.95 - y, down > 0 && (aside < 0.85 || a > 2.3) ? 1.05 - down : 9);
}
// Hair grows out of the skin of the head: above 0 is under the hair. The line runs from the forehead over the ears to the neck.
function hairy([, y, z]) {
  const ease = t => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
  return y - (7.58 + 0.42 * ease((z - 0.45) / 0.7) - 1.05 * ease((-0.12 - z) / 0.35));
}
const skinNormal = V.map(() => [0, 0, 0]);
for (const f of G.body) {
  const [p, q, r] = [V[f[0]], V[f[1]], V[f[2]]], u = q.map((v, i) => v - p[i]), w = r.map((v, i) => v - p[i]);
  const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1;
  for (const v of f) for (let i = 0; i < 3; i++) skinNormal[v][i] += n[i] / l;
}
// A point of the figure: where it is, and the MakeHuman points it moves with
/** @type {{ at: number[], from: [number, number][] }[]} */ const P = [];
/** @type {Map<string, number>} */ const known = new Map();
const point = (key, make) => { let n = known.get(key); if (n === undefined) { n = P.length; known.set(key, n); P.push(make()); } return n; };
const keep = v => point(`${v}`, () => ({ at: V[v], from: [[v, 1]] }));
/** Cuts faces along the edge where `inside` is 0, with new points on the line. */
function clip(list, inside, name, move = v => V[v]) {
  /** @type {number[][]} */ const out = [];
  const one = v => point(`${name}${v}`, () => ({ at: move(v), from: [[v, 1]] }));
  for (const f of list) {
    /** @type {number[]} */ const q = [];
    f.forEach((v, i) => {
      const w = f[(i + 1) % f.length], a = inside(V[v]), b = inside(V[w]);
      if (a > 0) q.push(one(v));
      if (a > 0 !== b > 0) {
        const [lo, hi] = v < w ? [v, w] : [w, v], fa = inside(V[lo]), t = fa / (fa - inside(V[hi]));
        q.push(point(`${name}${lo}-${hi}`, () => { const A = move(lo), B = move(hi); return { at: A.map((x, k) => x + (B[k] - x) * t), from: [[lo, 1 - t], [hi, t]] }; }));
      }
    });
    if (q.length > 2) out.push(q);
  }
  return out;
}
/** Skin pushed outwards, thin at the edge. */
const thick = (field, most, over) => v => { const l = Math.hypot(...skinNormal[v]) || 1, k = most * Math.sqrt(Math.min(1, Math.max(0, field(V[v])) / over)) + 0.006; return V[v].map((x, i) => x + skinNormal[v][i] / l * k); };
/** Long hair: a curtain around the back of the head down to the shoulder blades, clear of neck and back. */
function curtain() {
  const ROWS = 26, COLS = 40, TOP = 7.75, END = 4.6, near = [...new Set(G.body.flat())].filter(v => V[v][1] > END - 0.3 && V[v][1] < TOP + 0.3 && Math.abs(V[v][0]) < 1.3);
  let ids = [], far = Array(COLS + 1).fill(0);
  for (let r = 0; r <= ROWS; r++) {
    const y = TOP + (END - TOP) * r / ROWS, row = near.filter(v => Math.abs(V[v][1] - y) < 0.16);
    ids.push(far.map((_, c) => {
      const turn = (c / COLS - 0.5) * (3.3 - 0.9 * (r / ROWS)), dir = [Math.sin(turn), -Math.cos(turn)];
      let out = 0;
      for (const v of row) {
        const along = V[v][0] * dir[0] + V[v][2] * dir[1], off = Math.abs(V[v][0] * dir[1] - V[v][2] * dir[0]);
        if (off < 0.14 && along > out && along < 1.25) out = along;
      }
      // hair falls: it follows the head outwards at once, and only slowly comes back in at the neck
      far[c] = Math.max(out + (r < 2 ? 0.06 : 0.12 + 0.12 * r / ROWS), far[c] * 0.985);
      return { dir, y, row, far: far[c] };
    }));
  }
  for (let pass = 0; pass < 12; pass++) ids = ids.map((line, r) => line.map((p, c) => {
    const round = [ids[r - 1]?.[c], ids[r + 1]?.[c], line[c - 1], line[c + 1]].filter(Boolean);
    return { ...p, far: Math.max(p.far - 0.02, round.reduce((s, q) => s + q.far, 0) / round.length) };
  }));
  ids = ids.map((line, r) => line.map(({ dir, y, row, far: f }, c) => point(`long${r}-${c}`, () => {
    // moves with the four nearest points of the body, so it stays smooth on every body
    const at = [dir[0] * f, y - 0.25 * (r / ROWS) * Math.cos((c / COLS - 0.5) * 3), dir[1] * f], by = row.map(v => [v, Math.hypot(V[v][0] - at[0], V[v][2] - at[2])]).sort((a, b) => a[1] - b[1]).slice(0, 12);
    return { at, from: by.map(([v]) => [v, 1 / by.length]) };
  })));
  const out = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) out.push([ids[r][c], ids[r][c + 1], ids[r + 1][c + 1], ids[r + 1][c]]);
  return out;
}
const mine = list => list.map(f => f.map(keep));
const faces = {
  skin: () => mine(G.body.filter(f => !f.every(v => wears(V[v]) > 0.2))),   // skin well inside the clothes stays out of the file
  cloth: () => clip(G['helper-tights'], wears, 'c'),
  eyes: () => mine([...G['helper-l-eye'], ...G['helper-r-eye']]),
  hair: () => clip(G.body, p => (p[1] > 6 && Math.abs(p[0]) < 1.2 ? hairy(p) : -1), 'h', thick(hairy, 0.13, 0.5)),
  long: curtain,
};
const JOINTS = ['head', 'head-2', 'neck', 'mouth', 'pelvis', 'spine-1', 'spine-3', 'ground', ...['l', 'r'].flatMap(s => ['eye', 'clavicle', 'shoulder', 'elbow', 'hand', 'upper-leg', 'knee', 'ankle', 'foot-1'].map(j => `${s}-${j}`))];

/** @type {number[]} */ const tris = [];
/** @type {Record<string, { tris: number[], verts: number[] }>} */ const parts = {};
for (const [name, list] of Object.entries(faces)) {
  const t0 = tris.length / 3, v0 = P.length;
  for (const q of list()) { for (let i = 2; i < q.length; i++) tris.push(q[0], q[i - 1], q[i]); }
  parts[name] = { tris: [t0, tris.length / 3 - t0], verts: [v0, P.length - v0] };
}
/** @type {Record<string, number[]>} */ const joints = {};
for (const j of JOINTS) joints[j] = [...new Set(G[`joint-${j}`].flat())].map(keep);
if (P.length > 65535) throw new Error('Too many points for 16-bit numbers.');

/** Which points of the figure move with a MakeHuman point. @type {Map<number, [number, number][]>} */ const moves = new Map();
P.forEach((p, n) => p.from.forEach(([v, k]) => moves.set(v, [...(moves.get(v) ?? []), [n, k]])));
/** Reads and adds target files, each with its share. @param {[string, number][]} files */
function shape(files) {
  /** @type {Map<number, number[]>} */ const sum = new Map();
  for (const [f, k] of files) for (const l of read(`targets/${f}.target`)) {
    if (!l || l.startsWith('#')) continue;
    const [i, x, y, z] = l.trim().split(/\s+/).map(Number);
    for (const [n, share] of moves.get(i) ?? []) {
      const s = sum.get(n) ?? [0, 0, 0], w = k * share;
      s[0] += x * w; s[1] += y * w; s[2] += z * w;
      sum.set(n, s);
    }
  }
  return [...sum].map(([n, d]) => [n, ...d.map(x => Math.round(x / STEP))]).filter(r => r[1] || r[2] || r[3]).sort((a, b) => a[0] - b[0]);
}
/** @type {Record<string, number[][]>} */ const shapes = {};
for (const s of ['female', 'male']) for (const a of ['young', 'old']) {
  shapes[`${s}-${a}`] = shape(['african', 'asian', 'caucasian'].map(e => [`macrodetails/${e}-${s}-${a}`, 1 / 3]));
  for (const m of ['min', 'average', 'max']) for (const w of ['min', 'average', 'max'])
    if (m !== 'average' || w !== 'average') shapes[`${s}-${a}-${m}muscle-${w}weight`] = shape([[`macrodetails/universal-${s}-${a}-${m}muscle-${w}weight`, 1]]);
}
for (const [name, files] of Object.entries({
  leg: ['upperleg-height', 'lowerleg-height'], arm: ['upperarm-length', 'lowerarm-length'], neck: ['neck-height'], shoulder: ['shoulder-dist'], hip: ['hips-circ'],
})) for (const d of ['incr', 'decr']) shapes[`${name}-${d}`] = shape(files.map(f => [`measure/measure-${f}-${d}`, 1]));

const head = { version: 1, step: STEP, points: P.length, triangles: tris.length / 3, parts, joints, shapes: Object.fromEntries(Object.entries(shapes).map(([k, r]) => [k, r.length])),
  source: 'MakeHuman base mesh and targets, CC0 1.0 (github.com/makehumancommunity/makehuman)' };
const at = new Int16Array(P.flatMap(p => p.at.map(x => Math.round(x / STEP))));
const json = Buffer.from(JSON.stringify(head) + ' '.repeat(4)), text = json.subarray(0, json.length - json.length % 4);
const size = Buffer.alloc(4);
size.writeUInt32LE(text.length);
const bin = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
const body = Buffer.concat([size, text, bin(at), bin(new Uint16Array(tris)), ...Object.values(shapes).flatMap(r => [bin(new Uint16Array(r.map(x => x[0]))), bin(new Int16Array(r.flatMap(x => x.slice(1))))])]);
const out = path.join(import.meta.dirname, '..', '..', 'src', 'figure', 'body.bin');
fs.writeFileSync(out, zlib.gzipSync(body, { level: 9 }));
console.log(`${out}: ${(fs.statSync(out).size / 1024).toFixed(0)} kB, ${head.points} points, ${head.triangles} triangles, ${Object.keys(shapes).length} shapes`);
console.log(JSON.stringify(parts));
