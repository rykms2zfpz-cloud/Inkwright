import { useEffect, useRef, useState } from 'react';
import { paintGlobe, towardsLand, under } from '../globe.js';
import { nearest } from '../planetMap.js';
import { useEye } from '../useEye.js';

const SIZE = 560;
/** The planet as a globe to turn (M16, ADR 080). A click picks a point, like on the flat map. @param {{ planet: any, colour: Uint8ClampedArray, spot: number, onPick: (i: number) => void, label: string }} props */
export default function Globe({ planet, colour, spot, onPick, label }) {
  const canvas = useRef(/** @type {HTMLCanvasElement | null} */ (null)), [yaw] = useState(() => towardsLand(planet)), { eye, props, moved } = useEye({ yaw, pitch: 0.35, zoom: 0.94 }, { min: 0.5, max: 5, low: -1.5, high: 1.5 });
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const g = canvas.current?.getContext('2d');
      if (!g) return;
      const img = g.createImageData(SIZE, SIZE);
      paintGlobe(planet, colour, eye, img.data, SIZE, spot);
      g.putImageData(img, 0, 0);
    });
    return () => cancelAnimationFrame(id);
  }, [planet, colour, eye, spot]);
  const pick = (/** @type {any} */ e) => {
    if (moved()) return;
    const b = e.currentTarget.getBoundingClientRect(), d = under((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2, eye);
    onPick(d ? nearest(planet, d[0], d[1], d[2]) : -1);
  };
  return <canvas ref={canvas} width={SIZE} height={SIZE} className="globe" tabIndex={0} role="img" aria-label={label} {...props} onClick={pick} />;
}
