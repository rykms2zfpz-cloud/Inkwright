// A map as a page of a book (M18 item 30, ADR 087).
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { pageSize, placeNames, printMap } from '../src/printMap.js';

const trims = { '6x9': [6, 9], a5: [5.83, 8.27] };
const map = { title: 'Cat & <Mouse>', tall: 0.625, km: 1000, image: 'data:image/png;base64,x', lines: [{ kind: 'road', w: 1, at: [-1, -0.625, 1, 0.625] }], names: [{ x: 0, y: 0, name: 'Ald<gate', tier: 'city', mine: true }], states: [] };
const o = { size: pageSize('6x9', trims), turned: false, grey: false, lines: true };

test('a page is what the margins leave, at 300 dots per inch', () => {
  assert.deepEqual([pageSize('6x9', trims), pageSize('epub', trims)], [[1395, 2220], [1600, 2560]]);
});

test('names never lie over each other or off the map, and the important ones stay', () => {
  let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const names = Array.from({ length: 200 }, (_, i) => ({ x: r() * 1395, y: r() * 870, name: 'Town of ' + i, tier: ['city', 'town', 'village'][i % 3], mine: i === 5 }));
  const out = placeNames(names, 1395, 870, 300 / 72), boxes = out.filter(n => n.label).map(n => [n.label.x, n.label.y - n.size * 0.85, n.label.x + n.name.length * n.size * 0.54, n.label.y + n.size * 0.25]);
  assert.equal(out.length, 200, 'each town keeps its dot');
  assert.ok(boxes.length > 15);
  assert.ok(out.find(n => n.mine).label);
  assert.ok(out.every(n => n.size >= 7 * 300 / 72), 'nothing is smaller than 7 points');
  boxes.forEach((a, i) => { assert.ok(a[0] >= 0 && a[2] <= 1395 && a[1] >= 0 && a[3] <= 870); boxes.slice(i + 1).forEach(b => assert.ok(a[0] >= b[2] || a[2] <= b[0] || a[1] >= b[3] || a[3] <= b[1])); });
});

test('the page: title and names can’t break the file; turned is larger; states bring a key', () => {
  const svg = printMap(map, o), wide = (/** @type {string} */ x) => Number(x.match(/clipPath id="map"><rect width="([\d.]+)"/)[1]);
  assert.match(svg, /Cat &amp; &lt;Mouse&gt;[\s\S]*Ald&lt;gate[\s\S]*200 km/);
  assert.equal(wide(svg), 1395);
  assert.ok(wide(printMap(map, { ...o, turned: true })) > 1800);
  assert.match(printMap(map, { ...o, turned: true, grey: true }), /rotate\(90\)" filter="url\(#grey\)"/);
  assert.doesNotMatch(printMap(map, { ...o, lines: false }), /<path d="M0\.0 0\.0/);
  const many = printMap({ ...map, states: Array.from({ length: 14 }, (_, k) => ({ name: 'Kingdom of ' + k, k })) }, o);
  for (const m of many.matchAll(/<text x="[\d.]+" y="([\d.]+)"/g)) assert.ok(Number(m[1]) < 2220);
  assert.equal(many.match(/Kingdom of/g).length, 14);
  assert.match(printMap(map, { ...o, grey: true }), /<image [^>]*opacity="0\.7"/, 'lighter in black and white: large dark seas print badly');
});
