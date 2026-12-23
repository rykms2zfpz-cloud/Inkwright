// The arithmetic of a LitRPG (to-do C3; ADR 115): what each level costs, which level some experience makes, when a
// character gets there, and how often something drops. Pure functions; the curve and the loot tables are kept in the
// novel's power system. The writer model gets one line per character, and the check after a chapter uses the same numbers.

/** @typedef {{ kind: 'steady' | 'power' | 'growth', first: number, by: number, cap: number, resets: boolean, nice: boolean, perChapter?: number, fight?: number }} Leveling */

const KINDS = Object.freeze([
  { id: 'steady', label: 'Steady', by: 50, min: 0, max: 1e6, unit: 'more each level', text: 'Every level costs the same amount more than the one before. Levels stay frequent for a long time.' },
  { id: 'power', label: 'Climbing', by: 1.6, min: 0.5, max: 5, unit: 'power', text: 'Level × itself, as in many games: quick at first, then slower and slower. A power of 2 means that level 10 costs 100 times level 1.' },
  { id: 'growth', label: 'Exploding', by: 15, min: 0, max: 200, unit: '% more each level', text: 'Each level costs a percentage more. Harmless for ten levels, gigantic after fifty.' },
]);
const START = Object.freeze({ kind: 'power', first: 100, by: 1.6, cap: 50, resets: true, nice: true, perChapter: 0, fight: 0 });
const LEVEL = /^(level|lvl|lv\.?|stufe)$/i, XP = /^(xp|exp|ep|experience|experience points|erfahrung)$/i;
const COUNTS = new RegExp(`${LEVEL.source}|${XP.source}`, 'i');
const num = (/** @type {unknown} */ v) => { const s = String(v ?? '').replace(/(\d),(?=\d{3}\b)/g, '$1').trim(); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };

/** Two leading digits, so that a reader can remember the number: 4,287 → 4,300. @param {number} n */
function nice(n) { if (n < 100) return Math.round(n); const p = 10 ** (Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; }

/** A curve that can be worked with, whatever was typed. @param {any} l @returns {Leveling} */
function clean(l) {
  const k = KINDS.find(x => x.id === l?.kind) || KINDS[1], n = (/** @type {unknown} */ v, /** @type {number} */ d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);
  return { kind: /** @type {any} */ (k?.id), first: Math.max(1, n(l?.first, START.first)), by: Math.min(k?.max ?? 5, Math.max(k?.min ?? 0, n(l?.by, k?.by ?? 1))),
    cap: Math.min(1000, Math.max(2, Math.round(n(l?.cap, START.cap)))), resets: l?.resets !== false, nice: l?.nice !== false, perChapter: Math.max(0, n(l?.perChapter, 0)), fight: Math.max(0, n(l?.fight, 0)) };
}

/** Experience from `level` to the next one. @param {Leveling} l @param {number} level */
function need(l, level) {
  const n = l.kind === 'steady' ? l.first + l.by * (level - 1) : l.kind === 'power' ? l.first * level ** l.by : l.first * (1 + l.by / 100) ** (level - 1);
  return Math.min(1e15, Math.max(1, l.nice ? nice(Math.min(n, 1e15)) : Math.round(n)));
}

/**
 * Every level up to the cap: what it costs, what that makes in all, and, when the author said how much a chapter or a
 * fight gives, in which chapter it is reached and how many fights it takes.
 * @param {any} raw
 */
function table(raw) {
  const l = clean(raw), rows = [];
  let total = 0;
  for (let level = 1; level <= l.cap; level++) {
    const next = level < l.cap ? need(l, level) : null;
    rows.push({ level, next, total, ...(l.perChapter ? { chapter: Math.ceil(total / l.perChapter) + 1 } : {}), ...(l.fight && next ? { fights: Math.ceil(next / l.fight) } : {}) });
    total += next || 0;
  }
  return { leveling: l, rows, hugeAt: rows.find(r => r.total >= 1e9)?.level || null };
}

/** The level that all experience gained so far makes. @param {Leveling} l @param {number} xp */
function levelFor(l, xp) {
  let level = 1, total = need(l, 1);
  while (level < l.cap && xp >= total) { level++; total += need(l, level); }
  return level;
}
/** All experience it takes to reach a level. @param {Leveling} l @param {number} level */
function totalFor(l, level) { let t = 0; for (let i = 1; i < level; i++) t += need(l, i); return t; }

/** A character's level and experience from what the ledger calls them. @param {Record<string, unknown>} fields */
function readings(fields) {
  /** @type {{ level: number | null, xp: number | null }} */ const out = { level: null, xp: null };
  for (const [k, v] of Object.entries(fields || {})) { if (LEVEL.test(k.trim())) out.level = num(v); else if (XP.test(k.trim())) out.xp = num(v); }
  return out;
}

const say = (/** @type {number} */ n) => n.toLocaleString('en-US');

/** What the writer model should know: one line per character with a level. '' without a curve. @param {any} system @param {any} ledger */
function hint(system, ledger) {
  if (!system?.leveling) return '';
  const l = clean(system.leveling), lines = [];
  for (const [who, fields] of Object.entries(ledger?.current || {})) {
    const { level } = readings(/** @type {any} */ (fields));
    if (level == null || level < 1) continue;
    if (level >= l.cap) lines.push(`- ${who} is at the highest level (${l.cap}).`);
    else lines.push(`- ${who}: level ${level} → ${level + 1} ${l.resets ? `takes ${say(need(l, level))} XP (counted from 0 at each new level)` : `comes at ${say(totalFor(l, level + 1))} XP in all`}.`);
  }
  return lines.length ? `Experience for the next level (fixed; never make up other numbers):\n${lines.join('\n')}` : '';
}

/**
 * Does the level fit the experience? Two problems: enough experience for a level nobody noticed, or a level the
 * experience does not reach. Nothing without both numbers. @param {any} raw @param {Record<string, unknown>} fields @param {string} who
 */
function mismatch(raw, fields, who) {
  const l = clean(raw), { level, xp } = readings(fields);
  if (level == null || xp == null || level < 1 || level > l.cap) return '';
  if (l.resets) return level < l.cap && xp >= need(l, level) ? `${who} has ${say(xp)} XP at level ${level}, but ${say(need(l, level))} make level ${level + 1}.` : '';
  const should = levelFor(l, xp);
  return should === level ? '' : `${who} is level ${level} with ${say(xp)} XP in all, but by your curve that is level ${should}.`;
}

/** "XP: 340 / 500" in a status window against the curve. @param {any} raw @param {{ label: string, value: string }[]} rows */
function windowMismatch(raw, rows) {
  const l = clean(raw), level = num(rows.find(r => LEVEL.test(r.label.trim()))?.value), row = rows.find(r => XP.test(r.label.trim()));
  const m = row && /^([\d,.]+)\s*\/\s*([\d,.]+)$/.exec(row.value.trim()), of = m ? num(m[2]) : null;
  if (level == null || of == null || level < 1 || level >= l.cap) return '';
  const want = l.resets ? need(l, level) : totalFor(l, level + 1);
  return of === want ? '' : `The status window says ${row?.label}: ${row?.value} at level ${level}; by your curve it is ${say(want)}.`;
}

/**
 * A loot table: the chance of each entry, how many tries give an even and a nine-in-ten chance, and the chance within `tries`.
 * @param {{ name: string, weight: number }[]} entries @param {number} tries
 */
function odds(entries, tries = 10) {
  const weights = (entries || []).map(e => Math.max(0, Number(e.weight) || 0)), sum = weights.reduce((a, b) => a + b, 0), n = Math.max(1, Math.round(Number(tries) || 1));
  return weights.map(w => {
    const p = sum ? w / sum : 0, after = (/** @type {number} */ q) => (p <= 0 ? null : p >= 1 ? 1 : Math.ceil(Math.log(1 - q) / Math.log(1 - p) - 1e-9));
    return { chance: p, half: after(0.5), most: after(0.9), within: 1 - (1 - p) ** n };
  });
}

/** Rolls on a table. @param {{ name: string, weight: number }[]} entries @param {number} times @param {() => number} [random] @returns {{ name: string, count: number }[]} */
function roll(entries, times, random = Math.random) {
  const list = (entries || []).map(e => ({ name: e.name, w: Math.max(0, Number(e.weight) || 0) })), sum = list.reduce((a, e) => a + e.w, 0);
  /** @type {Map<string, number>} */ const got = new Map();
  if (sum) for (let i = 0; i < Math.min(1000, Math.max(1, Math.round(times) || 1)); i++) {
    let r = random() * sum;
    const hit = list.find(e => (r -= e.w) < 0) || list.filter(e => e.w).at(-1);
    if (hit) got.set(hit.name, (got.get(hit.name) || 0) + 1);
  }
  return [...got].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

module.exports = { COUNTS, KINDS, START, clean, need, table, levelFor, totalFor, hint, mismatch, windowMismatch, odds, roll };
