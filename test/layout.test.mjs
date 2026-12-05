import { test, expect } from 'vitest';
import { isUltrawide, LAYOUTS, UI_SIZES } from '../src/layout.js';

test('Automatic: ultrawide on a 3440×1440 monitor, normal on 1920×1080 and on the portrait monitor', () => {
  expect(isUltrawide('auto', 3440, 1392)).toBe(true);
  expect(isUltrawide('auto', 1920, 1040)).toBe(false);
  expect(isUltrawide('auto', 1080, 1872)).toBe(false);
});

test('Automatic needs both width (≥ 2560) and a wide shape (≥ 2.1 : 1)', () => {
  expect(isUltrawide('auto', 2560, 1200)).toBe(true);
  expect(isUltrawide('auto', 2559, 1000)).toBe(false);
  expect(isUltrawide('auto', 2800, 1600)).toBe(false);
});

test('a manual choice sticks, but a window narrower than ~2200 px always falls back to the normal layout', () => {
  expect(isUltrawide('on', 2400, 1300)).toBe(true);
  expect(isUltrawide('on', 2199, 900)).toBe(false);
  expect(isUltrawide('off', 3440, 1392)).toBe(false);
  expect(isUltrawide(undefined, 3440, 1392)).toBe(true);
});

test('choices for Settings and the status bar', () => {
  expect(LAYOUTS.map(l => l.id)).toEqual(['auto', 'on', 'off']);
  expect(UI_SIZES).toContain(1);
  expect(Math.min(...UI_SIZES)).toBeGreaterThanOrEqual(0.9);
});
