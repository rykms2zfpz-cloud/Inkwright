import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * Story so far (ADR 039): the arc and book summaries the local helper keeps from the chapter summaries. The director
 * reads them instead of one line per chapter, so long serials still fit. Read-only here; "Update" redoes only what
 * changed.
 * @param {{ ctx: any, onClose: () => void }} props
 */
export default function StoryMemory({ ctx, onClose }) {
  const { job, notify } = ctx;
  const [v, setV] = useState(null);
  const [redo, setRedo] = useState('');
  const running = job?.kind === 'memory' && job.status === 'running';
  const busy = job?.status === 'running';
  const load = () => call('memory.view').then(setV).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, [job?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (job?.kind === 'memory' && job.status === 'error') notify(job.error, 'error'); }, [job?.status]);   // eslint-disable-line react-hooks/exhaustive-deps

  const closed = (v?.arcs || []).filter(a => a.closed);
  const needs = closed.some(a => !a.summary || a.stale);
  return (
    <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-body wide story-memory" role="dialog" aria-label="Story so far" data-tour="story-memory">
        <header><h2>Story so far</h2><button className="icon" title="Close" onClick={onClose}>×</button></header>
        <p className="muted small">Short summaries of every finished arc and of the whole book, written on this PC by your helper model from the chapter summaries. When the director plans a chapter it reads these instead of one line per chapter, so even a very long serial fits. They update by themselves after a chapter lands; only what changed is redone.</p>
        <div className="row">
          <button className="primary" disabled={busy} onClick={() => call('memory.refresh').catch(e => notify(e.message, 'error'))}>{needs ? 'Update the summaries' : 'Check again'}</button>
          {running && <span className="muted small"><span className="spinner" /> {job.stage}</span>}
        </div>
        {ctx.novel?.chapters.length > 0 && <div className="row">
          <label className="row small">One chapter’s summary is wrong?<select value={redo} aria-label="Chapter to summarize again" onChange={e => setRedo(e.target.value)}>
            <option value="">Pick the chapter…</option>
            {ctx.novel.chapters.map((/** @type {any} */ c) => <option key={c.path} value={c.path}>{c.n}. {c.title}</option>)}
          </select></label>
          <button disabled={busy || !redo} onClick={() => call('chapter.summarize', redo).catch(e => notify(e.message, 'error'))}>Summarize it again</button>
        </div>}
        {v && !closed.length && <p className="muted">No arc is finished yet. Once the story moves past the first arc (or past chapter 10 when the plan has no arcs), its summary appears here.</p>}
        {v?.book && <section><h3>The whole book</h3><p className={v.book.withheld ? 'warn small' : ''}>{v.book.summary}</p></section>}
        {(v?.arcs || []).map(a => (
          <section key={a.arc}>
            <h3>Arc {a.arc}: {a.name} <span className="muted small">chapters {a.from}–{a.to}{a.closed ? '' : ' · still being written'}</span></h3>
            {a.closed
              ? (a.summary
                ? <>{a.stale && <p className="warn small">A chapter in this arc changed since this summary was written: “Update the summaries” redoes it.</p>}<p className={a.withheld ? 'warn small' : ''}>{a.summary}</p></>
                : <p className="muted small">No summary yet.</p>)
              : <p className="muted small">{a.chapters} chapter{a.chapters === 1 ? '' : 's'} so far. The director still sees these one by one.</p>}
          </section>
        ))}
      </div>
    </div>
  );
}
