import { test, expect } from 'vitest';
import { resolveTheme, nativeSource, THEMES } from '../src/theme.js';

test('System follows Windows: dark when Windows is dark, light otherwise', () => {
  expect(resolveTheme('system', true)).toBe('dark');
  expect(resolveTheme('system', false)).toBe('light');
});

test('a chosen theme wins over Windows', () => {
  expect(resolveTheme('dark', false)).toBe('dark');
  expect(resolveTheme('light', true)).toBe('light');
  expect(resolveTheme('sepia', true)).toBe('sepia');
});

test('an unknown or missing value falls back to System', () => {
  expect(resolveTheme(undefined, true)).toBe('dark');
  expect(resolveTheme('neon', false)).toBe('light');
});

test('the window frame and menus match (Electron nativeTheme.themeSource)', () => {
  expect(nativeSource('system')).toBe('system');
  expect(nativeSource('dark')).toBe('dark');
  expect(nativeSource('sepia')).toBe('light');
  expect(nativeSource(undefined)).toBe('system');
  expect(THEMES.map(t => t.id)).toEqual(['system', 'light', 'sepia', 'dark']);
});
