import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import { useJobDone } from '../useJobDone.js';
import { useUndone } from '../undo.js';

/**
 * Rehearse a scene (ADR 161): two to four characters play it turn by turn on this PC, the author steers, and what happened
 * becomes a list of beats for a chapter of the outline. Nothing of it is text for the book.
 * @param {{ ctx: any, chapters: number, open: { number: number, title: string }[], onApplied: () => void, onClose: () => void }} props `open`: chapters of the outline still to be written
 */
export default function Rehearsal({ ctx, chapters, open, onApplied, onClose }) {
  const { job, notify } = ctx;
  const [r, setR] = useState(/** @type {any} */ (undefined));   // undefined: loading, null: none yet
  const [people, setPeople] = useState(/** @type {any[]} */ ([]));
  const [places, setPlaces] = useState(/** @type {string[]} */ ([]));
  const [form, setForm] = useState({ cast: /** @type {string[]} */ ([]), place: '', about: '', chapter: chapters });
  const [text, setText] = useState('');
  const [to1, setTo1] = useState('');   // who alone hears the next direction; '' is everyone
  const [beats, setBeats] = useState(/** @type {string | null} */ (null));   // the list being edited, one per line
  const [title, setTitle] = useState('');
  const [to, setTo] = useState(open[0]?.number || 0);
  const end = useRef(/** @type {HTMLDivElement | null} */ (null));
  const bad = (/** @type {any} */ e) => notify(e.message, 'error');
  const busy = job?.status === 'running', mine = busy && job.kind === 'rehearsal';
  const load = () => call('rehearsal.get').then(setR).catch(bad);
  useEffect(() => { load(); call('cast.list').then(l => setPeople(l.filter((/** @type {any} */ s) => !s.draft))).catch(bad); call('find.names', null).then(l => setPlaces(l.filter((/** @type {any} */ x) => x.kind === 'place').map((/** @type {any} */ x) => x.name))).catch(() => {}); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useUndone(load);
  useJobDone(job, 'rehearsal', done => {
    if (done.status === 'error') notify(done.error, 'error');
    call('rehearsal.get').then(x => { setR(x); if (done.status === 'done' && done.result?.beats) setBeats(x.beats.join('\n')); }).catch(bad);
  });
  const count = r?.lines?.length || 0;
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [count, mine]);

  const pick = (/** @type {string} */ id) => setForm(f => ({ ...f, cast: f.cast.includes(id) ? f.cast.filter(x => x !== id) : [...f.cast, id] }));
  const begin = () => call('rehearsal.start', form).then(x => { setR(x); setBeats(null); }).catch(bad);
  const run = (/** @type {any} */ o) => call('rehearsal.play', o).catch(bad);
  const direct = () => { const m = text.trim(); if (m) call('rehearsal.direct', m, only).then(x => { setR(x); setText(''); setTo1(''); }).catch(bad); };
  const put = () => call('rehearsal.toOutline', { number: to, title, beats: (beats || '').split('\n') }).then(() => { notify(`Added as a scene of chapter ${to}.`); setBeats(null); onApplied(); }).catch(bad);
  const only = r?.cast?.some((/** @type {any} */ c) => c.id === to1) ? to1 : '';
  const nameOf = (/** @type {string} */ id) => r.cast.find((/** @type {any} */ c) => c.id === id)?.name || 'Someone';
  return (
    <section className="outline-chat rehearsal" role="dialog" aria-label="Rehearse a scene">
      <header className="row"><b className="grow">Rehearse a scene{r ? `: ${r.cast.map((/** @type {any} */ c) => c.name).join(', ')}` : ''}</b>
        {r && <button className="small" disabled={busy} onClick={() => call('rehearsal.clear').then(x => { setR(x); setBeats(null); }).catch(bad)}>Start over</button>}
        <button className="icon small" title="Close" aria-label="Close the rehearsal" onClick={onClose}>×</button></header>
      {r === undefined ? <p className="muted small rehearsal-form">Loading…</p> : !r ? <div className="rehearsal-form">
        <p className="muted small">Two to four of your characters play a scene, turn by turn, and you steer. Each knows only their own story. A model on your PC plays them. You get a list of beats for your outline, not text for the book.</p>
        {people.length < 2 ? <p className="small">This needs at least two characters with a sheet. <button className="link" onClick={() => ctx.setView('cast')}>Open the Cast</button></p> : <>
          <fieldset><legend>Who is there ({form.cast.length} of 4)</legend><div className="cast-chips">{people.map(p => { const on = form.cast.includes(p.id); return <button key={p.id} className={`chip${on ? ' on' : ''}`} aria-pressed={on} disabled={!on && form.cast.length >= 4} onClick={() => pick(p.id)}>{p.name}</button>; })}</div></fieldset>
          <label>Where<input list="rehearsal-places" value={form.place} onChange={e => setForm({ ...form, place: e.target.value })} placeholder="A place of your story, or any other" /></label><datalist id="rehearsal-places">{places.map(p => <option key={p} value={p} />)}</datalist>
          <label>What it is about (everyone in the scene knows this)<textarea rows={3} value={form.about} onChange={e => setForm({ ...form, about: e.target.value })} placeholder="The key to the cellar is gone, and the guards come at midnight." /></label>
          <label className="row">As they are at the end of chapter<input type="number" min={0} max={chapters} value={form.chapter} onChange={e => setForm({ ...form, chapter: Math.max(0, Math.min(chapters, Math.round(Number(e.target.value) || 0))) })} style={{ width: 80 }} /></label>
          <button className="primary" disabled={form.cast.length < 2} onClick={begin}>Begin</button></>}
      </div> : <>
        <div className="outline-chat-log" aria-live="polite">
          <p className="muted small">{[r.place, r.about, r.chapter ? `As of chapter ${r.chapter}` : 'Before the book'].filter(Boolean).join(' · ')}. They can be wrong, and nothing they say is in your book.</p>
          {r.lines.map((/** @type {any} */ l) => <div key={l.id} className={`outline-chat-msg ${l.who === 'author' ? 'author' : 'ai'}`}>
            {l.who !== 'author' ? <b className="small">{nameOf(l.who)}</b> : l.to && <b className="small">Only {nameOf(l.to)} hears this</b>}{l.text.split(/\n\s*\n/).map((/** @type {string} */ p, /** @type {number} */ i) => <p key={i}>{p}</p>)}
            <button className="link small" disabled={busy} aria-label={`Take back from here: ${nameOf(l.who === 'author' ? '' : l.who) === 'Someone' ? (l.to ? `your whisper to ${nameOf(l.to)}` : 'your direction') : nameOf(l.who)}`} onClick={() => call('rehearsal.back', l.id).then(setR).catch(bad)}>Take back from here</button></div>)}
          {mine && <p className="muted small"><span className="spinner" /> {job.stage}</p>}
          <div ref={end} />
        </div>
        {beats !== null ? <div className="rehearsal-form">
          <label>What happens, one beat per line<textarea rows={6} value={beats} onChange={e => setBeats(e.target.value)} /></label>
          {open.length ? <><label>Name of the scene<input value={title} onChange={e => setTitle(e.target.value)} placeholder="Optional" /></label>
            <div className="row wrap"><label className="row">Into chapter<select value={to} onChange={e => setTo(Number(e.target.value))}>{open.map(c => <option key={c.number} value={c.number}>{c.number}. {c.title}</option>)}</select></label>
              <button className="primary" disabled={!beats.trim() || busy} onClick={put}>Add to the outline</button><button onClick={() => setBeats(null)}>Back to the scene</button></div></>
            : <><p className="small">There is no planned chapter to put them in. Outline the coming chapters first; the rehearsal waits here.</p><button onClick={() => setBeats(null)}>Back to the scene</button></>}
        </div> : <>
          <div className="rehearsal-form"><div className="row wrap">
            {mine ? <button onClick={() => call('job.cancel')}>Stop</button> : <>
              <button className="primary small" disabled={busy} onClick={() => run({ turns: r.cast.length })}>Everyone once</button>
              {r.cast.map((/** @type {any} */ c) => <button key={c.id} className="small" disabled={busy} title={c.id === r.next ? 'Next in turn' : undefined} onClick={() => run({ who: c.id })}>{c.name}</button>)}
              <button className="small" disabled={busy || !r.lines.some((/** @type {any} */ l) => l.who !== 'author')} onClick={() => run({ beats: true })}>Make beats…</button></>}
          </div></div>
          <div className="outline-chat-input row"><textarea rows={2} className="grow" value={text} onChange={e => setText(e.target.value)} aria-label="Direct the scene" placeholder={only ? `Only ${nameOf(only)} hears this: “You took the key yourself.”` : 'Direct the scene, for everyone to hear: “A bell rings.” “Teo stands up.”'}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); direct(); } }} />
            <div className="rehearsal-to"><select value={only} aria-label="Who hears it" onChange={e => setTo1(e.target.value)}><option value="">Everyone hears it</option>{r.cast.map((/** @type {any} */ c) => <option key={c.id} value={c.id}>Only {c.name}</option>)}</select>
              <button disabled={!text.trim()} onClick={direct}>{only ? 'Whisper' : 'Direct'}</button></div></div></>}
      </>}
    </section>
  );
}
