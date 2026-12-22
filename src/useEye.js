import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Turning and coming closer, for the globe and the galaxy: drag, wheel, arrow keys, + and −. `props` go on the canvas.
 * @param {{ yaw: number, pitch: number, zoom: number }} start @param {{ min: number, max: number, low: number, high: number }} limit zoom from–to, pitch from–to
 */
export function useEye(start, limit) {
  const [eye, setEye] = useState(start);
  const drag = useRef(/** @type {{ x: number, y: number, moved: boolean } | null} */ (null));
  const { min, max, low, high } = limit;
  const move = useCallback((/** @type {number} */ dx, /** @type {number} */ dy, /** @type {number} */ k = 1) => setEye(e => ({ yaw: e.yaw + dx / e.zoom, pitch: Math.min(high, Math.max(low, e.pitch + dy / e.zoom)), zoom: Math.min(max, Math.max(min, e.zoom * k)) })), [min, max, low, high]);
  const box = useRef(/** @type {HTMLElement | null} */ (null));
  const ref = useRef(move);
  useEffect(() => { ref.current = move; }, [move]);
  // React listens to the wheel passively, and then the page would scroll too
  const wheel = useCallback((/** @type {WheelEvent} */ e) => { e.preventDefault(); ref.current(0, 0, Math.exp(-e.deltaY / 500)); }, []);
  const grab = (/** @type {any} */ e) => { if (box.current !== e.currentTarget) { box.current?.removeEventListener('wheel', wheel); box.current = e.currentTarget; e.currentTarget.addEventListener('wheel', wheel, { passive: false }); } };
  useEffect(() => () => box.current?.removeEventListener('wheel', wheel), [wheel]);
  return {
    eye, moved: () => !!drag.current?.moved,
    props: {
      onPointerEnter: grab, onFocus: grab,
      onPointerDown: (/** @type {any} */ e) => { drag.current = { x: e.clientX, y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); },
      onPointerMove: (/** @type {any} */ e) => {
        const d = drag.current;
        if (!d || !e.buttons) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        drag.current = { x: e.clientX, y: e.clientY, moved: true };
        move(dx / 260, dy / 260);
      },
      onKeyDown: (/** @type {any} */ e) => {
        const k = /** @type {Record<string, [number, number, number]>} */ ({ ArrowLeft: [0.15, 0, 1], ArrowRight: [-0.15, 0, 1], ArrowUp: [0, 0.12, 1], ArrowDown: [0, -0.12, 1], '+': [0, 0, 1.2], '=': [0, 0, 1.2], '-': [0, 0, 1 / 1.2] })[e.key];
        if (k && !e.ctrlKey && !e.altKey) { e.preventDefault(); move(...k); }
      },
    },
  };
}
