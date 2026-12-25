import { call } from './api.js';

/** Errors in the window become crash reports, redacted and kept on this PC (M11). Browser noise that is not a bug (a ResizeObserver loop) is left out. @param {any} e */
export const report = e => {
  const message = String(e?.message || e || 'error');
  if (/ResizeObserver loop/.test(message)) return;
  call('crash.report', { name: e?.name ? String(e.name) : '', message, stack: String(e?.stack || '') }).catch(() => {});
};
