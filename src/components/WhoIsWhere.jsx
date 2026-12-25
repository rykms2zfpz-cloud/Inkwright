import { useEffect, useState } from 'react';
import { call, fmt } from '../api.js';
import { ChapterDoor, Door } from './Door.jsx';

const SPAN = 25, MOST = 200, KINDS = /** @type {const} */ ([['character', 'People'], ['place', 'Places'], ['faction', 'Groups']]);
/** @typedef {{ count: number, set?: boolean }} Cell */
const there = (/** @type {Cell | undefined} */ c) => !!c && (c.set ?? c.count > 0);

/**
 * Who is where (ADR 156): scenes down, people, places and groups across. The text fills it; a click corrects it.
 * @param {{ ctx: any, tick: any, filter: string }} props
 */
export default function WhoIsWhere({ ctx, tick, filter }) {
  const { notify } = ctx;
  const [t, setT] = useState(/** @type {any} */ (null));
  const [kinds, setKinds] = useState(() => new Set(['character', 'place']));
  const [only, setOnly] = useState('');   // one column: just the scenes it is in
  const [from, setFrom] = useState(/** @type {number | null} */ (null));   // null: the part with the newest chapters
  const [all, setAll] = useState(false);
  const bad = (/** @type {any} */ e) => notify(e.message, 'error');
  useEffect(() => { let on = true; call('whereabouts.get').then(r => { if (on) setT(r); }).catch(bad); return () => { on = false; }; }, [tick, ctx.novel]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return <div className="who-page"><p className="muted" aria-busy="true">Reading your chapters…</p></div>;

  const last = t.scenes.at(-1)?.chapter || 0, starts = Array.from({ length: Math.ceil(last / SPAN) }, (_, i) => i * SPAN + 1), first = from ?? starts.at(-1) ?? 1;
  const picked = t.scenes.filter((/** @type {any} */ s) => (only ? there(s.in[only]) : s.chapter >= first && s.chapter < first + SPAN)), rows = picked.slice(0, MOST);
  const f = filter.trim().toLowerCase(), used = new Set(rows.flatMap((/** @type {any} */ s) => Object.keys(s.in)));
  const fit = t.columns.filter((/** @type {any} */ c) => kinds.has(c.kind) && (!f || c.name.toLowerCase().includes(f))), some = fit.filter((/** @type {any} */ c) => used.has(c.name) || c.name === only);
  const cols = all || f ? fit : some, planned = rows.find((/** @type {any} */ s) => s.planned);
  const set = (/** @type {any} */ s, /** @type {any} */ c) => call('whereabouts.set', s.id, c.name, !there(s.in[c.name])).then(setT).catch(e => { bad(e); if (e.code === 'WHO_GONE') call('whereabouts.get').then(setT).catch(bad); });
  const flip = (/** @type {string} */ k) => setKinds(x => { const y = new Set(x); if (y.has(k)) y.delete(k); else y.add(k); return y; });
  return (
    <div className="who-page">
      <div className="row wrap small">
        <span role="group" aria-label="Columns" className="row">{KINDS.map(([k, label]) => <button key={k} className={`chip${kinds.has(k) ? ' on' : ''}`} aria-pressed={kinds.has(k)} onClick={() => flip(k)}>{label} {t.columns.filter((/** @type {any} */ c) => c.kind === k).length}</button>)}</span>
        {!only && starts.length > 1 && <label className="row">Chapters<select value={first} onChange={e => setFrom(Number(e.target.value))}>{starts.map(n => <option key={n} value={n}>{n} to {Math.min(last, n + SPAN - 1)}</option>)}</select></label>}
        {some.length < fit.length && !f && <label className="check"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Also those who are in none of these scenes</label>}
        {only && <button className="small" onClick={() => setOnly('')}>Show every scene again</button>}
      </div>
      <p className="muted small">{only ? `${fmt(picked.length)} scene${picked.length === 1 ? '' : 's'} with ${only}${picked.length > MOST ? `. The first ${MOST} are shown` : ''}.` : <><i className="who-mark named" /> named in the text <i className="who-mark set" /> set by you <i className="who-mark off" /> only talked about. Click a square to change it. Click a name at the top to see only its scenes.</>}</p>
      {!rows.length ? <p className="muted">{only ? 'No scene.' : 'No scenes yet. Write a chapter, or work out scenes in the Story outline.'}</p> : !cols.length ? <p className="muted">{f ? 'Nobody with that name.' : 'No name from your cast, places or groups stands in these scenes.'}</p> : (
        <div className="who-scroll" tabIndex={0} role="region" aria-label="Who is where, scene by scene">
          <table className="who-table">
            <thead><tr><th scope="col" className="who-scene">Scene</th>{cols.map((/** @type {any} */ c) => <th key={c.name} scope="col" className={`who-col ${c.kind}`}><button aria-pressed={only === c.name} title={`${c.name}: in ${c.scenes} scene${c.scenes === 1 ? '' : 's'}. Click to see only those.`} onClick={() => setOnly(only === c.name ? '' : c.name)}>{c.name}</button></th>)}</tr></thead>
            <tbody>{rows.map((/** @type {any} */ s, /** @type {number} */ i) => (
              <tr key={s.id} className={`${s.planned ? 'planned' : ''}${s.chapter !== rows[i - 1]?.chapter ? ' first' : ''}`}>
                <th scope="row" className="who-scene"><span><b>{s.path ? <ChapterDoor path={s.path}>{s.chapter}.{s.n}</ChapterDoor> : `${s.chapter}.${s.n}`}</b> {s.start}</span></th>
                {cols.map((/** @type {any} */ c) => {
                  const x = s.in[c.name], on = there(x), how = x?.set === undefined ? (on ? 'named' : '') : x.set ? 'set' : 'off', word = { named: `named ${x?.count === 1 ? 'once' : `${x?.count} times`}`, set: s.planned ? 'planned' : 'there, set by you', off: 'only talked about', '': 'not there' }[how];
                  return <td key={c.name}><button className={`who-cell ${how}`} aria-pressed={on} disabled={s.planned && c.kind === 'faction'} title={`${c.name} · ${s.title}, scene ${s.n}: ${word}`} aria-label={`${c.name}, chapter ${s.chapter} scene ${s.n}: ${word}`} onClick={() => set(s, c)} /></td>;
                })}
              </tr>))}</tbody>
          </table>
        </div>)}
      {planned && <p className="muted small">Scenes in italics are planned. A click there changes the scene in your Story outline, so the writer follows it.</p>}
      {only && <p className="small"><Door name={only}>Open {only}</Door></p>}
    </div>
  );
}
