import { useEffect, useEffectEvent, useState } from 'react';
import Icon from './Icon.jsx';

const typing = (/** @type {any} */ el) => !!el?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"], dialog');

/**
 * Whether the cards of a board may be moved (ADR 153). They are locked whenever the page opens, so a drag moves the
 * picture and never a card by accident; the button or E unlocks them. @param {boolean} on the board is on screen @returns {[boolean, (free: boolean) => void]}
 */
export function useLock(on) {
  const [free, setFree] = useState(false);
  const key = useEffectEvent((/** @type {KeyboardEvent} */ e) => {
    if (e.key.toLowerCase() !== 'e' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.repeat || typing(e.target) || document.querySelector('dialog[open], [aria-modal="true"]')) return;
    e.preventDefault();
    setFree(!free);
  });
  useEffect(() => {
    if (!on) return undefined;
    const press = (/** @type {KeyboardEvent} */ e) => key(e);
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, [on]);
  return [free, setFree];
}

/** @param {{ free: boolean, setFree: (free: boolean) => void, what?: string }} props */
export default function BoardLock({ free, setFree, what = 'Cards' }) {
  return <button type="button" className={`small board-lock${free ? ' on' : ''}`} aria-pressed={free} data-tour="board-lock" onClick={() => setFree(!free)}
    title={free ? `${what} move when you drag them. Press E to lock them again.` : `Dragging moves the picture only. Press E to move ${what.toLowerCase()}.`}><Icon name={free ? 'unlock' : 'lock'} /> {free ? `${what} can move` : `${what} locked`}</button>;
}
