// The rule check of a power system (Builders M14 item 9): computed here, from the data only, so it follows every keystroke.
// It never changes anything. `fix` is worth settling; `note` may well be meant that way.

/** @typedef {{ level: 'fix' | 'note', part: string, index?: number, text: string }} Finding */

/**
 * @param {any} s the novel's power system
 * @param {{ id: string, name: string, skills?: Record<string, number> }[]} templates with how many ready-made skills each rank has
 * @returns {Finding[]}
 */
export function checkSystem(s, templates) {
  /** @type {Finding[]} */
  const out = [];
  const add = (/** @type {'fix' | 'note'} */ level, /** @type {string} */ part, /** @type {string} */ text, /** @type {number | undefined} */ index = undefined) => { out.push({ level, part, text, ...(index === undefined ? {} : { index }) }); };
  const clean = (/** @type {any} */ x) => String(x || '').trim();

  if (!s.energy.length) add('fix', 'energy', 'Nothing powers this system yet: add an energy.');
  for (const [part, one] of /** @type {const} */ ([['energy', 'An energy'], ['conduits', 'A conduit'], ['ranks', 'A rank'], ['affinities', 'An affinity']])) {
    /** @type {Map<string, number>} */
    const seen = new Map();
    s[part].forEach((/** @type {any} */ e, /** @type {number} */ i) => {
      const name = clean(e.name), k = name.toLowerCase();
      if (!name) add('fix', part, `${one} has no name.`, i);
      else if (seen.has(k)) add('fix', part, `“${name}” is there twice.`, i);
      seen.set(k, i);
    });
  }

  // ranks: weakest first
  if (s.ranks.length < 2) add('fix', 'ranks', 'A ladder needs at least two ranks.');
  s.ranks.forEach((/** @type {any} */ r, /** @type {number} */ i) => {
    const below = s.ranks[i - 1], name = clean(r.name) || 'Unnamed rank';
    if (!below) return;
    if ((r.lifespanFactor ?? 1) < (below.lifespanFactor ?? 1)) add('fix', 'ranks', `${name} stands above ${clean(below.name) || 'an unnamed rank'} but lives shorter. Are the ranks in the right order, from the weakest to the strongest?`, i);
    if (!clean(r.threshold)) add('note', 'ranks', `Nothing says what it takes to reach ${name}.`, i);
  });

  // opposed affinities that still make something together: each pair once
  const byId = new Map(s.affinities.map((/** @type {any} */ a) => [a.id, a]));
  /** @type {Set<string>} */
  const pairs = new Set();
  s.affinities.forEach((/** @type {any} */ a, /** @type {number} */ i) => {
    for (const c of a.combines) {
      const b = byId.get(c.with), pair = [a.id, c.with].sort().join(' ');
      if (!b || pairs.has(pair) || !(a.opposes.includes(b.id) || b.opposes.includes(a.id))) continue;
      pairs.add(pair);
      add('note', 'affinities', `${clean(a.name)} and ${clean(b.name)} are opposed but make “${clean(c.result) || 'something'}” together. If that is rare or costly, say so in a rule.`, i);
    }
  });

  s.rules.forEach((/** @type {any} */ r, /** @type {number} */ i) => { if (!clean(r.text)) add('fix', 'rules', 'A rule is empty.', i); });
  if (!s.rules.some((/** @type {any} */ r) => r.kind === 'hard' && clean(r.text))) add('note', 'rules', 'There is no hard rule. Readers trust a system that has at least one thing nobody can do.');
  if (!s.costs.some(clean)) add('note', 'growth', 'Using power costs nothing. What is the price?');

  // ready-made skills whose rank this ladder doesn't have
  const ranks = new Set(s.ranks.map((/** @type {any} */ r) => r.id));
  const from = s.from.map((/** @type {string} */ id) => templates.find(t => t.id === id)).filter(Boolean);
  if (!from.some((/** @type {any} */ t) => t.skills && Object.keys(t.skills).length)) add('note', 'overview', 'There are no ready-made skills for this system.');
  for (const t of from) {
    const all = Object.entries(t.skills || {});
    const total = all.reduce((n, [, c]) => n + c, 0), lost = all.reduce((n, [r, c]) => n + (ranks.has(r) ? 0 : c), 0);
    if (lost) add('note', 'ranks', `${lost === total ? `The ${total}` : `${lost} of the ${total}`} ready-made skills of ${t.name} belong to ranks your ladder doesn't have.`);
  }
  return out.sort((a, b) => Number(a.level === 'note') - Number(b.level === 'note'));
}

/**
 * Where everything stands in the picture: energy, conduits, ranks (strongest on top), affinities in a ring, rules.
 * Lines only show what the data says: the climb, what is opposed, what combines.
 * @param {any} s
 */
export function layout(s) {
  /** @type {{ id: string, kind: string, part: string, index: number, text: string, x: number, y: number }[]} */
  const nodes = [];
  /** @type {{ id: string, from: string, to: string, kind: 'flow' | 'climb' | 'opposed' | 'combine', text: string }[]} */
  const edges = [];
  const W = 205, ROW = 62;
  const rx = Math.max(130, s.affinities.length * 17), ry = Math.max(120, s.affinities.length * 21);   // an oval: names are wider than high
  const xs = { energy: 0, conduits: W, ranks: 2 * W, affinities: 3 * W + rx, rules: 3 * W + 2 * rx + 220 };
  const column = (/** @type {'energy' | 'conduits' | 'ranks' | 'rules'} */ part, /** @type {any[]} */ list, up = false) => list.forEach((e, i) => {
    nodes.push({ id: `${part}:${i}`, kind: part, part, index: i, text: String(e.name || e.text || '').trim() || 'Unnamed', x: xs[part], y: ((up ? list.length - 1 - i : i) - (list.length - 1) / 2) * (part === 'rules' ? ROW * 1.4 : ROW) });
  });
  column('energy', s.energy); column('conduits', s.conduits); column('ranks', s.ranks, true); column('rules', s.rules);
  s.affinities.forEach((/** @type {any} */ a, /** @type {number} */ i) => {
    const t = (i / s.affinities.length) * 2 * Math.PI - Math.PI / 2;
    nodes.push({ id: `affinities:${i}`, kind: 'affinities', part: 'affinities', index: i, text: String(a.name || '').trim() || 'Unnamed', x: Math.round(xs.affinities + rx * Math.cos(t)), y: Math.round(ry * Math.sin(t)) });
  });
  const top = Math.min(0, ...nodes.map(n => n.y)) - 90;
  const heads = /** @type {const} */ ([['energy', 'Energy'], ['conduits', 'Conduits'], ['ranks', 'Ranks'], ['affinities', 'Affinities'], ['rules', 'Rules']]).filter(([p]) => s[p].length);
  heads.forEach(([p, text], i) => {
    nodes.push({ id: `head:${p}`, kind: 'head', part: p, index: -1, text, x: xs[p], y: top });
    if (i) edges.push({ id: `flow:${p}`, from: `head:${heads[i - 1]?.[0]}`, to: `head:${p}`, kind: 'flow', text: '' });
  });
  for (let i = 1; i < s.ranks.length; i++) edges.push({ id: `climb:${i}`, from: `ranks:${i - 1}`, to: `ranks:${i}`, kind: 'climb', text: '' });
  const at = new Map(s.affinities.map((/** @type {any} */ a, /** @type {number} */ i) => [a.id, i]));
  /** @type {Set<string>} */
  const seen = new Set();
  s.affinities.forEach((/** @type {any} */ a, /** @type {number} */ i) => {
    for (const [kind, id, text] of [...a.opposes.map((/** @type {string} */ o) => ['opposed', o, '']), ...a.combines.map((/** @type {any} */ c) => ['combine', c.with, c.result])]) {
      const j = /** @type {number | undefined} */ (at.get(id)), key = `${kind}:${[i, j].sort().join('-')}`;
      if (j === undefined || j === i || seen.has(key)) continue;
      seen.add(key);
      edges.push({ id: key, from: `affinities:${i}`, to: `affinities:${j}`, kind, text });
    }
  });
  return { nodes, edges };
}
