// Resizable side panel ("inspector", HANDOFF 8.1 and 17.6): its width is remembered per view.

export const MIN_WIDTH = 260;
const STEP = 16;

/** @param {number} width @param {number} windowWidth @returns {number | null} */
export function clampWidth(width, windowWidth) {
  if (!Number.isFinite(width)) return null;
  const max = Math.max(MIN_WIDTH, Math.floor(windowWidth / 2));
  return Math.round(Math.min(max, Math.max(MIN_WIDTH, width)));
}

/** @param {Record<string, number>} widths @param {string} view @returns {number | null} */
export function widthFor(widths, view) {
  const w = widths && typeof widths === 'object' ? widths[view] : undefined;
  return Number.isFinite(w) ? /** @type {number} */ (w) : null;
}

/** @param {Record<string, number>} widths @param {string} view @param {number} width */
export function withWidth(widths, view, width) {
  return { ...(widths && typeof widths === 'object' ? widths : {}), [view]: Math.round(width) };
}

/** The panel sits on the right, so moving its edge left makes it wider. @param {number} width @param {string} key */
export function keyStep(width, key) {
  if (key === 'ArrowLeft') return width + STEP;
  if (key === 'ArrowRight') return width - STEP;
  return null;
}
