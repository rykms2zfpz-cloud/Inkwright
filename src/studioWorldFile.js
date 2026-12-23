// Hands the universe to Studio (M16a, ADR 062): the same places as the offline map, with sharper pictures and the heights of the ground.
import { call } from './api.js';
import { picture, round } from './mapPictures.js';
import { raster } from './planetMap.js';
import { gather } from './worldMapFile.js';
import { studioWorld } from './studioWorld.js';

/** The heights as a grey picture: black is the deepest sea, middle grey the shore. @param {any} r */
function heights(r) {
  const W = 2048, H = r.disc ? W : W / 2, cells = raster(r.planet, W, H, r.disc);
  return picture(W, H, g => {
    const img = g.createImageData(W, H);
    cells.forEach((k, i) => { const v = k < 0 ? 0 : Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, r.planet.elevation[k]))); img.data.set([v, v, v, 255], i * 4); });
    g.putImageData(img, 0, 0); g.filter = 'blur(4px)'; g.drawImage(g.canvas, 0, 0);
  }, 'image/png');
}

/** @param {string} title @param {string} to where the flight ends @param {(done: number, of: number) => void} onStep @returns {Promise<{ skipped: string[] }>} */
export async function showUniverse(title, to, onStep) {
  const st = await call('world.state');
  const made = await gather(st, onStep, (n, r) => (n.scale === 'galaxy' ? { stars: Array.from({ length: r.galaxy.count }, (_, i) => [round(r.galaxy.at[i * 3 + 1]), round(r.galaxy.at[i * 3]), round(r.galaxy.at[i * 3 + 2]), r.galaxy.tone[i]]).flat(), clouds: r.galaxy.clouds.map((/** @type {any} */ c) => [round(c.y), round(c.x), round(c.size), c.tone]) }
    : n.scale === 'system' ? { bright: r.system.sun } : { height: heights(r) }), { type: 'image/jpeg', wide: 4096, soft: 4 });
  /** @type {Record<string, string>} */
  const pictures = {};
  made.places.forEach((p, i) => {
    if (p.scale === 'body' || p.scale === 'region') for (const [k, v] of Object.entries(p.pics || {})) pictures[`${i}-${k}`] = v;
    if (p.height) pictures[`${i}-height`] = p.height;
  });
  await call('studio.universe', studioWorld(title, made), pictures, to);
  return { skipped: made.skipped };
}
