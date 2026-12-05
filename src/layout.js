// Ultrawide mode (HANDOFF 0.3 and the author's answer to Part 14 #12) and the UI size setting.
// Sizes are CSS pixels of the window's content, so the UI size setting is already taken into account.

export const LAYOUTS = [
  { id: 'auto', label: 'Automatic' },
  { id: 'on', label: 'Ultrawide' },
  { id: 'off', label: 'Normal' },
];

/** Scales the whole interface (Electron zoom factor). */
export const UI_SIZES = [0.9, 1, 1.1, 1.25, 1.4, 1.5];

const AUTO_MIN_WIDTH = 2560;
const AUTO_MIN_ASPECT = 2.1;
const FALLBACK_WIDTH = 2200;   // below this the four columns don't fit, whatever the setting says

/** @param {string | undefined} setting 'auto' | 'on' | 'off' @param {number} width @param {number} height */
export function isUltrawide(setting, width, height) {
  if (width < FALLBACK_WIDTH || setting === 'off') return false;
  if (setting === 'on') return true;
  return width >= AUTO_MIN_WIDTH && width / Math.max(1, height) >= AUTO_MIN_ASPECT;
}
