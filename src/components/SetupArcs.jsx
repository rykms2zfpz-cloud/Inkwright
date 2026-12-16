import { useRef, useState } from 'react';
import { DragDropProvider } from '@dnd-kit/react';
import { useSortable, isSortable } from '@dnd-kit/react/sortable';
import { editArc, lengthBar, pick, removeArc, reorder } from '../storySetup.js';

const pct = (/** @type {number} */ x) => `${Math.round(x * 100)}%`;
const words = (/** @type {number} */ n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('en', { maximumFractionDigits: 2 })}M` : `${Math.round(n / 1000)}k`);

/**
 * The ordered arc list (ADR 057, PR A9): add arcs from the library, rename them, set words; reorder by dragging the
 * handle, with Move up / Move down / Move to…, or Alt+↑/↓ on a row. A polite live region says where an arc went.
 * The length bar shows the arcs against the target, with the 25/50/75% marks. Rows are keyed by name and words too,
 * so an undo shows the restored values.
 * @param {{ bp: any, byId: Map<string, any>, arcs: any[], scores: any[], onChange: (bp: any) => void }} props
 */
export default function SetupArcs({ bp, byId, arcs, scores, onChange }) {
  const [said, setSaid] = useState('');
  const [adding, setAdding] = useState('');
  const list = useRef(/** @type {HTMLOListElement | null} */ (null));
  const bar = lengthBar(bp, byId);
  const rank = new Map((scores || []).map((s, i) => [s.id, { i, rec: s.recommended }]));
  const library = [...arcs].sort((a, b) => (rank.get(a.id)?.i ?? 99) - (rank.get(b.id)?.i ?? 99));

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
            <ArcRow key={`${a.uid}:${a.name}:${a.words}`} arc={a} index={i} count={bp.arcs.length} seg={bar.segments[i]}
              onMove={(to, focus) => moveTo(i, to, focus)}
              onEdit={patch => onChange(editArc(bp, a.uid, patch))}
              onRemove={() => { onChange(removeArc(bp, a.uid)); setSaid(`${a.name} removed`); }} />
          ))}
        </ol>
      </DragDropProvider>
      <p className="sr-only" aria-live="polite">{said}</p>

      <div className="row wrap">
        <label className="row">Add an arc
          <select value={adding} onChange={e => setAdding(e.target.value)}>
            <option value="">Choose an arc…</option>
            {library.map(it => <option key={it.id} value={it.id}>{it.name}{rank.get(it.id)?.rec ? ' (recommended)' : ''}, about {words(it.words.typical)}</option>)}
          </select>
        </label>
        <button className="small" disabled={!adding} onClick={() => { const it = byId.get(adding); onChange(pick(bp, 'step.arcs', it)); setSaid(`${it.name} added at position ${bp.arcs.length + 1}`); setAdding(''); }}>Add</button>
      </div>
    </div>
  );
}

/**
 * @param {{ arc: any, index: number, count: number, seg: any, onMove: (to: number, focus?: string) => void,
 *   onEdit: (patch: any) => void, onRemove: () => void }} props
 */
function ArcRow({ arc, index, count, seg, onMove, onEdit, onRemove }) {
  const { ref, handleRef, isDragging } = useSortable({ id: arc.uid, index });
  const [name, setName] = useState(arc.name);
  const [w, setW] = useState(String(arc.words));
  const onKey = (/** @type {React.KeyboardEvent} */ e) => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const focus = /** @type {HTMLElement} */ (e.target).dataset.focus;
    onMove(index + (e.key === 'ArrowUp' ? -1 : 1), focus ? `[data-focus="${focus}"]` : '');
  };
  return (
    <li ref={ref} data-uid={arc.uid} className={`arc-row${isDragging ? ' dragging' : ''}`} onKeyDown={onKey}>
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
      <button className="small" aria-label={`Remove ${arc.name}`} onClick={onRemove}>Remove</button>
    </li>
  );
}
