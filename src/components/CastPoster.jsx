// The poster of a character (M18 item 28, ADR 120): the author picks the picture, what is on it and up to which chapter; the app sets the words.
import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';

/** @param {{ id: string, name: string, chapters: number, notify: (m: string, k?: string) => void, onClose: () => void }} props */
export default function CastPoster({ id, name, chapters, notify, onClose }) {
  const [info, setInfo] = useState(/** @type {any} */ (null));
  const [o, setO] = useState(/** @type {any} */ (null));
  const [page, setPage] = useState(/** @type {{ url: string, fits: boolean } | null} */ (null));
  const [busy, setBusy] = useState(false);
  const box = useRef(/** @type {HTMLDivElement | null} */ (null)), turn = useRef(0);
  useEffect(() => {
    box.current?.focus();
    call('cast.posterInfo', id).then(i => { setInfo(i); setO({ look: 'night', picture: i.pictures[0]?.file || '', chapter: null, line: '', show: ['role', 'race', 'stats', 'traits', 'skills'] }); }).catch(e => { notify(e.message, 'error'); onClose(); });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!o) return undefined;
    const mine = ++turn.current;
    const t = setTimeout(() => call('cast.poster', id, o).then(p => { if (mine === turn.current) setPage(p); }).catch(e => notify(e.message, 'error')), 350);
    return () => clearTimeout(t);
  }, [o]);   // eslint-disable-line react-hooks/exhaustive-deps
  const set = (/** @type {any} */ p) => setO({ ...o, ...p });
  const tick = (/** @type {string} */ k, /** @type {boolean} */ v) => set({ show: v ? [...o.show, k] : o.show.filter((/** @type {string} */ x) => x !== k) });
  const save = () => { setBusy(true); call('cast.posterSave', id, o).then(f => { notify(`${f} is saved. You find it on the Images page.`); onClose(); }).catch(e => notify(e.message, 'error')).finally(() => setBusy(false)); };
  return (
    <div className="modal" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}>
      <div className="modal-body cast-poster" role="dialog" aria-modal="true" aria-label={`Poster of ${name}`} tabIndex={-1} ref={box}>
        <header><h2>Poster of {name}</h2><button className="icon" aria-label="Close" onClick={onClose}>×</button></header>
        {!o ? <p className="muted">Loading…</p> : <div className="cast-poster-body">
          <div className="cast-form">
            <label>Picture<select value={o.picture} onChange={e => set({ picture: e.target.value })} disabled={!info.pictures.length}>
              {info.pictures.map((/** @type {any} */ p) => <option key={p.file} value={p.file}>{p.label}</option>)}<option value="">No picture</option></select></label>
            {info.minor ? <p className="muted small">Under 18, or without an age: the poster has no picture.</p> : !info.pictures.length && <p className="muted small">Paint a portrait on the Images page, or take a picture in Studio, to have one here.</p>}
            <label>Look<select value={o.look} onChange={e => set({ look: e.target.value })}>{info.looks.map((/** @type {any} */ l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select></label>
            <label>As of chapter<select value={o.chapter ?? ''} onChange={e => set({ chapter: e.target.value === '' ? null : Number(e.target.value) })}><option value="">Now</option>{Array.from({ length: chapters }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label>
            <fieldset><legend className="small">On the poster</legend>
              {Object.entries(info.parts).map(([k, label]) => <label key={k} className="check small"><input type="checkbox" checked={o.show.includes(k)} onChange={e => tick(k, e.target.checked)} /> {String(label)}</label>)}
            </fieldset>
            <label>A line of your own<input value={o.line} maxLength={300} onChange={e => set({ line: e.target.value })} placeholder="She lit the lamp nobody else could see." /></label>
            <p className="muted small">Stats and skills follow the chapter you pick. Role, rank, traits and handicaps are as they stand on the sheet: leave out what would give something away.</p>
            {page && !page.fits && <p className="warn small">Not everything fits. Leave something out.</p>}
            <div className="row"><button className="primary" disabled={busy || !page?.fits} onClick={save}>Save the poster</button><button onClick={onClose}>Cancel</button></div>
          </div>
          {page ? <img src={page.url} alt={`Preview of the poster of ${name}`} /> : <div className="art-placeholder" aria-busy="true" />}
        </div>}
      </div>
    </div>
  );
}
