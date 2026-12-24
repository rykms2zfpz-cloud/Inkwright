import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call, fmt } from '../api.js';
import WriterExamples from './WriterExamples.jsx';

// Review of a local-writer draft (M4 step 4, ADR 007): every beat is accepted or rejected before anything lands in a
// chapter. The draft is a new chapter, so the whole text is shown as additions. A part can be written again; every
// version stays, and the one on screen is the one that is decided about (ADR 132).
export default function DraftReview({ id, ctx, onClose }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(0);   // the part the keyboard works on
  const list = useRef(/** @type {HTMLDivElement | null} */ (null));
  const { job } = ctx;
  const running = job?.status === 'running';
  const mine = job?.kind === 'draft-again' && job.result?.again === id ? job : null;
  const seen = useRef(running ? '' : job?.id);   // a rewrite that ended before the review was opened is no news
  useEffect(() => {
    if (!mine || running || seen.current === mine.id) return;
    seen.current = mine.id;
    if (mine.status === 'done') call('draft.get', id).then(setD).catch(e => ctx.notify(e.message, 'error'));
    else if (mine.error) ctx.notify(mine.error, 'error');
  }, [mine?.id, mine?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  // the tour step "Review a draft" moves on once the review is open
  useEffect(() => { if (d) window.dispatchEvent(new Event('tour:draft-opened')); }, [!!d]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { call('draft.get', id).then(setD).catch(e => { ctx.notify(e.message, 'error'); onClose(); }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const beats = d ? d.scenes.flatMap(s => s.beats) : [];
  const pending = beats.filter(b => b.decision === 'pending').length;
  const accepted = beats.filter(b => b.decision === 'accepted').length;
  const decide = (beatId, decision) => call('draft.decide', id, beatId, decision).then(setD).catch(e => ctx.notify(e.message, 'error'));
  const again = b => call('draft.again', id, b.id).catch(e => ctx.notify(e.message, 'error'));
  const pick = (b, i) => { if (b.versions?.[i]) call('draft.pick', id, b.id, i).then(setD).catch(e => ctx.notify(e.message, 'error')); };
  const go = i => {
    const n = Math.max(0, Math.min(beats.length - 1, i));
    setAt(n);
    list.current?.querySelectorAll('.draft-beat')[n]?.scrollIntoView({ block: 'nearest' });
  };
  const here = beats[Math.min(at, beats.length - 1)];
  const decideHere = decision => { decide(here.id, decision); go(at + 1); };
  const full = b => (b.versions?.length || 1) >= 12;
  const onKey = (/** @type {KeyboardEvent} */ e) => {
    if (!here || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || document.querySelector('.palette') || /** @type {HTMLElement} */ (e.target).closest?.('input, textarea, select, [contenteditable="true"]')) return;
    const act = { j: () => go(at + 1), k: () => go(at - 1), a: () => decideHere('accepted'), r: () => decideHere('rejected'), n: () => { if (!running && d.plan && !full(here)) again(here); },
      arrowleft: () => pick(here, here.pick - 1), arrowright: () => pick(here, here.pick + 1) }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); act(); }
  };
  // every render: the keys work on what is shown now, from the moment it shows (an ordinary effect comes a little later, and loses a quick key)
  useLayoutEffect(() => { window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey); });

  if (!d) return null;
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
        <p className="muted small">Nothing is in your chapters yet. Accept the parts you want to keep and reject the rest; a rejected part is left out, so the next part may need a bridging sentence after it lands. <b>Another version</b> writes a part again and keeps the one you have.
          {d.swaps?.length > 0 && ` Model switches during this draft: ${d.swaps.map(s => `${s.role} ${(s.ms / 1000).toFixed(1)} s`).join(', ')}.`}</p>
        {d.canonFixed?.length > 0 && <p className="muted small">The canon check fixed before writing: {d.canonFixed.join('; ')}</p>}
        {d.canonRisks?.length > 0 && <p className="muted small" title="Things the scene plan invented that the Story Bible doesn't cover. Add the ones you keep to the Story Bible, so later chapters remember them.">Invented beyond the Story Bible: {d.canonRisks.join('; ')}</p>}
        <p className="muted small">Keys: <kbd>J</kbd> next part, <kbd>K</kbd> the one before, <kbd>A</kbd> accept, <kbd>R</kbd> reject, <kbd>N</kbd> another version, <kbd>←</kbd> <kbd>→</kbd> switch versions.</p>
        <div className="draft-scenes" ref={list}>
          {d.scenes.map((s, i) => (
            <section key={i} className="draft-scene">
              <h3>Scene {i + 1}: {s.summary} {s.mature === 'sexual' && <span className="tag">{s.fade ? 'fades to black' : 'explicit'} · stays on this PC</span>}</h3>
              {s.references?.length > 0 && <WriterExamples refs={s.references} onError={e => ctx.notify(e.message, 'error')} />}
              {s.beats.map(b => (
                <div key={b.id} className={`draft-beat ${b.decision}${b === here ? ' here' : ''}`} aria-current={b === here || undefined} onMouseDown={() => setAt(beats.indexOf(b))}>
                  <div className="row">
                    <span className="muted small grow">{b.goal} · {fmt(b.words)} words</span>
                    {b.versions && <span className="draft-versions" role="group" aria-label="Versions">
                      <button className="icon" title="The version before (←)" disabled={!b.pick} onClick={() => pick(b, b.pick - 1)}>‹</button>
                      <span className="small">{b.pick + 1} of {b.versions.length}</span>
                      <button className="icon" title="The next version (→)" disabled={b.pick >= b.versions.length - 1} onClick={() => pick(b, b.pick + 1)}>›</button></span>}
                    {running && mine?.result?.beat === b.id ? <><span className="muted small" role="status">Writing another version…</span><button onClick={() => call('job.cancel', job.id)}>Stop</button></>
                      : <button disabled={running || !d.plan || full(b)} title={!d.plan ? 'This draft was made with an older version of Inkwright, without its scene plan' : running ? 'Another task is running' : full(b) ? 'This part has 12 versions; pick one' : 'Write this part again; the version you have stays (N)'} onClick={() => again(b)}>Another version</button>}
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
