// What doesn't fit about a character's skills (Builders M14 item 11, ADR 075): from the data only, while the author edits.

/**
 * @param {any} sheet @param {any} lib what `skills.library` gives (ranks, affinities with `opposes`, skills)
 * @returns {{ skill: string, text: string }[]} the skill's id and one sentence about it
 */
export function clashes(sheet, lib) {
  /** @type {{ skill: string, text: string }[]} */
  const out = [];
  const byId = new Map(lib.skills.map((/** @type {any} */ k) => [k.id, k]));
  const mine = sheet.skills || [];
  const held = new Map(mine.map((/** @type {any} */ s) => [s.skill, s]));
  const rankAt = new Map(lib.ranks.map((/** @type {any} */ r, /** @type {number} */ i) => [r.id, i]));
  const rankName = (/** @type {string} */ id) => lib.ranks.find((/** @type {any} */ r) => r.id === id)?.name || id;
  const own = rankAt.get(sheet.rank);
  for (const s of mine) {
    const k = byId.get(s.skill);
    if (!k || s.status === 'lost' || s.status === 'locked') continue;
    const need = rankAt.get(k.rank);
    if (s.status === 'known' && own !== undefined && need !== undefined && need > own) out.push({ skill: k.id, text: `${k.name} needs the rank ${rankName(k.rank)}; ${sheet.name} is ${rankName(sheet.rank)}.` });
    for (const p of k.prerequisites.skills) {
      const first = held.get(p), name = byId.get(p)?.name || p;
      if (!first) out.push({ skill: k.id, text: `${k.name} needs ${name} first, which ${sheet.name} doesn't have.` });
      else if ((first.fromChapter ?? 0) > (s.fromChapter ?? (s.status === 'planned' ? Infinity : 0))) out.push({ skill: k.id, text: `${k.name} needs ${name} first, but ${name} only comes in chapter ${first.fromChapter}.` });
    }
  }
  return [...out, ...opposed(mine, lib, sheet.name)];
}

/** Opposed elements among what they know: each pair once. @param {any[]} mine @param {any} lib @param {string} who @returns {{ skill: string, text: string }[]} */
function opposed(mine, lib, who) {
  /** @type {{ skill: string, text: string }[]} */
  const out = [];
  const byId = new Map(lib.skills.map((/** @type {any} */ k) => [k.id, k]));
  const opposes = new Map(lib.affinities.map((/** @type {any} */ a) => [a.id, new Set(a.opposes || [])]));
  const affName = (/** @type {string} */ id) => lib.affinities.find((/** @type {any} */ a) => a.id === id)?.name || id;
  /** @type {Map<string, any>} */
  const uses = new Map();
  for (const s of mine) { const k = byId.get(s.skill); if (k && s.status !== 'lost' && s.status !== 'locked') for (const a of k.affinities) if (!uses.has(a)) uses.set(a, k); }
  const ids = [...uses.keys()];
  ids.forEach((a, i) => { for (const b of ids.slice(i + 1)) if ((opposes.get(a)?.has(b) || opposes.get(b)?.has(a)) && uses.get(a).id !== uses.get(b).id) out.push({ skill: uses.get(b).id, text: `${uses.get(a).name} (${affName(a)}) and ${uses.get(b).name} (${affName(b)}) use opposed affinities. What does that cost ${who}?` }); });
  return out;
}

/** The chapter from which they can do it, or why not. @param {any} s the skill on the sheet @param {number} next @returns {string} '' when they can */
function notYet(s, next) {
  if (s.status === 'lost' || s.status === 'locked') return `is ${s.status}`;
  if ((s.fromChapter ?? 0) > next) return `comes in chapter ${s.fromChapter}`;
  if (s.status !== 'known') return s.status === 'learning' ? 'they are still learning' : 'is only planned';
  return (s.untilChapter ?? Infinity) < next ? `ends in chapter ${s.untilChapter}` : '';
}

/**
 * What a skill would mean for this character in the next chapter (ADR 135): what is missing, what can't be checked, and what
 * it opens: skills it completes the way to, skills that need others besides, and what it can turn into.
 * @param {any} sheet @param {any} lib what `skills.library` gives @param {string} id
 * @param {{ stats?: Record<string, number>, chapters: number, traitName?: (id: string) => string }} at `stats`: resolved, as they are now
 * @returns {{ missing: string[], unsure: string[], opens: string[], towards: { id: string, needs: string[] }[], becomes: string[] } | null}
 */
export function outlook(sheet, lib, id, { stats, chapters, traitName = x => x }) {
  const byId = new Map(lib.skills.map((/** @type {any} */ k) => [k.id, k])), k = byId.get(id);
  if (!k) return null;
  const next = chapters + 1, mine = sheet.skills || [], on = new Map(mine.map((/** @type {any} */ s) => [s.skill, s]));
  const can = (/** @type {string} */ x) => on.has(x) && !notYet(on.get(x), next), name = (/** @type {string} */ x) => byId.get(x)?.name || x;
  /** @type {string[]} */ const missing = [];
  /** @type {string[]} */ const unsure = [];
  const at = (/** @type {string} */ r) => lib.ranks.findIndex((/** @type {any} */ x) => x.id === r), rank = (/** @type {string} */ r) => lib.ranks[at(r)]?.name || r;
  if (at(k.rank) >= 0) {
    if (at(sheet.rank) < 0) unsure.push(`Needs the rank ${rank(k.rank)}. ${sheet.name} has no rank set.`);
    else if (at(k.rank) > at(sheet.rank)) missing.push(`Needs the rank ${rank(k.rank)}; ${sheet.name} is ${rank(sheet.rank)}.`);
  }
  for (const [st, n] of Object.entries(k.prerequisites.stats || {})) {
    if (!stats) unsure.push(`Needs ${st} ${n}.`);
    else if ((stats[st] ?? 0) < Number(n)) missing.push(`Needs ${st} ${n}; ${sheet.name} has ${stats[st] ?? 0}.`);
  }
  const traits = new Set([...(sheet.traits || []), ...(sheet.handicaps || [])]);
  for (const x of k.prerequisites.traits || []) if (!traits.has(x)) missing.push(`Needs the trait ${traitName(x)}.`);
  for (const p of k.prerequisites.skills) if (!can(p)) missing.push(`Needs ${name(p)} first${on.has(p) ? `, which ${notYet(on.get(p), next)}` : ''}.`);
  const before = new Set(opposed(mine, lib, sheet.name).map(c => c.text));
  if (!on.has(id)) missing.push(...opposed([...mine, { skill: id, status: 'known' }], lib, sheet.name).map(c => c.text).filter(x => !before.has(x)));
  const after = lib.skills.filter((/** @type {any} */ x) => !on.has(x.id) && x.prerequisites.skills.includes(id))
    .map((/** @type {any} */ x) => ({ id: x.id, needs: x.prerequisites.skills.filter((/** @type {string} */ p) => p !== id && !can(p)) }));
  return { missing, unsure, opens: after.filter((/** @type {any} */ x) => !x.needs.length).map((/** @type {any} */ x) => x.id), towards: after.filter((/** @type {any} */ x) => x.needs.length), becomes: k.evolvesInto.filter((/** @type {string} */ x) => byId.has(x)) };
}
