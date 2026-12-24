import { useEffect, useState } from 'react';
import { call } from '../api.js';

/**
 * A map for readers, up to a chapter (ADR 138): the author sees every place that goes in before the file is made.
 * @param {{ st: any, title: string, notify: (m: string, k?: string) => void, onClose: () => void }} props
 */
export default function ReaderMap({ st, title, notify, onClose }) {
  const [upTo, setUpTo] = useState('');
  const [got, setGot] = useState(/** @type {any} */ (null));
  const [out, setOut] = useState(/** @type {Set<string>} */ (new Set()));   // places the author takes out
  const [making, setMaking] = useState('');
  useEffect(() => {
    let here = true;
    const t = setTimeout(() => call('world.known', upTo === '' ? 1e6 : Number(upTo)).then(r => { if (here) setGot(r); }).catch(e => { if (here) notify(e.message, 'error'); }), upTo === '' ? 0 : 200);
    return () => { here = false; clearTimeout(t); };
  }, [upTo]);   // eslint-disable-line react-hooks/exhaustive-deps
  const asked = got && (upTo === '' || Math.max(1, Math.min(got.chapters || 1, Math.floor(Number(upTo)) || 1)) === got.upTo);   // the list belongs to this chapter
  const keep = (got?.places || []).filter((/** @type {any} */ p) => !out.has(p.id));
  const make = async () => {
    setMaking('Making the map…');
    try {
      const { buildReaderMap } = await import('../worldMapFile.js'), r = await buildReaderMap(st, title, got, new Set(keep.map((/** @type {any} */ p) => p.id)), (i, of) => setMaking(`Place ${i} of ${of}`)), saved = await call('world.saveMap', r.html, got.upTo);
      if (saved) { notify(`${saved.file} is saved. Look through it once before you share it.`); onClose(); }
    } catch (e) { notify(/** @type {Error} */ (e).message, 'error'); }
    setMaking('');
  };
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body reader-map" role="dialog" aria-label="Map for readers" onClick={e => e.stopPropagation()}>
        <header><h2>Map for readers</h2><button className="icon" aria-label="Close" onClick={onClose}>×</button></header>
        <p>One web page to share, with only the places your readers know by a chapter: those your path has reached and those the text has named.</p>
        {!got ? <p className="muted">Reading your chapters…</p> : <>
          <label className="row">Up to chapter<input type="number" min={1} max={Math.max(1, got.chapters)} value={upTo === '' ? got.upTo : upTo} onChange={e => setUpTo(e.target.value)} style={{ width: 90 }} /> <span className="muted small">of {got.chapters}</span></label>
          <h3>These places go in ({keep.length} of {st.nodes.length})</h3>
          {!got.places.length && <p className="muted">Readers know none of your places by then. A place counts once a chapter names it, or the path on this page reaches it.</p>}
          <ul className="reader-places">{got.places.map((/** @type {any} */ p) => <li key={p.id}><label className="check"><input type="checkbox" checked={!out.has(p.id)} onChange={e => setOut(o => { const s = new Set(o); if (e.target.checked) s.delete(p.id); else s.add(p.id); return s; })} /> {p.name} <span className="muted small">{p.how} in chapter {p.chapter}</span></label></li>)}</ul>
          <p className="muted small">Left out: your notes, ideas, laws, states, generated towns, roads and links between places. A place around these is drawn too, but only as “Planet or moon” or “Region”, without its name.</p>
          <div className="row"><button className="primary" disabled={!asked || !keep.length || !!making} onClick={make}>{making || 'Make the map…'}</button></div>
        </>}
      </div>
    </div>
  );
}
