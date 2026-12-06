import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { MIN_WIDTH, clampWidth, keyStep, widthFor, withWidth } from '../panels.js';

const KEY = 'panel.widths';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } };

/**
 * The remembered side-panel width of one view. `style` goes on the view's grid container (sets --inspector-w);
 * it is left out in Ultrawide mode, where the column shares are fixed (HANDOFF 17.6).
 * @param {string} view @param {boolean} [enabled]
 */
export function usePanelWidth(view, enabled = true) {
  const [widths, setWidths] = useState(load);
  const stored = widthFor(widths, view);
  const set = useCallback((/** @type {number | null} */ w) => setWidths(ws => {
    let next;
    if (w == null) { next = { ...ws }; delete next[view]; }
    else { const c = clampWidth(w, window.innerWidth); if (c == null) return ws; next = withWidth(ws, view, c); }
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  }), [view]);
  const width = stored == null ? null : clampWidth(stored, window.innerWidth);
  const style = enabled && width ? /** @type {any} */ ({ '--inspector-w': `${width}px` }) : undefined;
  return { width, set, style, sized: enabled && !!width };
}

/** Drag handle on the left edge of a side panel. Keyboard: ←/→ by 16 px; double-click or Home resets. */
export default function Resizer({ panel }) {
  const start = useRef(null);
  const [dragging, setDragging] = useState(false);
  // a focusable separator must say its value (WCAG 4.1.2, M11 axe): measure the panel while it has no stored width
  const ref = useRef(null);
  const [measured, setMeasured] = useState(MIN_WIDTH);
  useLayoutEffect(() => { const p = ref.current?.parentElement; if (p) setMeasured(Math.round(p.getBoundingClientRect().width) || MIN_WIDTH); }, [panel.width]);
  const current = (/** @type {HTMLElement} */ el) => panel.width ?? el.parentElement.getBoundingClientRect().width;
  return (
    <div ref={ref} className={`resizer${dragging ? ' on' : ''}`} role="separator" aria-orientation="vertical" aria-label="Panel width"
      aria-valuenow={panel.width ?? measured} aria-valuemin={MIN_WIDTH} aria-valuemax={Math.max(MIN_WIDTH, Math.floor(window.innerWidth / 2))} tabIndex={0} title="Drag to resize · double-click to reset"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); start.current = { x: e.clientX, w: current(e.currentTarget) }; setDragging(true); }}
      onPointerMove={e => { if (start.current) panel.set(start.current.w + (start.current.x - e.clientX)); }}
      onPointerUp={() => { start.current = null; setDragging(false); }}
      onDoubleClick={() => panel.set(null)}
      onKeyDown={e => {
        if (e.key === 'Home') { e.preventDefault(); panel.set(null); return; }
        const w = keyStep(current(e.currentTarget), e.key);
        if (w != null) { e.preventDefault(); panel.set(w); }
      }} />
  );
}
