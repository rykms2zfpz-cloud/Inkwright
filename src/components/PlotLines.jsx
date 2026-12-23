// Plot lines as rows (ADR 116): chapters across, setups or people down. Marks come from the roadmap and the outline.
import { useEffect, useRef, useState } from 'react';
import { call } from '../api.js';

const COL = 24;
const WORD = { plant: 'set up', touch: 'comes up', pay: 'paid off', plan: 'planned' };
const at = (/** @type {number} */ n) => (n - 1) * COL;

/** @param {{ ctx: any, tick: any, filter: string, selected?: string, onSelect: (id: string) => void }} props */
export default function PlotLines({ ctx, tick, filter, selected, onSelect }) {
  const { notify } = ctx;
  const [g, setG] = useState(/** @type {any} */ (null));
  const [what, setWhat] = useState('threads');
  const [chapter, setChapter] = useState(0);
  const box = useRef(/** @type {HTMLDivElement | null} */ (null)), placed = useRef(false);
  const bad = (/** @type {any} */ e) => notify(e.message, 'error');
  useEffect(() => { let on = true; call('plotlines.get').then(r => { if (on) setG(r); }).catch(bad); return () => { on = false; }; }, [tick]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Opens where the author is: the last written chapters, with what comes next beside them.
  useEffect(() => { const b = box.current; if (g && b && !placed.current) { placed.current = true; b.scrollLeft = Math.max(0, at(g.written + 6) - (b.clientWidth - 260)); } }, [g]);
  if (!g) return <div className="plot-lines"><p className="muted">Loading…</p></div>;

  const rows = g[what].filter((/** @type {any} */ r) => !filter || r.title.toLowerCase().includes(filter.toLowerCase()));
  const row = [...g.threads, ...g.people].find((/** @type {any} */ r) => r.id === selected), last = g.columns.length, width = last * COL;
  const target = chapter > g.written && chapter <= last ? chapter : Math.min(g.written + 1, last);
  const plan = (/** @type {any} */ r, /** @type {number} */ number, /** @type {boolean} */ on) => call('plotlines.plan', r.id, number, on).then(x => { setG(x); notify(on ? `“${r.title}” is in the outline of chapter ${number}.` : `Taken out of the outline of chapter ${number}.`); }).catch(bad);
  const there = row?.cells.find((/** @type {any} */ c) => c.number === target && c.kind === 'plan');
  const hit = (/** @type {any} */ r, /** @type {any} */ c) => { if (c.kind !== 'plan') return onSelect(c.node || r.id); if (c.ours) return plan(r, c.number, false); onSelect(r.id); return notify(`Your outline of chapter ${c.number} already mentions it.`); };

  return (
    <div className="plot-lines" data-tour="plot-lines">
      <div className="row wrap">
        <div className="seg" role="group" aria-label="What the rows show">
          <button className={what === 'threads' ? 'on' : ''} aria-pressed={what === 'threads'} onClick={() => setWhat('threads')}>Setups ({g.threads.length})</button>
          <button className={what === 'people' ? 'on' : ''} aria-pressed={what === 'people'} onClick={() => setWhat('people')}>People and things ({g.people.length})</button>
        </div>
        <span className="plot-key small muted"><i className="pm plant" /> set up <i className="pm touch" /> comes up <i className="pm pay" /> paid off <i className="pm plan" /> planned <i className="pm quiet" /> quiet for long</span>
      </div>
      {row && last > g.written ? (
        <form className="row wrap small" onSubmit={e => { e.preventDefault(); plan(row, target, !there?.ours); }}>
          <label className="row">Come back to “{row.title}” in chapter <input type="number" min={g.written + 1} max={last} value={target} onChange={e => setChapter(Number(e.target.value))} style={{ width: 80 }} /></label>
          <button className="small" disabled={there && !there.ours}>{there ? (there.ours ? 'Take it out' : 'Already there') : 'Plan it'}</button>
          {!g.follow && <span className="muted">Writers read it once “Writers follow this outline” is on.</span>}
        </form>
      ) : <p className="muted small">{!g.outline || last <= g.written ? <>To plan ahead here, <button className="link" onClick={() => ctx.setView('outline')}>outline the coming chapters</button> first.</> : 'Click beside a mark in a coming chapter to plan it there. Click a name to see everything about it.'}</p>}
      {!rows.length ? <p className="muted">{filter ? 'Nothing with that name.' : what === 'threads' ? 'No setups yet. Add one with Add › Setup / mystery, or let the AI map your chapters.' : 'Nobody from the roadmap is named in a chapter yet.'}</p> : (
        <div className="plot-scroll" ref={box} tabIndex={0} role="region" aria-label="Plot lines by chapter">
          <div className="plot-head" style={{ width: width + 240 }}>
            <span className="plot-name" />
            <div className="plot-track" style={{ width }}>
              {g.arcs.map((/** @type {any} */ a, /** @type {number} */ i) => <span key={i} className="plot-arc" title={a.name} style={{ left: at(a.from), width: (a.to - a.from + 1) * COL - 2 }}>{a.name}</span>)}
              {g.columns.map((/** @type {any} */ c) => <span key={c.number} className={`plot-no${c.path ? '' : ' ahead'}`} title={c.title} style={{ left: at(c.number) }}>{c.number}</span>)}
            </div>
          </div>
          {rows.map((/** @type {any} */ r) => (
            <div key={r.id} className={`plot-row${r.id === selected ? ' on' : ''}`} style={{ width: width + 240 }}>
              <button className="plot-name" aria-pressed={r.id === selected} onClick={() => onSelect(r.id)}><b>{r.title}</b><small className={r.gap ? 'warn' : ''}>{r.note || (r.kind === 'thread' ? r.status : r.kind)}</small></button>
              {/* The form above does the same by keyboard. */}
              <div className="plot-track" style={{ width }} role="presentation" onClick={e => { if (e.target !== e.currentTarget) return; const n = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / COL) + 1; if (n > g.written && n <= last && g.outline) { setChapter(n); plan(r, n, true); } }}>
                {g.written < last && <span className="plot-ahead" style={{ left: at(g.written + 1), width: (last - g.written) * COL }} />}
                {r.from != null && r.to > r.from && <span className="plot-line" style={{ left: at(r.from) + COL / 2, width: (r.to - r.from) * COL }} />}
                {r.gap && <span className="plot-line quiet" title={r.note} style={{ left: at(r.gap.from), width: r.gap.length * COL }} />}
                {r.cells.map((/** @type {any} */ c) => <button key={c.number} className={`pm ${c.kind}`} style={{ left: at(c.number) }} title={`Chapter ${c.number}: ${c.note}`} aria-label={`${r.title}, chapter ${c.number}: ${r.kind === 'thread' || c.kind === 'plan' ? `${/** @type {any} */ (WORD)[c.kind]}. ` : ''}${c.note}`} onClick={() => hit(r, c)} />)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
