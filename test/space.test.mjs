// Star systems, galaxies and the globe (M16 item 20, ADR 080).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../electron/world/space.cjs');
const P = require('../electron/world/planet.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const { under, paintGlobe, skyPoint, systemLayout, yearText } = await import('../src/globe.js');
const { colours, nearest } = await import('../src/planetMap.js');

const system = (seed, star = 'yellow-dwarf') => S.make('system@1', { seed, star: lib.celestial.get(star) });
const print = v => crypto.createHash('sha256').update(JSON.stringify(v, (_, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x))).digest('hex').slice(0, 16);

test('system@1 and galaxy@1 never change', () => {
  const g = S.make('galaxy@1', { seed: 5, type: 'spiral-galaxy' });
  assert.deepEqual([print(system(5)), print({ at: [...g.at.slice(0, 3000)], clouds: g.clouds, places: g.places })], ['7a6bf0ac5cc6e770', 'dc4f4b81816b88f4']);
  assert.throws(() => S.make('system@9', {}), { code: 'WORLD_GENERATOR' });
});

test('every star has orbits further and further out, one of them where water is liquid, and types the library knows', () => {
  for (const c of lib.celestial.values()) if (['star', 'remnant'].includes(c.kind)) for (let seed = 1; seed < 12; seed++) {
    const s = system(seed, c.id);
    assert.ok(s.orbits.length >= 5 && s.orbits.length <= 10);
    s.orbits.forEach((o, i) => { assert.ok(!i || o.au > s.orbits[i - 1].au); assert.ok(lib.celestial.has(o.type), o.type); assert.ok(o.days > 0 && Number.isFinite(o.au)); });
    assert.ok(s.orbits.some(o => o.au >= s.warm[0] && o.au <= s.warm[1]), `${c.id} ${seed}`);
    assert.ok(s.orbits.filter(o => o.type === 'asteroid-belt').length <= 1);
  }
});

test('the author’s planets take the orbits that suit them; a kept one stays on its own; too many are named', () => {
  const s = system(3), body = (id, template, slot) => ({ id, name: id, template, ...(slot === undefined ? {} : { slot }) });
  const r = S.settle(s, [body('home', 'earth-like'), body('big', 'gas-giant'), body('kept', 'desert-world', 0)], lib), of = id => r.orbits.find(o => o.body === id);
  assert.ok(of('home').au >= s.warm[0] && of('home').au <= s.warm[1]);
  assert.ok(of('big').au > of('home').au && of('big').type === 'gas-giant');
  assert.equal(of('kept').slot, 0);
  const many = S.settle(s, Array.from({ length: 14 }, (_, i) => body(`p${i}`, 'ocean-world')), lib);
  assert.equal(many.extra.length, 14 - s.orbits.length);
});

test('galaxies: stars inside the picture, spots for the author’s systems, every kind', () => {
  for (const t of ['spiral-galaxy', 'elliptical-galaxy', 'dwarf-galaxy', 'ring-galaxy']) {
    const g = S.make('galaxy@1', { seed: 9, type: t });
    assert.ok(g.count >= 3500 && g.at.every(v => Math.abs(v) < 1.3) && g.places.length === 200, t);
  }
});

test('the globe: the middle of the view is what it looks at, the edge is empty, a point is found again', () => {
  const eye = { yaw: 0.7, pitch: 0.4, zoom: 0.9 }, p = P.make('planet@1', { ...P.inputOf({ seed: 3, template: 'earth-like', edits: [] }, [], lib), detail: 12 });
  const d = under(0, 0, eye);
  assert.ok(Math.abs(d[1] - Math.sin(0.4)) < 1e-9 && Math.abs(Math.hypot(...d) - 1) < 1e-9);
  assert.equal(under(0.95, 0, eye), null);
  assert.ok(under(0, 0.5, { ...eye, pitch: 0 })[1] > 0.5, 'north is up');
  const colour = colours(p, 'biome', [...lib.biomes.values()]), out = new Uint8ClampedArray(60 * 60 * 4);
  paintGlobe(p, colour, eye, out, 60);
  assert.equal(out[3], 0);
  assert.equal(out[(30 * 60 + 30) * 4 + 3], 255);
  // the pixel's colour is its cell's, only lighter or darker
  const [a, b] = [(20 + 0.5) / 30 - 1, 1 - (25 + 0.5) / 30], c = nearest(p, ...under(a, b, eye)), px = out.slice((25 * 60 + 20) * 4, (25 * 60 + 20) * 4 + 3), k = px[2] / colour[c * 3 + 2];
  assert.ok([0, 1].every(i => Math.abs(px[i] - colour[c * 3 + i] * k) < 4));
});

test('the system picture: in order, true to scale on request; the galaxy turns', () => {
  const s = system(4), short = systemLayout(s, false, 1000), real = systemLayout(s, true, 1000);
  for (const g of [short, real]) g.orbits.forEach((o, i) => assert.ok(o.x <= 1000 && (!i || o.x > g.orbits[i - 1].x)));
  assert.ok(Math.abs(real.orbits.at(-1).x - 90 - (real.orbits[0].x - 90) * s.orbits.at(-1).au / s.orbits[0].au) < 1e-6);
  assert.ok(short.orbits.every((o, i) => !i || o.x - short.orbits[i - 1].x > 25));
  const eye = { yaw: Math.PI / 2, pitch: Math.PI / 2, zoom: 1 };
  assert.ok(Math.abs(skyPoint(1, 0, 0, eye)[1] - 0.95) < 1e-9);
  assert.deepEqual([yearText(365.25), yearText(4332), yearText(60000)], ['365 days', '11.9 years', '164 years']);
});

test('the globe starts over the land', async () => {
  const { towardsLand } = await import('../src/globe.js');
  const p = P.make('planet@1', { ...P.inputOf({ seed: 3, template: 'earth-like', edits: [] }, [], lib), detail: 12 }), land = yaw => p.elevation.reduce((s, h, i) => s + (h >= 0 && p.points[i * 3] * Math.cos(yaw) + p.points[i * 3 + 2] * Math.sin(yaw) > 0 ? 1 : 0), 0);
  assert.ok(land(towardsLand(p)) > land(towardsLand(p) + Math.PI));
});
