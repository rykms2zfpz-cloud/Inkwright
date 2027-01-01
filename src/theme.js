// Light, sepia and dark themes (CSS variables in styles/base.css), plus System, which follows Windows.

export const THEMES = [
  { id: 'system', label: 'System (follows Windows)' },
  { id: 'light', label: 'Light' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'dark', label: 'Dark' },
];

const FIXED = ['light', 'sepia', 'dark'];

/** The theme to show. @param {string | undefined} setting @param {boolean} prefersDark */
export function resolveTheme(setting, prefersDark) {
  if (setting && FIXED.includes(setting)) return setting;
  return prefersDark ? 'dark' : 'light';
}

/** What Electron's nativeTheme.themeSource should be, so the title bar and menus match. @param {string | undefined} setting */
export function nativeSource(setting) {
  if (setting === 'dark') return 'dark';
  if (setting === 'light' || setting === 'sepia') return 'light';
  return 'system';
}

const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
let current = 'system';

/** Shows a theme setting now and keeps System in step with Windows. @param {string | undefined} setting */
export function applyTheme(setting) {
  current = setting || 'system';
  document.documentElement.dataset.theme = resolveTheme(current, !!media?.matches);
}

media?.addEventListener('change', () => applyTheme(current));
