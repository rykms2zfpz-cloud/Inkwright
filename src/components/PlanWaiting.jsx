import { useState } from 'react';
import { call } from '../api.js';

/** What the planning AI added on its own (ADR 128): nothing of it is in the plan until the author says yes. */
export default function PlanWaiting({ waiting, catalog, disabled, run, onPlan }) {
  const [edit, setEdit] = useState(null);   // { id, text } or { id, fields }
  if (!waiting?.length) return null;
  const titleOf = w => (w.kind === 'field' ? catalog.fields.find(f => f.key === w.key)?.title || w.key : `${catalog.lists.find(l => l.id === w.list)?.singular || w.list} “${w.name}”${w.rename ? ` → “${w.rename}”` : ''}`);
  const label = (w, k) => catalog.lists.find(l => l.id === w.list)?.fields.find(f => f.key === k)?.label || k;
  const yes = (ids, edits) => run(call('plan.accept', ids, edits).then(p => { setEdit(null); onPlan(p); }));
  const no = ids => run(call('plan.reject', ids).then(onPlan));
  const all = waiting.map(w => w.id);
  return (
    <section className="card waiting" aria-label="Ideas waiting for your yes">
      <h3>Added by the AI: is this true in your story? ({waiting.length})</h3>
      <p className="muted small">You did not say these things. They are not in your Story Bible unless you accept them, and a rejected one is not proposed again.</p>
      {waiting.map(w => {
        const editing = edit?.id === w.id, replaces = w.kind === 'field' && w.was && w.extra === w.value;
        return (
          <div key={w.id} className="proposal">
            <b className="cap">{titleOf(w)}</b>
            {editing ? (w.kind === 'field'
              ? <textarea rows={4} value={edit.text} aria-label={`Change ${titleOf(w)}`} onChange={e => setEdit({ ...edit, text: e.target.value })} />
              : Object.entries(edit.fields).map(([k, v]) => <label key={k}>{label(w, k)}<textarea rows={2} value={v} onChange={e => setEdit({ ...edit, fields: { ...edit.fields, [k]: e.target.value } })} /></label>))
              : w.kind === 'field' ? <>
                {w.was && <p className="muted small">{replaces ? 'Now, would be replaced: ' : 'Already saved: '}{w.was}</p>}
                <p>{w.extra}</p>
              </> : <dl>{Object.entries(w.fields).map(([k, v]) => <div key={k}><dt>{label(w, k)}</dt><dd>{v}{w.was?.[k] && <span className="muted small"> (now: {w.was[k]})</span>}</dd></div>)}</dl>}
            <div className="row">
              <button className="small" disabled={disabled} onClick={() => yes([w.id], editing ? { [w.id]: w.kind === 'field' ? edit.text : edit.fields } : undefined)}>{editing ? 'Accept my version' : 'Accept'}</button>
              {editing ? <button className="small" onClick={() => setEdit(null)}>Cancel</button>
                : (w.kind === 'field' || Object.keys(w.fields).length > 0) && <button className="small" disabled={disabled} onClick={() => setEdit(w.kind === 'field' ? { id: w.id, text: w.value } : { id: w.id, fields: { ...w.fields } })}>Change</button>}
              <button className="small" disabled={disabled} onClick={() => no([w.id])}>Reject</button>
            </div>
          </div>
        );
      })}
      {waiting.length > 1 && <div className="row"><button disabled={disabled} onClick={() => yes(all)}>Accept all</button><button disabled={disabled} onClick={() => no(all)}>Reject all</button></div>}
    </section>
  );
}
