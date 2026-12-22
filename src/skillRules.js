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
  // opposed elements among what they know: each pair once
  const opposes = new Map(lib.affinities.map((/** @type {any} */ a) => [a.id, new Set(a.opposes || [])]));
  const affName = (/** @type {string} */ id) => lib.affinities.find((/** @type {any} */ a) => a.id === id)?.name || id;
  /** @type {Map<string, any>} */
  const uses = new Map();
  for (const s of mine) { const k = byId.get(s.skill); if (k && s.status !== 'lost' && s.status !== 'locked') for (const a of k.affinities) if (!uses.has(a)) uses.set(a, k); }
  const ids = [...uses.keys()];
  ids.forEach((a, i) => { for (const b of ids.slice(i + 1)) if ((opposes.get(a)?.has(b) || opposes.get(b)?.has(a)) && uses.get(a).id !== uses.get(b).id) out.push({ skill: uses.get(b).id, text: `${uses.get(a).name} (${affName(a)}) and ${uses.get(b).name} (${affName(b)}) use opposed affinities. What does that cost ${sheet.name}?` }); });
  return out;
}
