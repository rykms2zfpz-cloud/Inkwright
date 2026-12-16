import { useRef, useState } from 'react';
import { editLadder, move } from '../storySetup.js';

/**
 * The power-ladder editor (ADR 057, PR A8): rename, add, remove and reorder tiers with buttons, set the caps and
 * what advancing costs. The copy keeps its `fromTemplate`; the library card never changes.
 * @param {{ bp: any, onChange: (bp: any) => void }} props
 */
export default function SetupLadder({ bp, onChange }) {
  const [said, setSaid] = useState('');
  const list = useRef(/** @type {HTMLOListElement | null} */ (null));
  const l = bp.ladder;
  if (!l) return null;
  const tiers = l.tiers;
  const set = (/** @type {any} */ patch) => onChange(editLadder(bp, patch));
  const shift = (/** @type {number} */ i, /** @type {number} */ to) => {
    if (to < 0 || to >= tiers.length) return;
    set({ tiers: move(tiers, i, to) });
    setSaid(`${tiers[i].name} moved to position ${to + 1} of ${tiers.length}`);
    // keep the focus on the same tier's button after the move
    requestAnimationFrame(() => /** @type {HTMLElement | null} */ (list.current?.querySelectorAll('li')[to]?.querySelector(`[data-dir="${to > i ? 'down' : 'up'}"]`))?.focus());
  };

  return (
    <div className="setup-ladder">
      <h3>Tiers, lowest first</h3>
      <ol ref={list}>
        {tiers.map((/** @type {any} */ t, /** @type {number} */ i) => (
          <li key={`${i}-${t.name}`} className="row">
            <TierName name={t.name} n={i + 1} onRename={name => set({ tiers: tiers.map((/** @type {any} */ x, /** @type {number} */ j) => (j === i ? { ...x, name } : x)) })} />
            <button className="small" data-dir="up" disabled={i === 0} aria-label={`Move ${t.name} up`} onClick={() => shift(i, i - 1)}>↑</button>
            <button className="small" data-dir="down" disabled={i === tiers.length - 1} aria-label={`Move ${t.name} down`} onClick={() => shift(i, i + 1)}>↓</button>
            <button className="small" disabled={tiers.length <= 1} aria-label={`Remove ${t.name}`} onClick={() => { set({ tiers: tiers.filter((/** @type {any} */ _x, /** @type {number} */ j) => j !== i) }); setSaid(`${t.name} removed`); }}>Remove</button>
          </li>
        ))}
      </ol>
      <button className="small" onClick={() => { set({ tiers: [...tiers, { name: `Tier ${tiers.length + 1}`, sub: [] }] }); setSaid(`Tier ${tiers.length + 1} added at the top`); }}>Add a tier at the top</button>
      <p className="sr-only" aria-live="polite">{said}</p>
      <div className="row wrap">
        <label>Caps between tiers
          <select value={l.cap} onChange={e => set({ cap: e.target.value })}>
            <option value="hard">Hard: a wall until a breakthrough</option>
            <option value="soft">Soft: slower and slower</option>
            <option value="open">Open: no fixed ceiling</option>
          </select>
        </label>
      </div>
      <CostText key={l.costs} value={l.costs} onSave={costs => set({ costs })} />
    </div>
  );
}

/** A tier name saves on blur; an empty name goes back to the last one (every tier needs a name). Keyed by name, so a
 * change from outside (undo) starts it afresh. */
function TierName({ name, n, onRename }) {
  const [v, setV] = useState(name);
  return <input className="grow" aria-label={`Tier ${n} name`} value={v} onChange={e => setV(e.target.value)}
    onBlur={() => { const t = v.trim(); if (!t) setV(name); else if (t !== name) onRename(t); }}
    onKeyDown={e => { if (e.key === 'Enter') /** @type {HTMLInputElement} */ (e.target).blur(); }} />;
}

function CostText({ value, onSave }) {
  const [v, setV] = useState(value);
  return <label>What advancing costs (time, danger, resources, a part of yourself)
    <textarea rows={2} value={v} onChange={e => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} />
  </label>;
}
