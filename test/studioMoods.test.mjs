import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../electron/studio/moods.cjs');
const I = require('../electron/studio/inside.cjs');
const B = require('../electron/studio/bridge.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const sheet = (more = {}) => ({ id: 'm1', name: 'Mira', age: 30, sex: 'female', ancestry: [{ race: 'human', share: 1 }], look: {}, parts: [], ...more });

describe('moods in Studio (ADR 108)', () => {
  it('sends the mood asked for, and nothing without one', () => {
    expect(B.applyPayload(sheet(), lib, [], { mood: 'walking' }).mood).toBe('walking');
    expect(B.applyPayload(sheet(), lib, [], {})).not.toHaveProperty('mood');
    expect(B.applyPayload(sheet(), lib, [], { mood: 'dancing' })).not.toHaveProperty('mood');
  });
  it('never poses anyone under 18 or of unknown age, and says why', () => {
    for (const age of [17, 17.9, 0, undefined, null, NaN, Infinity, '30']) {
      for (const mood of M.MOODS) {
        const p = B.applyPayload(sheet({ age }), lib, [], { mood });
        expect(p, String(age)).not.toHaveProperty('mood');
        expect(p.metahuman.notes.join(), String(age)).toContain('Only adults (18 or older) are posed');
      }
    }
    expect(B.applyPayload(sheet({ age: 18 }), lib, [], { mood: 'happy' }).mood).toBe('happy');
  });
  it('gives no note when no mood was asked for', () => {
    expect(M.moodFor(sheet({ age: 12 }), {})).toEqual({ mood: null, note: null });
  });
  it('lets only known moods through from the window, next to the layers', () => {
    expect(I.wanted({ bones: true, mood: 'sad' })).toEqual({ bones: true, mood: 'sad' });
    expect(I.wanted({ mood: { evil: 1 } })).toEqual({});
  });
  it('Studio and the window know the same moods', () => {
    const py = fs.readFileSync('studio/Content/Python/moods.py', 'utf8');
    const ui = fs.readFileSync('src/components/CastStudio.jsx', 'utf8');
    expect([...py.matchAll(/^ {4}'(\w+)': \(/gm)].map(m => m[1]).sort()).toEqual([...M.MOODS].sort());
    for (const id of M.MOODS) expect(ui, id).toContain(`['${id}', `);
  });
  it('tells the author when Studio could not move the character', () => {
    expect(B.partProblems({ mood_error: 'Could not move the character: x' })).toEqual(['Could not move the character: x']);
  });
});
