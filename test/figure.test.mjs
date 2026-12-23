import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { build, mix, parse } from '../src/figure/figure.js';

const require = createRequire(import.meta.url);
const { figureOf, oldOf } = require('../electron/studio/figure.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const raw = zlib.gunzipSync(fs.readFileSync(new URL('../src/figure/body.bin', import.meta.url)));
const data = parse(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
const sheet = (race = 'human', more = {}) => ({ sex: 'male', age: 30, ancestry: [{ race, share: 1 }], look: {}, ...more });
const made = (race, more) => { const p = figureOf(sheet(race, more), lib); return { p, b: build(data, p) }; };
/** Width of one kind of points around a height (share of the body). */
const wide = ({ p, b }, kind, from, to) => { const [v, n] = data.head.parts[kind].verts; let w = 0; for (let i = v; i < v + n; i++) { const y = b.at[i * 3 + 1] / p.heightCm; if (y > from && y < to) w = Math.max(w, Math.abs(b.at[i * 3])); } return w / p.heightCm; };

describe('The figure in the Cast view (ADR 110)', () => {
  it('draws adults only, and nothing without a real age', () => {
    for (const age of [undefined, null, '30', NaN, 0, 12, 17, 17.9]) {
      const r = figureOf(sheet('human', { age }), lib);
      expect(r.ok).toBe(false);
      expect(Object.keys(r)).toEqual(['ok', 'why']);
    }
    expect(figureOf(sheet('human', { age: 18 }), lib).ok).toBe(true);
  });

  it('the body file has no skin under the clothes (only a narrow overlap at the hems), and no shapes of children', () => {
    expect(Object.keys(data.head.shapes).filter(k => /baby|child/.test(k))).toEqual([]);
    const [v, n] = data.head.parts.skin.verts;
    const middle = [];
    for (let i = v; i < v + n; i++) { const [x, y] = [data.points[i * 3] / 1000, data.points[i * 3 + 1] / 1000]; if (Math.abs(x) < 1 && y > -1.7 && y < 4.8) middle.push(i); }
    expect(middle).toEqual([]);
  });

  it('is as tall as the sheet says, on its feet, for every race', () => {
    for (const race of lib.races.keys()) {
      const { p, b } = made(race);
      let low = Infinity, high = -Infinity;
      const [v, n] = data.head.parts.skin.verts;
      for (let i = v; i < v + n; i++) { low = Math.min(low, b.at[i * 3 + 1]); high = Math.max(high, b.at[i * 3 + 1]); }
      expect(low, race).toBeCloseTo(0, 2);
      expect(high, race).toBeCloseTo(p.heightCm, 1);
      expect(b.at.every(Number.isFinite), race).toBe(true);
    }
  });

  it('weight, age and proportions show', () => {
    const usual = made('human'), heavy = made('human', { body: { weightKg: 125 } }), thin = made('human', { body: { weightKg: 52 } });
    expect(wide(heavy, 'cloth', 0.55, 0.65)).toBeGreaterThan(wide(usual, 'cloth', 0.55, 0.65) * 1.2);
    expect(wide(thin, 'cloth', 0.55, 0.65)).toBeLessThan(wide(usual, 'cloth', 0.55, 0.65));
    const leg = ({ p, b }) => (b.joint('l-upper-leg')[1] - b.joint('l-ankle')[1]) / p.heightCm;
    expect(leg(made('human', { body: { proportions: { legLength: 0.85 } } }))).toBeLessThan(leg(usual) - 0.02);
    const head = ({ p, b }) => (b.joint('head-2')[1] - b.joint('neck')[1]) / p.heightCm;
    expect(head(made('human', { body: { proportions: { headScale: 1.2 } } }))).toBeGreaterThan(head(usual) * 1.1);
    expect(oldOf(30, lib.races.get('human'))).toBe(0);
    expect(oldOf(75, lib.races.get('human'))).toBeGreaterThan(0.7);
    expect(oldOf(120, lib.races.get('high-elf'))).toBe(0);
  });

  it('body shapes add up to one whole body', () => {
    const p = figureOf(sheet('human', { sex: 'other', age: 60 }), lib);
    expect(mix(p).filter(([k]) => !k.includes('muscle')).reduce((s, [, k]) => s + k, 0)).toBeCloseTo(1);
  });

  it('hair and colours follow the sheet', () => {
    expect(figureOf(sheet('human', { look: { hair: 'bald' } }), lib).hair).toBe('none');
    expect(figureOf(sheet('human', { sex: 'female', look: { hair: 'long red' } }), lib)).toMatchObject({ hair: 'long', colours: { hair: '#8a3a1c' } });
    expect(figureOf(sheet('orc'), lib).colours.skin).toMatch(/^#[0-9a-f]{6}$/);
    for (const r of lib.races.keys()) for (const c of Object.values(figureOf(sheet(r), lib).colours)) expect(c, r).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
