// Two pages side by side (ADR 162): which page goes where. The first page is the one the menu and Back know; `beside` stands to its right.
import { createContext } from 'react';
import { PAGES } from './menu.js';

/** Which of the two a component stands in: 'main' or 'beside'. */
export const Pane = createContext('main');

/** @typedef {{ main: string, beside: string }} Pair `beside` is '' while there is one page */
const known = new Set(PAGES.map(p => p.id));
/** Only pages of the open novel stand side by side. @param {string} id */
export const canPair = id => known.has(id);

/** The page that helps most next to another one. @type {Record<string, string>} */
const PARTNER = { write: 'outline', world: 'roadmap', roadmap: 'world', graph: 'cast' };
/** @param {string} main */
export const partner = main => PARTNER[main] || 'write';

/**
 * Something on a page opens another page: it appears on the other side, so what was clicked stays in view. A page that is open already is used where it is.
 * @param {Pair} now @param {string} from 'main' or 'beside', or '' for a message or a search, which stand on neither side
 * @param {string} to @returns {Pair}
 */
export function chosen(now, from, to) {
  if (!now.beside || !known.has(to)) return { ...now, main: to };
  if (to === now.main || to === now.beside) return now;
  return from === 'main' ? { ...now, beside: to } : { ...now, main: to };
}

/** The menu (or Back) opens a page: always as the first one. Was it the other one, they change places. @param {Pair} now @param {string} to @returns {Pair} */
export function opened(now, to) {
  if (to !== now.beside) return { ...now, main: to };
  return { main: to, beside: known.has(now.main) && now.main !== to ? now.main : partner(to) };
}
