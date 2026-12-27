// Back and Forward through the pages (ADR 152), like in a browser: which page, what was open on it and how far it was scrolled.
import { useEffect } from 'react';
import { MAC, command } from './edition.js';
import { useAsked } from './askPage.js';

const MOST = 60;

/** @typedef {{ page: string, spot?: any, scroll?: { at: string, n: number, top: number, left: number }[] }} Visit */

/** The visited pages. @param {string} page */
export function visits(page) {
  let list = /** @type {Visit[]} */ ([{ page }]), i = 0;
  const now = () => /** @type {Visit} */ (list[i]);
  return {
    get now() { return now(); },
    get back() { return i > 0; },
    get on() { return i < list.length - 1; },
    /** Remembers where the author is on this page, before leaving it. @param {Partial<Visit>} where */
    keep(where) { list[i] = { ...now(), ...where }; },
    /** A page is opened: what was ahead is gone. `anew`: also when it is the same page, for something else on it. @param {string} next @param {boolean} [anew] */
    go(next, anew = false) {
      if (next === now().page && !anew) return;
      list = [...list.slice(0, i + 1), { page: next }].slice(-MOST); i = list.length - 1;
    },
    /** One page back (-1) or forward (1). @param {number} by @returns {Visit | null} */
    step(by) { if (!list[i + by]) return null; i += by; return now(); },
    /** Another novel: its pages are its own. @param {string} next */
    reset(next) { list = [{ page: next }]; i = 0; },
  };
}

/** What each page last showed, until another novel is opened. @type {Map<string, any>} */
const spots = new Map();
export const spotOf = (/** @type {string} */ page) => spots.get(page);
export const forgetSpots = () => spots.clear();

/**
 * A page says what is open on it, and opens it again when the author comes back.
 * @param {string} page @param {any} spot plain data @param {boolean} ready @param {(spot: any) => void} show
 */
export function useSpot(page, spot, ready, show) {
  const said = JSON.stringify(spot);
  useEffect(() => { spots.set(page, JSON.parse(said)); }, [page, said]);
  useAsked(`${page}/spot`, ready, show);
}

const all = (/** @type {Element} */ root, /** @type {string} */ at) => [...(root.matches(at) ? [root] : []), ...root.querySelectorAll(at)];

/** What stands scrolled in `root`, by its classes, so it is found again when the page is drawn anew. @param {Element} root */
export function scrolled(root) {
  const out = /** @type {NonNullable<Visit['scroll']>} */ ([]);
  for (const el of all(root, '*')) {
    if (el.scrollTop < 2 && el.scrollLeft < 2) continue;
    const at = where(el);
    out.push({ at, n: all(root, at).indexOf(el), top: el.scrollTop, left: el.scrollLeft });
  }
  return out;
}
const where = (/** @type {Element} */ el) => el.tagName.toLowerCase() + [...el.classList].filter(c => /^[a-z][\w-]*$/i.test(c)).map(c => `.${c}`).join('');

/**
 * Scrolls back. The page loads its data first, so it tries for a moment, and stops as soon as the author does something.
 * @param {Element} root @param {NonNullable<Visit['scroll']>} scroll @returns {() => void} stops it
 */
export function scrollBack(root, scroll) {
  let left = scroll, tries = 0;
  const once = () => {
    left = left.filter(s => {
      const el = all(root, s.at)[s.n];
      if (!el) return true;
      el.scrollTo({ top: s.top, left: s.left, behavior: 'instant' });
      return Math.abs(el.scrollTop - s.top) > 2 || Math.abs(el.scrollLeft - s.left) > 2;
    });
    if (!left.length || ++tries > 40) stop();
  };
  const timer = setInterval(once, 50), ends = ['wheel', 'pointerdown', 'keydown'];
  const stop = () => { clearInterval(timer); for (const e of ends) window.removeEventListener(e, stop, true); };
  for (const e of ends) window.addEventListener(e, stop, true);
  once();
  return stop;
}

/** Alt+Left and Alt+Right (on a Mac ⌘[ and ⌘]: there Alt+arrow moves by a word), or the side buttons of the mouse. @param {any} e a keydown or mouseup @param {boolean} [mac] @returns {-1 | 0 | 1} */
export function stepOf(e, mac = MAC) {
  if (e.type === 'keydown' && mac) return command(e, mac) && !e.shiftKey && !e.altKey ? (e.key === '[' ? -1 : e.key === ']' ? 1 : 0) : 0;
  if (e.type === 'keydown') return e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey ? (e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0) : 0;
  return e.button === 3 ? -1 : e.button === 4 ? 1 : 0;
}
