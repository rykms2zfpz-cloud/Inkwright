import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const A = require('../electron/studio/assets.cjs');

let ud, src;
beforeEach(() => {
  ud = fs.mkdtempSync(path.join(os.tmpdir(), 'iw-assets-'));
  src = fs.mkdtempSync(path.join(os.tmpdir(), 'iw-assets-src-'));
});
const put = (name, content) => { const p = path.join(src, name); fs.writeFileSync(p, content); return p; };
const fbx = name => put(name, Buffer.concat([Buffer.from('Kaydara FBX Binary  \0'), Buffer.alloc(64, 7)]));
const glb = name => put(name, Buffer.concat([Buffer.from('glTF'), Buffer.alloc(64, 1)]));
const known = { races: ['high-elf', 'centaur'], parts: ['long-elf-ears', 'horse-body'] };
const elfEars = () => ({ id: 'elf-ears-sculpt', for: { part: 'long-elf-ears' }, kind: 'part', source: 'blender', licence: 'my own work', skeleton: 'metahuman-body', files: [fbx('ears.fbx'), put('ears_albedo.png', 'png')] });

describe('Studio asset registry (M15 15a, ADR 061)', () => {
  it('copies, hashes and lists a registered model', () => {
    const e = A.add(ud, elfEars(), { ...known, now: new Date('2026-12-21T10:00:00.123Z') });
    expect(e.addedAt).toBe('2026-12-21T10:00:00Z');
    expect(e.files.map(f => f.name)).toEqual(['ears.fbx', 'ears_albedo.png']);
    expect(e.files[0].sha256).toMatch(/^[0-9a-f]{64}$/);
    fs.rmSync(src, { recursive: true });   // the registry keeps its own copy
    const [l] = A.list(ud);
    expect(l.problem).toBe('');
    expect(l.shareable).toBe(false);       // "my own work" is not an open licence
  });

  it('notices a copy that changed or went missing', () => {
    A.add(ud, elfEars(), known);
    const copy = path.join(A.dirOf(ud), 'files', 'elf-ears-sculpt', 'ears.fbx');
    fs.appendFileSync(copy, 'x');
    expect(A.list(ud)[0].problem).toMatch(/changed after it was registered/);
    expect(A.forStudio(ud)).toEqual([]);
    fs.rmSync(copy);
    expect(A.list(ud)[0].problem).toMatch(/ears\.fbx is missing/);
  });

  it('replaces an entry with the same id and removes old files', () => {
    A.add(ud, elfEars(), known);
    A.add(ud, { ...elfEars(), files: [glb('ears2.glb')] }, known);
    const all = A.list(ud);
    expect(all).toHaveLength(1);
    expect(fs.readdirSync(path.join(A.dirOf(ud), 'files', 'elf-ears-sculpt'))).toEqual(['ears2.glb']);
    expect(A.remove(ud, 'elf-ears-sculpt')).toBe(true);
    expect(A.list(ud)).toEqual([]);
    expect(fs.existsSync(path.join(A.dirOf(ud), 'files', 'elf-ears-sculpt'))).toBe(false);
    expect(A.remove(ud, 'elf-ears-sculpt')).toBe(false);
  });

  it('gives Studio absolute paths, the idle apart from the models', () => {
    A.add(ud, { id: 'centaur-body', for: { race: 'centaur' }, kind: 'creature', source: 'inkwright-script', licence: 'MIT', skeleton: 'own', skeletonName: 'SK_Tauric', idle: 'idle.fbx', files: [fbx('body.fbx'), fbx('idle.fbx')] }, known);
    const [s] = A.forStudio(ud);
    expect(s.skeleton).toBe('own');
    expect(s.skeletonName).toBe('SK_Tauric');
    expect(s.models.map(p => path.basename(p))).toEqual(['body.fbx']);
    expect(path.isAbsolute(s.idle) && path.basename(s.idle)).toBe('idle.fbx');
    expect(A.list(ud)[0].shareable).toBe(true);
  });

  it('lets a body borrow the idle of a registered reference rig, and keeps the rig while it is used', () => {
    expect(() => A.add(ud, { id: 'horse', for: { part: 'horse-body' }, kind: 'part', source: 'inkwright-script', licence: 'MIT', skeleton: 'own', skeletonName: 'SK_Horse', idleFrom: 'pony', files: [fbx('horse.fbx')] }, known))
      .toThrow(/no registered reference rig called "pony"/);
    expect(() => A.add(ud, { id: 'pony', for: {}, kind: 'rig', source: 'inkwright-script', licence: 'MIT', skeleton: 'own', skeletonName: 'SK_Pony', files: [fbx('pony.fbx')] }, known))
      .toThrow(/reference rig needs/);
    A.add(ud, { id: 'pony', for: {}, kind: 'rig', source: 'inkwright-script', licence: 'MIT', skeleton: 'own', skeletonName: 'SK_Pony', idle: 'pony.fbx', files: [fbx('pony.fbx')] }, known);
    A.add(ud, { id: 'horse', for: { part: 'horse-body' }, kind: 'part', source: 'inkwright-script', licence: 'MIT', skeleton: 'own', skeletonName: 'SK_Horse', idleFrom: 'pony', files: [fbx('horse.fbx')] }, known);
    const s = Object.fromEntries(A.forStudio(ud).map(x => [x.id, x]));
    expect(s.horse.idleFrom).toBe('pony');
    expect(s.pony.models.map(p => path.basename(p))).toEqual(['pony.fbx']);   // mesh and idle in one file
    expect(path.basename(s.pony.idle)).toBe('pony.fbx');
    expect(() => A.remove(ud, 'pony')).toThrow(/horse takes the idle from pony/);
    A.remove(ud, 'horse');
    expect(A.remove(ud, 'pony')).toBe(true);
  });

  it('refuses entries with one plain sentence', () => {
    const bad = (patch, re) => expect(() => A.add(ud, { ...elfEars(), ...patch }, known)).toThrow(re);
    bad({ licence: ' ' }, /which licence/);
    bad({ id: 'Elf Ears' }, /short name/);
    bad({ for: { part: 'tentacles' } }, /no part called "tentacles"/);
    bad({ kind: 'creature', for: { race: 'centaur' } }, /needs its own skeleton/);
    bad({ skeleton: 'own' }, /skeleton's name/);
    bad({ files: [put('only.png', 'png')] }, /at least one \.fbx or \.glb/);
    bad({ files: [put('fake.fbx', 'not a model at all')] }, /does not look like a real FBX/);
    bad({ files: [fbx('a.fbx'), put('notes.txt', 'x')] }, /neither a model/);
    bad({ idle: 'walk.fbx' }, /idle animation file walk\.fbx/);
    expect(A.list(ud)).toEqual([]);
  });

  it('never calls Character Creator models shareable, whatever the licence says', () => {
    const a = { ...A.add(ud, { ...elfEars(), source: 'cc5', licence: 'MIT' }, known) };
    expect(A.shareable(a)).toBe(false);
    expect(A.shareable({ ...a, source: 'image-to-3d', licence: 'CC-BY 4.0' })).toBe(true);
  });

  it('sends the models oldest first, so Studio takes the newest of several for one race', () => {
    A.add(ud, { ...elfEars(), id: 'a-new' }, { ...known, now: new Date('2026-12-23T10:00:00Z') });
    A.add(ud, { ...elfEars(), id: 'b-old' }, { ...known, now: new Date('2026-12-01T10:00:00Z') });
    expect(A.forStudio(ud).map(a => a.id)).toEqual(['b-old', 'a-new']);
  });

  it('says so when the registry file is damaged', () => {
    fs.mkdirSync(A.dirOf(ud), { recursive: true });
    fs.writeFileSync(path.join(A.dirOf(ud), 'registry.json'), JSON.stringify({ schemaVersion: 1, assets: [{ id: 'x' }] }));
    expect(() => A.list(ud)).toThrow(/could not be read/);
  });
});
