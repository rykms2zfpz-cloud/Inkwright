/**
 * Lays the story graph out before it is drawn, for at most `ms` milliseconds. True when it came to rest; a very big graph goes on
 * moving on screen (ADR 125). @param {{ alpha: () => number, alphaMin: () => number, tick: (n?: number) => unknown }} sim @param {number} ms @param {() => number} [clock]
 */
export function settle(sim, ms, clock = () => performance.now()) {
  const end = clock() + ms;
  while (sim.alpha() >= sim.alphaMin()) { if (clock() > end) return false; sim.tick(5); }
  return true;
}
