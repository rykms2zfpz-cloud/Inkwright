import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../api.js';
import { onFlush } from '../flush.js';
import { rows } from '../world.js';
import { useUndone } from '../undo.js';

const NONE = new Set();
/** An empty stop that goes on after the last one. @param {any} last */
const nextStop = last => ({ id: `stop-${Date.now().toString(36)}`, place: '', goal: '', method: last?.method || 'foot', events: [], from: last ? Math.max(last.from || 0, last.to || 0) + 1 : 1 });

/**
 * The main character's path through the universe (ADR 084): where they are in which chapters and what for, how far it is
 * from stop to stop, and what can't be. Saved while the author types.
 * @param {{ nodes: any[], notify: any, onOpen: (id: string) => void }} props
 */
export default function StoryPath({ nodes, notify, onOpen }) {
  const [r, setR] = useState(/** @type {any} */ (null));
  const [cast, setCast] = useState(/** @type {any[]} */ ([]));
  const pending = useRef(/** @type {any} */ (null)), timer = useRef(/** @type {any} */ (null));
  useEffect(() => { let here = true; call('path.view').then(x => { if (here) { setR(x); setCast(x.cast); } }).catch(e => notify(e.message, 'error')); return () => { here = false; }; }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    try { const x = await call('path.save', p); if (!pending.current) setR(x); } catch (e) { pending.current ||= p; notify(/** @type {Error} */ (e).message, 'error'); }
  }, [notify]);
  useUndone(() => { if (!pending.current) call('path.view').then(x => { if (!pending.current) setR(x); }).catch(e => notify(e.message, 'error')); });
  useEffect(() => { const off = onFlush(flush); return () => { off(); flush(); }; }, [flush]);
  if (!r) return <p className="muted">Working out the way…</p>;
  if (r.problem) return <p className="warn">The path can’t be read and was left alone. Is the file from a newer version of Inkwright?</p>;
  const edit = (/** @type {any} */ patch) => { const n = { ...r, ...patch }; setR(n); pending.current = { who: n.who, stops: n.stops }; clearTimeout(timer.current); timer.current = setTimeout(flush, 500); };
  const stops = /** @type {any[]} */ (r.stops), set = (/** @type {number} */ i, /** @type {any} */ p) => edit({ stops: stops.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  const again = (/** @type {any[]} */ next) => edit({ stops: next, legs: [], notes: [] });   // other neighbours: the ways are worked out anew
  const add = () => again([...stops, nextStop(stops.at(-1))]);
  const number = (/** @type {number} */ i, /** @type {string} */ k, /** @type {string} */ label) => <label>{label}<input type="number" min={k === 'days' ? 0 : 1} value={stops[i][k] ?? ''} onChange={e => set(i, { [k]: e.target.value === '' ? undefined : Math.max(k === 'days' ? 0 : 1, Number(e.target.value) || 0) })} /></label>;
  const places = rows(nodes, NONE), wrong = [...(r.legs || []).filter((/** @type {any} */ l) => l?.warn), ...(r.notes || []).flat()].length;
  return (
    <section className="story-path" aria-label="Path of the main character">
      <div className="row wrap"><label className="row small">Whose path<select value={r.who} onChange={e => edit({ who: e.target.value })}><option value="">The main character</option>{cast.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <span className="muted small" role="status">{stops.length ? `${stops.length} ${stops.length === 1 ? 'stop' : 'stops'}${wrong ? `, ${wrong} ${wrong === 1 ? 'thing' : 'things'} to look at` : ''}` : ''}</span></div>
      {!stops.length && <p className="muted">Where does the story go? Add the first stop: a place, the chapters it takes, and what your character wants there. Inkwright works out how far it is to the next one and warns when a trip can’t be that quick.</p>}
      <ol className="path-stops">{stops.map((s, i) => { const leg = r.legs?.[i], place = nodes.find(n => n.id === s.place); return (
        <li key={s.id} aria-label={`Stop ${i + 1}`}>
          {i > 0 && <div className="path-leg">
            <label>The way there<select value={s.method} onChange={e => set(i, { method: e.target.value })}>{r.methods.map((/** @type {any} */ m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            {number(i, 'days', 'Days it takes in the story')}
            <p className="small">{leg?.text || ''}{leg?.warn && <span className="warn"> {leg.warn}</span>}</p>
          </div>}
          <div className="card inset path-stop">
            <div className="row wrap"><b>{i + 1}</b>
              <label className="grow">Place<select value={s.place} onChange={e => set(i, { place: e.target.value })}><option value="">Pick a place…</option>{s.place && !place && <option value={s.place}>{s.place} (gone)</option>}{places.map(({ node, depth }) => <option key={node.id} value={node.id}>{'\u2003'.repeat(depth)}{node.name}</option>)}</select></label>
              {number(i, 'from', 'From chapter')}{number(i, 'to', 'To chapter')}</div>
            <label>What for<input value={s.goal} placeholder="What does your character want here?" onChange={e => set(i, { goal: e.target.value })} /></label>
            {r.events.length > 0 && <div className="row wrap small"><span className="muted">What happens here</span>{s.events.map((/** @type {string} */ id) => <button key={id} className="chip" aria-label={`Take out ${r.events.find((/** @type {any} */ e) => e.id === id)?.title || id}`} onClick={() => set(i, { events: s.events.filter((/** @type {string} */ x) => x !== id) })}>{r.events.find((/** @type {any} */ e) => e.id === id)?.title || id} ×</button>)}
              <select aria-label={`Add an event to stop ${i + 1}`} value="" onChange={e => { if (e.target.value) set(i, { events: [...s.events, e.target.value] }); }}><option value="">Add an event of the roadmap…</option>{r.events.filter((/** @type {any} */ e) => !s.events.includes(e.id)).map((/** @type {any} */ e) => <option key={e.id} value={e.id}>{e.title}{e.chapter ? ` (chapter ${e.chapter})` : ''}</option>)}</select></div>}
            {(r.notes?.[i] || []).map((/** @type {string} */ n) => <p key={n} className="warn small">{n}</p>)}
            <div className="row small">{place && <button className="link small" onClick={() => onOpen(place.id)}>Open {place.name}</button>}<span className="grow" />
              {i > 0 && <button className="link small" aria-label={`Move stop ${i + 1} up`} onClick={() => again(stops.flatMap((x, j) => (j === i - 1 ? [s, x] : j === i ? [] : [x])))}>Move up</button>}
              <button className="link small" aria-label={`Remove stop ${i + 1}`} onClick={() => again(stops.filter((_, j) => j !== i))}>Remove</button></div>
          </div>
        </li>); })}</ol>
      <button className={stops.length ? '' : 'primary'} onClick={add}>Add a stop</button>
    </section>
  );
}
