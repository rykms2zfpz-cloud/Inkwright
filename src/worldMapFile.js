// Collects what the Universe page shows, draws the pictures and puts everything into one HTML file (ADR 086).
import { call } from './api.js';
import { picture, planetPictures, regionPictures, round } from './mapPictures.js';
import { AU, facts, forReaders, layout, mapFile } from './worldMap.js';
import viewer from './mapViewer.js?raw';
import css from './mapViewer.css?raw';

const TONES = ['255,214,160', '255,248,240', '160,190,255'];
/** @param {any} g the galaxy */
const galaxyPicture = g => picture(1400, 1400, c => {
  c.fillStyle = '#07070f'; c.fillRect(0, 0, 1400, 1400); c.globalCompositeOperation = 'lighter';
  for (const k of g.clouds) { const x = 700 + k.x * 700, y = 700 - k.y * 700, R = k.size * 700, f = c.createRadialGradient(x, y, 0, x, y, R); f.addColorStop(0, k.tone ? 'rgba(90,120,255,.2)' : 'rgba(255,110,170,.2)'); f.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = f; c.fillRect(x - R, y - R, 2 * R, 2 * R); }
  for (let i = 0; i < g.count; i++) { c.fillStyle = `rgba(${TONES[g.tone[i]]},.6)`; c.fillRect(700 + g.at[i * 3] * 700, 700 - g.at[i * 3 + 1] * 700, 1.8, 1.8); }
});

/**
 * Every place with its spot, its pictures and its facts: for the offline map, and for Studio (ADR 062).
 * @param {any} st the state of the Universe page @param {(done: number, of: number) => void} onStep
 * @param {(n: any, made: any) => any} [more] what else to keep of a place, from what was made for it
 * @param {{ type?: string, wide?: number, soft?: number }} [look] of the planets' pictures
 * @returns {Promise<{ places: any[], stops: number[], when: (number | null)[], skipped: string[] }>} when: the first chapter of each stop; skipped: places whose map could not be made
 */
export async function gather(st, onStep, more = () => ({}), look = {}) {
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
      if (n.scale === 'galaxy') { const r = await call('world.space', n.id); seen.set(n.id, r); art.set(n.id, { pics: { land: galaxyPicture(r.galaxy) }, ...more(n, r) }); }
      if (n.scale === 'system') {
        const r = await call('world.space', n.id), of = r.system.orbits.at(-1).au * 1.15;
        seen.set(n.id, r);
        art.set(n.id, { sun: r.star.colour, ...more(n, r), orbits: r.system.orbits.map((/** @type {any} */ o) => ({ r: round(o.au / of), turn: round(o.turn), belt: o.type === 'asteroid-belt', ...(o.body ? {} : { name: o.name, colour: r.types[o.type]?.colour, note: `${r.types[o.type]?.name}: an idea, not a place of yours yet` }) })), warm: r.system.warm.map((/** @type {number} */ a) => round(a / of)) });
      }
      if (n.scale === 'body') { const [r, q] = await Promise.all([call('world.planet', n.id), call('world.people', n.id)]); if (r.planet) { seen.set(n.id, { ground: true, disc: r.disc }); art.set(n.id, { ...planetPictures(r, q, look), ...more(n, r), lives: q.people?.states.map((/** @type {any} */ s) => s.name) }); } }
      if (n.scale === 'region') { const r = await call('world.region', n.id); if (r.map) { seen.set(n.id, { region: r.map }); art.set(n.id, { ...regionPictures(r.map, r.biomes, look.type ? { type: look.type } : {}), lives: r.map.states?.map((/** @type {any} */ s) => s.name) }); } }
    } catch { skipped.push(n.name); }
  }
  const places = layout(st.nodes, seen).map((p, i) => {
    const n = st.nodes[i], t = /** @type {any} */ (types.get(n.template)), { lives, ...drawn } = art.get(n.id) || {};
    return { ...p, scale: n.scale, colour: t?.colour || '', ...drawn, ways: n.links.map((/** @type {any} */ l) => st.nodes.findIndex((/** @type {any} */ x) => x.id === l.to)).filter((/** @type {number} */ k) => k >= 0),
      ...facts(n, { type: t?.name, laws: rules.get(n.id), lives: lives || [], stops: path.stops.filter((/** @type {any} */ s) => s.place === n.id) }) };
  });
  const way = path.stops.map((/** @type {any} */ s) => ({ at: st.nodes.findIndex((/** @type {any} */ n) => n.id === s.place), from: s.from || null })).filter((/** @type {any} */ s) => s.at >= 0);
  return { places, stops: way.map((/** @type {any} */ s) => s.at), when: way.map((/** @type {any} */ s) => s.from), skipped };
}

/** The whole file. @param {any} st @param {string} title @param {(done: number, of: number) => void} onStep @returns {Promise<{ html: string, skipped: string[] }>} */
export async function buildMap(st, title, onStep) {
  const { places, stops, when, skipped } = await gather(st, onStep);
  return { html: mapFile({ title: `${title}: map`, data: { title, places, stops, when, AU }, viewer, css }), skipped };
}

/** The file for readers (ADR 138). @param {any} st @param {string} title @param {any} known from `world.known` @param {Set<string>} keep the places the author left in @param {(done: number, of: number) => void} onStep */
export async function buildReaderMap(st, title, known, keep, onStep) {
  const made = forReaders(await gather(st, onStep), keep, known.stops, known.upTo);
  return { html: mapFile({ title: `${title}: map up to chapter ${known.upTo}`, data: { title, ...made, AU, readers: known.upTo }, viewer, css }) };
}
