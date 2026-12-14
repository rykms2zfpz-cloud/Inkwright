import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * Outline the whole book (author's list 2026-12-14; ADR 038): every chapter from the next one to the last, with the
 * things that must happen in it, made by Claude or a local model. Nothing changes until "Use as my chapter plan".
 * @param {{ ctx: any, onClose: () => void }} props
 */
export default function BookOutline({ ctx, onClose }) {
  const { job, notify, ai, settings } = ctx;
  const [st, setSt] = useState(null);
  const [total, setTotal] = useState('');
  const [note, setNote] = useState('');
  const [by, setBy] = useState(ai?.claude?.loggedIn ? 'claude' : (settings.ollamaModel || ''));
  const [edit, setEdit] = useState(null);   // { number, title, happens (text, one per line), purpose }
  const running = job?.kind === 'outline' && job.status === 'running';
  const busy = job?.status === 'running';
  const load = () => call('outline.state').then(s => { setSt(s); setTotal(t => t || String(s.outline?.total || s.planned || '')); }).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, [job?.status]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (job?.kind === 'outline' && job.status === 'error') notify(job.error, 'error'); }, [job?.status]);   // eslint-disable-line react-hooks/exhaustive-deps

  const models = ai?.ollama?.models || [];
  const o = st?.outline;
  const start = () => {
    const n = Number(total);
    if (!n || n < (st?.next || 1)) return notify(`Say how many chapters the whole book has (at least ${st?.next || 1}).`, 'error');
    if (!by) return notify('Pick who makes the outline.', 'error');
    if (o && o.status === 'draft' && !window.confirm('Make a new outline? The current draft outline is replaced (your chapter cards stay as they are).')) return;
    call('outline.generate', { total: n, note, by }).catch(e => notify(e.message, 'error'));
  };
  const apply = async () => {
    if (st.cards > 0 && !window.confirm(`Use this outline as your chapter plan?\n\nIt replaces your ${st.cards} current chapter card${st.cards === 1 ? '' : 's'}. They are kept, and “Bring back the old cards” restores them.`)) return;
    try { const r = await call('outline.apply'); notify(`Your chapter plan now has ${r.cards} chapter cards from the outline. “Write chapter” follows them one by one.`, 'ok'); load(); } catch (e) { notify(e.message, 'error'); }
  };
  const saveEdit = async () => {
    try {
      const nx = await call('outline.edit', edit.number, { title: edit.title, happens: edit.happens.split('\n'), purpose: edit.purpose });
      setSt(s => ({ ...s, outline: nx })); setEdit(null);
    } catch (e) { notify(e.message, 'error'); }
  };

  return (
    <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-body wide book-outline" role="dialog" aria-label="Outline the whole book" data-tour="book-outline">
        <header><h2>Outline the whole book</h2><button className="icon" title="Close" onClick={onClose}>×</button></header>
        <p className="muted small">Every chapter from chapter {st?.next || 1} to the end, each with the important things that must happen in it. No scenes are written. When it looks right, use it as your chapter plan: “Write chapter” and the local writer then follow it one chapter at a time.</p>
        <div className="row wrap outline-form">
          <label>Chapters in the whole book<input type="number" min={st?.next || 1} max={400} value={total} onChange={e => setTotal(e.target.value)} aria-label="Chapters in the whole book" style={{ width: 90 }} /></label>
          <label>Who makes it
            <select value={by} onChange={e => setBy(e.target.value)} aria-label="Who makes the outline">
              <option value="claude" disabled={!ai?.claude?.loggedIn}>Claude{ai?.claude?.loggedIn ? '' : ' (sign in first)'}</option>
              {models.map(m => <option key={m} value={m}>{m} (on this PC)</option>)}
            </select>
          </label>
          <label className="grow">Your wishes (optional)<input value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. a slow-burn romance, the twist at chapter 40, end on a cliffhanger for book 2" aria-label="Wishes for the outline" /></label>
          <button className="primary" disabled={busy || !st?.hasPlan} onClick={start}>{o ? 'Outline again' : 'Make the outline'}</button>
          {running && <button onClick={() => call('job.cancel')}>Stop</button>}
        </div>
        {!st?.hasPlan && st && <p className="warn small">Plan the novel first (Plan tab), so the outline has something to grow from.</p>}
        {running && <p className="muted small"><span className="spinner" /> {job.stage}</p>}
        {o && <>
          <div className="row small">
            <span className="grow">{o.chapters.length} chapters · made by {o.by === 'claude' ? 'Claude' : o.by} · {o.status === 'used' ? <b>in use as your chapter plan</b> : 'a draft: nothing has changed yet'}</span>
            {o.status !== 'used' && <button className="primary" disabled={busy} onClick={apply}>Use as my chapter plan</button>}
            {o.status === 'used' && o.replaced && <button disabled={busy} onClick={() => call('outline.restore').then(() => { notify('The old chapter cards are back.'); load(); }).catch(e => notify(e.message, 'error'))}>Bring back the old cards</button>}
          </div>
          {o.warnings?.length > 0 && <p className="warn small">{o.warnings.join(' ')}</p>}
          <ol className="outline-list">
            {o.chapters.map(c => (
              <li key={c.number} value={c.number} className={c.number < (st?.next || 1) ? 'written' : ''}>
                {edit?.number === c.number ? <div className="outline-edit">
                  <input value={edit.title} onChange={e => setEdit({ ...edit, title: e.target.value })} aria-label="Chapter title" />
                  <textarea rows={4} value={edit.happens} onChange={e => setEdit({ ...edit, happens: e.target.value })} aria-label="What must happen, one per line" />
                  <input value={edit.purpose} onChange={e => setEdit({ ...edit, purpose: e.target.value })} aria-label="Why the chapter matters" placeholder="Why it matters" />
                  <div className="row"><button className="primary small" onClick={saveEdit}>Save</button><button className="small" onClick={() => setEdit(null)}>Cancel</button></div>
                </div> : <>
                  <div className="row"><b className="grow">{c.title}</b>{c.arc && <span className="tag">{c.arc}</span>}{o.status !== 'used' && <button className="icon small" title="Edit this chapter" aria-label={`Edit chapter ${c.number}`} onClick={() => setEdit({ number: c.number, title: c.title, happens: (c.happens || []).join('\n'), purpose: c.purpose || '' })}>✎</button>}</div>
                  <ul>{(c.happens || []).map((h, i) => <li key={i}>{h}</li>)}</ul>
                  {c.purpose && <p className="muted small">{c.purpose}</p>}
                </>}
              </li>
            ))}
          </ol>
        </>}
      </div>
    </div>
  );
}
