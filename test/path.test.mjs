// The main character's path: distances from the maps, time on the way, and what can't be (M17 item 25, ADR 084).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../electron/world/travel.cjs');
const H = require('../electron/world/path.cjs');
const W = require('../electron/world/store.cjs');
const G = require('../electron/world/regions.cjs');
const { Novel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const novel = () => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ink-path-')); fs.mkdirSync(path.join(root, 'Chapters')); for (let i = 1; i <= 9; i++) fs.writeFileSync(path.join(root, 'Chapters', `0${i} - Part ${i}.md`), `# Part ${i}\n`); return new Novel(root); };
const stop = (id, place, from, more = {}) => ({ id, place, goal: '', method: 'foot', events: [], from, ...more });

async function world() {
  const n = novel();
  const { nodes } = W.start(n, { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere', seed: 11 }, lib), of = scale => nodes.find(x => x.scale === scale);
  const body = of('body'), system = of('system');
  const here = W.add(n, { parent: body.id, scale: 'region', name: 'Here', at: { lat: 10, lon: 20, km: 1200 } }), there = W.add(n, { parent: body.id, scale: 'region', name: 'There', at: { lat: 10, lon: 60, km: 1200 } });
  return { n, body, system, here, there, all: () => W.list(n).nodes };
}

test('distances: along the curve of the planet, on the region map, between orbits, between stars, through the planes', async () => {
  const { n, body, system, here, there, all } = await world(), d = (a, b) => T.distance(n, all(), a, b, lib);
  const km = (await d(here.id, there.id)).km, rad = Math.PI / 180;
  const real = 6371 * Math.acos(Math.sin(10 * rad) ** 2 + Math.cos(10 * rad) ** 2 * Math.cos(40 * rad));
  assert.ok(Math.abs(km - real) < 1, `${km} ${real}`);
  assert.equal((await d(here.id, body.id)).kind, 'here');

  const { map } = await G.view(n, here.id, lib), [p, q] = map.towns.length > 1 ? map.towns : [];
  if (p && q) {
    const a = (await G.keep(n, here.id, p.key, lib)).node, b = (await G.keep(n, here.id, q.key, lib)).node, near = await d(a.id, b.id);
    assert.ok(Math.abs(near.km - Math.hypot(p.x - q.x, p.y - q.y) * 1200 / 360) < 0.01);
    const across = (await d(a.id, there.id)).km, back = (await d(there.id, a.id)).km;
    assert.ok(Math.abs(across - back) < 1e-6 && Math.abs(across - km) < 750, 'a town is within its region');
  }
  const rock = W.add(n, { parent: system.id, scale: 'body', name: 'Rock', template: 'gas-giant' }), o = await d(body.id, rock.id);
  assert.ok(o.kind === 'orbit' && o.au > 0.1);

  const galaxy = W.add(n, { parent: system.parent, scale: 'galaxy', name: 'Milk', template: 'spiral-galaxy' }), s1 = W.add(n, { parent: galaxy.id, scale: 'system', name: 'A' }), s2 = W.add(n, { parent: galaxy.id, scale: 'system', name: 'B' });
  const stars = await d(s1.id, s2.id);
  assert.ok(stars.kind === 'stars' && stars.ly > 1 && stars.ly < 100000);
  assert.equal((await d(s1.id, here.id)).kind, 'unknown');

  const planes = all().filter(x => x.scale === 'plane'), linked = planes.find(x => x.links.length), way = await d(linked.id, linked.links[0].to);
  assert.deepEqual([way.kind, way.way.length, way.way[0].to], ['planes', 1, linked.links[0].to]);
});

test('time on the way, and warnings only for what can’t be', () => {
  const leg = (d, method, more = {}) => T.leg({ d, method, days: undefined, gap: 1, laws: [], name: id => id, ...more }), ground = km => ({ kind: 'ground', km });
  assert.equal(leg(ground(900), 'foot').text, 'About 900 km, on foot: about 30 days.');
  assert.equal(leg(ground(900), 'foot').warn, null, 'a chapter lies between: the author may have it covered');
  assert.match(leg(ground(900), 'foot', { gap: 0 }).warn, /No chapter lies between.*30 days/);
  assert.equal(leg(ground(60), 'foot', { gap: 0 }).warn, null);
  assert.match(leg(ground(900), 'foot', { days: 3 }).warn, /takes about 30 days on foot, and the story gives it 3 days/);
  assert.equal(leg(ground(900), 'foot', { days: 27 }).warn, null, 'a little faster than usual is fine');
  assert.deepEqual([leg(ground(9000), 'gate', { gap: 0 }).days, leg(ground(9000), 'gate').warn], [0, null]);
  assert.match(leg({ kind: 'orbit', au: 2 }, 'horse').warn, /Nobody gets there on horseback: it is another planet/);
  assert.equal(leg({ kind: 'orbit', au: 2 }, 'spaceship').days, 40);
  assert.match(leg({ kind: 'stars', ly: 100 }, 'spaceship').warn, /another star/);
  assert.equal(leg({ kind: 'stars', ly: 100 }, 'starship').warn, null);
  assert.match(leg({ kind: 'stars', ly: 100 }, 'starship', { laws: ['speed-of-light-limit'] }).warn, /faster than light/);
  assert.match(leg({ kind: 'planes', way: null }, 'foot').warn, /No way leads/);
  assert.equal(leg({ kind: 'planes', way: null }, 'gate').warn, null);
  assert.deepEqual([leg({ kind: 'unknown', why: 'x' }, 'foot').days, leg({ kind: 'unknown', why: 'x' }, 'foot').warn], [null, null], 'what the maps don’t say is no warning');
});

test('the path is saved, checked against chapters and events, and goes into the Story Bible', async () => {
  const { n, here, there } = await world();
  n.store('roadmap.json', { nodes: [{ id: 'e1', kind: 'event', title: 'The wreck', chapter: n.chapters()[7].path }, { id: 'p', kind: 'event', title: 'Maybe', proposed: true }], links: [] });
  H.save(n, { who: '', stops: [stop('a', here.id, 1, { to: 3, goal: 'Find a ship' }), stop('b', there.id, 4, { to: 5, events: ['e1'] }), stop('c', 'no-such-place', 5)] });
  const v = await T.pathView(n, lib);
  assert.deepEqual([v.events.map(e => [e.title, e.chapter]), v.chapters], [[['The wreck', 8]], 9]);
  assert.equal(v.legs[0], null);
  assert.match(v.legs[1].text, /km, on foot: about 5 months/);
  assert.match(v.legs[1].warn, /No chapter lies between/);
  assert.deepEqual(v.notes, [[], ['“The wreck” happens in chapter 8, outside this stop.'], ['This place is no longer on the Universe page.']]);
  const block = require('../electron/builders/storyBible.cjs').render(n, lib).blocks.find(b => b.key === 'path');
  assert.deepEqual([block.section, block.title, block.lines], [8, 'Path of the main character', ['- **Chapters 1 to 3:** Here. Find a ship.', '- **Chapters 4 to 5:** There.']]);
  H.save(n, { who: '', stops: [stop('a', here.id, 4, { to: 6 }), stop('b', there.id, 5, { to: 2 })] });
  assert.deepEqual((await T.pathView(n, lib)).notes[1], ['The last chapter comes before the first.', 'Stop 1 ends in chapter 6, after this one begins.']);
  n.store(H.FILE, { schemaVersion: 99 });
  assert.equal((await T.pathView(n, lib)).problem, true);
  assert.throws(() => H.save(n, { stops: [] }), /can’t be read/);
});
