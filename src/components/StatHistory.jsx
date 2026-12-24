// Stat history: a character's numbers chapter by chapter, from the progression ledger, with a small line per number.
import { useEffect, useState } from 'react';
import { call } from '../api.js';
import ChapterNumbers from './ChapterNumbers.jsx';

/** A line through the numbers of one stat; nothing for words such as "Iron rank". @param {{ values: (string | number | undefined)[] }} props */
function Line({ values }) {
  const pts = /** @type {{ i: number, v: number }[]} */ (values.map((v, i) => ({ i, v })).filter(p => typeof p.v === 'number'));
  if (pts.length < 2) return null;
  const lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v)), n = Math.max(1, values.length - 1);
  return <svg className="stat-line" viewBox="0 0 80 20" width="80" height="20" aria-hidden="true"><polyline points={pts.map(p => `${2 + p.i / n * 76},${hi === lo ? 10 : 18 - (p.v - lo) / (hi - lo) * 16}`).join(' ')} /></svg>;
}

/** @param {{ ctx: any, who?: string, onClose: () => void }} props */
export default function StatHistory({ ctx, who = '', onClose }) {
  const { notify } = ctx;
  const [people, setPeople] = useState(/** @type {any[] | null} */ (null));
  const [name, setName] = useState(who);
  const [every, setEvery] = useState(false);
  const [steps, setSteps] = useState(false);   // one chapter at a time, for everyone
  useEffect(() => { call('stats.history').then(setPeople).catch(e => { notify(e.message, 'error'); onClose(); }); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const p = people?.find(x => x.name.toLowerCase() === name.toLowerCase()) || people?.[0];
  const rows = p ? p.rows.filter((/** @type {any} */ r) => every || r.changed.length || r === p.rows.at(-1) || (r.chapter === 0 && Object.keys(r.values).length)) : [];
  const copy = (/** @type {number} */ chapter) => call('stats.window', p.name, chapter).then(t => call('clipboard.write', t)).then(() => notify(chapter ? `Status window of chapter ${chapter} copied. Paste it into a chapter.` : 'Status window of the start copied. Paste it into a chapter.')).catch(e => notify(e.message, 'error'));
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body stat-history" role="dialog" aria-label="Stat history" onClick={e => e.stopPropagation()}>
        <header><h2>Stat history</h2><button className="icon" aria-label="Close" onClick={onClose}>×</button></header>
        {!people ? <p className="muted">Loading…</p> : !p ? <p className="muted">No numbers yet. They come from finished chapters (levels, gold, stats), or from <b>Fix a number</b> in the progression ledger.</p> : <>
          <div className="seg" role="group" aria-label="Show the numbers as">{[[false, 'Table'], [true, 'Chapter by chapter']].map(([on, label]) => <button key={String(label)} className={steps === on ? 'on' : ''} aria-pressed={steps === on} onClick={() => setSteps(!!on)}>{label}</button>)}</div>
          {steps ? <ChapterNumbers people={people} ctx={ctx} /> : <>
          <div className="row wrap">
            <label>Character<select value={p.name} onChange={e => setName(e.target.value)}>{people.map(x => <option key={x.name}>{x.name}</option>)}</select></label>
            <label className="check"><input type="checkbox" checked={every} onChange={e => setEvery(e.target.checked)} /> Also chapters without a change</label>
            <span className="grow" />
            <button onClick={() => call('stats.csv', p.name).then(f => notify(`Saved ${f}.`)).catch(e => notify(e.message, 'error'))}>Save as a table (CSV)</button>
          </div>
          <div className="stat-scroll" tabIndex={0} role="region" aria-label="Numbers by chapter"><table className="chapters-table">
            <thead><tr><th>Chapter</th>{p.stats.map((/** @type {string} */ s) => <th key={s}>{s}<br /><Line values={p.rows.map((/** @type {any} */ r) => r.values[s])} /></th>)}<th /></tr></thead>
            <tbody>{rows.map((/** @type {any} */ r) => <tr key={r.chapter}>
              <th>{r.chapter || 'Start'}</th>
              {p.stats.map((/** @type {string} */ s) => <td key={s} className={r.changed.includes(s) ? 'stat-new' : 'muted'}>{r.values[s] ?? '–'}</td>)}
              <td><button className="link" onClick={() => copy(r.chapter)} title="Copies these numbers as a status window for the text">Copy window</button></td>
            </tr>)}</tbody>
          </table></div>
          <p className="muted small">Bold numbers changed in that chapter. A dash means the story had not said the number yet.</p>
          </>}
        </>}
      </div>
    </div>
  );
}
