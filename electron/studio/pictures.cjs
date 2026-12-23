'use strict';
// Pictures of whoever stands on Studio's stage (M15 item 18, M18 item 28; ADR 111). Studio takes them into a folder of the
// app's own; the app checks them and puts them into the novel's Art folder with a note of how they were made. No model
// paints them, so they don't count as AI pictures. Fails closed: only characters whose sheets say 18 or older.
const fs = require('fs');
const path = require('path');

const SHOTS = Object.freeze({ front: 'Front', side: 'Side', back: 'Back', face: 'Face', view: 'As it stands in Studio', turn: 'Once around (video)' });
const ALONE = ['side', 'face', 'turn'];   // in a line-up people hide each other from the side, and there is no one face
const MADE = 'Inkwright Studio (Unreal Engine, MetaHuman)';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Does the sheet say 18 or older? No age means no. @param {any} sheet */
const adult = sheet => typeof sheet?.age === 'number' && Number.isFinite(sheet.age) && sheet.age >= 18;

/** Why these characters can't be photographed, or ''. @param {any[]} sheets */
function refusal(sheets) {
  if (!sheets.length) return 'Show a character in Studio first; then take the pictures.';
  const no = sheets.filter(s => !adult(s)).map(s => s.name);
  return no.length ? `Pictures are only taken of adults (18 or older, with the age on the sheet). Not: ${no.join(', ')}.` : '';
}

/**
 * The picture without what Unreal leaves behind it: it writes its whole buffer, with leftovers of its memory after the end.
 * null when the file is no complete PNG. @param {Buffer} b
 */
function onlyPicture(b) {
  if (!b.subarray(0, 8).equals(PNG)) return null;
  for (let i = 8; i + 12 <= b.length;) {
    const end = i + 12 + b.readUInt32BE(i);
    if (b.toString('latin1', i + 4, i + 8) === 'IEND') return end <= b.length ? b.subarray(0, end) : null;
    i = end;
  }
  return null;
}

/** The views to take, in Studio's order. @param {any} asked @param {number} people */
function views(asked, people) {
  const out = Object.keys(SHOTS).filter(k => Array.isArray(asked) && asked.includes(k) && (people === 1 || !ALONE.includes(k)));
  if (!out.length) throw new Error('Tick at least one view.');
  return out;
}

/** A name Windows accepts as a folder. @param {string} name */
const folder = name => String(name).replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || 'Character';

/**
 * Takes the pictures and puts them into the novel.
 * @param {{ novel: any, sheets: any[], shots: any, temp: string, call: (fn: string, p: any, o?: any) => Promise<any>, freeName: (novel: any, dir: string, base: string) => string,
 *   wait?: (ms: number) => Promise<unknown>, now?: () => number, onStep?: (s: { at: number, of: number }) => void }} o
 * @returns {Promise<{ files: string[], dir: string, turn: number }>} turn: how many pictures of the turntable wait in `temp` (frame, saveTurn, clear)
 */
async function take({ novel, sheets, shots, temp, call, freeName, wait = ms => new Promise(r => { setTimeout(r, ms); }), now = Date.now, onStep = () => {} }) {
  const why = refusal(sheets);
  if (why) throw new Error(why);
  const list = views(shots, sheets.length), alone = sheets.length === 1, dir = alone ? `Art/Characters/${folder(sheets[0].name)}` : 'Art/Cast';
  fs.mkdirSync(temp, { recursive: true });
  let turn = 0;
  try {
    await call('export', { pictures: { folder: temp, shots: list } });
    const until = now() + 12 * 60000;
    /** @type {any} */ let s;
    for (;;) {
      s = await call('export', { pictures: 'status' });
      const all = list.length + (list.includes('turn') ? (s.turn || 1) - 1 : 0);
      onStep({ at: Math.min(all, (s.files || []).length + 1), of: all });
      if (s.state === 'done') break;
      if (s.state !== 'running') throw new Error(s.error ? `Studio could not take the pictures: ${s.error}` : 'Studio stopped before the pictures were done.');
      if (now() > until) throw new Error('Studio took too long. Is its window busy or asking something?');
      await wait(500);
    }
    const files = [], who = sheets.map(x => x.name).join(', ');
    for (const shot of list.filter(x => x !== 'turn')) {
      let b;
      try { b = fs.readFileSync(path.join(temp, `${shot}.png`)); } catch { throw new Error(`Studio did not save the picture “${/** @type {any} */ (SHOTS)[shot]}”.`); }
      b = onlyPicture(b);
      if (!b) throw new Error('Studio saved a file that is not a complete picture.');
      const label = /** @type {any} */ (SHOTS)[shot], file = freeName(novel, dir, `Studio ${shot}`);
      novel.writeRaw(file, b);
      novel.writeRaw(file.replace(/\.png$/, '.json'), JSON.stringify({ version: 1, kind: 'studio', character: alone ? sheets[0].name : '', title: alone ? label : `${who}: ${label.toLowerCase()}`, shot, made: MADE, created: new Date(now()).toISOString() }, null, 2) + '\n');
      files.push(file);
    }
    if (list.includes('turn')) {
      const n = (s.files || []).filter((/** @type {string} */ f) => FRAME.test(f)).length;
      if (n < 2 || n !== s.turn) throw new Error('Studio did not save every picture of the turntable.');
      turn = n;
    }
    return { files, dir, turn };
  } finally { clear(temp, !turn); }
}

const FRAME = /^turn_\d{3}\.png$/;
/** Takes our own files out of the folder; anything else in it is left alone. @param {string} temp @param {boolean} [frames] the turntable's too */
function clear(temp, frames = true) {
  let names;
  try { names = fs.readdirSync(temp); } catch { return; }
  for (const f of names) if (Object.hasOwn(SHOTS, f.replace(/\.png$/, '')) || (frames && FRAME.test(f))) fs.rmSync(path.join(temp, f), { force: true });
  try { fs.rmdirSync(temp); } catch { /* not empty */ }
}

/** One picture of the turntable for the window, which makes the video. @param {string} temp @param {unknown} i */
function frame(temp, i) {
  if (!Number.isInteger(i) || Number(i) < 0 || Number(i) > 999) throw new Error('There is no such picture.');
  const b = onlyPicture(fs.readFileSync(path.join(temp, `turn_${String(i).padStart(3, '0')}.png`)));
  if (!b) throw new Error('Studio saved a file that is not a complete picture.');
  return b;
}

/**
 * Puts the finished video among the novel's clips. @param {{ novel: any, name: string, bytes: any, seconds: number, now?: () => number }} o
 * @returns {string} the file
 */
function saveTurn({ novel, name, bytes, seconds, now = Date.now }) {
  const b = bytes instanceof Uint8Array ? Buffer.from(bytes) : null;
  if (!b || b.length < 1000 || b.length > 200e6 || b.toString('latin1', 4, 8) !== 'ftyp') throw new Error('That is not a video.');
  const base = `Art/Clips/${folder(name)} turntable`;
  let file = `${base}.mp4`;
  for (let i = 2; novel.exists(file); i++) file = `${base} (${i}).mp4`;
  novel.writeRaw(file, b);
  novel.writeRaw(file.replace(/\.mp4$/, '.json'), JSON.stringify({ version: 1, kind: 'studio', character: name, motion: `${name}, once around, filmed in Studio`, seconds, made: MADE, created: new Date(now()).toISOString() }, null, 2) + '\n');
  return file;
}

module.exports = { SHOTS, MADE, onlyPicture, adult, refusal, views, take, clear, frame, saveTurn };
