// Saving before something closes (ADR 064). A view with unsaved text registers a saver; closing the novel, and the main
// process before it closes the window or starts an update, run them all first.
import { call, on } from './api.js';

/** @type {Set<() => Promise<any>>} */
const savers = new Set();

/** @param {() => Promise<any>} fn @returns {() => void} */
export function onFlush(fn) { savers.add(fn); return () => { savers.delete(fn); }; }

export const flushAll = () => Promise.allSettled([...savers].map(f => f()));

/** Answers the main process's "save now" even when no page is open, so closing never waits for nothing. */
export const answerFlush = () => on('flush', (/** @type {number} */ id) => { flushAll().then(() => call('window.flushed', id)); });
