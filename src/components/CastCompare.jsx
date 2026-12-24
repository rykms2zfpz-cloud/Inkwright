import { useEffect, useMemo, useState } from 'react';
import { call } from '../api.js';
import { sideBySide, skillsAt } from '../castCompare.js';

/**
 * Two characters, or one at two chapters, next to each other (ADR 135). Nothing is written.
 * @param {{ sheet: any, list: any[], chapters: number, names: Record<string, string>, onClose: () => void, notify: (m: string, k?: string) => void }} props
 */
export default function CastCompare({ sheet, list, chapters, names, onClose, notify }) {
  const others = list.filter(x => x.id !== sheet.id);
  const [a, setA] = useState({ id: sheet.id, chapter: chapters > 1 ? '1' : '' });
  const [b, setB] = useState({ id: chapters > 1 ? sheet.id : others[0]?.id || sheet.id, chapter: '' });   // '' = now
  const [lib, setLib] = useState(/** @type {any} */ (null));
  const [got, setGot] = useState(/** @type {any} */ (null));
  const of = (/** @type {string} */ id) => (id === sheet.id ? sheet : list.find(x => x.id === id));
  useEffect(() => { call('skills.library').then(setLib).catch(e => notify(e.message, 'error')); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let on = true;
    const t = setTimeout(() => Promise.all([a, b].map(s => call('cast.preview', of(s.id), s.chapter === '' ? null : Number(s.chapter))))
      .then(r => { if (on) setGot({ stats: r.map(x => x.stats) }); }).catch(e => { if (on) setGot({ problem: e.message }); }), 120);
    return () => { on = false; clearTimeout(t); };
  }, [a, b, sheet, list]);   // eslint-disable-line react-hooks/exhaustive-deps
  const at = (/** @type {any} */ s) => skillsAt(of(s.id), s.chapter === '' ? chapters : Number(s.chapter));
  const r = useMemo(() => (got?.stats ? sideBySide({ stats: got.stats[0], skills: at(a) }, { stats: got.stats[1], skills: at(b) }) : null), [got]);   // eslint-disable-line react-hooks/exhaustive-deps
  const skillName = (/** @type {string} */ id) => lib?.skills.find((/** @type {any} */ k) => k.id === id)?.name || id;
  const rank = (/** @type {any} */ s) => { const x = of(s.id); return x?.rank ? lib?.ranks.find((/** @type {any} */ k) => k.id === x.rank)?.name || x.rank : 'not set'; };
  const title = (/** @type {any} */ s) => `${of(s.id)?.name}, ${s.chapter === '' ? 'now' : `chapter ${s.chapter}`}`;
  const say = (/** @type {string[]} */ ids) => ids.map(skillName).join(', ') || 'none';
  const side = (/** @type {any} */ s, /** @type {(x: any) => void} */ set, /** @type {string} */ which) => (
    <div className="row" role="group" aria-label={`${which} side`}>
      <select value={s.id} aria-label={`${which} side: who`} onChange={e => set({ ...s, id: e.target.value })}><option value={sheet.id}>{sheet.name}</option>{others.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <label>at chapter <input type="number" min={1} max={Math.max(1, chapters)} value={s.chapter} placeholder="now" onChange={e => set({ ...s, chapter: e.target.value })} aria-label={`${which} side: chapter`} style={{ width: 80 }} /></label>
    </div>);
  return (
    <section className="cast-compare" aria-label="Compare">
      <div className="row"><h4 className="grow">Compare</h4><button className="icon small" aria-label="Close the comparison" onClick={onClose}>×</button></div>
      <div className="row wrap">{side(a, setA, 'Left')}<span className="muted">with</span>{side(b, setB, 'Right')}</div>
      {got?.problem && <p className="warn small">{got.problem}</p>}
      {r && <table className="cast-stats">
        <thead><tr><th>Stat</th><th>{title(a)}</th><th>{title(b)}</th><th>Difference</th></tr></thead>
        <tbody>{r.stats.map(x => <tr key={x.id} data-stat={x.id}><th>{names[x.id] || x.id}</th><td>{x.a}</td><td>{x.b}</td><td>{x.diff ? <b>{x.diff > 0 ? `+${x.diff}` : `−${Math.abs(x.diff)}`}</b> : <span className="muted">same</span>}</td></tr>)}</tbody>
      </table>}
      {r && <dl>
        {a.id !== b.id && <><dt>Rank now</dt><dd>{rank(a)} · {rank(b)}</dd></>}
        <dt>Skills only {title(a)}</dt><dd>{say(r.onlyA)}</dd>
        <dt>Skills only {title(b)}</dt><dd>{say(r.onlyB)}</dd>
        <dt>Skills in both</dt><dd>{say(r.both)}</dd>
      </dl>}
      <p className="muted small">The stats use the numbers your story set by that chapter; the skills use the chapters on the sheet. Race, traits and rank have no chapters, so they count as they are now.</p>
    </section>
  );
}
