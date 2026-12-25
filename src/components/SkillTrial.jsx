import { useState } from 'react';
import SheetChanges from './SheetChanges.jsx';
import { asChanges, difference } from '../skillTrial.js';

/**
 * What a trial changes (ADR 160): the numbers at once, then what opens, what closes and what no longer fits.
 * @param {{ sheet: any, after: any, trial: { skills: Record<string, boolean>, rank?: string }, setTrial: (t: any) => void, lib: any, at: any, labels: Record<string, string>, door: (id: string) => any, onTake: (next: any, count: number) => void }} props
 */
export default function SkillTrial({ sheet, after, trial, setTrial, lib, at, labels, door, onTake }) {
  const [review, setReview] = useState(false);
  const changes = asChanges(sheet, trial, lib, labels, at.chapters), d = difference(sheet, after, lib, at);
  const names = (/** @type {string[]} */ ids) => <>{ids.slice(0, 12).map((id, i) => <span key={id}>{i > 0 && ', '}{door(id)}</span>)}{ids.length > 12 && ` and ${ids.length - 12} more`}</>;
  const step = (/** @type {[number, number]} */ [a, b]) => <><b>{b}</b>{a !== b && <span className={b > a ? 'ok' : 'warn'}> ({b > a ? '+' : '−'}{Math.abs(b - a)})</span>}</>;
  return (
    <section className="panel skill-trial" aria-label="What if">
      <div className="row wrap"><b className="grow">What if? <span className="muted small">Nothing here is saved.</span></b>
        {lib.ranks.length > 0 && <label className="row small">Rank<select value={trial.rank || sheet.rank || ''} onChange={e => setTrial({ ...trial, rank: e.target.value === sheet.rank ? undefined : e.target.value })}>{!sheet.rank && <option value="">Not set</option>}{lib.ranks.map((/** @type {any} */ r) => <option key={r.id} value={r.id}>{r.name || 'Unnamed'}</option>)}</select></label>}
        <button className="small" disabled={!changes.length} onClick={() => { setReview(false); setTrial({ skills: {} }); }}>Start over</button>
        <button className="small" onClick={() => setTrial(null)}>Stop trying</button></div>
      <p className="small" role="status">Knows now: {step(d.known)} · could learn next: {step(d.open)}</p>
      {!changes.length ? <p className="muted small">Click a skill in the tree, then <b>Try it</b> or <b>Try without it</b>.</p> : <ul className="plain small">
        {d.opens.length > 0 && <li><b>Opens:</b> {names(d.opens)}</li>}
        {d.shuts.length > 0 && <li><b className="warn">No longer in reach:</b> {names(d.shuts)}</li>}
        {d.breaks.length > 0 && <li><b className="warn">Loses its footing:</b> {names(d.breaks)}</li>}
        {d.costs.length > 0 && <li><b>Costs:</b> {d.costs.map((/** @type {any} */ c, /** @type {number} */ i) => <span key={c.id}>{i > 0 && '; '}{door(c.id)}, {c.text}</span>)}</li>}
        {d.clashes.map((/** @type {string} */ t) => <li key={t} className="warn">{t}</li>)}
      </ul>}
      {changes.length > 0 && (review ? <div className="cast-changes" role="group" aria-label="Changes to the sheet">
        <p className="small">Untick what you don&apos;t want. The sheet changes when you press the button below, and is written when you save.</p>
        <SheetChanges changes={changes} onApply={taken => onTake(taken.reduce((s, c) => c.apply(s), sheet), taken.length)} />
      </div> : <button className="small" onClick={() => setReview(true)}>Suggest as change…</button>)}
    </section>
  );
}
