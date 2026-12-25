// The offline map: where places stand, and a file that needs nothing else (M18 item 29, ADR 086).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { AU, EARTH, layout, LY, mapFile } from '../src/worldMap.js';

const n = (id, parent, scale, more = {}) => ({ id, parent, scale, name: id, kind: '', links: [], ...more });
const nodes = [n('u', null, 'universe'), n('p', 'u', 'plane'), n('hell', 'u', 'plane', { kind: 'hell' }), n('g', 'p', 'galaxy'), n('sys', 'g', 'system'), n('earth', 'sys', 'body'), n('land', 'earth', 'region'), n('moon', 'earth', 'body'), n('ald', 'land', 'settlement'), n('lost', 'land', 'settlement'), n('inn', 'ald', 'site')];
const seen = new Map([
  ['g', { galaxy: {}, places: [{ id: 'sys', at: [0.5, 0.25] }], rim: 50000 }], ['sys', { system: { orbits: [{ body: 'earth', au: 1, turn: 0.25, radiusKm: 6000 }, { au: 10, turn: 0, radiusKm: 60000 }] } }], ['earth', { ground: true, disc: false }],
  ['land', { region: { w: 320, h: 200, km: 1000, at: { lat: 0, lon: 90, km: 1000 }, towns: [{ id: 'ald', x: 160, y: 50, tier: 'city' }] } }],
]);

test('each place stands where the maps say, at its true size; the others are marked', () => {
  const at = Object.fromEntries(layout(nodes, seen).map(p => [p.id, p])), near = (a, b) => assert.ok(Math.abs(a - b) <= Math.abs(b) * 1e-4 + 1e-9, `${a} is not ${b}`);
  near(at.earth.x, 0); near(at.earth.y, 1 / 11.5); near(at.earth.r, EARTH * Math.PI / (11.5 * AU));
  near(at.sys.x, 0.5); near(at.sys.y, -0.25); near(at.sys.r, 11.5 * AU / (50000 * LY));
  near(at.land.x, 0.5); near(at.land.y, 0); near(at.land.r * at.earth.km, 500);
  near(at.ald.x, 0); near(at.ald.y, -0.5 * 0.625);
  assert.deepEqual([at.earth.sure, at.ald.sure, at.lost.sure, at.moon.sure, at.inn.sure], [true, true, false, false, false]);
  assert.ok(at.lost.y > at.land.tall && at.moon.y > at.earth.tall, 'beside the map, not on it');
  assert.ok(at.hell.y > at.p.y, 'hells are below');
  assert.deepEqual([at.u.up, at.u.km, at.p.km, at.earth.tall, at.earth.round, at.sys.round], [-1, null, null, 0.5, false, true]);
  assert.ok(Object.values(at).every(p => p.r > 0 && Number.isFinite(p.x + p.y + p.r)));
});

test('the file asks for nothing, and no text can break out of it', () => {
  const viewer = fs.readFileSync('src/mapViewer.js', 'utf8'), css = fs.readFileSync('src/mapViewer.css', 'utf8');
  const html = mapFile({ title: 'A <b> & "C"', data: { places: [{ name: '</script><script>alert(1)</script><!--' }] }, viewer, css });
  assert.match(html, /default-src 'none'; img-src data:;/);
  assert.match(html, /<title>A &lt;b&gt; &amp; &quot;C&quot;<\/title>/);
  assert.equal(html.match(/<\/script>/g).length, 2);
  assert.equal(JSON.parse(html.match(/id="data">(.*)<\/script>/)[1]).places[0].name, '</script><script>alert(1)</script><!--');
  assert.doesNotMatch(viewer + css, /https?:|fetch\(|import |innerHTML|XMLHttp|url\(/);
  assert.ok(viewer.length + css.length < 32000, `the viewer has ${viewer.length + css.length} characters (budget 32,000)`);
});
