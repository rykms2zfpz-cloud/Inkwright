// The "3D models" form of the Cast view (M15 15a, ADR 061): what it sends is what the registry accepts.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { change, emptyForm, fileName, formProblem, idOf, toEntry, KINDS, SOURCES, SKELETONS } from '../src/studioModels.js';
const require = createRequire(import.meta.url);
const A = require('../electron/studio/assets.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const parts = A.partChoices(lib.parts);
const known = { races: [...lib.races.keys()], parts: [...lib.parts.keys()] };

const tmp = p => fs.mkdtempSync(path.join(os.tmpdir(), p));
const fbx = name => { const p = path.join(tmp('iw-form-'), name); fs.writeFileSync(p, Buffer.concat([Buffer.from('Kaydara FBX Binary  \0'), Buffer.alloc(64, 7)])); return p; };
const fill = (...patches) => patches.reduce(change, emptyForm());

describe('3D models form', () => {
  it('makes a valid id from any name', () => {
    expect(idOf("Mara's Elf Ears")).toBe('mara-s-elf-ears');
    expect(idOf('Öhrchen (v2)')).toBe('ohrchen-v2');
    expect(idOf('耳')).toBe('');
    expect(idOf('x'.repeat(63) + ' y')).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
    expect(fileName('C:\\models\\ears.fbx')).toBe('ears.fbx');
  });

  it('every choice in the form is one the registry knows', () => {
    const shape = A.Asset.shape;
    for (const [list, field] of [[KINDS, 'kind'], [SOURCES, 'source'], [SKELETONS, 'skeleton']]) for (const [v] of list) expect(shape[field].safeParse(v).success, v).toBe(true);
  });

  it('a part, a reference rig and a model that borrows its idle all register', () => {
    const ud = tmp('iw-form-ud-');
    const ears = fill({ model: fbx('ears.fbx'), name: 'Elf ears', part: 'long-elf-ears', licence: 'my own work' });
    expect(formProblem(ears, parts)).toBe('');
    A.add(ud, toEntry(ears), known);
    const rig = fill({ model: fbx('pony.fbx'), name: 'Pony', licence: 'CC0' }, { kind: 'rig' }, { skeletonName: 'quadruped' });
    expect(rig.skeleton).toBe('own');
    expect(A.add(ud, toEntry(rig), known).idle).toBe('pony.fbx');
    const horse = fill({ model: fbx('horse.fbx'), name: 'Horse', part: 'horse-body', licence: 'CC0' }, { skeleton: 'own', skeletonName: 'horse', motion: 'rig' });
    expect(formProblem(horse, parts)).toMatch(/borrow the animation from/);
    expect(A.add(ud, toEntry(change(horse, { rig: 'pony' })), known).idleFrom).toBe('pony');
    expect(A.list(ud).map(a => a.id)).toEqual(['elf-ears', 'horse', 'pony']);
  });

  it('sends a separate animation file, and drops bone choices that no longer apply', () => {
    const f = fill({ model: 'C:\\a\\tail.fbx', name: 'Tail', skeleton: 'own', skeletonName: 'tail', motion: 'file' });
    expect(formProblem(f, parts)).toBe('Pick the animation file.');
    const e = toEntry(change(f, { idleFile: 'C:\\a\\sway.fbx' }));
    expect(e).toMatchObject({ idle: 'sway.fbx', files: ['C:\\a\\tail.fbx', 'C:\\a\\sway.fbx'] });
    const still = toEntry(change(f, { idleFile: 'C:\\a\\sway.fbx', skeleton: 'none' }));
    expect(still.files).toEqual(['C:\\a\\tail.fbx']);
    expect(still).not.toHaveProperty('idle');
    expect(still).not.toHaveProperty('skeletonName');
  });

  it('offers only parts a model can replace', () => {
    const ids = parts.map(p => p.id);
    expect(ids).toContain('long-elf-ears');
    for (const painted of ['full-scales', 'glowing-eyes', 'elemental-aura']) expect(ids).not.toContain(painted);
    const fur = fill({ model: 'a.fbx', name: 'Fur', part: 'full-fur' });
    expect(formProblem(fur, parts)).toMatch(/MetaHuman’s body skeleton/);
    expect(formProblem(change(fur, { skeleton: 'metahuman-body' }), parts)).toBe('');
  });
});
