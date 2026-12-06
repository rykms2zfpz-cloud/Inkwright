import { useEffect, useRef, useState } from 'react';
import { call, fmt } from '../api.js';

const KIND = { draft: 'Drafting with the local writer', write: 'Writing a chapter', loop: 'Auto-write', plan: 'Planning', brainstorm: 'Brainstorming', bakeoff: 'Voice bake-off', reconcile: 'Checking your rules', map: 'Mapping chapters', revise: 'Revising', agent: 'Claude agent', download: 'Download' };

/**
 * The job dock (HANDOFF 8.1): one bottom sheet for the running job: live stage, progress, stream preview,
 * stop / stop after this chapter. It folds down to one line; the status bar's job item opens it again.
 */
export default function JobDock({ job, ctx, open, setOpen }) {
  const [hidden, setHidden] = useState(null);
  const live = useRef(null);
  useEffect(() => { if (job?.status === 'running') { setOpen(true); setHidden(null); } }, [job?.id]);
  useEffect(() => { if (live.current) live.current.scrollTop = live.current.scrollHeight; }, [job?.text]);
  if (!job || hidden === job.id) return null;
  if (job.kind === 'plan' && job.status === 'done') return null;   // the planner shows its own result
  const running = job.status === 'running';
  const r = job.result;
  const mins = Math.floor(job.elapsed / 60), secs = Math.round(job.elapsed % 60);

  return (
    <div className={`job-dock ${open ? 'open' : ''} ${job.status}`} role="region" aria-label="Running task" data-region="dock">
      <header>
        <button className="dock-toggle" aria-expanded={open} aria-label={open ? 'Fold the task panel' : 'Show the task panel'} title={open ? 'Fold the task panel' : 'Show the task panel'} onClick={() => setOpen(o => !o)}>{open ? '▾' : '▴'}</button>
        {running && <span className="spinner" />}
        <b>{KIND[job.kind] || job.kind}</b>
        <span className="stage">{job.stage}</span>
        {running && job.progress > 0 && <span className="pct">{Math.round(job.progress * 100)}%</span>}
        <span className="muted">{mins ? `${mins}m ` : ''}{secs}s</span>
        <span className="grow" />
        {!running && <button className="icon" title="Close" onClick={() => setHidden(job.id)}>×</button>}
      </header>
      {open && <div className="body">
        {job.progress > 0 && running && <div className="bar"><i style={{ width: `${Math.round(job.progress * 100)}%` }} /></div>}
        {job.loop && <p className="muted">{job.chapters.length} chapter(s) finished in this run{job.stopAfter ? ' · stopping after this one' : ''}.</p>}
        <div className="events">
          {job.events.filter(e => e.level !== 'stage' || running).slice(-14).map((e, i) => <div key={i} className={`ev ${e.level}`}><span>{Math.round(e.t)}s</span>{e.msg}</div>)}
        </div>
        {running && job.text && <pre ref={live} className="live">{job.text.slice(-2500)}</pre>}
        {job.status === 'error' && <p className="bad">{job.error}</p>}
        {r && r.file && !running && (
          <div className="result">
            <p><b>{r.title}</b> · {fmt(r.words)} words · ends on a {r.ending}</p>
            {r.summary && <p>{r.summary}</p>}
            {r.ledgerChanges?.length > 0 && <p className="muted">Ledger: {r.ledgerChanges.join('; ')}</p>}
            {r.roadmap && <p className="muted">Roadmap: {r.roadmap.newNodes} new nodes and {r.roadmap.newLinks} links proposed. Review them in Roadmap.</p>}
            {r.flags > 0 && <p className="warn">{r.flags} passage(s) flagged for you to confirm (notes in the chapter).</p>}
            {r.styleLeft > 0 && <p className="muted">{r.styleLeft} mechanical style issue(s) left.</p>}
            {(r.warnings || []).map((w, i) => <p key={i} className="warn">⚠ {w}</p>)}
            {(r.canonRisks || []).length > 0 && <p className="muted">Invented beyond canon: {r.canonRisks.join('; ')}</p>}
            <button className="primary" onClick={() => { ctx.setOpenFile(r.file); ctx.setView('write'); }}>Open the chapter</button>
          </div>
        )}
        {job.kind === 'agent' && r?.text && !running && <div className="result"><p>{r.text}</p></div>}
        <div className="row">
          {running && job.loop && !job.stopAfter && <button onClick={() => call('job.stopAfter')}>Stop after this chapter</button>}
          {running && <button className="danger" onClick={() => call('job.cancel')}>{job.loop ? 'Stop now' : 'Cancel'}</button>}
        </div>
      </div>}
    </div>
  );
}
