import { useEffect, useMemo, useState } from 'react';
import { call } from '../api.js';
import { pageSize, printMap } from '../printMap.js';

const address = (/** @type {string} */ svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
/** The page as a PNG. @param {string} svg @param {[number, number]} size @returns {Promise<string>} */
const png = (svg, [w, h]) => new Promise((resolve, reject) => {
  const i = new Image();
  i.onload = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (!g) return reject(new Error('The picture could not be drawn.')); g.drawImage(i, 0, 0, w, h); resolve(c.toDataURL('image/png')); };
  i.onerror = () => reject(new Error('The picture could not be drawn.'));
  i.src = address(svg);
});

/**
 * A map as a page of the book (ADR 087): pick size and look, save it, or put it in front of chapter 1.
 * @param {{ id: string, name: string, make: () => any, notify: any }} props `make`: the parts of the map, drawn once when this opens
 */
export default function PrintMap({ id, name, make, notify }) {
  const parts = useMemo(() => make(), []);   // eslint-disable-line react-hooks/exhaustive-deps
  const [trims, setTrims] = useState(/** @type {any} */ (null));
  const [o, setO] = useState({ size: '6x9', title: name, turned: parts.tall < 0.8, grey: true, states: false, lines: true });
  const [busy, setBusy] = useState(false);
  useEffect(() => { Promise.all([call('book.trims'), call('book.settings')]).then(([t, b]) => { setTrims(t); setO(x => ({ ...x, size: t[b.trim] ? b.trim : '6x9' })); }).catch(e => notify(e.message, 'error')); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const size = pageSize(o.size, trims || {}), states = o.states && !!parts.pics.states;
  const svg = useMemo(() => (trims ? printMap({ ...parts, title: o.title.trim(), image: states ? parts.pics.states : parts.pics.land, names: parts.names.filter((/** @type {any} */ n) => states || !n.big), states: states ? parts.states : [] }, { size: pageSize(o.size, trims), turned: o.turned, grey: o.grey, lines: o.lines }) : ''), [parts, o, states, trims]);
  if (!trims) return <p className="muted">Loading…</p>;
  const set = (/** @type {any} */ p) => setO({ ...o, ...p }), box = (/** @type {'turned' | 'grey' | 'states' | 'lines'} */ k, /** @type {string} */ label) => <label className="check small"><input type="checkbox" checked={o[k]} onChange={e => set({ [k]: e.target.checked })} /> {label}</label>;
  const run = async (/** @type {() => Promise<any>} */ f) => { setBusy(true); try { const said = await f(); if (said) notify(said); } catch (e) { notify(/** @type {Error} */ (e).message, 'error'); } setBusy(false); };
  const save = (/** @type {'png' | 'svg'} */ kind) => run(async () => { const file = await call('world.printSave', { kind, name: o.title.trim() || name, data: kind === 'svg' ? svg : await png(svg, size) }); return file && `${file} is saved.`; });
  return (
    <div className="print-map">
      <div className="cast-form">
        <label>Page<select value={o.size} onChange={e => set({ size: e.target.value, grey: e.target.value !== 'epub' })}>{Object.entries(trims).map(([k, t]) => <option key={k} value={k}>{k === 'a5' ? 'A5' : `${/** @type {any} */ (t)[0]}″ × ${/** @type {any} */ (t)[1]}″`} book</option>)}<option value="epub">E-book, whole screen</option></select></label>
        <label>Title on the map<input value={o.title} onChange={e => set({ title: e.target.value })} /></label>
        {box('turned', 'Turned on its side (larger)')}{box('grey', 'Black and white')}{parts.pics.states && box('states', 'States')}{parts.lines.length > 0 && box('lines', 'Rivers and roads')}
        <div className="row wrap"><button className="primary" disabled={busy} onClick={() => run(async () => { await call('world.printBook', { place: id, name, title: o.title.trim() || name, data: await png(svg, size) }); return 'The map is in your book, before the first chapter. You can take it out on the Book page.'; })}>Put it in the book</button>
          <button disabled={busy} onClick={() => save('png')}>Save as PNG…</button><button disabled={busy} onClick={() => save('svg')}>Save as SVG…</button></div>
        <p className="muted small">300 dots per inch, inside the margins of the page. Readers see the names on this map: check that it gives nothing away.</p>
      </div>
      <img src={address(svg)} alt={`Preview: ${o.title || name} as a page`} />
    </div>
  );
}
