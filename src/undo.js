// Undo on the pages outside the editor (ADR 151). The main process keeps the steps; here are the keys and the signal to read again.
import { useContext, useEffect, useEffectEvent } from 'react';
import { MAC, command } from './edition.js';
import { typing } from './keys.js';
import { Pane } from './pane.js';

/** The pages where Ctrl+Z takes back the last change. The editor and the story cards have an undo of their own. */
export const UNDO_PAGES = new Set(['roadmap', 'outline', 'cast', 'powers', 'world', 'graph', 'revise', 'notes']);

/**
 * What a key press asks for. @param {{ key: string, ctrlKey: boolean, shiftKey: boolean, altKey: boolean, metaKey: boolean, target?: any }} e
 * @param {string} page @param {boolean} [mac] @returns {'undo' | 'again' | null}
 */
export function undoKey(e, page, mac = MAC) {
  if (!command(e, mac) || e.altKey || !UNDO_PAGES.has(page) || typing(e.target)) return null;
  const k = e.key.toLowerCase();
  if (k === 'z') return e.shiftKey ? 'again' : 'undo';
  return k === 'y' && !e.shiftKey ? 'again' : null;
}

/** @type {{ page: string, step: (again: boolean) => string | null } | null} */
let own = null;

/** A page with changes that are not saved yet takes those back first. @param {string} page @param {(again: boolean) => string | null} step says what it did, or null when it has nothing */
export function useOwnUndo(page, step) {
  const go = useEffectEvent((/** @type {boolean} */ again) => step(again));
  useEffect(() => { const f = { page, step: (/** @type {boolean} */ again) => go(again) }; own = f; return () => { if (own === f) own = null; }; }, [page]);
}
/** @param {boolean} again @param {string} [page] the page the author is on */
export const ownStep = (again, page) => (own && own.page === page ? own.step(again) : null);

const SIGNAL = 'inkwright:undone';
/** @param {string} [side] only the page on this side ('main' or 'beside'), when two stand next to each other */
export const tellUndone = side => window.dispatchEvent(new CustomEvent(SIGNAL, { detail: side }));

/** Runs when a change was undone or done again, or made on the page beside it: the page reads its data anew. @param {() => void} read */
export function useUndone(read) {
  const go = useEffectEvent(() => read()), here = useContext(Pane);
  useEffect(() => { const f = (/** @type {any} */ e) => { if (!e.detail || e.detail === here) go(); }; window.addEventListener(SIGNAL, f); return () => window.removeEventListener(SIGNAL, f); }, [here]);
}
