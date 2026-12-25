import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { stepOf } from '../chapterNumbers.js';
import { Door } from './Door.jsx';

const show = (/** @type {any} */ v) => v ?? '–';
const signed = (/** @type {number} */ n) => (n > 0 ? `+${n}` : `−${Math.abs(n)}`);

/**
 * The stat history one chapter at a time: before, after, and beside it a "what if" that is never saved (ADR 136).
 * @param {{ people: any[], ctx: any }} props
 */
export default function ChapterNumbers({ people, ctx }) {
  const { notify } = ctx;
  const chapters = people[0].rows.map((/** @type {any} */ r) => r.chapter);
  const [i, setI] = useState(chapters.length - 1);
  const [every, setEvery] = useState(false);
  const [ifs, setIfs] = useState(/** @type {any[]} */ ([]));
  const [alt, setAlt] = useState(/** @type {any[] | null} */ (null));
  const [form, setForm] = useState({ who: people[0].name, stat: people[0].stats[0] || '', how: 'add', value: '' });
  const [cast, setCast] = useState(/** @type {{ list: any[], skills: any[] }} */ ({ list: [], skills: [] }));
  useEffect(() => { Promise.all([call('cast.list'), call('skills.library')]).then(([list, lib]) => setCast({ list, skills: lib.skills })).catch(() => {}); }, []);   // the skills are an extra: without them the numbers still show
  const chapter = chapters[i], name = (/** @type {number} */ c) => (c ? `Chapter ${c}` : 'Start');
  const put = (/** @type {any[]} */ next) => (next.length ? call('stats.whatIf', next) : Promise.resolve(null)).then(r => { setAlt(r); setIfs(next); return true; }).catch(e => { notify(e.message, 'error'); return false; });
  const add = () => put([...ifs, { ...form, chapter }]).then(ok => { if (ok) setForm({ ...form, value: '' }); });
  const found = stepOf(people, alt, chapter, every);
  const notes = [...new Set((alt || []).map(p => p.rows.find((/** @type {any} */ r) => r.chapter === chapter)?.note).filter(Boolean))];
  const skillName = (/** @type {string} */ id) => cast.skills.find(k => k.id === id)?.name || id;
  const moves = chapter ? cast.list.flatMap(s => (s.skills || []).flatMap((/** @type {any} */ k) => [
    ...(k.fromChapter === chapter ? [`${s.name}: ${skillName(k.skill)} ${k.status === 'known' ? 'starts' : `(${k.status}) from here`}`] : []), ...(k.untilChapter === chapter ? [`${s.name}: ${skillName(k.skill)} for the last time`] : [])])) : [];
  const who = people.find(p => p.name === form.who) || people[0];
  return (
    <div className="chapter-numbers">
      <div className="row">
        <button className="small" aria-label="The chapter before" disabled={i === 0} onClick={() => setI(i - 1)}>‹</button>
        <input type="range" className="grow" min={0} max={chapters.length - 1} value={i} onChange={e => setI(Number(e.target.value))} aria-label="Chapter" aria-valuetext={name(chapter)} />
        <button className="small" aria-label="The next chapter" disabled={i >= chapters.length - 1} onClick={() => setI(i + 1)}>›</button>
        <b className="chapter-now" role="status">{name(chapter)}</b>
        <label className="check"><input type="checkbox" checked={every} onChange={e => setEvery(e.target.checked)} /> Every number</label>
      </div>
      <div className="stat-scroll" tabIndex={0} role="region" aria-label={`Numbers of ${name(chapter)}`}>
        {!found.length ? <p className="muted">No number changes in this chapter.</p> : <table className="chapters-table">
          <thead><tr><th>Who</th><th>Number</th>{chapter > 0 && <th>Before</th>}<th>{chapter ? 'After' : 'Value'}</th>{chapter > 0 && <th>Change</th>}{alt && <th>What if</th>}</tr></thead>
          <tbody>{found.flatMap(p => p.rows.map((r, k) => <tr key={`${p.name} ${r.stat}`}>
            <th>{k ? <span className="sr-only">{p.name}</span> : <Door name={p.name} />}</th><td>{r.stat}</td>{chapter > 0 && <td className="muted">{show(r.before)}</td>}<td className={r.changed ? 'stat-new' : ''}>{show(r.after)}</td>
            {chapter > 0 && <td>{r.diff ? signed(r.diff) : ''}</td>}{alt && <td className={'what' in r ? 'stat-what' : 'muted'}>{'what' in r ? show(r.what) : 'same'}</td>}
          </tr>))}</tbody>
        </table>}
        {moves.length > 0 && <p className="small">Skills: {moves.join('; ')}.</p>}
        {notes.map(t => <p key={t} className="warn small">What if: {t}</p>)}
      </div>
      <fieldset className="what-if"><legend>What if… <span className="muted">(only here, never saved)</span></legend>
        <div className="row wrap">
          <span>In {chapter ? `chapter ${chapter}` : 'the start'},</span>
          <select value={who.name} aria-label="What if: who" onChange={e => setForm({ ...form, who: e.target.value, stat: people.find(p => p.name === e.target.value)?.stats[0] || '' })}>{people.map(p => <option key={p.name}>{p.name}</option>)}</select>
          <input value={form.stat} aria-label="What if: which number" list="what-if-stats" onChange={e => setForm({ ...form, stat: e.target.value })} style={{ width: 130 }} /><datalist id="what-if-stats">{who.stats.map((/** @type {string} */ s) => <option key={s} value={s} />)}</datalist>
          <select value={form.how} aria-label="What if: how" onChange={e => setForm({ ...form, how: e.target.value })}><option value="add">changes by</option><option value="set">becomes</option></select>
          <input value={form.value} aria-label="What if: value" placeholder={form.how === 'add' ? '5 or -5' : 'a value'} onChange={e => setForm({ ...form, value: e.target.value })} onKeyDown={e => { if (e.key === 'Enter' && form.value.trim()) add(); }} style={{ width: 90 }} />
          <button className="small" disabled={!form.value.trim() || !form.stat.trim()} onClick={add}>Try it</button>
        </div>
        {ifs.length > 0 && <div className="row wrap">{ifs.map((x, k) => <button key={k} className="chip on" onClick={() => put(ifs.filter((_, j) => j !== k))} aria-label={`Take back: ${x.who} ${x.stat}, ${name(x.chapter)}`}>{name(x.chapter)}: {x.who} {x.stat} {x.how === 'add' ? (Number(x.value) > 0 ? `+${Number(x.value)}` : x.value) : `→ ${x.value}`} ×</button>)}
          <button className="link" onClick={() => put([])}>Forget all</button></div>}
      </fieldset>
    </div>
  );
}
