import { useState } from 'react';

/**
 * The first entries of a list, and a button for the rest. A long novel has a thousand events: drawing them all makes a page slow,
 * and nobody reads them in one go. A list that is only a little longer is shown whole.
 * @template T @param {{ items: T[], first?: number, children: (item: T, i: number) => import('react').ReactNode }} props
 */
export default function LongList({ items, first = 60, children }) {
  const [all, setAll] = useState(false), long = items.length > first * 1.25;
  return <>
    {(long && !all ? items.slice(0, first) : items).map(children)}
    {long && <button type="button" className="link small" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show only the first ${first}` : `Show all ${items.length.toLocaleString()}`}</button>}
  </>;
}
