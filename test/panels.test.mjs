import { test, expect } from 'vitest';
import { clampWidth, widthFor, withWidth, keyStep, MIN_WIDTH } from '../src/panels.js';

test('the side panel is at least 260 px and at most half the window (HANDOFF 17.6)', () => {
  expect(MIN_WIDTH).toBe(260);
  expect(clampWidth(100, 1600)).toBe(260);
  expect(clampWidth(500, 1600)).toBe(500);
  expect(clampWidth(1200, 1600)).toBe(800);
  expect(clampWidth(400, 400)).toBe(260);   // a tiny window still gets a usable panel
  expect(clampWidth(Number.NaN, 1600)).toBeNull();
});

test('each view remembers its own width', () => {
  let w = withWidth({}, 'write', 420.6);
  w = withWidth(w, 'roadmap', 520);
  expect(w).toEqual({ write: 421, roadmap: 520 });
  expect(widthFor(w, 'write')).toBe(421);
  expect(widthFor(w, 'notes')).toBeNull();
  expect(widthFor(/** @type {any} */ ('broken'), 'write')).toBeNull();
});

test('keyboard: ← widens the panel (its edge moves left), → narrows it, by 16 px', () => {
  expect(keyStep(400, 'ArrowLeft')).toBe(416);
  expect(keyStep(400, 'ArrowRight')).toBe(384);
  expect(keyStep(400, 'Enter')).toBeNull();
});
