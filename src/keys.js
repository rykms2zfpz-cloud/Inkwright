/** Does a key belong to the text being typed? @param {any} el */
export const typing = el => !!el && (/^(TEXTAREA|SELECT)$/.test(el.tagName) || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|range|color)$/.test(el.type)) || !!el.isContentEditable);

/**
 * For the keys of one page (A, B, 1–9, Enter), which listen on the whole window: true when the press is not meant for them.
 * It was typed into a text or the chapter, has Ctrl, Alt or Win, was used by something else, or happened on the other of
 * two pages side by side. @param {any} e @param {string} here the side the listener stands on: 'main' or 'beside' (Pane)
 */
export function notMine(e, here) {
  if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || typing(e.target)) return true;
  const side = e.target?.closest?.('[data-region="page"], [data-region="beside"]')?.dataset.region;
  return !!side && side !== (here === 'beside' ? 'beside' : 'page');
}
