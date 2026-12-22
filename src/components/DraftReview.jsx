import { useEffect, useState } from 'react';
import { call, fmt } from '../api.js';
import WriterExamples from './WriterExamples.jsx';

// Review of a local-writer draft (M4 step 4, ADR 007): every beat is accepted or rejected before anything lands in a
// chapter. The draft is a new chapter, so the whole text is shown as additions.
export default function DraftReview({ id, ctx, onClose }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  // the tour step "Review a draft" moves on once the review is open
  useEffect(() => { if (d) window.dispatchEvent(new Event('tour:draft-opened')); }, [!!d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { call('draft.get', id).then(setD).catch(e => { ctx.notify(e.message, 'error'); onClose(); }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return null;
  const beats = d.scenes.flatMap(s => s.beats);
  const pending = beats.filter(b => b.decision === 'pending').length;
  const accepted = beats.filter(b => b.decision === 'accepted').length;
  const decide = (beatId, decision) => call('draft.decide', id, beatId, decision).then(setD).catch(e => ctx.notify(e.message, 'error'));
  const all = decision => call('draft.decideAll', id, decision).then(setD).catch(e => ctx.notify(e.message, 'error'));
  const land = async () => {
    setBusy(true);
    try {
      const r = await call('draft.land', id);
      await ctx.refreshNovel();
      ctx.notify(`“${d.title}” is now a chapter (${fmt(r.words)} words). It is in History as an AI step.`, 'ok');
      ctx.setOpenFile(r.file); ctx.setView('write');
      onClose(true);
    } catch (e) { ctx.notify(e.message, 'error'); } finally { setBusy(false); }
  };
  const discard = async () => {
    if (!confirm('Discard this draft? It will not become a chapter. (The draft file is kept, closed.)')) return;
    await call('draft.discard', id).catch(e => ctx.notify(e.message, 'error'));
    onClose(true);
  };

  return (
    <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-body wide draft-review" role="dialog" aria-label={`Review draft ${d.title}`} data-tour="draft-review">
        <header>
          <h2>Review: {d.title}</h2>
          <span className="muted small">{d.model} · {accepted} of {beats.length} parts accepted{pending ? ` · ${pending} to decide` : ''}</span>
          <button className="icon" title="Close (the draft stays open)" onClick={() => onClose()}>×</button>
        </header>
        <p className="muted small">Nothing is in your chapters yet. Accept the parts you want to keep and reject the rest; a rejected part is left out, so the next part may need a bridging sentence after it lands.
          {d.swaps?.length > 0 && ` Model switches during this draft: ${d.swaps.map(s => `${s.role} ${(s.ms / 1000).toFixed(1)} s`).join(', ')}.`}</p>
        {d.canonFixed?.length > 0 && <p className="muted small">The canon check fixed before writing: {d.canonFixed.join('; ')}</p>}
        {d.canonRisks?.length > 0 && <p className="muted small" title="Things the scene plan invented that the Story Bible doesn't cover. Add the ones you keep to the Story Bible, so later chapters remember them.">Invented beyond the Story Bible: {d.canonRisks.join('; ')}</p>}
        <div className="draft-scenes">
          {d.scenes.map((s, i) => (
            <section key={i} className="draft-scene">
              <h3>Scene {i + 1}: {s.summary} {s.mature === 'sexual' && <span className="tag">{s.fade ? 'fades to black' : 'explicit'} · stays on this PC</span>}</h3>
              {s.references?.length > 0 && <WriterExamples refs={s.references} onError={e => ctx.notify(e.message, 'error')} />}
              {s.beats.map(b => (
                <div key={b.id} className={`draft-beat ${b.decision}`}>
                  <div className="row">
                    <span className="muted small grow">{b.goal} · {fmt(b.words)} words</span>
                    <button aria-pressed={b.decision === 'accepted'} className={b.decision === 'accepted' ? 'primary' : ''} onClick={() => decide(b.id, b.decision === 'accepted' ? 'pending' : 'accepted')}>Accept</button>
                    <button aria-pressed={b.decision === 'rejected'} className={b.decision === 'rejected' ? 'danger on' : 'danger'} onClick={() => decide(b.id, b.decision === 'rejected' ? 'pending' : 'rejected')}>Reject</button>
                  </div>
                  <div className="draft-text">{b.text.trim().split(/\n\s*\n/).map((p, k) => <p key={k}>{p}</p>)}</div>
                </div>
              ))}
            </section>
          ))}
        </div>
        <div className="row draft-actions">
          <button onClick={() => all('accepted')}>Accept all</button>
          <button onClick={() => all('rejected')}>Reject all</button>
          <span className="grow" />
          <button className="danger" onClick={discard}>Discard draft</button>
          <button className="primary" disabled={busy || pending > 0 || accepted === 0} title={pending ? 'Decide every part first' : accepted ? '' : 'Accept at least one part'} onClick={land}>Put into a new chapter</button>
        </div>
      </div>
    </div>
  );
}
