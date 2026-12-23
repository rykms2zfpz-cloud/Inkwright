// The universe in space, for Studio (M16a, ADR 062).
import { describe, it, expect } from 'vitest';
import { AU, EARTH, layout } from '../src/worldMap.js';
import { globe, space, studioWorld, sunSize } from '../src/studioWorld.js';

const n = (id, parent, scale, more = {}) => ({ id, parent, scale, name: id, kind: '', links: [], ...more });
const nodes = [n('u', null, 'universe'), n('p', 'u', 'plane'), n('hell', 'u', 'plane', { kind: 'hell' }), n('sys', 'p', 'system'), n('earth', 'sys', 'body'), n('land', 'earth', 'region'), n('ald', 'land', 'settlement'), n('inn', 'ald', 'site'), n('lost', 'earth', 'region'), n('flat', 'p', 'body')];
const seen = new Map([
  ['sys', { system: { orbits: [{ body: 'earth', au: 1, turn: 0.25, radiusKm: 6000 }, { au: 10, turn: 0, radiusKm: 60000 }] } }], ['earth', { ground: true, disc: false }], ['flat', { ground: true, disc: true }],
  ['land', { region: { w: 200, h: 200, km: 1000, at: { lat: 0, lon: 90, km: 1000 }, towns: [{ id: 'ald', x: 200, y: 100, tier: 'city' }] } }],
]);
const places = layout(nodes, seen).map((p, i) => ({ ...p, scale: nodes[i].scale, name: nodes[i].name, ...(p.id === 'sys' ? { orbits: [] } : {}), ...(['earth', 'flat'].includes(p.id) ? { pics: { land: 'x' } } : {}) }));
const at = Object.fromEntries(space(places).map((p, i) => [nodes[i].id, p]));
const close = (a, b, d = 1e-6) => a.forEach((v, i) => expect(Math.abs(v - b[i])).toBeLessThan(d));

describe('the universe in space', () => {
  it('a planet is a ball of its true size, with north on top and east to the right', () => {
    expect(at.earth.shape).toBe('globe');
    expect(at.earth.km).toBeCloseTo(EARTH);
    expect(at.earth.size * 11.5 * AU).toBeCloseTo(EARTH, 0);
    close(globe(0, -0.5), [0, 0, 1]);
    close(globe(0.5, 0), [0, -1, 0]);   // seen from x with z up, unreal's right is -y
  });
  it('it is late morning where the story happens', () => {
    const sun = at.earth.at.map(v => -v / Math.hypot(...at.earth.at)), high = at.land.at.reduce((s, v, i) => s + v * sun[i], 0);
    expect(high).toBeCloseTo(Math.cos(0.6), 6);
    expect(at.land.at[0] * sun[1] - at.land.at[1] * sun[0]).toBeGreaterThan(0);
  });
  it('a region lies on the globe and its towns follow the bend of the ground', () => {
    close(at.land.at, globe(0.5, 0, at.earth.spin));
    expect(at.land.size * EARTH).toBeCloseTo(500, 1);
    const town = at.ald.at.map((v, i) => at.land.at[i] + v * at.land.size);
    expect(Math.hypot(...town)).toBeCloseTo(1, 9);   // on the ground, not above it
    expect(Math.acos(town.reduce((s, v, i) => s + v * at.land.at[i], 0))).toBeCloseTo(500 / EARTH, 3);   // 500 km further east
    close([at.ald.up[0] * at.ald.east[0] + at.ald.up[1] * at.ald.east[1] + at.ald.up[2] * at.ald.east[2]], [0]);
  });
  it('heavens are above hells, a disc world stays flat, and what no map knows floats beside its planet', () => {
    expect(at.p.at[2]).toBeGreaterThan(at.hell.at[2]);
    expect([at.flat.shape, at.flat.up]).toEqual(['disc', [0, 0, 1]]);
    expect(Math.hypot(...at.lost.at)).toBeCloseTo(1.4);
    expect(Object.values(at).every(p => p.size > 0 && p.at.every(Number.isFinite))).toBe(true);
  });
  it('the file has every place once, with its sun and orbits, and no pictures inside', () => {
    const w = studioWorld('T', { places: places.map(p => (p.id === 'sys' ? { ...p, sun: '#fff', orbits: [{ r: 0.1, turn: 0.25 }, { r: 0.9, turn: 0, belt: true, name: 'Rocks' }] } : p)), stops: [6] });
    expect(w.places.map(p => p.id)).toEqual(nodes.map(x => x.id));
    expect(w.places[3]).toMatchObject({ over: 1, sun: { colour: '#fff', size: sunSize(1, places[3].km) }, orbits: [{ belt: false }, { belt: true, name: 'Rocks' }] });
    expect([w.places[6].story, w.places[4].pics]).toEqual([true, ['land']]);
  });
});
