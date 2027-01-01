// Window position per monitor (HANDOFF Part 9.4, high-DPI row) and the colours of the native window buttons.
// Pure functions: main.cjs feeds them Electron's `screen` displays, so they can be tested without Electron.

/** @typedef {{ x: number, y: number, width: number, height: number }} Rect */
/** @typedef {{ bounds: Rect, workArea: Rect, scaleFactor: number }} Display */
/** @typedef {Rect & { maximized?: boolean }} Saved */
/** @typedef {{ last?: string, displays?: Record<string, Saved> }} WindowState */

const TITLE_BAR = 36;        // height of the custom title bar (CSS --titlebar-h)

/** Display ids change between reboots on Windows, so a monitor is known by its position, size and scaling. @param {Display} d */
function displayKey(d) {
  const b = d.bounds;
  return `${b.x},${b.y} ${b.width}x${b.height} @${d.scaleFactor}`;
}

/** @param {any} r @returns {r is Saved} */
function isRect(r) {
  return !!r && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(r[k])) && r.width > 0 && r.height > 0;
}

/** Fits a rectangle into a work area: no bigger than it, and moved inside it. @param {Rect} r @param {Rect} area */
function fit(r, area) {
  const width = Math.min(Math.round(r.width), area.width);
  const height = Math.min(Math.round(r.height), area.height);
  const x = Math.min(Math.max(Math.round(r.x), area.x), area.x + area.width - width);
  const y = Math.min(Math.max(Math.round(r.y), area.y), area.y + area.height - height);
  return { x, y, width, height };
}

/**
 * Where the window opens: the bounds last used on a monitor that is still there, if its title bar is on screen;
 * otherwise the default size centred on the primary monitor. Never bigger than the work area.
 * @param {WindowState | null | undefined} state @param {Display[]} displays @param {Display} primary
 * @param {{ width: number, height: number }} size
 */
function pickBounds(state, displays, primary, size) {
  const saved = state?.displays || {};
  const order = [state?.last, ...Object.keys(saved).reverse()].filter(Boolean);
  for (const key of order) {
    const r = saved[/** @type {string} */ (key)];
    const d = displays.find(x => displayKey(x) === key);
    if (!d || !isRect(r)) continue;
    // fit() moves a window that hangs off the monitor back inside it, so its title bar can always be grabbed.
    return { ...fit(r, d.workArea), maximized: !!r.maximized };
  }
  const a = primary.workArea;
  const b = fit({ x: a.x + (a.width - size.width) / 2, y: a.y + (a.height - size.height) / 2, width: size.width, height: size.height }, a);
  return { ...b, maximized: false };
}

/**
 * The monitor E2E test windows open on. The author runs them on the second monitor so the main one stays free;
 * `INKWRIGHT_E2E_DISPLAY=primary` keeps them on the main one, and a PC with one monitor (CI) always uses it.
 * @param {Display[]} displays @param {Display} primary @param {string | undefined} choice
 */
function testDisplay(displays, primary, choice) {
  if (choice === 'primary') return primary;
  return displays.find(d => displayKey(d) !== displayKey(primary)) || primary;
}

/**
 * The state after the window moved, resized or was maximized on a monitor.
 * @param {WindowState | null | undefined} state @param {Display} display @param {Rect} bounds @param {boolean} maximized
 * @returns {WindowState}
 */
function remember(state, display, bounds, maximized) {
  const key = displayKey(display);
  const displays = { ...(state?.displays || {}) };
  delete displays[key];   // re-insert so the most recent monitor comes last
  displays[key] = { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, maximized };
  const keys = Object.keys(displays);
  for (const k of keys.slice(0, Math.max(0, keys.length - 8))) delete displays[k];   // keep it small
  return { last: key, displays };
}

// The same colours as --bg / --ink in src/styles/base.css.
const COLORS = { light: ['#f6f3ee', '#2b2622'], sepia: ['#efe5d2', '#3b2f22'], dark: ['#1d1b19', '#e9e3da'] };

/** titleBarOverlay for a shown theme. With Mica the button strip is see-through so the material shows. @param {string} theme @param {boolean} mica */
function overlayFor(theme, mica) {
  const [bg = '', ink = ''] = COLORS[/** @type {keyof typeof COLORS} */ (theme)] || COLORS.light;
  return { color: mica ? '#00000000' : bg, symbolColor: ink, height: TITLE_BAR };
}

/** Mica needs Windows 11 22H2 (build 22621) or newer (Electron docs, backgroundMaterial). @param {string} platform @param {string} release */
function micaSupported(platform, release) {
  if (platform !== 'win32') return false;
  const build = Number(String(release).split('.')[2]);
  return Number.isFinite(build) && build >= 22621;
}

/**
 * The taskbar id. The installed app uses the installer's appId (its shortcut, pins and notifications use it too);
 * a copy started from the project folder (dev, tests) gets its own, or Windows groups both under one button with
 * the name and icon of whichever started first (\"Electron\" with an atom, 2026-12-07).
 * @param {boolean} packaged
 */
const appUserModelId = packaged => (packaged ? 'app.inkwright.desktop' : 'app.inkwright.dev');

module.exports = { pickBounds, testDisplay, remember, displayKey, overlayFor, micaSupported, appUserModelId, TITLE_BAR };
