import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(import.meta.url);
const F = require('../electron/studio/face.cjs');
const { applyPayload, partProblems } = require('../electron/studio/bridge.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const sheet = (o = {}) => ({ id: 'mira', sex: 'female', ancestry: [{ race: 'human', share: 1 }], look: {}, ...o });

describe('faces in Studio (ADR 104)', () => {
  it('reads what the look says about each part of the face', () => {
    expect(F.said('A square jaw and a hooked nose.')).toEqual({ jawSquare: 1, noseHook: 1 });
    expect(F.said('Wide-set eyes, thin lips.')).toEqual({ eyesApart: 0.8, lips: -1 });
    expect(F.said('High cheekbones and large green eyes.')).toEqual({ cheekbones: 1, eyeSize: 0.8 });
    expect(F.said('Long legs, small hands, broad shoulders. Red hair.')).toEqual({});
  });

  it('words win over race, race over sex, and nobody shares a face', () => {
    const near = (a, b) => expect(Math.abs(a - b)).toBeLessThanOrEqual(0.31);
    near(F.faceFor(sheet({ look: { description: 'Thin lips.' } }), lib).lips, -1);
    near(F.faceFor(sheet({ ancestry: [{ race: 'high-elf', share: 1 }] }), lib).cheekbones, 1);
    near(F.faceFor(sheet({ sex: 'male' }), lib).jawSquare, 0.5);
    const a = F.faceFor(sheet(), lib), b = F.faceFor(sheet({ id: 'tomas' }), lib);
    expect(a).not.toEqual(b);
    expect(F.faceFor(sheet(), lib)).toEqual(a);
    for (const r of lib.races.keys()) for (const v of Object.values(F.faceFor(sheet({ ancestry: [{ race: r, share: 1 }] }), lib))) expect(Math.abs(v)).toBeLessThanOrEqual(1);
  });

  it('in a mix the race that gives the face counts', () => {
    expect(F.faceRace(sheet({ ancestry: [{ race: 'human', share: 0.6 }, { race: 'orc', share: 0.4, regions: ['face'] }] }))).toBe('orc');
  });

  it('Studio knows every feature, and the author hears when a face was left alone', () => {
    const py = fs.readFileSync('studio/Content/Python/face_shape.py', 'utf8');
    for (const f of F.FEATURES) expect(py, f).toContain(`'${f}': {`);
    expect(Object.keys(applyPayload(sheet(), lib).face)).toEqual(F.FEATURES);
    expect(partProblems({}, { face: 'kept' })[0]).toMatch(/shaped by hand/);
    expect(partProblems({}, { face: 'shaped' })).toEqual([]);
  });
});
