// Planets and maps on request (M16, ADR 079, 081): made in a worker, the last few planets and regions kept in memory.
const path = require('path');
const { Worker } = require('worker_threads');

const KEEP = 8;
/** @type {Map<string, Promise<any>>} newest last */
const made = new Map();

/** @param {string} generator @param {any} input @returns {Promise<any>} */
function planet(generator, input) {
  const key = JSON.stringify([generator, { ...input, biomes: input.biomes.map((/** @type {any} */ b) => b.id) }]);
  return once(key, 'planet', { generator, input });
}
/** Work whose answer is not kept, such as reading a file, or of a planet, which is. @param {'region' | 'people' | 'azgaar'} kind @param {any} input @returns {Promise<any>} */
function work(kind, input) { return kind === 'azgaar' ? run(kind, input) : once(JSON.stringify([kind, input]), kind, input); }

/** @param {string} kind @param {any} input @returns {Promise<any>} */
function run(kind, input) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, 'worker.cjs'), { workerData: { kind, input } });
    w.once('message', resolve); w.once('error', e => reject(new Error(e instanceof Error ? e.message : 'The map could not be made.'))); w.once('exit', () => reject(new Error('The map could not be made.')));
  });
}
/** @param {string} key @param {string} kind @param {any} input @returns {Promise<any>} */
function once(key, kind, input) {
  const have = made.get(key);
  if (have) { made.delete(key); made.set(key, have); return have; }
  const p = run(kind, input);
  made.set(key, p);
  p.catch(() => made.delete(key));
  if (made.size > KEEP) made.delete(/** @type {string} */ (made.keys().next().value));
  return p;
}

module.exports = { planet, work };
