import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { summary, summaryDiff } from '../storySetup.js';

/**
 * The end of "Edit story setup" (ADR 070): what the author changed, and what that would change in the plan, each with a
 * tick. Nothing happens to the plan before "Apply".
 * @param {{ bp: any, base: any, byId: Map<string, any>, busy: boolean, onApply: (approved: string[]) => void, onDiscard: () => void }} props
 */
export default function SetupChanges({ bp, base, byId, busy, onApply, onDiscard }) {
  const [rows, setRows] = useState(/** @type {any[] | null} */ (null));
  const [own, setOwn] = useState(/** @type {Record<string, boolean>} */ ({}));   // ticks the author changed
  const [err, setErr] = useState('');
  useEffect(() => { let live = true; call('blueprint.editChanges', bp).then(r => { if (live) { setRows(r); setErr(''); } }, e => live && setErr(e.message)); return () => { live = false; }; }, [bp]);
  const on = (/** @type {any} */ r) => own[r.id] ?? r.ticked;
  const mine = summaryDiff(base ? summary(base, byId) : [], summary(bp, byId));
  return (
    <section className="setup-changes" aria-label="Changes to your plan">
      <h3>What you changed</h3>
      {mine.length ? <ul>{mine.map(m => <li key={m.label}><b>{m.label}:</b> {m.now || 'nothing'} → {m.next || 'nothing'}</li>)}</ul> : <p className="muted small">Nothing that shows in this summary.</p>}
      <h3>What that changes in your plan</h3>
      {err && <p className="warn small">{err}</p>}
      {rows?.length === 0 && <p className="muted small">No field of your plan changes.</p>}
      {rows && rows.length > 0 && <>
        <p className="small">Tick what you want. Lines you or the planner have worked on since are not ticked.</p>
        {rows.map(r => (
          <label key={r.id} className="setup-change">
            <input type="checkbox" checked={on(r)} onChange={e => setOwn({ ...own, [r.id]: e.target.checked })} />
            <span><b>{r.title}</b>
              {r.now && <span className="was"><span className="muted">Now:</span> {r.now}</span>}
              <span><span className="muted">{r.now ? 'New:' : 'Add:'}</span> {r.next || 'removed'}</span>
            </span>
          </label>
        ))}
      </>}
      <p className="small muted">The planner uses the new setup from its next answer on. Chapters you have written are not changed.</p>
      {busy && <p className="small warn" role="status">The planning session or another task is running. Apply when it is done.</p>}
      <div className="row wrap">
        <button className="primary" disabled={busy || !rows} onClick={() => onApply((rows || []).filter(on).map(r => r.id))}>Apply{rows?.length ? ` (${rows.filter(on).length} of ${rows.length} changes)` : ''}</button>
        <button onClick={onDiscard}>Throw this edit away</button>
      </div>
    </section>
  );
}
