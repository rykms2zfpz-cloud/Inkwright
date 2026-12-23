// The novel's power system (Builders M14 item 8, ADR 074): one file, `.margin/inkwright/powers/system.json`, started from
// one or more templates of the library and then the author's. The shipped templates are never changed.
//
// Combining ("a LitRPG System on top of cultivation"): lists are joined by id. Two rank ladders are not joined, because a
// character stands on one ladder; the author picks whose it is. Where two templates say something about the same
// affinity, the first one's words stay and the opposites and combinations are joined.
const fs = require('fs');
const path = require('path');
const { NovelPowerSystem, SCHEMA_VERSION } = require('./schemas.cjs');

const FILE = 'inkwright/powers/system.json';
const err = (/** @type {string} */ m, code = 'POWERS') => Object.assign(new Error(m), { code });
const unique = (/** @type {any[]} */ xs) => [...new Set(xs)];

/** The novel's power system, or null; `problem` when the file is damaged; `locked` when it may not be replaced. @param {any} novel @returns {{ system: any, problem: string | null, locked?: boolean }} */
function get(novel) {
  /** @type {string | null} */
  let problem = null;
  const raw = novel.load(FILE, null, () => { problem = 'The power system file is damaged and has no backup. A copy of the damaged file was kept next to it.'; });
  if (!raw) return { system: null, problem };
  const r = NovelPowerSystem.safeParse(raw);
  // Never offer to start over on top of something we can't read: a newer Inkwright may have written it
  return r.success ? { system: r.data, problem } : { system: null, locked: true, problem: 'The power system file has something this version of Inkwright can\'t read, so it is left alone. Is it from a newer version?' };
}

/**
 * One system from the templates picked, in order. @param {string[]} ids @param {string | undefined} ladder whose ranks count
 * (default: the first) @param {any} lib the template library
 */
function combine(ids, ladder, lib) {
  const picked = unique(ids).map(id => lib.powerSystems.get(id)).filter(Boolean);
  if (!picked.length) throw err('Pick at least one power system to start from.');
  const base = picked.find(p => p.id === ladder) || picked[0];
  const all = (/** @type {string} */ k) => unique(picked.flatMap(p => p[k]));
  const byId = (/** @type {string} */ k) => {
    /** @type {Map<string, any>} */
    const m = new Map();
    for (const p of picked) for (const x of p[k]) {
      const have = m.get(x.id);
      if (!have) m.set(x.id, structuredClone(x));
      else if (k !== 'affinities' && JSON.stringify(have) !== JSON.stringify(x)) m.set(`${p.id}-${x.id}`, { ...structuredClone(x), id: `${p.id}-${x.id}` });
      else if (k === 'affinities') {
        have.opposes = unique([...have.opposes, ...x.opposes]);
        have.combines = [...have.combines, ...x.combines.filter((/** @type {any} */ c) => !have.combines.some((/** @type {any} */ h) => h.with === c.with))];
      }
    }
    return [...m.values()];
  };
  return NovelPowerSystem.parse({
    schemaVersion: SCHEMA_VERSION, name: picked.map(p => p.name).join(' + '), summary: picked.map(p => p.summary).join('\n\n'), feel: all('feel'),
    from: picked.map(p => p.id), ladder: base.id, energy: byId('energy'), conduits: byId('conduits'),
    ...(base.manaLayout ? { manaLayout: base.manaLayout } : {}), ranks: structuredClone(base.ranks), affinities: byId('affinities'), rules: byId('rules'),
    statLinks: structuredClone(picked.flatMap(p => p.statLinks)),
    growth: { method: unique(picked.map(p => p.growth.method)).join('\n'), bottlenecks: unique(picked.flatMap(p => p.growth.bottlenecks)), accelerators: unique(picked.flatMap(p => p.growth.accelerators)) },
    costs: all('costs'), skillTypes: all('skillTypes'), storyHooks: all('storyHooks'), pitfalls: all('pitfalls'),
  });
}

/** A dated copy of the file in the novel's backups, before it is replaced. @param {any} novel */
function backup(novel) {
  const abs = path.join(novel.dir, ...FILE.split('/'));
  if (!fs.existsSync(abs)) return;
  fs.mkdirSync(novel.backupDir, { recursive: true });
  fs.copyFileSync(abs, path.join(novel.backupDir, `powers-system-replaced-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
}

/**
 * Starts the novel's system from templates. An existing one is only replaced with `replace`, and a copy is kept.
 * @param {any} novel @param {{ ids: string[], ladder?: string | undefined, replace?: boolean | undefined }} o @param {any} lib
 */
function start(novel, { ids, ladder, replace }, lib) {
  const system = combine(ids, ladder, lib);
  const abs = path.join(novel.dir, ...FILE.split('/'));
  if (fs.existsSync(abs)) {
    if (!replace) throw err('This novel already has a power system.', 'POWERS_EXISTS');
    const was = get(novel).system;   // the level curve and the loot are the author's own: no template has any
    for (const k of ['leveling', 'loot']) if (was?.[k]) system[k] = was[k];
    backup(novel);
  }
  return save(novel, system);
}

/** Saves the author's edits: empty lines go, ranks are numbered in their order. @param {any} novel @param {any} input */
function save(novel, input) {
  const r = NovelPowerSystem.safeParse({ ...input, schemaVersion: SCHEMA_VERSION });
  if (!r.success) { const i = r.error.issues[0]; throw err(`The power system can't be saved: ${i?.path.join('.') || 'it'}: ${i?.message}.`); }
  const s = /** @type {any} */ (r.data);
  const lines = (/** @type {string[]} */ xs) => xs.map(x => x.trim()).filter(Boolean);
  for (const k of ['feel', 'costs', 'storyHooks', 'pitfalls']) s[k] = lines(s[k]);
  s.growth.bottlenecks = lines(s.growth.bottlenecks); s.growth.accelerators = lines(s.growth.accelerators);
  for (const e of s.energy) e.sources = lines(e.sources);
  s.ranks = s.ranks.map((/** @type {any} */ x, /** @type {number} */ i) => ({ ...x, order: i }));
  // an affinity that was removed is not referred to any more
  const has = new Set(s.affinities.map((/** @type {any} */ a) => a.id));
  for (const a of s.affinities) { a.opposes = a.opposes.filter((/** @type {string} */ id) => has.has(id)); a.combines = a.combines.filter((/** @type {any} */ c) => has.has(c.with)); }
  s.updatedAt = new Date().toISOString();
  novel.store(FILE, s);
  return s;
}

/**
 * The templates as cards, and the ones the novel's story setup points to (its System, ladder and genres, in that order).
 * @param {any} lib @param {any} blueprint or null @param {any} setupLib
 */
function choices(lib, blueprint, setupLib) {
  const ids = blueprint ? [...(blueprint.picks || []).flatMap((/** @type {any} */ p) => p.items.map((/** @type {any} */ i) => i.fromTemplate?.id)), blueprint.ladder?.fromTemplate?.id, ...blueprint.genres.map((/** @type {any} */ g) => g.fromTemplate?.id)] : [];
  return {
    templates: [...lib.powerSystems.values()].map(p => ({ id: p.id, name: p.name, summary: p.summary, feel: p.feel, ranks: p.ranks.map((/** @type {any} */ r) => r.name), combinesWellWith: p.combinesWellWith,
      /** @type {Record<string, number>} how many ready-made skills each rank has */
      skills: (lib.skills.get(p.id) || []).reduce((/** @type {Record<string, number>} */ m, /** @type {any} */ k) => ({ ...m, [k.rank]: (m[k.rank] || 0) + 1 }), {}) })),
    suggested: unique(ids.flatMap(id => setupLib?.byId.get(id)?.links?.powerSystems || [])),
  };
}

module.exports = { FILE, get, combine, start, save, choices };
