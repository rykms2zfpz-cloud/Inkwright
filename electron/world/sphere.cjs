// A sphere cut into nearly equal cells (M16 item 21, ADR 079): an icosahedron whose 20 faces are divided `n` times. The
// corners are the middles of the cells: 10·n² + 2 of them, each with 5 or 6 neighbours, known without any search.

const PHI = (1 + Math.sqrt(5)) / 2;
const CORNERS = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]];
const FACES = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];

/**
 * @param {number} n divisions of each face's edge: 32 makes 10 242 cells, 64 makes 40 962
 * @returns {{ count: number, points: Float32Array, tris: Uint32Array, start: Uint32Array, next: Uint32Array }} `points` is x, y, z of
 *   each cell on the unit sphere (y is the axis); cell `i`'s neighbours are `next[start[i] … start[i + 1] - 1]`
 */
function sphere(n) {
  const count = 10 * n * n + 2, points = new Float32Array(count * 3), tris = new Uint32Array(20 * n * n * 3);
  /** @type {Map<string, number>} a corner or edge point belongs to more than one face */
  const shared = new Map();
  let made = 0, t = 0;
  for (const [a, b, c] of FACES) {
    const at = (/** @type {number} */ i, /** @type {number} */ j) => {   // i steps from a to b, j steps from a to c
      const w = [[a, n - i - j], [b, i], [c, j]].filter(x => x[1] > 0).sort((x, y) => x[0] - y[0]);
      const key = w.length < 3 ? w.map(x => x.join('*')).join('+') : '';
      const have = key ? shared.get(key) : undefined;
      if (have !== undefined) return have;
      const p = [0, 1, 2].map(k => w.reduce((s, [v, m]) => s + CORNERS[v][k] * m, 0)), len = Math.hypot(p[0], p[1], p[2]);
      points.set([p[0] / len, p[1] / len, p[2] / len], made * 3);
      if (key) shared.set(key, made);
      return made++;
    };
    /** @type {number[][]} */
    const ids = [];
    for (let i = 0; i <= n; i++) { ids.push([]); for (let j = 0; j <= n - i; j++) ids[i].push(at(i, j)); }
    for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) {
      tris.set([ids[i][j], ids[i + 1][j], ids[i][j + 1]], t); t += 3;
      if (j < n - i - 1) { tris.set([ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]], t); t += 3; }
    }
  }
  // every edge lies between two faces that run it in opposite directions, so each neighbour is found exactly once
  const start = new Uint32Array(count + 1);
  for (let i = 0; i < tris.length; i++) start[tris[i] + 1]++;
  for (let i = 0; i < count; i++) start[i + 1] += start[i];
  const next = new Uint32Array(tris.length), fill = start.slice();
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) next[fill[tris[i + k]]++] = tris[i + (k + 1) % 3];
  return { count, points, tris, start, next };
}

module.exports = { sphere };
