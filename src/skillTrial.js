// Trying skills in a copy of a sheet (ADR 160): nothing here is saved. Plain functions, so the page only shows them.
import { clashes, outlook } from './skillRules.js';

const FORGOTTEN = 10;   // chapters without a word of it

/** The sheet with the tried changes. `skills`: id → known there or not. @param {any} sheet @param {{ skills: Record<string, boolean>, rank?: string }} trial */
export function tried(sheet, trial) {
  const mine = sheet.skills || [], on = Object.entries(trial.skills).filter(([, v]) => v).map(([id]) => id);
  const kept = mine.filter((/** @type {any} */ s) => trial.skills[s.skill] === undefined);
  return { ...sheet, ...(trial.rank ? { rank: trial.rank } : {}), skills: [...kept, ...on.map(skill => ({ skill, status: 'known' }))] };
}

/** The status of a skill on the sheet as someone who has it now. @param {any} sheet @param {string} id @param {number} next */
const holds = (sheet, id, next) => (sheet.skills || []).some((/** @type {any} */ s) => s.skill === id && s.status === 'known' && (s.fromChapter ?? 0) <= next && (s.untilChapter ?? Infinity) >= next);

/**
 * What the trial changes, in numbers and names.
 * @param {any} before the sheet @param {any} after from `tried` @param {any} lib @param {{ stats?: Record<string, number>, chapters: number, traitName?: (id: string) => string }} at
 */
export function difference(before, after, lib, at) {
  const next = at.chapters + 1, ready = (/** @type {any} */ s, /** @type {any} */ k) => { const o = outlook(s, lib, k.id, at); return !!o && !o.missing.length; };
  /** @type {any} */
  const d = { known: [0, 0], open: [0, 0], opens: [], shuts: [], breaks: [], costs: [], clashes: [] };
  for (const k of lib.skills) {
    const was = holds(before, k.id, next), is = holds(after, k.id, next), could = !was && ready(before, k), can = !is && ready(after, k);
    d.known[0] += Number(was); d.known[1] += Number(is); d.open[0] += Number(could); d.open[1] += Number(can);
    if (can && !could && !was) d.opens.push(k.id);
    if (could && !can && !is) d.shuts.push(k.id);
    // they keep it, but what it stands on is gone
    if (was && is && k.prerequisites.skills.some((/** @type {string} */ p) => holds(before, p, next) && !holds(after, p, next))) d.breaks.push(k.id);
    if (is && !was && (k.cost?.amount || k.cost?.resource)) d.costs.push({ id: k.id, text: [k.cost.amount, k.cost.resource].filter(Boolean).join(' ') });
  }
  const old = new Set(clashes(before, lib).map(c => c.text));
  d.clashes = clashes(after, lib).map(c => c.text).filter(t => !old.has(t));
  return d;
}

/**
 * The trial as changes for the author's review: what they would learn is planned for the next chapter, what was taken out counts as lost.
 * @param {any} sheet @param {{ skills: Record<string, boolean>, rank?: string }} trial @param {any} lib @param {Record<string, string>} labels @param {number} chapters
 * @returns {{ id: string, title: string, now: string, next: string, apply: (s: any) => any }[]}
 */
export function asChanges(sheet, trial, lib, labels, chapters) {
  const next = chapters + 1, name = (/** @type {string} */ id) => lib.skills.find((/** @type {any} */ k) => k.id === id)?.name || id, rank = (/** @type {string | undefined} */ id) => lib.ranks.find((/** @type {any} */ r) => r.id === id)?.name || id || '';
  const put = (/** @type {string} */ id, /** @type {any} */ patch) => (/** @type {any} */ s) => {
    const mine = s.skills || [];
    return { ...s, skills: mine.some((/** @type {any} */ x) => x.skill === id) ? mine.map((/** @type {any} */ x) => (x.skill === id ? { ...x, ...patch } : x)) : [...mine, { skill: id, ...patch }] };
  };
  const list = Object.entries(trial.skills).map(([id, on]) => {
    const now = (sheet.skills || []).find((/** @type {any} */ s) => s.skill === id);
    return { id, title: name(id), now: now ? labels[now.status] || now.status : '', next: on ? `Planned for chapter ${next}` : 'Lost', apply: put(id, on ? { status: 'planned', fromChapter: next, untilChapter: undefined } : { status: 'lost' }) };
  });
  return trial.rank && trial.rank !== sheet.rank ? [{ id: 'rank', title: 'Rank now', now: rank(sheet.rank), next: rank(trial.rank), apply: s => ({ ...s, rank: trial.rank }) }, ...list] : list;
}

/** How a skill is doing in the text. @param {{ times: number, last: number } | undefined} use @param {number} chapters @returns {{ kind: 'fresh' | 'quiet' | 'never', text: string }} */
export function inText(use, chapters) {
  if (!use) return { kind: 'never', text: 'never named' };
  const gone = chapters - use.last;
  return gone >= FORGOTTEN ? { kind: 'quiet', text: `last in chapter ${use.last}` } : { kind: 'fresh', text: `chapter ${use.last}` };
}
