// The globe and the galaxy, drawn point by point on a canvas (M16, ADR 080): no 3D package and no graphics card needed,
// which a local model often fills. No DOM here, so it can be tested alone.
import { nearest } from './planetMap.js';

/** The direction on the planet under a point of the view. `a` and `b` from -1 to 1 (right, up). @returns {[number, number, number] | null} null beside the globe */
export function under(/** @type {number} */ a, /** @type {number} */ b, /** @type {{ yaw: number, pitch: number, zoom: number }} */ eye) {
  const x = a / eye.zoom, y = b / eye.zoom, s = x * x + y * y;
  if (s > 1) return null;
  const z = Math.sqrt(1 - s), cp = Math.cos(eye.pitch), sp = Math.sin(eye.pitch), cy = Math.cos(eye.yaw), sy = Math.sin(eye.yaw);
  const y1 = y * cp + z * sp, z1 = z * cp - y * sp;   // tip up or down, then turn around the axis
  return [z1 * cy - x * sy, y1, z1 * sy + x * cy];
}

/**
 * Paints the globe into RGBA pixels. @param {any} p the planet @param {Uint8ClampedArray} colour three numbers per cell
 * @param {{ yaw: number, pitch: number, zoom: number }} eye @param {Uint8ClampedArray} out size × size × 4 @param {number} size @param {number} [mark] a cell to ring
 */
export function paintGlobe(p, colour, eye, out, size, mark = -1) {
  out.fill(0);
  let row = 0;
  const m = mark >= 0 ? [p.points[mark * 3], p.points[mark * 3 + 1], p.points[mark * 3 + 2]] : null, ring = 0.035 / eye.zoom;
  for (let j = 0; j < size; j++) {
    let at = -1;
    for (let i = 0; i < size; i++) {
      const a = (i + 0.5) / size * 2 - 1, b = 1 - (j + 0.5) / size * 2, o = (j * size + i) * 4, d = under(a, b, eye);
      if (!d) {   // a thin glow of air around it
        const over = Math.hypot(a, b) / eye.zoom - 1;
        if (over < 0.05) { out[o] = 120; out[o + 1] = 170; out[o + 2] = 230; out[o + 3] = 130 * (1 - over / 0.05); }
        continue;
      }
      if (at < 0) { at = nearest(p, d[0], d[1], d[2], row); row = at; } else at = nearest(p, d[0], d[1], d[2], at);
      const x = a / eye.zoom, y = b / eye.zoom, z = Math.sqrt(Math.max(0, 1 - x * x - y * y)), light = Math.max(0.28, Math.min(1.08, 0.42 + 0.72 * (z * 0.75 - x * 0.42 + y * 0.42)));
      let c = [colour[at * 3] * light, colour[at * 3 + 1] * light, colour[at * 3 + 2] * light];
      if (m) { const far = Math.hypot(d[0] - m[0], d[1] - m[1], d[2] - m[2]); if (Math.abs(far - ring) < ring * 0.28) c = [255, 255, 255]; else if (Math.abs(far - ring * 1.45) < ring * 0.18) c = [0, 0, 0]; }
      out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255;
    }
  }
}

/** Where a star of the galaxy stands in the view, -1 to 1, seen at a slant. @param {number} x @param {number} y @param {number} z @param {{ yaw: number, pitch: number, zoom: number }} eye */
export function skyPoint(x, y, z, eye) {
  const c = Math.cos(eye.yaw), s = Math.sin(eye.yaw), u = x * c - y * s, v = x * s + y * c;
  return /** @type {[number, number]} */ ([u * eye.zoom * 0.95, (v * Math.sin(eye.pitch) + z * Math.cos(eye.pitch)) * eye.zoom * 0.95]);
}

/** Where most of the land is, so the globe starts there and not over an ocean. @param {any} p @returns {number} the turn around the axis */
export function towardsLand(p) {
  let x = 0, z = 0;
  for (let i = 0; i < p.count; i++) if (p.elevation[i] >= 0) { x += p.points[i * 3]; z += p.points[i * 3 + 2]; }
  return Math.atan2(z, x);
}

const AU_KM = 149597871;
/**
 * The star system as a picture, `w` wide: evenly spaced and sizes shown large ("shortened"), or true distances and sizes.
 * @param {{ orbits: any[], warm: [number, number] }} sys @param {boolean} real @param {number} w
 */
export function systemLayout(sys, real, w) {
  const left = 90, right = w - 70, last = sys.orbits.at(-1)?.au || 1, first = sys.orbits[0]?.au || 0.1;
  const x = (/** @type {number} */ au) => (real ? left + (right - left) * au / last : left + 60 + (right - left - 60) * Math.log(au / first) / Math.log(last / first || 2));
  const perKm = (right - left) / (last * AU_KM);
  return {
    x, warm: [Math.max(left, x(sys.warm[0])), Math.min(w, x(sys.warm[1]))],
    orbits: sys.orbits.map(o => ({ ...o, x: x(o.au), r: real ? Math.max(0.6, o.radiusKm * perKm) : o.radiusKm ? 5 + 5.5 * Math.log10(o.radiusKm / 1200) * 1.9 : 0 })),
  };
}

/** @param {number} days */
export const yearText = days => (days < 730 ? `${Math.round(days)} days` : `${(days / 365.25).toFixed(days < 7300 ? 1 : 0)} years`);
