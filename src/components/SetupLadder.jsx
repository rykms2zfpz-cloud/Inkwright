// The power ladder (ADR 057; redesigned in ADR 122): build one from a set of names, how many steps, how high it goes and what
// it is about; then every step says what it can do, what others notice, what it costs and how many people get that far.
import { useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { editLadder, move } from '../storySetup.js';
import { CEILINGS, STYLES, buildLadder, ceilingFor, choose, feat, fillTiers, levelAt, namingsFor, spread, styleFor } from '../suggest.js';

const FIELDS_ALL = /** @type {[string, string][]} */ ([['feat', 'What this step can do'], ['sign', 'What others notice'], ['cost', 'What it takes to get here'], ['share', 'How many get this far']]);

/** @param {{ bp: any, lib: any, tags: string[], onChange: (bp: any) => void }} props  `lib`: the ladder library */
export default function SetupLadder({ bp, lib, tags, onChange }) {
  const [said, setSaid] = useState('');
  const [open, setOpen] = useState(-1);
  const list = useRef(/** @type {HTMLOListElement | null} */ (null));
  const l = bp.ladder, price = bp.powerCost && bp.powerCost !== 'no' ? bp.powerCost : '';
  if (!l) return null;
  const tiers = l.tiers, sets = namingsFor(lib, tags);
  const style = l.style || styleFor(tags), top = l.top || ceilingFor(tags, bp.length.words), naming = l.naming || '';
  const set = (/** @type {any} */ patch) => onChange(editLadder(bp, patch));
  const named = lib.namings.find((/** @type {any} */ n) => n.id === naming);
  /** New settings: the names and the lines follow at once. */
  const rebuild = (/** @type {any} */ patch) => {
    const o = { naming: naming || sets[0].id, count: tiers.length, style, top, tags, ...patch };
    const size = lib.namings.find((/** @type {any} */ n) => n.id === o.naming).tiers.length;
    set({ naming: o.naming, style: o.style, top: o.top, tiers: buildLadder(lib, { ...o, price, count: Math.min(o.count, size) }, Math.random) });
    setSaid(`A new ladder with ${Math.min(o.count, size)} steps`);
  };
  /** Another number of steps: the names move closer or apart, the lines are kept where a step stays. */
  const resize = (/** @type {number} */ n) => {
    if (named) { const names = spread(named.tiers, n); set({ tiers: fillTiers(names.map(name => tiers.find((/** @type {any} */ t) => t.name === name) || { name, sub: [] }), lib, { style, top, tags, price }, Math.random) }); }
    else if (n < tiers.length) set({ tiers: tiers.slice(0, n) });
    else set({ tiers: fillTiers([...tiers, ...Array.from({ length: n - tiers.length }, (_, i) => ({ name: `Step ${tiers.length + i + 1}`, sub: [] }))], lib, { style, top, tags, price }, Math.random) });
  };
  const edit = (/** @type {number} */ i, /** @type {any} */ patch) => set({ tiers: tiers.map((/** @type {any} */ x, /** @type {number} */ j) => (j === i ? { ...x, ...patch } : x)) });
  const another = (/** @type {number} */ i, /** @type {string} */ key) => {
    const level = levelAt(i, tiers.length, top), rnd = Math.random;
    const v = key === 'feat' ? feat(lib, level, style, rnd, tiers[i].feat) : key === 'share' ? lib.shares[level - 1]?.title : choose(key === 'sign' ? lib.signs : price === 'effort' ? lib.costs.filter((/** @type {any} */ c) => c.lean?.includes('effort')) : lib.costs, { tags, n: 1, rnd, not: tiers.map((/** @type {any} */ t) => t[key]) })[0]?.title;
    edit(i, { [key]: v || '' });
  };
  const shift = (/** @type {number} */ i, /** @type {number} */ to) => {
    if (to < 0 || to >= tiers.length) return;
    set({ tiers: move(tiers, i, to) }); setOpen(-1);
    setSaid(`${tiers[i].name} moved to position ${to + 1} of ${tiers.length}`);
    // keep the focus on the same tier's button after the move
    requestAnimationFrame(() => /** @type {HTMLElement | null} */ (list.current?.querySelector(`[data-tier="${to}"] [data-dir="${to > i ? 'up' : 'down'}"]`))?.focus());
  };
  // what a step takes is only asked when the author wants it, or wrote it (F5, ADR 174)
  const FIELDS = FIELDS_ALL.filter(([k]) => k !== 'cost' || price || tiers.some((/** @type {any} */ t) => t.cost));
  const max = Math.max(named ? named.tiers.length : 15, tiers.length);

  return (
    <div className="setup-ladder">
      <section className="ladder-make" aria-label="Build the ladder">
        <label>Steps are named after
          <select value={naming} onChange={e => rebuild({ naming: e.target.value })}>
            {!naming && <option value="">The names of the card above</option>}
            {sets.map((/** @type {any} */ n) => <option key={n.id} value={n.id}>{n.title}: {n.tiers.slice(0, 3).join(', ')}…</option>)}
          </select></label>
        <label>It is about
          <select value={style} onChange={e => rebuild({ style: e.target.value })}>{STYLES.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label>The top step is
          <select value={top} onChange={e => rebuild({ top: Number(e.target.value) })}>{CEILINGS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
        <label>Number of steps: <b>{tiers.length}</b>
          <input type="range" min={2} max={max} value={tiers.length} aria-label="Number of steps" onChange={e => resize(Number(e.target.value))} /></label>
        <button onClick={() => rebuild({ naming: choose(lib.namings.map((/** @type {any} */ n) => ({ ...n, title: n.title })), { tags, n: 1, rnd: Math.random, not: named ? [named.title] : [] })[0].id })}>Suggest another ladder</button>
      </section>

      <h3>The steps, highest first</h3>
      <ol ref={list} className="ladder-steps">
        {tiers.map((/** @type {any} */ t, /** @type {number} */ i) => (
          <li key={`${i}-${t.name}`} data-tier={i} className={open === i ? 'open' : ''} style={{ '--w': `${Math.round(48 + (52 * (tiers.length - i)) / tiers.length)}%` }}>
            <div className="row">
              <span className="pos" aria-hidden="true">{i + 1}</span>
              <TierName name={t.name} n={i + 1} onRename={name => edit(i, { name })} />
              <span className="tier-feat grow">{t.feat || <span className="muted">Nothing said about this step yet.</span>}</span>
              <button className="small" aria-expanded={open === i} aria-label={`${open === i ? 'Close' : 'Details of'} ${t.name}`} onClick={() => setOpen(open === i ? -1 : i)}>{open === i ? 'Close' : 'Details'}</button>
              <button className="small" data-dir="up" disabled={i === tiers.length - 1} aria-label={`Move ${t.name} up`} onClick={() => shift(i, i + 1)}>↑</button>
              <button className="small" data-dir="down" disabled={i === 0} aria-label={`Move ${t.name} down`} onClick={() => shift(i, i - 1)}>↓</button>
              <button className="small" disabled={tiers.length <= 1} aria-label={`Remove ${t.name}`} onClick={() => { set({ tiers: tiers.filter((/** @type {any} */ _x, /** @type {number} */ j) => j !== i) }); setSaid(`${t.name} removed`); }}>×</button>
            </div>
            {open === i && <div className="tier-more">
              {FIELDS.map(([k, label]) => <TierText key={`${k}${t[k] || ''}`} label={label} value={t[k] || ''} onSave={v => edit(i, { [k]: v })} onAnother={() => another(i, k)} />)}
              <TierText key={`sub${t.sub?.join()}`} label="Smaller steps inside, with commas (early, middle, late, peak)" value={(t.sub || []).join(', ')} onSave={v => edit(i, { sub: v.split(',').map(x => x.trim()).filter(Boolean) })} />
            </div>}
          </li>
        )).reverse()}
      </ol>
      <div className="row wrap">
        <button className="small" onClick={() => { set({ tiers: fillTiers([...tiers, { name: `Tier ${tiers.length + 1}`, sub: [] }], lib, { style, top, tags, price }, Math.random) }); setSaid(`Tier ${tiers.length + 1} added at the top`); }}>Add a tier at the top</button>
        <button className="small" onClick={() => set({ tiers: fillTiers(tiers, lib, { style, top, tags, price }, Math.random, true) })}>New ideas for every step</button>
        <button className="small" onClick={() => set({ tiers: tiers.map((/** @type {any} */ t) => ({ ...t, sub: t.sub?.length ? [] : ['early', 'middle', 'late', 'peak'] })) })}>{tiers.some((/** @type {any} */ t) => t.sub?.length) ? 'Smaller steps on or off' : 'Add early, middle, late and peak to each'}</button>
      </div>
      <p className="sr-only" aria-live="polite">{said}</p>
      <div className="row wrap">
        <label>Between two steps
          <select value={l.cap} onChange={e => set({ cap: e.target.value })}>
            <option value="hard">Hard: a wall until a breakthrough</option>
            <option value="soft">Soft: slower and slower</option>
            <option value="open">Open: no fixed ceiling</option>
          </select>
        </label>
      </div>
      {(price || l.costs) && <CostText key={l.costs} value={l.costs} effort={price === 'effort'} onSave={costs => set({ costs })} />}
    </div>
  );
}

/** A tier name saves on blur; an empty name goes back to the last one (every tier needs a name). Keyed by name, so a
 * change from outside (undo) starts it afresh. */
function TierName({ name, n, onRename }) {
  const [v, setV] = useState(name);
  return <input className="tier-name" aria-label={`Tier ${n} name`} value={v} onChange={e => setV(e.target.value)}
    onBlur={() => { const t = v.trim(); if (!t) setV(name); else if (t !== name) onRename(t); }}
    onKeyDown={e => { if (e.key === 'Enter') /** @type {HTMLInputElement} */ (e.target).blur(); }} />;
}

/** @param {{ label: string, value: string, onSave: (v: string) => void, onAnother?: () => void }} props */
function TierText({ label, value, onSave, onAnother }) {
  const [v, setV] = useState(value);
  return <label>{label}
    <span className="row"><input className="grow" value={v} onChange={e => setV(e.target.value)} onBlur={() => v !== value && onSave(v.trim())} onKeyDown={e => { if (e.key === 'Enter') /** @type {HTMLInputElement} */ (e.target).blur(); }} />
      {onAnother && <button type="button" className="icon" aria-label={`Another idea: ${label}`} title="Another idea" onClick={onAnother}><Icon name="update" /></button>}</span>
  </label>;
}

function CostText({ value, effort, onSave }) {
  const [v, setV] = useState(value);
  return <label>{effort ? 'What getting further takes in general (time, training, practice)' : 'What advancing costs in general (time, danger, resources, a part of yourself)'}
    <textarea rows={2} value={v} onChange={e => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} />
  </label>;
}
