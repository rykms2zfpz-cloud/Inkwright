// Pages that were filled before the story changed (F4, ADR 174). A page remembers what its suggestions rested on (`basis`);
// when that differs now, it says so, and new suggestions replace only what the author has not touched.
import { hasAuto, suggestStep } from './suggest.js';
import { SLOT_OF, preselect } from './storySetup.js';

const same = (/** @type {string[]} */ a, /** @type {string[]} */ b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Pages with untouched suggestions from before the story changed. @param {any} bp @param {any[]} steps @param {Record<string, string[]>} basis as it is now, from the check @returns {string[]} */
export const changedPages = (bp, steps, basis) => steps.filter(s => { const was = bp.basis?.[s.id], now = basis?.[s.id]; return was && now && !same(was, now) && hasAuto(bp, s); }).map(s => s.id);

/** What is different, in words: "Grimdark is new, Cozy is gone". @param {string[]} was @param {string[]} now @param {Map<string, any>} byId */
export function whatChanged(was, now, byId) {
  const names = (/** @type {string[]} */ l) => l.filter(x => x.startsWith('genre.')).map(x => byId.get(x)?.name.split(' / ')[0]).filter(Boolean);
  const added = now.filter(x => !was.includes(x)), gone = was.filter(x => !now.includes(x)), change = [...added, ...gone].some(x => x.startsWith('change:')), size = added.some(x => x.startsWith('words:'));
  return [names(added).length ? `${names(added).join(' and ')} is new` : '', names(gone).length ? `${names(gone).join(' and ')} is gone` : '', change ? 'somebody changes in another way' : '', size ? 'it has another length' : ''].filter(Boolean).join(', ');
}

/**
 * Pages that no longer apply take their untouched suggestions with them, so that nothing nobody sees reaches the plan; what the
 * author kept there stays. The page is filled anew if it comes back. @param {any} bp @param {any[]} steps @param {string[]} visible
 */
export function dropHidden(bp, steps, visible) {
  const gone = steps.filter(s => !visible.includes(s.id) && bp.suggested?.includes(s.id));
  if (!gone.length) return bp;
  const ids = gone.map(s => s.id), decks = gone.flatMap(s => s.decks || []), of = (/** @type {string} */ k) => ids.includes(`step.${k}`) && bp[k]?.auto;
  return { ...bp, suggested: bp.suggested.filter((/** @type {string} */ id) => !ids.includes(id)), ...(of('ladder') ? { ladder: null } : {}), ...(of('universe') ? { universe: null } : {}),
    picks: bp.picks.filter((/** @type {any} */ p) => !ids.includes(p.step) || !p.items[0]?.auto),
    cards: (bp.cards || []).map((/** @type {any} */ p) => (decks.includes(p.deck) ? { ...p, items: p.items.filter((/** @type {any} */ c) => !c.auto) } : p)).filter((/** @type {any} */ p) => p.items.length) };
}

/** The page as it is counts as fitting the story now. @param {any} bp @param {string} id @param {Record<string, string[]>} basis */
export const settle = (bp, id, basis) => (basis?.[id] ? { ...bp, basis: { ...bp.basis, [id]: basis[id] } } : bp);

/** What the author changed on a page is no suggestion any more. @param {any} was @param {any} next @param {string} step */
export function own(was, next, step) {
  const plain = (/** @type {any} */ x) => { const { auto: _a, ...rest } = x; return rest; };
  let out = next;
  for (const k of ['ladder', 'universe']) if (out[k]?.auto && out[k] !== was[k]) out = { ...out, [k]: plain(out[k]) };
  const at = (/** @type {any} */ b) => (b.picks || []).find((/** @type {any} */ p) => p.step === step)?.items?.[0];
  if (at(out)?.auto && at(out) !== at(was)) out = { ...out, picks: out.picks.map((/** @type {any} */ p) => (p.step === step ? { ...p, items: p.items.map(plain) } : p)) };
  return out;
}

/**
 * New suggestions for a page after the story changed: what the wizard picked goes, what the author kept or wrote stays.
 * @param {any} bp @param {any} step @param {{ lib: any, byId: Map<string, any>, scores: Record<string, any[]>, tags: string[], rnd: () => number, basis?: Record<string, string[]> }} o
 */
export function refresh(bp, step, o) {
  let next = bp;
  for (const kind of step.pick) {
    if (kind === 'ladder' && next.ladder?.auto) next = { ...next, ladder: null };
    else if (kind === 'universe' && next.universe?.auto) next = { ...next, universe: null };
    else if (kind in SLOT_OF && kind !== 'length') next = { ...next, picks: next.picks.filter((/** @type {any} */ p) => p.step !== step.id || !p.items[0]?.auto) };
  }
  return suggestStep(preselect(next, step, o.scores, o.byId), step, o, true);
}

/** Why the wizard suggests an idea: the decision its tags come from; the genre alone is said more quietly. @param {any} c @param {any[]} pool @param {Record<string, { text: string, genre?: boolean }> | undefined} because @returns {{ text: string, genre?: boolean } | null} */
export function reason(c, pool, because) {
  if (!c.auto || !because) return null;
  const tags = c.tags || pool.find(x => x.title === c.title)?.tags || [], found = tags.map((/** @type {string} */ t) => because[t]).filter(Boolean);
  return found.find((/** @type {any} */ x) => !x.genre) || found[0] || null;
}
