import { test, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { pickBounds, testDisplay, remember, displayKey, overlayFor, micaSupported, appUserModelId } = require('../electron/core/windowState.cjs');

// The author's two monitors (HANDOFF NEXT-SESSION): ultrawide main at x 0, portrait to the left.
const main = { bounds: { x: 0, y: 0, width: 3440, height: 1440 }, workArea: { x: 0, y: 0, width: 3440, height: 1392 }, scaleFactor: 1 };
const portrait = { bounds: { x: -1080, y: -480, width: 1080, height: 1920 }, workArea: { x: -1080, y: -480, width: 1080, height: 1872 }, scaleFactor: 1 };
const laptop150 = { bounds: { x: 0, y: 0, width: 1280, height: 720 }, workArea: { x: 0, y: 0, width: 1280, height: 680 }, scaleFactor: 1.5 };
const DEFAULT = { width: 1440, height: 920 };

test('no saved state: the default size, centred on the primary monitor', () => {
  const b = pickBounds({}, [main, portrait], main, DEFAULT);
  expect(b).toEqual({ x: 1000, y: 236, width: 1440, height: 920, maximized: false });
});

test('E2E windows open on the second monitor unless told otherwise; one monitor means the primary', () => {
  expect(testDisplay([main, portrait], main, undefined)).toBe(portrait);
  expect(testDisplay([portrait, main], main, '')).toBe(portrait);
  expect(testDisplay([main, portrait], main, 'primary')).toBe(main);
  expect(testDisplay([main], main, undefined)).toBe(main);
  const b = pickBounds(null, [portrait], portrait, DEFAULT);
  expect(b.x).toBeGreaterThanOrEqual(-1080);
  expect(b.x + b.width).toBeLessThanOrEqual(0);
});

test('bounds are remembered per display and the last display wins', () => {
  let s = remember({}, portrait, { x: -1000, y: -400, width: 1000, height: 1700 }, false);
  s = remember(s, main, { x: 100, y: 50, width: 2000, height: 1200 }, true);
  expect(Object.keys(s.displays)).toEqual([displayKey(portrait), displayKey(main)]);
  expect(pickBounds(s, [main, portrait], main, DEFAULT)).toEqual({ x: 100, y: 50, width: 2000, height: 1200, maximized: true });
  s = remember(s, portrait, { x: -1000, y: -400, width: 1000, height: 1700 }, false);
  expect(pickBounds(s, [main, portrait], main, DEFAULT)).toEqual({ x: -1000, y: -400, width: 1000, height: 1700, maximized: false });
});

test('a window saved on a monitor that is gone opens on screen, not off it', () => {
  const s = remember({}, portrait, { x: -1000, y: -400, width: 1000, height: 1700 }, false);
  const b = pickBounds(s, [main], main, DEFAULT);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(3440);
});

test('a saved window whose title bar is off screen is moved back', () => {
  const s = remember({}, main, { x: 3400, y: 1380, width: 1400, height: 900 }, false);
  const b = pickBounds(s, [main], main, DEFAULT);
  expect(b.x + b.width).toBeLessThanOrEqual(3440);
  expect(b.y + 40).toBeLessThanOrEqual(1392);
});

test('the window never opens bigger than the work area (small laptop at 150% scaling)', () => {
  const b = pickBounds({}, [laptop150], laptop150, DEFAULT);
  expect(b.width).toBeLessThanOrEqual(1280);
  expect(b.height).toBeLessThanOrEqual(680);
  expect(b.x).toBeGreaterThanOrEqual(0);
});

test('the same monitor at another scaling counts as another display', () => {
  expect(displayKey(main)).not.toBe(displayKey({ ...main, scaleFactor: 1.25 }));
});

test('damaged saved state is ignored', () => {
  expect(pickBounds({ last: 'x', displays: { x: { x: 'a' } } }, [main], main, DEFAULT).width).toBe(1440);
  expect(pickBounds(/** @type {any} */ (null), [main], main, DEFAULT).width).toBe(1440);
});

test('the window buttons match the theme; with Mica their background is see-through', () => {
  expect(overlayFor('dark', false)).toEqual({ color: '#1d1b19', symbolColor: '#e9e3da', height: 36 });
  expect(overlayFor('light', false).color).toBe('#f6f3ee');
  expect(overlayFor('sepia', false).color).toBe('#efe5d2');
  expect(overlayFor('dark', true).color).toBe('#00000000');
});

test('Mica only on Windows 11 22H2 (build 22621) and newer', () => {
  expect(micaSupported('win32', '10.0.26300')).toBe(true);
  expect(micaSupported('win32', '10.0.22621')).toBe(true);
  expect(micaSupported('win32', '10.0.22000')).toBe(false);
  expect(micaSupported('win32', '10.0.19045')).toBe(false);
  expect(micaSupported('linux', '6.8.0')).toBe(false);
});

test('the installed app and developer or test copies get different taskbar ids, so Windows never groups them under one button', () => {
  expect(appUserModelId(true)).toBe('app.inkwright.desktop');   // the installer's appId: shortcut, notifications, pinning
  expect(appUserModelId(false)).toBe('app.inkwright.dev');
});
