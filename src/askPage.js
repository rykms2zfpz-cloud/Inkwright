import { useEffect } from 'react';

// Ctrl+K asks a page to show something (ADR 145): a character's stats in a chapter, a name in the graph. The page may not
// be open yet, so the request waits for it, but not for long: a page opened later for another reason must not jump.
const EVENT = 'inkwright:ask', WAIT = 10000;
/** @type {{ page: string, at: number, what: any } | null} */
let wanted = null;

/** @param {string} page @param {any} what */
export function askPage(page, what) { wanted = { page, what, at: Date.now() }; window.dispatchEvent(new Event(EVENT)); }

/** Runs `show` once for a request to this page, as soon as `ready`. @param {string} page @param {boolean} ready @param {(what: any) => void} show */
export function useAsked(page, ready, show) {
  useEffect(() => {
    const look = () => {
      if (!ready || wanted?.page !== page) return;
      const { what, at } = wanted;
      wanted = null;
      if (Date.now() - at < WAIT) show(what);
    };
    look();
    window.addEventListener(EVENT, look);
    return () => window.removeEventListener(EVENT, look);
  });
}
