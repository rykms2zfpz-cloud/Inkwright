import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../electron/studio/pictures.cjs');
const B = require('../electron/studio/bridge.cjs');

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const ada = { id: 'a', name: 'Ada: the "Red"', age: 30 }, cy = { id: 'c', name: 'Cy', age: 44 };

/** A Studio that saves one picture per question, each with leftovers of Unreal's memory after the end. */
function studio(over = {}) {
  const temp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'iw-pic-')), 'in'), written = {}, asked = [];
  let shots = [], files = [];
  const call = async (fn, p) => {
    asked.push([fn, p]);
    if (p.pictures === 'status') {
      const next = shots.shift();
      if (next) { fs.writeFileSync(path.join(temp, `${next}.png`), over.bytes || Buffer.concat([png, Buffer.from('secret')])); files = [...files, `${next}.png`]; }
      return over.status || { state: shots.length ? 'running' : 'done', files };
    }
    shots = [...p.pictures.shots];
    return { state: 'running', files: [] };
  };
  return { temp, written, asked, go: (sheets, list) => P.take({ novel: { writeRaw: (f, b) => { written[f] = b; } }, sheets, shots: list, temp, call, freeName: (_n, dir, base) => `${dir}/${base}.png`, wait: async () => {}, now: over.now || (() => 1000) }) };
}

describe('pictures from Studio (ADR 111)', () => {
  it('saves the views of one character into their folder, with a note of how they were made', async () => {
    const s = studio();
    const r = await s.go([ada], ['face', 'front', 'nonsense']);
    expect(r).toEqual({ turn: 0, dir: 'Art/Characters/Ada- the -Red-', files: ['Art/Characters/Ada- the -Red-/Studio front.png', 'Art/Characters/Ada- the -Red-/Studio face.png'] });
    expect(s.asked[0]).toEqual(['export', { pictures: { folder: s.temp, shots: ['front', 'face'] } }]);
    expect(s.written[r.files[0]].equals(png)).toBe(true);   // without what Unreal left behind the picture
    const side = JSON.parse(s.written[r.files[1].replace('.png', '.json')]);
    expect(side).toMatchObject({ kind: 'studio', character: ada.name, title: 'Face', shot: 'face' });
    expect(side).not.toHaveProperty('model');   // no model painted it: it is not counted as an AI picture
    expect(fs.existsSync(s.temp)).toBe(false);
  });
  it('a line-up has no side and no face, and belongs to nobody', async () => {
    const s = studio();
    const r = await s.go([ada, cy], ['front', 'side', 'face', 'back']);
    expect(r.files).toEqual(['Art/Cast/Studio front.png', 'Art/Cast/Studio back.png']);
    expect(JSON.parse(s.written['Art/Cast/Studio front.json'])).toMatchObject({ character: '', title: 'Ada: the "Red", Cy: front' });
    await expect(s.go([ada, cy], ['face'])).rejects.toThrow('at least one view');
  });
  it('refuses minors, characters without an age, and an empty stage before Studio is asked', async () => {
    const s = studio();
    for (const age of [17, null, undefined, '30', NaN]) await expect(s.go([cy, { id: 'b', name: 'Bo', age }], ['front'])).rejects.toThrow('Not: Bo.');
    await expect(s.go([], ['front'])).rejects.toThrow('Show a character in Studio first');
    expect(s.asked).toEqual([]);
    const payload = age => B.applyPayload({ id: 'x', name: 'X', age, sex: 'female', ancestry: [{ race: 'human', share: 1 }], look: {} }, { races: new Map() });
    expect([30, 18, 17, null].map(a => payload(a).adult)).toEqual([true, true, false, false]);
  });
  it('says what went wrong and leaves no file behind', async () => {
    const bad = studio({ bytes: Buffer.from('not a picture') });
    await expect(bad.go([ada], ['front'])).rejects.toThrow('not a complete picture');
    const cut = studio({ bytes: png.subarray(0, png.length - 3) });
    await expect(cut.go([ada], ['front'])).rejects.toThrow('not a complete picture');
    await expect(studio({ status: { state: 'failed', error: 'No light.' } }).go([ada], ['front'])).rejects.toThrow('No light.');
    let t = 0;
    await expect(studio({ status: { state: 'running', files: [] }, now: () => { t += 100000; return t; } }).go([ada], ['front'])).rejects.toThrow('took too long');
    expect([bad.written, cut.written]).toEqual([{}, {}]);
    expect([bad.temp, cut.temp].map(f => fs.existsSync(f))).toEqual([false, false]);
  });
  it('keeps the pictures of a turntable for the window, one by one, and then puts the video among the clips (ADR 118)', async () => {
    const temp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'iw-turn-')), 'in'), names = ['turn_000.png', 'turn_001.png'];
    const go = turn => P.take({ novel: { writeRaw() {} }, sheets: [ada], shots: ['turn'], temp, freeName: () => '', wait: async () => {}, now: () => 1,
      call: async (_fn, p) => { if (p.pictures !== 'status') for (const n of names) fs.writeFileSync(path.join(temp, n), Buffer.concat([png, Buffer.from('rest')])); return { state: 'done', files: names, turn }; } });
    await expect(go(3)).rejects.toThrow('every picture of the turntable');
    expect(fs.existsSync(temp)).toBe(false);
    expect(await go(2)).toEqual({ dir: 'Art/Characters/Ada- the -Red-', files: [], turn: 2 });
    expect(P.frame(temp, 1).equals(png)).toBe(true);
    for (const i of [-1, 1.5, '1', '../x', 1000]) expect(() => P.frame(temp, i)).toThrow('no such picture');
    fs.writeFileSync(path.join(temp, 'mine.txt'), 'x');
    P.clear(temp);
    expect(fs.readdirSync(temp)).toEqual(['mine.txt']);

    const written = { 'Art/Clips/Ada- the -Red- turntable.mp4': 'older' }, novel = { exists: f => f in written, writeRaw: (f, b) => { written[f] = b; } };
    const mp4 = new Uint8Array(2000);
    mp4.set(Buffer.from('ftyp'), 4);
    const file = P.saveTurn({ novel, name: ada.name, bytes: mp4, seconds: 6 });
    expect(file).toBe('Art/Clips/Ada- the -Red- turntable (2).mp4');
    expect(JSON.parse(written['Art/Clips/Ada- the -Red- turntable (2).json'])).toMatchObject({ kind: 'studio', seconds: 6, character: ada.name });
    for (const bytes of [null, 'ftyp', new Uint8Array(2000), mp4.subarray(0, 500)]) expect(() => P.saveTurn({ novel, name: 'Ada', bytes, seconds: 6 })).toThrow('not a video');
  });
  it('the window and the bridge know the same views, and the bridge checks the age itself', () => {
    const ui = fs.readFileSync('src/components/CastStudio.jsx', 'utf8'), bridge = fs.readFileSync('studio/Content/Python/inkwright_bridge.py', 'utf8'), photos = fs.readFileSync('studio/Content/Python/photos.py', 'utf8');
    for (const [k, label] of Object.entries(P.SHOTS)) { expect(ui).toContain(`['${k}', '${label}']`); expect(photos).toContain(`'${k}'`); }
    expect(bridge).toMatch(/if not _state\['adults'\]:\s+return _err\(/);
  });
});
