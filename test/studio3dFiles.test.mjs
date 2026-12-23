import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const F = require('../electron/studio/files3d.cjs');

const ada = { id: 'a', name: 'Ada: the "Red"', age: 30, schemaVersion: 1 };
/** A small character the way Unreal writes it: not in the scene, the skin's picture moved aside, a black helper over the eyes. */
function unreal(change = () => {}) {
  const uv = Buffer.alloc(16);
  [1, 0, 1.5, 1].forEach((v, i) => uv.writeFloatLE(v, i * 4));
  const head = Buffer.alloc(8);
  head.writeUInt32LE(16, 0); head.writeUInt32LE(0x004e4942, 4);
  const move = { extensions: { KHR_texture_transform: { offset: [-1, 0.5], scale: [1, 2] } } };
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ name: 'Untitled' }], buffers: [{ byteLength: 16 }], bufferViews: [{ buffer: 0, byteLength: 16 }],
    accessors: [{ bufferView: 0, componentType: 5126, type: 'VEC2', count: 2 }],
    nodes: [{ name: 'Inkwright character', children: [1, 2] }, { name: 'Body', mesh: 0, skin: 0 }, { name: 'Face', mesh: 1 }],
    skins: [{ joints: [0, 1, 2] }],
    meshes: [{ primitives: [{ material: 0, attributes: { TEXCOORD_0: 0 } }] }, { primitives: [{ material: 1, attributes: {} }, { material: 2, attributes: {} }] }],
    materials: [{ name: 'Skin', pbrMetallicRoughness: { baseColorTexture: { index: 0, ...structuredClone(move) } }, normalTexture: { index: 1, ...structuredClone(move) } }, { name: 'Head', pbrMetallicRoughness: { baseColorTexture: { index: 2 } } }, { name: 'MID_MI_eye_occlusion_unified_Editable_2' }] };
  change(json);
  return F.close(json, Buffer.concat([head, uv]));
}

/** A Studio that saves this file. */
function studio(bytes, over = {}) {
  const temp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'iw-3d-')), 'in'), written = {}, asked = [];
  const call = async (_fn, p) => {
    asked.push(p);
    if (p.model !== 'status') { if (bytes) fs.writeFileSync(path.join(temp, 'character.glb'), bytes); return { state: 'running' }; }
    return over.status || { state: 'done', left: ['eyelashes', 'partial-scales'] };
  };
  return { temp, written, asked, go: (sheets, o = {}) => F.take({ novel: { writeRaw: (f, b) => { written[f] = b; } }, sheets, temp, call, wait: async () => {}, now: () => 1, ...o }) };
}

describe('3D files from Studio (ADR 123)', () => {
  it('repairs what Unreal leaves out: the scene, the moved picture, the helpers over the eyes', () => {
    const r = F.repair(unreal(), 'Ada'), { json, rest } = F.open(r.bytes);
    expect(json.scenes).toEqual([{ name: 'Ada', nodes: [0] }]);
    expect([0, 1, 2, 3].map(i => rest.readFloatLE(8 + i * 4))).toEqual([0, 0.5, 0.5, 2.5]);
    expect(JSON.stringify(json)).not.toContain('KHR_texture_transform":{');
    expect(json.meshes[1].primitives).toEqual([{ material: 1, attributes: {} }]);
    expect(json.asset.copyright).toContain('licence');
    expect([r.bones, r.pieces, r.bytes.length % 4]).toEqual([3, 2, 0]);
  });
  it('leaves the picture where it is when two pieces share it differently', () => {
    const r = F.open(F.repair(unreal(j => { j.meshes[1].primitives.push({ material: 0, attributes: { TEXCOORD_0: 0 } }); }), 'Ada').bytes);
    expect(r.rest.readFloatLE(8)).toBe(1);
    expect(r.json.materials[0].normalTexture.extensions).toBeTruthy();
  });
  /** Body and Face as one triangle low down and one high up (metres, y is up). */
  function twoTriangles() {
    const spots = [[0, 0, 0], [0.1, 0, 0], [0, 0.1, 0], [0, 1.5, 0], [0.1, 1.5, 0], [0, 1.6, 0]], bin = Buffer.alloc(8 + 72 + 12);
    bin.writeUInt32LE(84, 0); bin.writeUInt32LE(0x004e4942, 4);
    spots.flat().forEach((v, i) => bin.writeFloatLE(v, 8 + i * 4));
    [0, 1, 2, 3, 4, 5].forEach((v, i) => bin.writeUInt16LE(v, 80 + i * 2));
    const mesh = () => ({ primitives: [{ material: 0, indices: 1, attributes: { POSITION: 0 } }] });
    return { rest: bin, json: { nodes: [{ name: 'Body', mesh: 0 }, { name: 'Face', mesh: 1 }], meshes: [mesh(), mesh()], bufferViews: [{ byteLength: 72 }, { byteOffset: 72, byteLength: 12 }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 6 }, { bufferView: 1, componentType: 5123, count: 6 }] } };
  }
  it('takes out the legs under an animal\'s legs and the head under an animal\'s head', () => {
    const legs = twoTriangles();
    F.carve(legs.json, legs.rest, { legs: { below: 60, side: 30 } });
    expect(legs.json.accessors[1].count).toBe(3);
    expect([0, 1, 2].map(i => legs.rest.readUInt16LE(80 + i * 2))).toEqual([3, 4, 5]);
    const hands = twoTriangles();
    F.carve(hands.json, hands.rest, { legs: { below: 60, side: 0 } });   // further out than the hands' line: stays
    expect(hands.json.accessors[1].count).toBe(6);
    const head = twoTriangles();
    F.carve(head.json, head.rest, { head: { above: 135 } });
    expect([0, 1, 2].map(i => head.rest.readUInt16LE(80 + i * 2))).toEqual([0, 1, 2]);
    const all = twoTriangles();
    F.carve(all.json, all.rest, { head: { above: -5 } });
    expect(all.json.nodes[1]).toEqual({ name: 'Face' });
  });
  it('draws a human ear in to the head and leaves the rest of the face alone', () => {
    const t = twoTriangles();
    [0.09, 1.5, 0].forEach((v, i) => t.rest.writeFloatLE(v, 8 + 12 * 3 + i * 4));   // the rim of an ear that sits at x 7, z 150
    F.carve(t.json, t.rest, { ears: [[7, 0, 150, 1], [-7, 0, 150, 1]] });
    expect(t.rest.readFloatLE(8 + 12 * 3)).toBeLessThan(0.073);
    expect(t.rest.readFloatLE(8 + 12)).toBeCloseTo(0.1);
    expect(t.json.accessors[0].max[1]).toBeCloseTo(1.6);
  });
  it('refuses to guess when a cut is needed and the file is built differently', () => {
    const t = twoTriangles();
    t.json.accessors[0].componentType = 5122;
    expect(() => F.carve(t.json, t.rest, { legs: { below: 60, side: 30 } })).toThrow('differently than expected');
    expect(() => F.carve(t.json, t.rest, { legs: { below: 'x' } })).not.toThrow();
  });
  it('never saves a body without the picture its clothing is painted on, or without a head', async () => {
    const bare = studio(unreal(j => { delete j.materials[0].pbrMetallicRoughness.baseColorTexture; }));
    await expect(bare.go([ada])).rejects.toThrow('clothing');
    const headless = studio(unreal(j => { j.nodes[2].name = 'x'; }));
    await expect(headless.go([ada])).rejects.toThrow('head is missing');
    await expect(studio(Buffer.from('nonsense')).go([ada])).rejects.toThrow('not a complete 3D model');
    await expect(studio(unreal().subarray(0, 200)).go([ada])).rejects.toThrow('not a complete 3D model');
    await expect(studio(null).go([ada])).rejects.toThrow('did not save the file');
    expect([bare.written, headless.written]).toEqual([{}, {}]);
    expect([bare.temp, headless.temp].map(f => fs.existsSync(f))).toEqual([false, false]);
  });
  it('refuses minors, characters without an age, an empty stage and a line-up before Studio is asked', async () => {
    const s = studio(unreal());
    for (const age of [17, null, undefined, '30', NaN]) await expect(s.go([{ ...ada, age }])).rejects.toThrow('only made of adults');
    await expect(s.go([])).rejects.toThrow('first');
    await expect(s.go([ada, { ...ada, id: 'b', name: 'Bo' }])).rejects.toThrow('one character');
    expect(s.asked).toEqual([]);
  });
  it('puts the file with the character, with a note; an .fbx that fails leaves the .glb', async () => {
    const s = studio(unreal());
    const r = await s.go([ada], { blender: 'blender.exe', fbx: async (_exe, glb) => { expect(F.open(glb)).toBeTruthy(); return Buffer.from('fbx'); } });
    const dir = 'Art/Characters/Ada- the -Red-/3D', base = `${dir}/Ada- the -Red-`;
    expect(r).toEqual({ dir, files: [`${base}.glb`, `${base}.fbx`], left: ['eyelashes', 'partial-scales'], problem: '' });
    expect(JSON.parse(s.written[`${base}.json`])).toMatchObject({ kind: 'studio-3d', character: ada.name, files: ['Ada- the -Red-.glb', 'Ada- the -Red-.fbx'], bones: 3, left: ['eyelashes', 'partial-scales'] });
    expect(JSON.parse(s.written[`${base}.json`])).not.toHaveProperty('model');
    const f = studio(unreal());
    expect(await f.go([ada], { blender: 'blender.exe', fbx: async () => { throw new Error('No Blender.'); } })).toMatchObject({ files: [`${base}.glb`], problem: 'No Blender.' });
    expect(Object.keys(f.written)).toEqual([`${base}.glb`, `${base}.json`]);
    await expect(studio(unreal(), { status: { state: 'failed', error: 'No room.' } }).go([ada])).rejects.toThrow('No room.');
  });
});
