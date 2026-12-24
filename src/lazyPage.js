import { createElement, lazy, useState } from 'react';

/**
 * A page of the app that loads on demand (ADR 125). React keeps the loading placeholder on
 * screen for 300 ms once it has shown it, however fast the page arrives; so the app loads a page first and then switches to it (`pageSwitch`).
 * @param {() => Promise<{ default: import('react').ComponentType<any> }>} load
 */
export function lazyPage(load) {
  /** @type {import('react').ComponentType<any> | null} */
  let ready = null;
  /** @type {Promise<{ default: import('react').ComponentType<any> }> | null} */
  let asked = null;
  const preload = () => (asked ??= load().then(m => { ready = m.default; return m; }, e => { asked = null; throw e; }));
  const Later = lazy(preload);
  /** @param {any} props */
  function Page(props) {
    // chosen once: switching from Later to the page itself would start the page anew and lose what was typed in it
    const [Shown] = useState(() => ready || Later);
    return createElement(Shown, props);
  }
  return Object.assign(Page, { preload, isReady: () => !!ready });
}

/**
 * Switches to a view once its page has arrived; until then the old one stays. The last view asked for wins. A page that
 * can't load is shown anyway, so that the error appears as before.
 * @param {Record<string, { preload: () => Promise<unknown>, isReady: () => boolean }>} pages @param {(view: string) => void} show
 */
export function pageSwitch(pages, show) {
  let last = 0;
  return (/** @type {string} */ view) => {
    const mine = ++last, page = pages[view];
    if (!page || page.isReady()) { show(view); return; }
    const go = () => { if (mine === last) show(view); };
    page.preload().then(go, go);
  };
}
