// How somebody changes (F3, ADR 174): how they are at the start and at the end, when it turns and what sets it off. All of
// it optional, in the author's own words or from the library. Used for the hero and for every important person of the cast.
import IdeaSlot from './IdeaSlot.jsx';
import { TRAITS, WHEN, changeOf, gap, nameOf, setChange, takeGap, turnOf, valuesOf } from '../change.js';

/** @param {{ ctx: any, bp: any, who: string, byId: Map<string, any>, parts: { ways: any[], causes: any[] }, tags: string[], onChange: (bp: any) => void }} props */
export default function SetupChange({ ctx, bp, who, byId, parts, tags, onChange }) {
  const c = changeOf(bp, who), name = nameOf(bp, who), still = c.when === 'none', g = gap(bp, who, byId, parts.ways), turn = turnOf(bp, who, byId, parts.ways);
  const set = (/** @type {any} */ patch) => onChange(setChange(bp, who, patch));
  const side = (/** @type {'start' | 'end'} */ k, /** @type {string} */ label, /** @type {string} */ hint) => <div>
    <IdeaSlot ctx={ctx} bp={bp} id={`${who}.${k}`} label={label} hint={hint} items={c[k] || []} pool={parts.ways} tags={tags} one own="Or in your own words" about={`${label}: what ${name} is like`}
      onChange={items => set({ [k]: items, taps: { ...c.taps, [k]: undefined }, ...(k === 'start' ? { dismissed: false } : {}) })} />
    {(c[k] || []).some(x => !parts.ways.some(w => w.title === x.title)) && <Taps label={label} values={valuesOf(c, k, parts.ways)} onTap={v => set({ taps: { ...c.taps, [k]: { ...c.taps?.[k], ...v } } })} />}
  </div>;
  return (
    <section className="setup-change" aria-label={`How ${name} changes`}>
      <h3>From the start to the end</h3>
      <div className="setup-change-sides">
        {side('start', 'At the start', 'What are they like when the story begins?')}
        {!still && side('end', 'At the end', 'What are they like when it is over? Leave it open if you do not know yet.')}
      </div>
      {g && <div className="suggest-bar row wrap" role="status">
        <span className="grow">{g.text}</span>
        <button className="primary" onClick={() => onChange(takeGap(bp, who, g))}>Yes</button>
        <button onClick={() => set({ dismissed: true })}>No</button>
        <span className="muted small">Or say yourself how they end.</span>
      </div>}
      <div className="setup-when">
        <h4 id={`${who}-when`}>When it changes</h4>
        <div className="row wrap" role="group" aria-labelledby={`${who}-when`}>
          {WHEN.map(([k, label]) => <button key={k} className={`small${c.when === k ? ' on' : ''}`} aria-pressed={c.when === k} onClick={() => set({ when: c.when === k ? '' : k })}>{label}</button>)}
        </div>
      </div>
      {!still && <IdeaSlot ctx={ctx} bp={bp} id={`${who}.cause`} label="What sets it off" items={c.cause || []} pool={parts.causes} tags={tags} own="Or in your own words" about={`What changes ${name}`} onChange={items => set({ cause: items })} />}
      {still ? <p className="muted small">That works well for many stories: the world changes around them. No arc will ask them to.</p>
        : turn && <p className="muted small">{turn.steep >= 3 ? 'That is a big change.' : 'That is a small change.'} {turn.when === 'gradual' ? 'The arcs page spreads it over several arcs.' : who === 'hero' ? 'The arcs page suggests an arc for it.' : 'The arcs page puts it into the arc where it belongs.'}</p>}
    </section>
  );
}

/** The closest traits for the author's own words. @param {{ label: string, values: any, onTap: (v: any) => void }} props */
function Taps({ label, values, onTap }) {
  return (
    <fieldset className="setup-taps">
      <legend className="small">In your own words. What comes closest? (Optional; it helps the wizard to pick fitting arcs.)</legend>
      {TRAITS.map(([k, low, high]) => <label key={k} className="row small"><span>{low}</span>
        <input type="range" min={-2} max={2} step={1} value={Math.round(values?.[k] || 0)} aria-label={`${label}: ${low} to ${high}`} onChange={e => onTap({ [k]: Number(e.target.value) })} /><span>{high}</span></label>)}
    </fieldset>
  );
}
