import { useMemo, useRef, useState } from 'react';
import { DragDropProvider } from '@dnd-kit/react';
import { useSortable, isSortable } from '@dnd-kit/react/sortable';
import { editArc, lengthBar, pick, removeArc, reorder } from '../storySetup.js';
import { ARC_PARTS, arcPool, arcTitles, beatsFor, detailArc, fitWords } from '../suggest.js';
import { reason } from '../storySoFar.js';
import { nameOf } from '../change.js';
import Icon from './Icon.jsx';
import IdeaSlot from './IdeaSlot.jsx';

const pct = (/** @type {number} */ x) => `${Math.round(x * 100)}%`;
const words = (/** @type {number} */ n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('en', { maximumFractionDigits: 2 })}M` : `${Math.round(n / 1000)}k`);

/**
 * The ordered arc list (ADR 057, PR A9; the details inside an arc are ADR 122): add arcs from the library, open one to say
 * where it happens, what happens and how it ends; rename them, set words; reorder by dragging the
 * handle, with Move up / Move down / Move to…, or Alt+↑/↓ on a row. A polite live region says where an arc went.
 * The length bar shows the arcs against the target, with the 25/50/75% marks. Rows are keyed by name and words too,
 * so an undo shows the restored values.
 * @param {{ ctx: any, bp: any, byId: Map<string, any>, arcs: any[], scores: any[], families: any[], beats: any[], tags: string[], onChange: (bp: any) => void }} props
 */
export default function SetupArcs({ ctx, bp, byId, arcs, scores, families, beats, tags, onChange }) {
  const [said, setSaid] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState('');
  const list = useRef(/** @type {HTMLOListElement | null} */ (null));
  const bar = lengthBar(bp, byId);

  const moveTo = (/** @type {number} */ from, /** @type {number} */ to, /** @type {string} */ focus = '') => {
    const r = reorder(bp, from, to);
    if (!r.said) return;
    onChange(r.bp); setSaid(r.said);
    // keep the focus on the moved arc
    if (focus) requestAnimationFrame(() => /** @type {HTMLElement | null} */ (list.current?.querySelector(`[data-uid="${CSS.escape(r.bp.arcs[Math.max(0, Math.min(r.bp.arcs.length - 1, to))].uid)}"] ${focus}`))?.focus());
  };

  return (
    <div className="setup-arcs">
      <div className="length-bar" role="img" aria-label={`Arcs add up to ${words(bar.total)} of ${words(bar.target)} words (${pct(bar.ratio)})`}>
        {bar.segments.map((s, i) => <i key={s.uid} className={`seg s${i % 4}`} style={{ left: pct(s.from), width: pct(s.to - s.from) }} title={`${s.name}: ${words(bp.arcs[i].words)}`} />)}
        {bar.marks.map(m => <b key={m} className="mark" style={{ left: pct(m) }} />)}
      </div>
      <p className="small">Arcs add up to <b>{words(bar.total)}</b> of {words(bar.target)} words ({pct(bar.ratio)}).{bar.ratio > 1.15 ? ' That is more than the target: shorten arcs or raise the length.' : bar.ratio && bar.ratio < 0.85 ? ' Room for more arcs, or longer ones.' : ''}</p>

      <DragDropProvider onDragEnd={e => {
        const s = e.operation.source;
        if (e.canceled || !isSortable(s)) return;
        moveTo(s.initialIndex, s.index);
      }}>
        <ol ref={list} className="arc-list">
          {bp.arcs.map((/** @type {any} */ a, /** @type {number} */ i) => (
            <ArcRow key={`${a.uid}:${a.name}:${a.words}`} arc={a} index={i} count={bp.arcs.length} seg={bar.segments[i]} open={open === a.uid} onOpen={() => setOpen(open === a.uid ? '' : a.uid)}
              details={open === a.uid ? <ArcDetails ctx={ctx} bp={bp} arc={a} item={byId.get(a.fromTemplate?.id)} families={families} beats={beatsFor(bp, a, beats, tags)} tags={tags} onChange={onChange} /> : null} why={a.why || arcWhy(a, byId, ctx.because)}
              onMove={(to, focus) => moveTo(i, to, focus)}
              onEdit={patch => onChange(editArc(bp, a.uid, patch))}
              onRemove={() => { onChange(removeArc(bp, a.uid)); setSaid(`${a.name} removed`); }} />
          ))}
        </ol>
      </DragDropProvider>
      <p className="sr-only" aria-live="polite">{said}</p>

      <div className="row wrap">
        <button aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Done' : '+ Add an arc'}</button>
        {bp.arcs.length > 0 && Math.abs(bar.ratio - 1) > 0.05 && <button className="small" title="Makes every arc longer or shorter by the same share" onClick={() => onChange(fitWords(bp))}>Fit the arcs to {words(bar.target)} words</button>}
      </div>
      {adding && <ArcPicker arcs={arcs} scores={scores} families={families} onAdd={it => {
        const next = pick(bp, 'step.arcs', it), at = next.arcs.length - 1;
        onChange({ ...next, arcs: next.arcs.map((/** @type {any} */ a, /** @type {number} */ i) => (i === at ? detailArc(a, families, tags, Math.random, false, arcTitles(bp)) : a)) });
        setSaid(`${it.name} added at position ${bp.arcs.length + 1}`);
      }} onOwn={name => { const uid = `own-${bp.arcs.length + 1}-${Date.now().toString(36)}`; onChange({ ...bp, arcs: [...bp.arcs, { uid, fromTemplate: null, name, words: 100000, note: '' }] }); setOpen(uid); }} />}
    </div>
  );
}

/**
 * @param {{ arc: any, index: number, count: number, seg: any, onMove: (to: number, focus?: string) => void,
 *   onEdit: (patch: any) => void, onRemove: () => void, open: boolean, onOpen: () => void, details: any, why?: string }} props
 */
function ArcRow({ arc, index, count, seg, onMove, onEdit, onRemove, open, onOpen, details, why = '' }) {
  const { ref, handleRef, isDragging } = useSortable({ id: arc.uid, index });
  const [name, setName] = useState(arc.name);
  const [w, setW] = useState(String(arc.words));
  const onKey = (/** @type {React.KeyboardEvent} */ e) => {
    if (/** @type {HTMLElement} */ (e.target).closest('.arc-details')) return;   // the ideas inside have buttons of their own
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const focus = /** @type {HTMLElement} */ (e.target).dataset.focus;
    onMove(index + (e.key === 'ArrowUp' ? -1 : 1), focus ? `[data-focus="${focus}"]` : '');
  };
  return (
    <li ref={ref} data-uid={arc.uid} className={`arc-item${arc.auto ? ' auto' : ''}${open ? ' open' : ''}${isDragging ? ' dragging' : ''}`} onKeyDown={onKey}>
     <div className="arc-row">
      <button ref={handleRef} className="icon small handle" aria-label={`Drag ${arc.name}`} title="Drag to reorder, or use Alt+↑/↓">⠿</button>
      <span className="pos" aria-hidden="true">{index + 1}</span>
      <input data-focus="name" className="grow" aria-label={`Arc ${index + 1} name`} value={name} onChange={e => setName(e.target.value)}
        onBlur={() => { const t = name.trim(); if (!t) setName(arc.name); else if (t !== arc.name) onEdit({ name: t }); }} />
      <input data-focus="words" type="number" min={1000} step={10000} className="words" aria-label={`${arc.name} words`} value={w} onChange={e => setW(e.target.value)}
        onBlur={() => { const n = Math.round(Number(w)); if (n > 0 && n !== arc.words) onEdit({ words: n }); else setW(String(arc.words)); }} />
      {seg?.placement && <span className="band" title={`Usually between ${pct(seg.placement.from)} and ${pct(seg.placement.to)} of the story`}>
        <i style={{ left: pct(seg.placement.from), width: pct(Math.max(0.02, seg.placement.to - seg.placement.from)) }} /><b style={{ left: pct(seg.at) }} />
      </span>}
      {seg?.misplaced && <span className="badge unusual">Usually near {pct(seg.placement.typical)}</span>}
      <button data-focus="up" className="small" disabled={index === 0} aria-label={`Move ${arc.name} up`} onClick={() => onMove(index - 1, '[data-focus="up"]')}>↑</button>
      <button data-focus="down" className="small" disabled={index === count - 1} aria-label={`Move ${arc.name} down`} onClick={() => onMove(index + 1, '[data-focus="down"]')}>↓</button>
      <select className="move-to" aria-label={`Move ${arc.name} to position`} value="" onChange={e => onMove(Number(e.target.value), '.move-to')}>
        <option value="">Move to…</option>
        {Array.from({ length: count }, (_, i) => i).filter(i => i !== index).map(i => <option key={i} value={i}>Position {i + 1}</option>)}
      </select>
      <button className="small" aria-expanded={open} aria-label={open ? `Close ${arc.name}` : `What happens… in ${arc.name}`} onClick={onOpen}>{open ? 'Close' : 'What happens…'}</button>
      {arc.auto && <button className="icon" aria-label={`Keep ${arc.name}`} title="Keep this arc: “Suggest again” leaves it alone" onClick={() => onEdit({})}><Icon name="check" /></button>}
      <button className="small" aria-label={`Remove ${arc.name}`} onClick={onRemove}>×</button>
     </div>
     {!open && <p className="arc-gist small" aria-label={`${arc.name} in short`}>{gist(arc) || <span className="muted">Nothing said about this arc yet.</span>}</p>}
     {why && <p className="arc-gist small">Suggested {why}.</p>}
     {details}
    </li>
  );
}

/** Why a suggested arc is there, when it is more than the genre. @param {any} arc @param {Map<string, any>} byId @param {any} because */
const arcWhy = (arc, byId, because) => { const r = reason({ title: '', auto: arc.auto }, [{ title: '', tags: byId.get(arc.fromTemplate?.id)?.tags || [] }], because); return r && !r.genre ? r.text : ''; };

/** Where, and what happens, in one line. @param {any} arc */
const gist = arc => {
  const t = (/** @type {string} */ k) => (arc.parts?.[k] || []).map((/** @type {any} */ c) => c.title);
  return [t('places').join(', '), t('change').join(', '), t('events').join(' → '), t('climaxes').join(', ')].filter(Boolean).join(' · ');
};

/** The inside of one arc: a general setting first, then what happens in it. @param {{ ctx: any, bp: any, arc: any, item: any, families: any[], beats: any[], tags: string[], onChange: (bp: any) => void }} props */
function ArcDetails({ ctx, bp, arc, item, families, beats, tags, onChange }) {
  const save = (/** @type {any} */ a) => onChange(editArc(bp, arc.uid, a));
  const change = arc.parts?.change || [], who = [...new Set(change.map((/** @type {any} */ c) => c.who))];
  return (
    <div className="arc-details">
      <div className="row wrap">
        <span className="grow small muted">{item ? `${item.name}: ${item.summary}` : 'Your own arc. Ideas that fit anywhere are below; write the rest yourself.'}</span>
        <button className="small" title="New suggestions for everything here you have not kept or changed" onClick={() => save({ parts: detailArc(arc, families, tags, Math.random, true, arcTitles(bp, arc.uid)).parts })}>Suggest again</button>
      </div>
      {who.map((/** @type {any} */ w) => <IdeaSlot key={w} ctx={ctx} bp={bp} id={`${arc.uid}.change.${w}`} label={`How they change: ${nameOf(bp, w) || 'somebody'}`} items={change.filter((/** @type {any} */ c) => c.who === w)} pool={[]} tags={tags} about={`How ${nameOf(bp, w)} changes in the arc ${arc.name}`}
        onChange={items => save({ parts: { ...arc.parts, change: [...change.filter((/** @type {any} */ c) => c.who !== w), ...items.map(c => ({ ...c, who: w }))] } })} />)}
      {ARC_PARTS.map(p => <IdeaSlot key={p.key} ctx={ctx} bp={bp} id={`${arc.uid}.${p.key}`} label={p.label} items={arc.parts?.[p.key] || []} pool={[...(p.key === 'bonds' ? beats : []), ...arcPool(families, arc.fromTemplate?.id || '', p.key)]} tags={tags}
        about={`An arc of the story: ${arc.name}${item ? ` (${item.summary})` : ''}`} one={!!p.one} ordered={p.key === 'events'} onChange={items => save({ parts: { ...(arc.parts || {}), [p.key]: items } })} />)}
    </div>
  );
}

/** Every arc of the library, by kind, with a search. @param {{ arcs: any[], scores: any[], families: any[], onAdd: (it: any) => void, onOwn: (name: string) => void }} props */
function ArcPicker({ arcs, scores, families, onAdd, onOwn }) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [own, setOwn] = useState('');
  const rank = useMemo(() => new Map((scores || []).map((s, i) => [s.id, { i, rec: s.recommended, fit: s.score > 0 && !s.conflicts.length }])), [scores]);
  const word = q.trim().toLowerCase(), fam = families.find(f => f.id === kind);
  const shown = arcs.filter(a => (!word || `${a.name} ${a.summary}`.toLowerCase().includes(word)) && (kind === 'fit' ? rank.get(a.id)?.fit : !fam || fam.arcs.includes(a.id)))
    .sort((a, b) => (rank.get(a.id)?.i ?? 999) - (rank.get(b.id)?.i ?? 999));
  return (
    <div className="idea-picker">
      <div className="row wrap">
        <label>Kind of arc<select value={kind} onChange={e => setKind(e.target.value)}><option value="">All {arcs.length}</option><option value="fit">Fits your genres</option>{families.filter(f => f.arcs.length).map(f => <option key={f.id} value={f.id}>{f.title}</option>)}</select></label>
        <input className="grow" type="search" aria-label="Search arcs" placeholder="Search arcs" value={q} onChange={e => setQ(e.target.value)} />
        <input className="grow" aria-label="Your own arc" placeholder="Or name your own, then Enter" value={own} maxLength={120} onChange={e => setOwn(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && own.trim()) { e.preventDefault(); onOwn(own.trim()); setOwn(''); } }} />
      </div>
      <div className="idea-grid">
        {shown.map(a => <button key={a.id} type="button" className="idea-card" onClick={() => onAdd(a)}><b>{a.name}</b><span>{a.summary}</span><span className="muted">about {words(a.words.typical)} words{rank.get(a.id)?.rec ? ' · recommended' : ''}</span></button>)}
      </div>
    </div>
  );
}
