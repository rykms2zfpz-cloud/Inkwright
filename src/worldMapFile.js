// Collects what the Universe page shows, draws the pictures and puts everything into one HTML file (ADR 086).
import { call } from './api.js';
import { colours, raster, rivers, place, tinted } from './planetMap.js';
import { paintRegion, stateColour } from './regionMap.js';
import { AU, facts, layout, mapFile } from './worldMap.js';
import viewer from './mapViewer.js?raw';
import css from './mapViewer.css?raw';

/** @param {number} w @param {number} h @param {(g: CanvasRenderingContext2D) => void} paint @returns {string} a picture as a data address */
function picture(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('The picture could not be drawn.');
  paint(g);
  return c.toDataURL('image/webp', 0.82);
}
const round = (/** @type {number} */ n) => Math.round(n * 1e4) / 1e4;

/** The pictures of a planet: landscapes, magic and, if anyone lives there, states. @param {any} r @param {any} q */
function planetPictures(r, q) {
  const p = r.planet, W = 1400, H = r.disc ? W : W / 2, cells = raster(p, W, H, r.disc), at = (/** @type {number} */ i) => { const [u, v] = place(p.points[i * 3], p.points[i * 3 + 1], p.points[i * 3 + 2], r.disc); return [u * W, v * H]; };
  const draw = (/** @type {Uint8ClampedArray} */ c) => picture(W, H, g => {
    const img = g.createImageData(W, H);
    cells.forEach((k, i) => { if (k >= 0) { img.data.set([c[k * 3], c[k * 3 + 1], c[k * 3 + 2], 255], i * 4); } });
    g.putImageData(img, 0, 0); g.strokeStyle = '#3f7fc0'; g.lineCap = 'round';
    for (const s of rivers(p)) { const [a, b] = at(s.from), [x, y] = at(s.to); if (Math.abs(a - x) < W / 4) { g.lineWidth = s.width; g.beginPath(); g.moveTo(a, b); g.lineTo(x, y); g.stroke(); } }
  });
  const base = colours(p, 'biome', r.biomes), people = q?.people, tall = r.disc ? 1 : 0.5;
  return {
    pics: { land: draw(base), magic: draw(colours(p, 'energy', r.biomes)), ...(people ? { states: draw(tinted(p, base, people.state, k => stateColour(k - 1))) } : {}) },
    names: people ? people.states.map((/** @type {any} */ s) => { const [x, y] = at(people.towns[s.capital].cell); return { x: round(x / W * 2 - 1), y: round((y / H * 2 - 1) * tall), name: s.name, big: true }; }) : [],
  };
}

/** @param {any} m the region's map @param {any[]} biomes */
function regionPictures(m, biomes) {
  const Z = 3, tall = m.h / m.w, x = (/** @type {number} */ v) => round(v / m.w * 2 - 1), y = (/** @type {number} */ v) => round((v / m.h * 2 - 1) * tall);
  const draw = (/** @type {boolean} */ states) => picture(m.w * Z, m.h * Z, g => { const img = g.createImageData(m.w * Z, m.h * Z); paintRegion(m, biomes, 'biome', states, img.data, Z); g.putImageData(img, 0, 0); });
  return {
    pics: { land: draw(false), ...(m.states?.length ? { states: draw(true) } : {}) },
    lines: [...m.rivers.map((/** @type {any} */ l) => ({ kind: 'river', w: l.width, at: l.points.flatMap((/** @type {number[]} */ p) => [x(p[0]), y(p[1])]) })), ...m.roads.map((/** @type {any} */ l) => ({ kind: l.kind === 'road' ? 'road' : 'trail', w: 1, at: l.points.flatMap((/** @type {number[]} */ p) => [x(p[0]), y(p[1])]) }))],
    names: m.towns.filter((/** @type {any} */ t) => !t.id).map((/** @type {any} */ t) => ({ x: x(t.x), y: y(t.y), name: t.name, tier: t.tier, note: `${t.population.toLocaleString('en')} people${t.state ? `, ${m.states?.[t.state - 1]?.name}` : ''}` })),
  };
}

const TONES = ['255,214,160', '255,248,240', '160,190,255'];
/** @param {any} g the galaxy */
const galaxyPicture = g => picture(1400, 1400, c => {
  c.fillStyle = '#07070f'; c.fillRect(0, 0, 1400, 1400); c.globalCompositeOperation = 'lighter';
  for (const k of g.clouds) { const x = 700 + k.x * 700, y = 700 - k.y * 700, R = k.size * 700, f = c.createRadialGradient(x, y, 0, x, y, R); f.addColorStop(0, k.tone ? 'rgba(90,120,255,.2)' : 'rgba(255,110,170,.2)'); f.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = f; c.fillRect(x - R, y - R, 2 * R, 2 * R); }
  for (let i = 0; i < g.count; i++) { c.fillStyle = `rgba(${TONES[g.tone[i]]},.6)`; c.fillRect(700 + g.at[i * 3] * 700, 700 - g.at[i * 3 + 1] * 700, 1.8, 1.8); }
});

/**
 * The whole file. @param {any} st the state of the Universe page @param {string} title @param {(done: number, of: number) => void} onStep
 * @returns {Promise<{ html: string, skipped: string[] }>} skipped: places whose map could not be made
 */
export async function buildMap(st, title, onStep) {
  const types = new Map(st.celestial.map((/** @type {any} */ c) => [c.id, c])), laws = new Map(st.laws.map((/** @type {any} */ l) => [l.id, l]));
  /** @type {Map<string, any>} */
  const seen = new Map(), art = new Map();
  /** @type {string[]} */
  const skipped = [];
  const path = await call('path.view'), rules = new Map();
  for (const [i, n] of st.nodes.entries()) {
    onStep(i + 1, st.nodes.length);
    await new Promise(r => setTimeout(r, 0));   // the window stays alive between two maps
    rules.set(n.id, (await call('world.laws', n.id)).laws.map((/** @type {any} */ l) => laws.get(l.id)?.name || l.id));
    try {
      if (n.scale === 'galaxy') { const r = await call('world.space', n.id); seen.set(n.id, r); art.set(n.id, { pics: { land: galaxyPicture(r.galaxy) } }); }
      if (n.scale === 'system') {
        const r = await call('world.space', n.id), of = r.system.orbits.at(-1).au * 1.15;
        seen.set(n.id, r);
        art.set(n.id, { sun: r.star.colour, orbits: r.system.orbits.map((/** @type {any} */ o) => ({ r: round(o.au / of), turn: round(o.turn), belt: o.type === 'asteroid-belt', ...(o.body ? {} : { name: o.name, colour: r.types[o.type]?.colour, note: `${r.types[o.type]?.name}: an idea, not a place of yours yet` }) })), warm: r.system.warm.map((/** @type {number} */ a) => round(a / of)) });
      }
      if (n.scale === 'body') { const [r, q] = await Promise.all([call('world.planet', n.id), call('world.people', n.id)]); if (r.planet) { seen.set(n.id, { ground: true, disc: r.disc }); art.set(n.id, { ...planetPictures(r, q), lives: q.people?.states.map((/** @type {any} */ s) => s.name) }); } }
      if (n.scale === 'region') { const r = await call('world.region', n.id); if (r.map) { seen.set(n.id, { region: r.map }); art.set(n.id, { ...regionPictures(r.map, r.biomes), lives: r.map.states?.map((/** @type {any} */ s) => s.name) }); } }
    } catch { skipped.push(n.name); }
  }
  const places = layout(st.nodes, seen).map((p, i) => {
    const n = st.nodes[i], t = /** @type {any} */ (types.get(n.template)), { lives, ...drawn } = art.get(n.id) || {};
    return { ...p, scale: n.scale, colour: t?.colour || '', ...drawn, ways: n.links.map((/** @type {any} */ l) => st.nodes.findIndex((/** @type {any} */ x) => x.id === l.to)).filter((/** @type {number} */ k) => k >= 0),
      ...facts(n, { type: t?.name, laws: rules.get(n.id), lives: lives || [], stops: path.stops.filter((/** @type {any} */ s) => s.place === n.id) }) };
  });
  const stops = path.stops.map((/** @type {any} */ s) => st.nodes.findIndex((/** @type {any} */ n) => n.id === s.place)).filter((/** @type {number} */ k) => k >= 0);
  return { html: mapFile({ title: `${title}: map`, data: { title, places, stops, AU }, viewer, css }), skipped };
}
