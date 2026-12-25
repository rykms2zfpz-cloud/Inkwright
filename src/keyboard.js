// Keyboard-only use (HANDOFF 7.2 M3 "done when"): every clickable thing is reachable with Tab, and F6 jumps between
// the main areas of the window, as in other Windows apps.

/**
 * Spread on a non-button element that has an onClick: puts it in the Tab order, and Enter or Space click it.
 * (`<div {...asButton} onClick={…}>`)
 */
export const asButton = {
  role: 'button',
  tabIndex: 0,
  /** @param {{ key: string, target: unknown, currentTarget: any, preventDefault: () => void }} e */
  onKeyDown: e => {
    if (e.target !== e.currentTarget) return;   // a real button inside handles its own keys
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); }
  },
};

/** The main areas, in F6 order. Each is marked with data-region="…" in the markup. */
export const REGIONS = ['nav', 'binder', 'page', 'inspector', 'beside', 'dock'];

/**
 * The area F6 (or Shift+F6) moves to.
 * @param {string[]} present areas open right now, in REGIONS order @param {string | null} current @param {boolean} back
 */
export function nextRegion(present, current, back) {
  if (!present.length) return null;
  const i = current ? present.indexOf(current) : -1;
  if (i < 0) return present[back ? present.length - 1 : 0];
  return present[(i + (back ? present.length - 1 : 1)) % present.length];
}
