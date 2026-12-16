import { useState } from 'react';
import { lockedOption } from '../storySetup.js';

/**
 * Editors for a list of slots (ADR 057): select, multiselect, number and text. Values are strings; a multiselect is
 * stored as "a, b, c". Ordered slots (tier names) have their own editor (SetupLadder).
 * @param {{ slots: any[], value: (key: string) => string, onChange: (key: string, value: string) => void, bp: any }} props
 */
export default function SetupSlots({ slots, value, onChange, bp }) {
  return (
    <div className="setup-slots">
      {slots.filter(s => s.type !== 'ordered').map(s => {
        const v = value(s.key);
        const label = (/** @type {number} */ i) => s.labels?.[i] || s.options[i];
        if (s.type === 'select') return (
          <label key={s.key}>{s.label}
            <select value={v} onChange={e => onChange(s.key, e.target.value)}>
              <option value="">Not decided yet</option>
              {s.options.map((/** @type {string} */ o, /** @type {number} */ i) => {
                const lock = lockedOption(bp, s.key, o);
                return <option key={o} value={o} disabled={!!lock}>{label(i)}{lock ? ` (${lock})` : ''}</option>;
              })}
            </select>
          </label>
        );
        if (s.type === 'multiselect') {
          const on = v ? v.split(',').map(x => x.trim()) : [];
          return (
            <fieldset key={s.key}><legend>{s.label}</legend>
              {s.options.map((/** @type {string} */ o, /** @type {number} */ i) => (
                <label key={o} className="check"><input type="checkbox" checked={on.includes(o)}
                  onChange={e => onChange(s.key, (e.target.checked ? [...on, o] : on.filter(x => x !== o)).join(', '))} /> {label(i)}</label>
              ))}
            </fieldset>
          );
        }
        return <TextSlot key={`${s.key}:${v}`} slot={s} value={v} onChange={x => onChange(s.key, x)} />;
      })}
    </div>
  );
}

/** Text and number slots save when the author leaves the field, not on every key press. */
function TextSlot({ slot, value, onChange }) {
  const [v, setV] = useState(value);
  const commit = () => { if (v !== value) onChange(v); };
  return (
    <label>{slot.label}
      {slot.type === 'number'
        ? <input type="number" min={0} value={v} onChange={e => setV(e.target.value)} onBlur={commit} />
        : <textarea rows={2} value={v} onChange={e => setV(e.target.value)} onBlur={commit} />}
    </label>
  );
}
