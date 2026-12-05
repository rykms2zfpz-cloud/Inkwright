// Focus mode (HANDOFF 8.1): F11 or Ctrl+. hides everything except the page; Esc leaves it.

/**
 * What a key press does to focus mode, or null when it isn't a focus-mode key.
 * @param {{ key: string, ctrlKey: boolean, shiftKey: boolean, altKey: boolean, metaKey: boolean }} e
 * @param {boolean} on whether focus mode is on now
 * @returns {{ focus: boolean, fullscreen: boolean } | null}
 */
export function focusKey(e, on) {
  const mods = e.ctrlKey || e.shiftKey || e.altKey || e.metaKey;
  if (e.key === 'F11' && !mods) return on ? { focus: false, fullscreen: false } : { focus: true, fullscreen: true };
  if (e.key === '.' && e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey) return { focus: !on, fullscreen: false };
  if (e.key === 'Escape' && on) return { focus: false, fullscreen: false };
  return null;
}
