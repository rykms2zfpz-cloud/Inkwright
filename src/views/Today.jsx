import { useCallback, useEffect, useState } from 'react';
import { call, fmt } from '../api.js';
import { useJobDone } from '../useJobDone.js';
import { askPage } from '../askPage.js';

const day = (/** @type {string} */ d) => new Date(d.length === 10 ? `${d}T12:00` : d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const many = (/** @type {number} */ n, /** @type {string} */ one) => `${fmt(n)} ${one}${n === 1 ? '' : 's'}`;

/**
 * The page a novel opens with (ADR 155): one suggested next step, then what is waiting. Every line leads to its page.
 * No points, no streaks, nothing that counts against the author.
 * @param {{ ctx: any }} props
 */
export default function Today({ ctx }) {
  const { novel, notify, job } = ctx;
  const [t, setT] = useState(/** @type {any} */ (null));
  const load = useCallback(() => { call('today.state').then(setT).catch(e => notify(e.message, 'error')); }, [notify]);
  useEffect(() => { load(); }, [load, novel]);
  useJobDone(job, ['draft', 'overnight', 'write', 'map', 'revise'], load, { where: novel.root });
  const go = (/** @type {any} */ g) => { if (g.open) ctx.setOpenFile(g.open); if (g.ask) askPage(g.page || 'write', g.ask); ctx.setView(g.open ? 'write' : g.page); };
  if (!t) return <div className="page today" aria-busy="true"><h1>Today</h1><p className="muted">Loading…</p></div>;
  const { carry, drafts, revisions, checks, release, night, next } = t;
  /** @type {{ id: string, title: string, text: string, go: any, warn?: boolean }[]} */
  const lines = [
    ...(carry && next.go.open !== carry.path ? [{ id: 'carry', title: `Carry on with chapter ${carry.number}: ${carry.title}`, text: `${many(carry.words, 'word')}${carry.when ? ` · you wrote here on ${day(carry.when)}` : ''}`, go: { open: carry.path } }] : []),
    ...(night ? [{ id: 'night', title: night.resumable ? 'The overnight run stopped early' : `The overnight run wrote ${many(night.written, 'chapter')}`, text: `${night.written} of ${night.asked} written · ${day(night.when)}${night.trouble ? ` · ${night.trouble}` : ''}${night.resumable ? ' · You can continue it in Write.' : ''}`, go: { page: 'write', ask: { tab: 'next' } }, warn: night.resumable || night.written < night.asked }] : []),
    ...drafts.filter((/** @type {any} */ d) => d.id !== next.go.ask?.draft).slice(0, 5).map((/** @type {any} */ d) => ({ id: d.id, title: `Draft: ${d.title}`, text: `${many(d.words, 'word')} · ${d.pending ? `${many(d.pending, 'part')} to decide` : 'every part is decided; it can become a chapter'}`, go: { page: 'write', ask: { draft: d.id } } })),
    ...revisions.slice(0, 5).map((/** @type {any} */ r) => ({ id: `revision ${r.path}`, title: `Revision: ${r.title}`, text: 'Say yes or no to each change.', go: { open: r.path, ask: { revision: r.path } } })),
    ...(checks.numbers ? [{ id: 'numbers', title: `${many(checks.numbers, 'change')} in the story to check`, text: 'Levels, injuries and places the continuity check read in your chapters.', go: { page: 'write', ask: { tab: 'next' } } }] : []),
    ...(checks.conflicts.length ? [{ id: 'conflicts', title: many(checks.conflicts.length, 'contradiction'), text: checks.conflicts[0].text, go: { page: 'roadmap', ask: { node: checks.conflicts[0].node } }, warn: true }] : []),
    ...(checks.open ? [{ id: 'open', title: `${many(checks.open, 'loose end')} in the Roadmap`, text: 'Promises left open for long, and people who have not appeared for a while.', go: { page: 'roadmap' } }] : []),
    ...(release ? [{ id: 'release', title: release.next ? `Next release: ${release.next.title}, ${day(release.next.date)}` : 'No chapter is ready for the next release', text: release.ready ? `${many(release.ready, 'chapter')} ready, enough for about ${release.weeks < 1.5 ? 'a week' : `${Math.round(release.weeks)} weeks`}.` : `${many(release.posted, 'chapter')} posted so far.`, go: { page: 'publish' } }] : []),
  ];
  return (
    <div className="page today" data-tour="today">
      <h1>Today</h1>
      <button type="button" className="card today-next" onClick={() => go(next.go)}><span className="muted small">Suggested next step</span><b>{next.label}</b><span>{next.why}</span></button>
      {lines.length > 0 && <ul className="today-lines" aria-label="Waiting for you">{lines.map(l => <li key={l.id}><button type="button" className={l.warn ? 'warn-line' : ''} onClick={() => go(l.go)}><b>{l.title}</b><span className="muted small">{l.text}</span></button></li>)}</ul>}
      {!lines.length && <p className="muted">Nothing else is waiting.</p>}
      <p className="muted small">Want to start somewhere else? <button className="link" onClick={() => { askPage('settings', { section: 'editor', item: 'start' }); ctx.setView('settings'); }}>Choose the first page</button></p>
    </div>
  );
}
