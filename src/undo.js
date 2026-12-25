// Undo on the pages outside the editor (ADR 151). The main process keeps the steps; here are the keys and the signal to read again.
import { useEffect, useEffectEvent } from 'react';

/** The pages where Ctrl+Z takes back the last change. The editor and the story cards have an undo of their own. */
export const UNDO_PAGES = new Set(['roadmap', 'outline', 'cast', 'powers', 'world', 'graph', 'revise', 'notes']);

/** Does a key belong to the text being typed? @param {any} el */
const typing = el => !!el && (/^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|range|color)$/.test(el.type)) || !!el.isContentEditable);

/**
 * What a key press asks for. @param {{ key: string, ctrlKey: boolean, shiftKey: boolean, altKey: boolean, metaKey: boolean, target?: any }} e
 * @param {string} page @returns {'undo' | 'again' | null}
 */
export function undoKey(e, page) {
  if (!e.ctrlKey || e.altKey || e.metaKey || !UNDO_PAGES.has(page) || typing(e.target)) return null;
  const k = e.key.toLowerCase();
  if (k === 'z') return e.shiftKey ? 'again' : 'undo';
  return k === 'y' && !e.shiftKey ? 'again' : null;
}

/** @type {((again: boolean) => string | null) | null} */
let own = null;

/** A page with changes that are not saved yet takes those back first. @param {(again: boolean) => string | null} step says what it did, or null when it has nothing */
export function useOwnUndo(step) {
  const go = useEffectEvent((/** @type {boolean} */ again) => step(again));
  useEffect(() => { const f = (/** @type {boolean} */ again) => go(again); own = f; return () => { if (own === f) own = null; }; }, []);
}
/** @param {boolean} again */
export const ownStep = again => own?.(again) || null;

const SIGNAL = 'inkwright:undone';
export const tellUndone = () => window.dispatchEvent(new Event(SIGNAL));

/** Runs when a change was undone or done again: the page reads its data anew. @param {() => void} read */
export function useUndone(read) {
  const go = useEffectEvent(() => read());
  useEffect(() => { const f = () => go(); window.addEventListener(SIGNAL, f); return () => window.removeEventListener(SIGNAL, f); }, []);
}
