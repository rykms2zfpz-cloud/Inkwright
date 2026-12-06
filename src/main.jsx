import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { call } from './api.js';

// Errors in the window become crash reports (redacted and kept on this PC, M11). Browser noise that is not a bug
// (a ResizeObserver loop) is left out.
const report = (/** @type {any} */ e) => {
  const message = String(e?.message || e || 'error');
  if (/ResizeObserver loop/.test(message)) return;
  call('crash.report', { name: e?.name ? String(e.name) : '', message, stack: String(e?.stack || '') }).catch(() => {});
};
window.addEventListener('error', ev => report(ev.error || ev.message));
window.addEventListener('unhandledrejection', ev => report(ev.reason));

createRoot(document.getElementById('root')).render(<App />);
