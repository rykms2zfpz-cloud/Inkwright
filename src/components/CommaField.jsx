import { useState } from 'react';

const split = (/** @type {string} */ t) => t.split(',').map(x => x.trim()).filter(Boolean);

/**
 * A list written with commas. What is typed stays as typed, so "Mara of the Ash, " keeps its spaces and its comma;
 * the list behind it is always tidy.
 * @param {{ value: string[], onChange: (list: string[]) => void, placeholder?: string }} props
 */
export function CommaField({ value, onChange, placeholder }) {
  const [typed, setTyped] = useState(/** @type {string | null} */ (null)), tidy = value.join(', ');
  const shown = typed !== null && split(typed).join(', ') === tidy ? typed : tidy;
  return <input value={shown} placeholder={placeholder} onBlur={() => setTyped(null)} onChange={e => { setTyped(e.target.value); onChange(split(e.target.value)); }} />;
}
