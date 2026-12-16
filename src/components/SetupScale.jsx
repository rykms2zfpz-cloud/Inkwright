import { useState } from 'react';
import { deepOf, lengthAdvice, setLength, setUniverse } from '../storySetup.js';

const fmt = (/** @type {number} */ n) => n.toLocaleString('en');
const range = (/** @type {any} */ r, /** @type {(n: number) => string} */ f = fmt) => (r ? (r.max != null && r.max !== r.min ? `${f(r.min)}–${f(r.max)}` : f(r.min)) : '');
const words = (/** @type {number} */ n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('en', { maximumFractionDigits: 2 })}M` : `${Math.round(n / 1000)}k`);

/**
 * A whole number that saves when the author leaves the field. Keyed by its value from outside, so an undo shows.
 * @param {{ label: string, value: number | undefined, min?: number, step?: number, onSave: (n: number | undefined) => void, optional?: boolean }} props
 */
function Num({ label, value, min = 1, step = 1, onSave, optional = false }) {
  const [v, setV] = useState(value === undefined ? '' : String(value));
  const commit = () => {
    if (v === '' && optional) { if (value !== undefined) onSave(undefined); return; }
    const n = Math.round(Number(v));
    if (Number.isFinite(n) && n >= min) { if (n !== value) onSave(n); } else setV(value === undefined ? '' : String(value));
  };
  return <label>{label}<input type="number" min={min} step={step} value={v} onChange={e => setV(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') /** @type {HTMLInputElement} */ (e.target).blur(); }} /></label>;
}

/** Universe details under the cards: worlds, regions, floors (towers only) and a note. @param {{ bp: any, byId: Map<string, any>, onChange: (bp: any) => void }} props */
export function UniverseDetails({ bp, byId, onChange }) {
  const u = bp.universe;
  if (!u) return null;
  const card = byId.get(u.fromTemplate?.id);
  const set = (/** @type {any} */ p) => onChange(setUniverse(bp, p));
  return (
    <div className="setup-slots">
      <Num key={`w${u.worlds}`} label="Worlds or realm tiers" value={u.worlds} onSave={n => set({ worlds: n })} />
      <Num key={`r${u.regions}`} label="Distinct regions on the main world" value={u.regions} onSave={n => set({ regions: n })} />
      {card?.scope === 'tower' && <Num key={`f${u.floors}`} label="Number of floors (fixes the length: about 100k–250k words each)" value={u.floors || undefined} optional onSave={n => set({ floors: n ?? 0 })} />}
      {card?.checklist?.length > 0 && <p className="small grow-row">To plan for this universe: {card.checklist.join('; ')}.</p>}
    </div>
  );
}

/**
 * The length step under the tier cards: exact words, chapter size, volumes, releases per week, what the tier suggests,
 * and whether the whole series is planned up front.
 * @param {{ bp: any, byId: Map<string, any>, warnings: any[], onChange: (bp: any) => void }} props
 */
export function LengthDetails({ bp, byId, warnings, onChange }) {
  const l = bp.length;
  const a = lengthAdvice(bp, byId);
  const set = (/** @type {any} */ p) => onChange(setLength(bp, p, byId));
  const deep = deepOf(bp, warnings);
  const arcsOff = !!a.arcs && a.arcCount > 0 && (a.arcCount < a.arcs.min || (a.arcs.max != null && a.arcCount > a.arcs.max));
  return (
    <div className="setup-length">
      <div className="setup-slots">
        <Num key={`w${l.words}`} label="Target words" value={l.words} min={1000} step={50000} onSave={n => n && set({ words: n })} />
        <Num key={`c${l.chapterWords}`} label="Words per chapter" value={l.chapterWords} min={300} step={100} onSave={n => n && set({ chapterWords: n })} />
        <Num key={`v${l.volumes}`} label="Volumes (books)" value={l.volumes} onSave={n => n && set({ volumes: n })} />
        <Num key={`p${l.perWeek}`} label="Chapters per week (optional)" value={l.perWeek} optional onSave={n => set({ perWeek: n })} />
      </div>
      <div className="card inset small" aria-live="polite">
        <p><b>{a.tier?.name || 'Custom length'}</b>: about {fmt(a.chapters)} chapters, {words(a.perVolume)} words per volume{a.weeks ? `, about ${fmt(a.weeks)} weeks of releases` : ''}.</p>
        {a.settings && <p>Suggested: {range(a.settings)} major setting{a.settings.max === 1 ? '' : 's'}, {range(a.arcs)} arcs{a.wordsPerTier ? `, one power tier per ${range(a.wordsPerTier, words)} words` : ''}.</p>}
        {arcsOff && <p className="warn">You have {a.arcCount} arc{a.arcCount === 1 ? '' : 's'}; this length usually has {range(a.arcs)}.</p>}
      </div>
      <label className="check"><input type="checkbox" checked={deep} onChange={e => onChange({ ...bp, deep: e.target.checked })} /> Plan the complete series up front (ending, all arcs, mysteries and power scale){typeof bp.deep !== 'boolean' && deep ? ' (on for this length)' : ''}</label>
    </div>
  );
}
