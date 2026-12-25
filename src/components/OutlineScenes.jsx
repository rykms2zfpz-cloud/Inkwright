// The scenes of a planned chapter (ADR 121): shown and edited in the Story outline, and shown next to the editor. Both use the same list, so there is one place where they live.
import { useCallback, useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { call } from '../api.js';
import { useUndone } from '../undo.js';
import { placeOf } from '../places.js';
import { DoorList, Named } from './Door.jsx';

const LINES = /** @type {[string, string][]} */ ([['pov', 'Point of view'], ['place', 'Where'], ['cast', 'Who'], ['goal', 'Goal'], ['conflict', 'In the way'], ['turn', 'Turn'], ['end', 'Ends']]);
const MOST = 8;
const swap = (/** @type {any[]} */ list, /** @type {number} */ i, /** @type {number} */ to) => { const n = [...list]; [n[i], n[to]] = [n[to], n[i]]; return n; };

/** Who works things out: Claude when signed in, else the local writer. @param {any} ai @param {any} settings */
export const usualAI = (ai, settings) => (ai?.claude?.loggedIn ? 'claude' : (settings.ollamaModel || ''));

/** What a dragged scene is called on its way to another chapter. */
export const SCENE = 'application/x-inkwright-scene';

/**
 * @param {{ number: number, scenes: any[], onSave: (scenes: any[]) => Promise<any>, ticks?: boolean, chapters?: { number: number, title: string }[], onMove?: (index: number, to: number, scene?: any) => Promise<any> }} props
 * `onSave`: answers true when it is saved, else the form stays open; `ticks`: show the boxes for scenes already written; `chapters` and `onMove`: where a scene can go to
 */
export default function OutlineScenes({ number, scenes, onSave, ticks = false, chapters = [], onMove }) {
  const [edit, setEdit] = useState(/** @type {any} */ (null));   // { i, was: the scene as it was, …the scene as text }
  const at = edit ? placeOf(scenes, edit.was, edit.i) : -1;
  const open = (/** @type {number} */ i) => { const s = scenes[i] || {}; setEdit({ ...s, i, was: scenes[i] || null, cast: (s.cast || []).join(', '), steps: (s.steps || []).join('\n') }); };
  const save = () => {
    const { i: _i, was: _w, to, ...s } = edit, one = { ...s, cast: s.cast.split(','), steps: s.steps.split('\n') };
    if (to && onMove && at < scenes.length) return onMove(at, to, one).then(ok => { if (ok) setEdit(null); });
    return onSave(at < scenes.length ? scenes.map((x, k) => (k === at ? one : x)) : [...scenes, one]).then(ok => { if (ok) setEdit(null); });
  };
  const form = () => (
    <div className="outline-edit">
      <input value={edit.title || ''} onChange={e => setEdit({ ...edit, title: e.target.value })} aria-label="Scene title" placeholder="Title" autoFocus />
      <textarea rows={3} value={edit.summary || ''} onChange={e => setEdit({ ...edit, summary: e.target.value })} aria-label="What happens in the scene" placeholder="What happens" />
      {LINES.map(([k, label]) => <label key={k} className="scene-field"><span>{label}</span><input value={edit[k] || ''} onChange={e => setEdit({ ...edit, [k]: e.target.value })} placeholder={k === 'cast' ? 'Names, separated by commas' : ''} /></label>)}
      <textarea rows={5} value={edit.steps} onChange={e => setEdit({ ...edit, steps: e.target.value })} aria-label="Step by step, one per line" placeholder="Step by step, one per line" />
      {onMove && chapters.length > 0 && at < scenes.length && <label className="scene-field"><span>In chapter</span><select value={edit.to || ''} onChange={e => setEdit({ ...edit, to: Number(e.target.value) || 0 })}><option value="">{number}, as now</option>{chapters.map(c => <option key={c.number} value={c.number}>{c.number}. {c.title}</option>)}</select></label>}
      <div className="row"><button className="primary small" onClick={save}>Save</button><button className="small" onClick={() => setEdit(null)}>Cancel</button></div>
    </div>
  );
  return (
    <div className="outline-scenes">
      <ol aria-label={`Scenes of chapter ${number}`}>
        {scenes.map((s, i) => (
          <li key={i} className={ticks && s.done ? 'done' : ''}>
            {at === i ? form() : <>
              <div className="row">
                {onMove && chapters.length > 0 && <span className="scene-grip" draggable title="Drag this scene to another chapter" aria-hidden="true" onDragStart={e => { e.dataTransfer.setData(SCENE, JSON.stringify({ from: number, index: i })); e.dataTransfer.effectAllowed = 'move'; const li = e.currentTarget.closest('li'); if (li) e.dataTransfer.setDragImage(li, 10, 10); }}>⠿</span>}
                {ticks ? <label className="check grow"><input type="checkbox" checked={!!s.done} aria-label={`Scene ${i + 1} is written`} onChange={e => onSave(scenes.map((x, k) => (k === i ? { ...x, done: e.target.checked } : x)))} /> <b>{i + 1}. {s.title || 'Scene'}</b></label>
                  : <b className="grow">{i + 1}. {s.title || 'Scene'}</b>}
                <button className="icon small" disabled={i === 0} aria-label={`Move scene ${i + 1} up`} title="Move up" onClick={() => onSave(swap(scenes, i, i - 1))}>↑</button>
                <button className="icon small" disabled={i === scenes.length - 1} aria-label={`Move scene ${i + 1} down`} title="Move down" onClick={() => onSave(swap(scenes, i, i + 1))}>↓</button>
                <button className="icon small" aria-label={`Edit scene ${i + 1}`} title="Edit" onClick={() => open(i)}><Icon name="edit" /></button>
                <button className="icon small" aria-label={`Remove scene ${i + 1}`} title="Remove" onClick={() => onSave(scenes.filter((_x, k) => k !== i))}>×</button>
              </div>
              {s.summary && <p><Named>{s.summary}</Named></p>}
              <dl>{LINES.filter(([k]) => s[k]?.length).map(([k, label]) => <div key={k}><dt>{label}</dt><dd>{Array.isArray(s[k]) ? <DoorList names={s[k]} /> : <Named>{s[k]}</Named>}</dd></div>)}</dl>
              {s.steps?.length > 0 && <ol className="scene-steps">{s.steps.map((/** @type {string} */ t, /** @type {number} */ k) => <li key={k}><Named>{t}</Named></li>)}</ol>}
            </>}
          </li>
        ))}
        {edit && at >= scenes.length && <li>{form()}</li>}
      </ol>
      {!edit && scenes.length < MOST && <button className="small" onClick={() => open(scenes.length)}>{scenes.length ? 'Add a scene' : 'Write the scenes yourself'}</button>}
    </div>
  );
}

/** The tab next to the editor: the plan of the open chapter, or of any other. @param {{ ctx: any, open: number | null }} props `open`: the number of the chapter in the editor */
export function ScenesPanel({ ctx, open }) {
  const { job, notify, ai, settings, setView } = ctx;
  const [st, setSt] = useState(/** @type {any} */ (null));
  const [n, setN] = useState(/** @type {number | null} */ (null));
  const load = useCallback(() => call('outline.state').then(setSt).catch(() => setSt(null)), []);
  useEffect(() => { load(); }, [job?.status, ctx.novel.chapters.length, load]);
  useUndone(load);
  const [was, setWas] = useState(open);
  if (was !== open) { setWas(open); setN(null); }   // another chapter in the editor: back to its plan
  if (!st) return <div className="panel" data-tour="outline-scenes"><p className="muted">Loading…</p></div>;
  const list = st.outline?.chapters || [], at = n ?? open ?? st.next, i = list.findIndex((/** @type {any} */ c) => c.number === at), c = list[i];
  const busy = job?.status === 'running', by = usualAI(ai, settings);
  const save = (/** @type {any[]} */ scenes) => call('outline.scenes', at, scenes).then(o => { setSt({ ...st, outline: o }); return true; }).catch(e => { notify(e.message, 'error'); return false; });
  const make = () => {
    if (!by) return notify('Set up an AI in Settings first, or write the scenes yourself.', 'error');
    if (c.scenes?.length && !window.confirm(`Work out the scenes of chapter ${at} again? The ones you have are replaced.`)) return undefined;
    return call('outline.generate', { level: 'scenes', numbers: [at], total: st.outline.total, by }).catch(e => notify(e.message, 'error'));
  };
  if (!list.length) return <div className="panel" data-tour="outline-scenes"><h3>Scenes</h3><p className="muted">Here you see the plan of the chapter you write: what must happen in it, and its scenes. It comes from the Story outline.</p><button onClick={() => setView('outline')}>Open the Story outline</button></div>;
  return (
    <div className="panel scenes-panel" data-tour="outline-scenes">
      <div className="row">
        <button className="icon small" disabled={i <= 0} aria-label="Chapter before" onClick={() => setN(list[i - 1].number)}>‹</button>
        <select className="grow" aria-label="Chapter of the outline" value={c ? at : ''} onChange={e => setN(Number(e.target.value))}>
          {!c && <option value="">Chapter {at}: not in the outline</option>}
          {list.map((/** @type {any} */ x) => <option key={x.number} value={x.number}>{x.number}. {x.title}{x.scenes?.length ? ` (${x.scenes.length} scenes)` : ''}</option>)}
        </select>
        <button className="icon small" disabled={i < 0 || i >= list.length - 1} aria-label="Chapter after" onClick={() => setN(list[i + 1].number)}>›</button>
      </div>
      {!c ? <p className="muted">Chapter {at} is not in the Story outline yet.</p> : <>
        {c.summary && <p><Named>{c.summary}</Named></p>}
        {c.happens?.length > 0 && <><h4>Must happen</h4><ul>{c.happens.map((/** @type {string} */ h, /** @type {number} */ k) => <li key={k}><Named>{h}</Named></li>)}</ul></>}
        <h4>Scenes</h4>
        {st.stale?.scenes?.includes(at) && <p className="warn small">The chapter’s plan changed after these scenes were made.</p>}
        {!c.scenes?.length && <p className="muted small">No scenes yet.{c.written ? '' : ' The AI can propose them from the chapter’s plan. They stay in the Story outline, and every writer follows them.'}</p>}
        <OutlineScenes key={at} number={at} scenes={c.scenes || []} onSave={save} ticks />
        {!c.written && <p><button className={c.scenes?.length ? 'small' : 'primary small'} disabled={busy} title={by === 'claude' ? 'By Claude' : `By ${by || 'your AI'}, on this PC`} onClick={make}>{c.scenes?.length ? 'Work them out again' : 'Work out the scenes'}</button></p>}
        {job?.kind === 'outline' && busy && <p className="muted small"><span className="spinner" /> {job.stage}</p>}
      </>}
      <button className="link small" onClick={() => setView('outline')}>Open the Story outline</button>
    </div>
  );
}
