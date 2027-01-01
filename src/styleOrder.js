// The order of the hints in the Style tab (ADR 163): what readers trip over first stands open, the rest is folded.

/** @type {{ title: string, checks: string[] }[]} */
const FIRST = [
  { title: 'Repeated words', checks: ['echo', 'repeated-word', 'sentence-starts'] },
  { title: 'Heavy sentences', checks: ['long-sentence', 'wall-paragraph'] },
];

/**
 * @template {{ check?: string, category: string, [k: string]: any }} F
 * @param {F[]} flags @returns {{ title: string, flags: F[], first: boolean }[]}
 */
export function styleGroups(flags) {
  const first = FIRST.map(g => ({ title: g.title, first: true, flags: flags.filter(f => g.checks.includes(f.check || '')) }));
  /** @type {Map<string, F[]>} */
  const rest = new Map();
  for (const f of flags) if (!first.some(g => g.flags.includes(f))) rest.set(f.category, [...(rest.get(f.category) || []), f]);
  return [...first.filter(g => g.flags.length), ...[...rest].map(([title, list]) => ({ title, first: false, flags: list }))];
}
