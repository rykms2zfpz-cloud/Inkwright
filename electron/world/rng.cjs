// The Universe Builder's own random numbers (M16, ADR 078). The same seed gives the same numbers on every machine, so
// a world can be made again from its seed. Never use Math.random in electron/world.

/** A random source from 0 up to 1 (mulberry32). @param {number} seed @returns {() => number} */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seed made of a parent's seed and a name or number: 0 to 2^31-1 (FNV-1a, then mixed). @param {number} seed @param {string | number} key */
function childSeed(seed, key) {
  let h = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (const c of String(key)) h = Math.imul(h ^ (c.codePointAt(0) || 0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) & 0x7fffffff;
}

module.exports = { rng, childSeed };
