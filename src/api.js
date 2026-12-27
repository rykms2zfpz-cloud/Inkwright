import { local } from './edition.js';

// Thin wrapper over the preload bridge. `call('novel.read', rel)` → main process.
export async function call(name, ...args) {
  const r = await window.inkwright.invoke(name, args);
  if (!r.ok) throw Object.assign(new Error(local(r.error)), { code: r.code, cancelled: !!r.cancelled });
  return r.value;
}
export const on = (channel, fn) => window.inkwright.on(channel, fn);
export const sid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Runs a streaming call: onToken gets text as it arrives. Returns {promise, cancel}. */
export function streamCall(name, args, onToken) {
  const id = sid();
  const off = on('stream', d => { if (d.id === id) onToken?.(d.token); });
  const promise = call(name, ...args.map(a => (a === '$sid' ? id : a))).finally(off);
  return { promise, cancel: () => call('stream.cancel', id) };
}

export const fmt = n => (Number(n) || 0).toLocaleString('en');
export const ago = d => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(d).toLocaleDateString();
};
