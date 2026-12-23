// The figure of the Cast view (ADR 110): reads body.bin (made by tools/makehuman-to-figure) and shapes a body from the
// values electron/studio/figure.cjs works out. Plain arithmetic, no drawing: src/figure/draw.js puts it on the screen.

/**
 * @typedef {{ head: any, points: Int16Array, tris: Uint16Array, shapes: Record<string, { at: Uint16Array, by: Int16Array }> }} BodyData
 * @typedef {{ male: number, old: number, muscle: number, weight: number, heightCm: number, proportions: Record<string, number>, hair: 'none' | 'short' | 'long' }} Plan
 */

/** @param {ArrayBuffer} buffer the unpacked file @returns {BodyData} */
export function parse(buffer) {
  const size = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size)));
  if (head.version !== 1) throw new Error('This body file is from another version.');
  let at = 4 + size;
  // copies, so that every array starts at a place its number type allows
  const take = (/** @type {any} */ Type, /** @type {number} */ n) => { const a = new Type(buffer.slice(at, at + n * 2)); at += n * 2; return a; };
  const points = take(Int16Array, head.points * 3), tris = take(Uint16Array, head.triangles * 3);
  /** @type {BodyData['shapes']} */ const shapes = {};
  for (const [name, n] of Object.entries(head.shapes)) shapes[name] = { at: take(Uint16Array, Number(n)), by: take(Int16Array, Number(n) * 3) };
  return { head, points, tris, shapes };
}

/** @param {string} url */
export async function load(url) {
  const r = await fetch(url);
  if (!r.ok || !r.body) throw new Error('The body file is missing.');
  return parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** min, average and max parts of a 0–1 slider, as MakeHuman mixes them. @param {number} x */
const three = x => ({ min: Math.max(0, 1 - 2 * x), max: Math.max(0, 2 * x - 1), average: 1 - Math.abs(2 * x - 1) });

/** How much of each body shape goes in. @param {Plan} p @returns {[string, number][]} */
export function mix(p) {
  /** @type {[string, number][]} */ const out = [];
  const muscle = three(p.muscle), weight = three(p.weight);
  for (const [sex, s] of /** @type {[string, number][]} */ ([['female', 1 - p.male], ['male', p.male]])) for (const [age, a] of /** @type {[string, number][]} */ ([['young', 1 - p.old], ['old', p.old]])) {
    if (!(s * a > 0)) continue;
    out.push([`${sex}-${age}`, s * a]);
    for (const [m, mk] of Object.entries(muscle)) for (const [w, wk] of Object.entries(weight))
      if (mk * wk > 0 && !(m === 'average' && w === 'average')) out.push([`${sex}-${age}-${m}muscle-${w}weight`, s * a * mk * wk]);
  }
  return out;
}

const smooth = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Where a joint is now. @param {BodyData} d @param {Float32Array} at @param {string} name @returns {[number, number, number]} */
export function joint(d, at, name) {
  const ids = d.head.joints[name], sum = [0, 0, 0];
  for (const i of ids) for (let k = 0; k < 3; k++) sum[k] += at[i * 3 + k] / ids.length;
  return /** @type {[number, number, number]} */ (sum);
}
const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** What a proportion changes: the shape that does it, and the length it is measured by. */
const LENGTHS = {
  legLength: ['leg', (/** @type {any} */ j) => far(j('l-upper-leg'), j('l-knee')) + far(j('l-knee'), j('l-ankle'))],
  armLength: ['arm', (/** @type {any} */ j) => far(j('l-shoulder'), j('l-elbow')) + far(j('l-elbow'), j('l-hand'))],
  neckLength: ['neck', (/** @type {any} */ j) => far(j('neck'), j('head'))],
  shoulderWidth: ['shoulder', (/** @type {any} */ j) => 2 * j('l-shoulder')[0]],
};

/**
 * The body: places in cm (feet on 0, x to the character's left, z to the front) and normals.
 * @param {BodyData} d @param {Plan} p
 */
export function build(d, p) {
  const n = d.head.points, at = new Float32Array(n * 3);
  for (let i = 0; i < at.length; i++) at[i] = d.points[i];
  const add = (/** @type {string} */ name, /** @type {number} */ k, to = at) => {
    const s = d.shapes[name];
    for (let i = 0; i < s.at.length; i++) for (let a = 0; a < 3; a++) to[s.at[i] * 3 + a] += s.by[i * 3 + a] * k;
  };
  for (const [name, k] of mix(p)) add(name, k);

  // Lengths: a shape moves its points on a straight line, so one trial says how much of it is needed
  for (const [key, [shape, measure]] of Object.entries(LENGTHS)) {
    const want = p.proportions[key] ?? 1;
    if (Math.abs(want - 1) < 0.005) continue;
    const name = `${shape}-${want > 1 ? 'incr' : 'decr'}`;
    const length = (/** @type {Float32Array} */ a) => /** @type {(j: any) => number} */ (measure)((/** @type {string} */ j) => joint(d, a, j));
    const now = length(at), trial = at.slice();
    add(name, 1, trial);
    const gain = length(trial) - now;
    if (Math.abs(gain) > 1e-3) add(name, Math.min(4, Math.max(0, now * (want - 1) / gain)));
  }
  const hip = p.proportions.hipWidth ?? 1;
  if (Math.abs(hip - 1) >= 0.005) add(`hip-${hip > 1 ? 'incr' : 'decr'}`, Math.min(2, Math.abs(hip - 1) * 6));

  // Head, hands and feet grow around their joint, fading in along the neck, wrist and ankle
  const grow = (/** @type {number} */ k, /** @type {number[]} */ c, /** @type {(x: number, y: number, z: number) => number} */ share) => {
    if (Math.abs(k - 1) < 0.005) return;
    for (let i = 0; i < n; i++) {
      const s = share(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]) * (k - 1);
      if (s) for (let a = 0; a < 3; a++) at[i * 3 + a] += (at[i * 3 + a] - c[a]) * s;
    }
  };
  const neck = joint(d, at, 'neck'), head = joint(d, at, 'head');
  grow(p.proportions.headScale ?? 1, neck, (_x, y) => smooth(neck[1], head[1], y));
  for (const s of ['l', 'r']) {
    const el = joint(d, at, `${s}-elbow`), ha = joint(d, at, `${s}-hand`), l = far(el, ha), dir = ha.map((v, a) => (v - el[a]) / l), side = Math.sign(ha[0]);
    grow(p.proportions.handSize ?? 1, ha, (x, y, z) => (x * side < Math.abs(el[0]) * 0.8 ? 0 : smooth(0.85, 1.02, ((x - el[0]) * dir[0] + (y - el[1]) * dir[1] + (z - el[2]) * dir[2]) / l)));
    const an = joint(d, at, `${s}-ankle`);
    grow(p.proportions.footSize ?? 1, an, (x, y) => (x * side > 0 ? 1 - smooth(an[1], an[1] + 600, y) : 0));
  }

  // Feet on the floor, as tall as the sheet says (hair doesn't count)
  let low = Infinity, high = -Infinity;
  const skin = d.head.parts.skin.verts;
  for (let i = skin[0]; i < skin[0] + skin[1]; i++) { const y = at[i * 3 + 1]; if (y < low) low = y; if (y > high) high = y; }
  const k = p.heightCm / (high - low);
  for (let i = 0; i < n; i++) { at[i * 3] *= k; at[i * 3 + 1] = (at[i * 3 + 1] - low) * k; at[i * 3 + 2] *= k; }
  return { at, normals: normals(at, d.tris), joint: (/** @type {string} */ j) => joint(d, at, j), tris: trianglesFor(d, p) };
}

/** Which triangles to draw, by kind: long hair is the short hair with a curtain. @param {BodyData} d @param {Plan} p */
function trianglesFor(d, p) {
  /** @type {Record<string, Uint16Array>} */ const out = {};
  for (const [kind, { tris: [from, count] }] of Object.entries(d.head.parts)) out[kind] = d.tris.subarray(/** @type {number} */ (from) * 3, (/** @type {number} */ (from) + /** @type {number} */ (count)) * 3);
  if (p.hair === 'none') out.hair = new Uint16Array(0);
  if (p.hair !== 'long') out.long = new Uint16Array(0);
  return out;
}

/** Smooth normals: the sum of the triangles around each point. @param {Float32Array} at @param {Uint16Array} tris */
export function normals(at, tris) {
  const out = new Float32Array(at.length);
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i] * 3, b = tris[i + 1] * 3, c = tris[i + 2] * 3;
    const ux = at[b] - at[a], uy = at[b + 1] - at[a + 1], uz = at[b + 2] - at[a + 2], vx = at[c] - at[a], vy = at[c + 1] - at[a + 1], vz = at[c + 2] - at[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const p of [a, b, c]) { out[p] += x; out[p + 1] += y; out[p + 2] += z; }
  }
  for (let i = 0; i < out.length; i += 3) { const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1; out[i] /= l; out[i + 1] /= l; out[i + 2] /= l; }
  return out;
}
