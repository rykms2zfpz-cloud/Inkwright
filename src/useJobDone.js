// "A job of this kind finished" for the pages: they get its result once, and never an old one.
import { useEffect, useEffectEvent, useRef } from 'react';

/** What a page knows of the jobs so far. `since`: when it opened, `running`: the job last seen at work, `told`: the job last dealt with, `where`: the novel. @typedef {{ since: number, running: string, told: string, where?: string }} Seen */

/** @param {string} [where] @returns {Seen} */
export const nothingSeen = where => ({ since: Infinity, running: '', told: '', where });

/**
 * Has a job of this kind just finished? Then it is given back, once, and `seen` remembers it. A short job can be over
 * before the page has seen it run, or before the page knows its id: it is news when it began after the page was opened.
 * A job that was over before that, or that belongs to the novel opened before, is not.
 * @param {Seen} seen changed here @param {any} job @param {string | string[]} kinds
 * @param {{ mine?: string | null, where?: string }} [o] `mine`: only the job with this id counts; null: it is not known yet. `where`: the open novel
 */
export function justDone(seen, job, kinds, { mine, where } = {}) {
  const ours = job && [kinds].flat().includes(job.kind) ? job : null, over = !!ours && ours.status !== 'running';
  if (seen.where !== where) { seen.where = where; if (over) seen.told = ours.id; }
  if (ours && !over) seen.running = ours.id;
  if (!over || ours.id === seen.told) return null;
  if (mine === undefined ? ours.id !== seen.running && !(ours.started >= seen.since) : ours.id !== mine) return null;
  seen.told = ours.id;
  return ours;
}

/**
 * Calls `onDone` once for every job of these kinds that ends while the page is open: done, failed or stopped (`job.status`).
 * @param {any} job the job as the window knows it now @param {string | string[]} kinds @param {(job: any) => void} onDone
 * @param {{ mine?: string | null, where?: string }} [o] see `justDone`
 */
export function useJobDone(job, kinds, onDone, { mine, where } = {}) {
  const seen = useRef(/** @type {Seen | null} */ (null));
  const look = useEffectEvent(() => { const done = justDone(seen.current ??= { ...nothingSeen(where), since: Date.now() }, job, kinds, { mine, where }); if (done) onDone(done); });
  useEffect(() => { look(); }, [job, mine, where]);
}
