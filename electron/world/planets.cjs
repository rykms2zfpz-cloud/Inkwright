// Planets on request (M16, ADR 079): made in a worker, the last few kept in memory, nothing written to the novel.
const path = require('path');
const { Worker } = require('worker_threads');

const KEEP = 4;
/** @type {Map<string, Promise<any>>} newest last */
const made = new Map();

/** @param {string} generator @param {any} input @returns {Promise<any>} */
function planet(generator, input) {
  const key = JSON.stringify([generator, { ...input, biomes: input.biomes.map((/** @type {any} */ b) => b.id) }]);
  const have = made.get(key);
  if (have) { made.delete(key); made.set(key, have); return have; }
  const p = new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, 'worker.cjs'), { workerData: { generator, input } });
    w.once('message', resolve); w.once('error', reject); w.once('exit', () => reject(new Error('The planet could not be made.')));
  });
  made.set(key, p);
  p.catch(() => made.delete(key));
  if (made.size > KEEP) made.delete(/** @type {string} */ (made.keys().next().value));
  return p;
}

module.exports = { planet };
