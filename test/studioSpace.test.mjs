// Flying through the universe in Studio (M16a, ADR 062): the mathematics, run with real Python on a real world tree.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'child_process';
import path from 'path';
import { layout } from '../src/worldMap.js';
import { studioWorld } from '../src/studioWorld.js';

const python = ['python3', 'python'].find(p => spawnSync(p, ['-c', 'print(1)'], { encoding: 'utf8' }).stdout?.trim() === '1');
const n = (id, parent, scale) => ({ id, parent, scale, name: id, kind: '', links: [] });
const nodes = [n('u', null, 'universe'), n('p', 'u', 'plane'), n('g', 'p', 'galaxy'), n('sys', 'g', 'system'), n('earth', 'sys', 'body'), n('land', 'earth', 'region'), n('ald', 'land', 'settlement'), n('mars', 'sys', 'body'), n('dale', 'mars', 'region')];
const region = (lat, lon, towns = []) => ({ region: { w: 200, h: 200, km: 1000, at: { lat, lon, km: 1000 }, towns } });
const seen = new Map([['g', { galaxy: {}, places: [{ id: 'sys', at: [0.5, 0.25] }], rim: 50000 }], ['sys', { system: { orbits: [{ body: 'earth', au: 1, turn: 0.25, radiusKm: 6000 }, { body: 'mars', au: 1.6, turn: 0.7, radiusKm: 6000 }] } }],
  ['earth', { ground: true }], ['mars', { ground: true }], ['land', region(20, 30, [{ id: 'ald', x: 150, y: 80, tier: 'city' }])], ['dale', region(-40, 100)]]);
const world = studioWorld('T', { stops: [], places: layout(nodes, seen).map((p, i) => ({ ...p, scale: nodes[i].scale, name: nodes[i].name, ...(p.id === 'earth' || p.id === 'mars' ? { pics: { land: 'x' } } : {}) })) });
const PLAY = `
import json, sys
sys.dont_write_bytecode = True
sys.path.insert(0, ${JSON.stringify(path.resolve('studio/Content/Python'))})
import space_math as sm
s = sm.Space(json.loads(sys.stdin.read())); out = []
def fly(to, end, look=(1, 0, 0)):
    f = sm.Flight(s, to, end, look); low, last, jump = 9, None, 0
    for k in range(5000):
        look, there = f.step(1 / 30)
        w = s.world()
        if w is not None: low = min(low, sm.length(s.seen(w)) / s.radius[w])
        if there: break
    d = s.seen(to)
    out.append({'focus': s.focus, 'whole': f.whole, 'low': low, 'far': sm.length(d) / s.radius[to], 'aim': sm.dot(sm.unit(d), look), 'there': there})
fly(4, (3, 0, 0)); up = json.loads(json.dumps(s.at[6]))
fly(6, sm.mul(sm.unit(tuple(s_up)), 8) if (s_up := json.loads(sys.argv[1])) else None)
before = s.seen(6); s.move(sm.mul(sm.unit(before), sm.length(before) * 0.5)); after = s.seen(6)
out.append({'half': sm.length(after) / sm.length(before), 'hidden': sm.behind(sm.mul(s.seen(4), 3), s.seen(4), s.radius[4]), 'sky': sm.behind(sm.mul(s.seen(4), -3), s.seen(4), s.radius[4]), 'seen': s.hidden(6, 4)})
s.move(sm.mul(sm.unit(after), sm.length(after) * 50)); out.append({'ground': sm.length(s.seen(4)) / s.radius[4]})
fly(8, sm.mul(tuple(s.at[8]), 2)); fly(0, (-2, 0, 0.3))
print(json.dumps(out))
`;

describe('flying through the universe', () => {
  it('goes from the whole universe to a town, to another planet and out again, in seconds and never through the ground', () => {
    expect(python, 'Python is needed for this test').toBeTruthy();
    const r = spawnSync(python, ['-c', PLAY, JSON.stringify(world.places[6].up)], { encoding: 'utf8', input: JSON.stringify(world.places) });
    expect(r.stderr).toBe('');
    const [planet, town, moved, ground, dale, whole] = JSON.parse(r.stdout);
    for (const f of [planet, town, dale, whole]) { expect(f.there).toBe(true); expect(f.whole).toBeLessThanOrEqual(9.001); expect(f.low).toBeGreaterThan(1.0007); expect(f.aim).toBeGreaterThan(0.999); }
    expect([planet.focus, dale.focus, whole.focus]).toEqual([4, 8, 0]);
    expect([planet.far, town.far, whole.far].map(x => Math.round(x * 1e6) / 1e6)).toEqual([3, 8, 2.022375]);
    expect(moved.half).toBeCloseTo(0.5, 6);   // 48 km from a town, in a universe of 10^18 km
    expect([moved.hidden, moved.sky, moved.seen]).toEqual([true, false, false]);   // the far side of the planet, the sky above, the town below
    expect(ground.ground).toBeGreaterThan(1.0007);
  });
});
