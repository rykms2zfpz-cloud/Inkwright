'use strict';
// Pictures of whoever stands on Studio's stage (M15 item 18, M18 item 28; ADR 111). Studio takes them into a folder of the
// app's own; the app checks them and puts them into the novel's Art folder with a note of how they were made. No model
// paints them, so they don't count as AI pictures. Fails closed: only characters whose sheets say 18 or older.
const fs = require('fs');
const path = require('path');

const SHOTS = Object.freeze({ front: 'Front', side: 'Side', back: 'Back', face: 'Face', view: 'As it stands in Studio' });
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

/** The views to take, in Studio's order. In a line-up people hide each other from the side, and there is no one face. @param {any} asked @param {number} people */
function views(asked, people) {
  const out = Object.keys(SHOTS).filter(k => Array.isArray(asked) && asked.includes(k) && (people === 1 || (k !== 'side' && k !== 'face')));
  if (!out.length) throw new Error('Tick at least one view.');
  return out;
}

/** A name Windows accepts as a folder. @param {string} name */
const folder = name => String(name).replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80) || 'Character';

/**
 * Takes the pictures and puts them into the novel.
 * @param {{ novel: any, sheets: any[], shots: any, temp: string, call: (fn: string, p: any, o?: any) => Promise<any>, freeName: (novel: any, dir: string, base: string) => string,
 *   wait?: (ms: number) => Promise<unknown>, now?: () => number, onStep?: (s: { at: number, of: number }) => void }} o
 * @returns {Promise<{ files: string[], dir: string }>}
 */
async function take({ novel, sheets, shots, temp, call, freeName, wait = ms => new Promise(r => { setTimeout(r, ms); }), now = Date.now, onStep = () => {} }) {
  const why = refusal(sheets);
  if (why) throw new Error(why);
  const list = views(shots, sheets.length), alone = sheets.length === 1, dir = alone ? `Art/Characters/${folder(sheets[0].name)}` : 'Art/Cast';
  fs.mkdirSync(temp, { recursive: true });
  try {
    await call('export', { pictures: { folder: temp, shots: list } });
    const until = now() + 5 * 60000;
    /** @type {any} */ let s;
    for (;;) {
      s = await call('export', { pictures: 'status' });
      onStep({ at: Math.min(list.length, (s.files || []).length + 1), of: list.length });
      if (s.state === 'done') break;
      if (s.state !== 'running') throw new Error(s.error ? `Studio could not take the pictures: ${s.error}` : 'Studio stopped before the pictures were done.');
      if (now() > until) throw new Error('Studio took too long. Is its window busy or asking something?');
      await wait(500);
    }
    const files = [], who = sheets.map(x => x.name).join(', ');
    for (const shot of list) {
      let b;
      try { b = fs.readFileSync(path.join(temp, `${shot}.png`)); } catch { throw new Error(`Studio did not save the picture “${/** @type {any} */ (SHOTS)[shot]}”.`); }
      b = onlyPicture(b);
      if (!b) throw new Error('Studio saved a file that is not a complete picture.');
      const label = /** @type {any} */ (SHOTS)[shot], file = freeName(novel, dir, `Studio ${shot}`);
      novel.writeRaw(file, b);
      novel.writeRaw(file.replace(/\.png$/, '.json'), JSON.stringify({ version: 1, kind: 'studio', character: alone ? sheets[0].name : '', title: alone ? label : `${who}: ${label.toLowerCase()}`, shot, made: MADE, created: new Date(now()).toISOString() }, null, 2) + '\n');
      files.push(file);
    }
    return { files, dir };
  } finally { for (const k of Object.keys(SHOTS)) fs.rmSync(path.join(temp, `${k}.png`), { force: true }); try { fs.rmdirSync(temp); } catch { /* something else is in it: left alone */ } }
}

module.exports = { SHOTS, MADE, onlyPicture, adult, refusal, views, take };
