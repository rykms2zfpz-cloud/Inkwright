// The pictures of planets and regions as data addresses, for the offline map (ADR 086) and for print (ADR 087).
import { colours, raster, rivers, place, tinted } from './planetMap.js';
import { paintRegion, stateColour } from './regionMap.js';

/** @param {number} w @param {number} h @param {(g: CanvasRenderingContext2D) => void} paint @param {string} [type] @returns {string} a picture as a data address */
export function picture(w, h, paint, type = 'image/webp') {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('The picture could not be drawn.');
  paint(g);
  return c.toDataURL(type, type === 'image/webp' ? 0.82 : 0.93);
}
export const round = (/** @type {number} */ n) => Math.round(n * 1e4) / 1e4;

/** The pictures of a planet: landscapes, magic and, if anyone lives there, states. @param {any} r @param {any} q @param {{ type?: string, wide?: number, soft?: number }} [o] soft: blurs the edges of the cells, in pixels */
export function planetPictures(r, q, { type, wide = 1400, soft = 0 } = {}) {
  const p = r.planet, W = wide, H = r.disc ? W : W / 2, cells = raster(p, W, H, r.disc), at = (/** @type {number} */ i) => { const [u, v] = place(p.points[i * 3], p.points[i * 3 + 1], p.points[i * 3 + 2], r.disc); return [u * W, v * H]; };
  const draw = (/** @type {Uint8ClampedArray} */ c) => picture(W, H, g => {
    const img = g.createImageData(W, H);
    cells.forEach((k, i) => { if (k >= 0) { img.data.set([c[k * 3], c[k * 3 + 1], c[k * 3 + 2], 255], i * 4); } });
    g.putImageData(img, 0, 0); if (soft) { g.filter = `blur(${soft}px)`; g.drawImage(g.canvas, 0, 0); g.filter = 'none'; }
    g.strokeStyle = '#3f7fc0'; g.lineCap = 'round';
    for (const s of rivers(p)) { const [a, b] = at(s.from), [x, y] = at(s.to); if (Math.abs(a - x) < W / 4) { g.lineWidth = s.width * W / 1400; g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); } }
  }, type);
  const base = colours(p, 'biome', r.biomes), people = q?.people, tall = r.disc ? 1 : 0.5;
  return {
    pics: { land: draw(base), magic: draw(colours(p, 'energy', r.biomes)), ...(people ? { states: draw(tinted(p, base, people.state, k => stateColour(k - 1))) } : {}) },
    names: people ? people.states.map((/** @type {any} */ s) => { const [x, y] = at(people.towns[s.capital].cell); return { x: round(x / W * 2 - 1), y: round((y / H * 2 - 1) * tall), name: s.name, big: true }; }) : [],
  };
}

/** @param {any} m the region's map @param {any[]} biomes @param {{ type?: string, zoom?: number, all?: boolean }} [o] all: also the towns that are places of the author's */
export function regionPictures(m, biomes, { type, zoom: Z = 3, all = false } = {}) {
  const tall = m.h / m.w, x = (/** @type {number} */ v) => round(v / m.w * 2 - 1), y = (/** @type {number} */ v) => round((v / m.h * 2 - 1) * tall);
  const draw = (/** @type {boolean} */ states) => picture(m.w * Z, m.h * Z, g => { const img = g.createImageData(m.w * Z, m.h * Z); paintRegion(m, biomes, 'biome', states, img.data, Z); g.putImageData(img, 0, 0); }, type);
  return {
    pics: { land: draw(false), ...(m.states?.length ? { states: draw(true) } : {}) },
    lines: [...m.rivers.map((/** @type {any} */ l) => ({ kind: 'river', w: l.width, at: l.points.flatMap((/** @type {number[]} */ p) => [x(p[0]), y(p[1])]) })), ...m.roads.map((/** @type {any} */ l) => ({ kind: l.kind === 'road' ? 'road' : 'trail', w: 1, at: l.points.flatMap((/** @type {number[]} */ p) => [x(p[0]), y(p[1])]) }))],
    names: m.towns.filter((/** @type {any} */ t) => all || !t.id).map((/** @type {any} */ t) => ({ x: x(t.x), y: y(t.y), name: t.name, tier: t.tier, ...(t.id ? { mine: true } : {}), note: `${t.population.toLocaleString('en')} people${t.state ? `, ${m.states?.[t.state - 1]?.name}` : ''}` })),
  };
}
