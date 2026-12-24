// S17 (ADR 147): reading aloud with Kokoro, run by KoboldCpp on this PC. KoboldCpp is a stand-in here.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const s = require('../electron/ai/speaker.cjs');

/** A WAV of n samples with the value v. */
const wav = (n, v) => { const b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(v, 44 + i * 2); return b; };

/** A PC with KoboldCpp and the voice; `up`: the process answers. */
function pc({ tts = true, external = false, crash = 0 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-voice-')), exe = path.join(dir, 'koboldcpp.exe'), model = path.join(dir, 'voice.gguf');
  fs.writeFileSync(exe, ''); fs.writeFileSync(model, '');
  const w = { up: external, starts: [], said: [], kills: 0, proc: null };
  const deps = {
    spawn: (_exe, args) => { w.starts.push(args); w.up = true; w.proc = Object.assign(new EventEmitter(), { pid: 7, stdout: null, stderr: null }); return w.proc; },
    kill: () => { w.kills++; w.up = false; w.proc?.emit('exit', 0); }, sleep: async () => {}, idle: 30,
    fetchFn: async (url, o) => {
      if (!w.up) throw new Error('refused');
      if (url.endsWith('/api/extra/version')) return { ok: true, json: async () => ({ result: 'KoboldCpp', version: '1.126.2', tts }) };
      const b = JSON.parse(o.body); w.said.push(b);
      if (crash-- > 0) { w.up = false; w.proc?.emit('exit', 1); throw new Error('fetch failed'); }
      return { ok: true, arrayBuffer: async () => { const x = wav(b.input.length, w.said.length); return x.buffer.slice(x.byteOffset, x.byteOffset + x.length); } };
    },
  };
  return { w, o: { exe, model, host: 'http://127.0.0.1:5011', voice: 'af_heart' }, sp: s.speaker(deps) };
}

test('a long sentence is cut at a comma, never above the length that crashes KoboldCpp', () => {
  const long = Array(9).fill('and the river carried the lamps past the old mill where nobody had lived').join(', ') + '.';
  const parts = s.cut(long);
  assert.ok(parts.length > 1 && parts.every(p => p.split(' ').length <= 40));
  assert.equal(parts.join(' '), long); assert.ok(parts.slice(0, -1).every(p => p.endsWith(',')));
  assert.deepEqual(s.cut('Oh.'), ['Oh.']);
  assert.ok(s.cut(Array(100).fill('word').join(' ')).every(p => p.split(' ').length <= 40), 'also without a comma');
});

test('starts KoboldCpp with only the voice, for this PC only and without the graphics card, and speaks', async () => {
  const { w, o, sp } = pc();
  const b = await sp.say('The lamp went out.', o);
  assert.equal(b.subarray(0, 4).toString(), 'RIFF');
  const a = w.starts[0];
  assert.deepEqual([a[a.indexOf('--ttsmodel') + 1], a[a.indexOf('--host') + 1], a[a.indexOf('--port') + 1]], [o.model, '127.0.0.1', '5011']);
  assert.ok(a.includes('--usecpu') && a.includes('--nomodel') && !a.includes('--model'));
  await sp.say('Again.', o); assert.equal(w.starts.length, 1);
  assert.deepEqual(w.said[0], { input: 'The lamp went out.', voice: 'af_heart', response_format: 'wav' });
  sp.stopNow();
});

test('the parts of a long sentence become one sound', async () => {
  const { w, o, sp } = pc(), long = Array(70).fill('word').join(' ');
  const b = await sp.say(long, o), n = w.said.reduce((x, r) => x + r.input.length, 0);
  assert.equal(w.said.length, 2); assert.equal(b.length, 44 + n * 2); assert.equal(b.readUInt32LE(40), n * 2); assert.equal(b.readUInt32LE(4), 36 + n * 2);
  assert.equal(b.readInt16LE(b.length - 2), 2, 'the second part is at the end');
  sp.stopNow();
});

test('after a crash it starts once more; twice in a row is an error', async () => {
  const one = pc({ crash: 1 }); await one.sp.say('Hello there.', one.o); assert.equal(one.w.starts.length, 2); one.sp.stopNow();
  const two = pc({ crash: 2 }); await assert.rejects(two.sp.say('Hello there.', two.o), /voice/); two.sp.stopNow();
});

test('stops by itself when nobody listens, and leaves a program it did not start alone', async () => {
  const { w, o, sp } = pc(); await sp.say('Hello.', o); await new Promise(r => setTimeout(r, 120)); assert.equal(w.kills, 1);
  const ext = pc({ external: true }); await ext.sp.say('Hello.', { ...ext.o, exe: '', model: '' }); await new Promise(r => setTimeout(r, 120)); ext.sp.stopNow();
  assert.deepEqual([ext.w.starts.length, ext.w.kills], [0, 0]);
});

// Seen on 24 December: Inkwright was gone before Windows had stopped KoboldCpp, which then stayed (1.6 GB, and with the writer the graphics card).
test.runIf(process.platform === 'win32')('when Inkwright closes, the program is really gone before it goes on', async () => {
  const { spawn } = require('child_process'), { runner } = require('../electron/ai/koboldRun.cjs');
  let child = /** @type {any} */ (null), up = false;
  const r = runner({ spawn: () => { up = true; child = spawn(process.execPath, ['-e', "require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }); setInterval(() => {}, 1000)"], { stdio: 'ignore' }); return child; }, version: async () => (up ? '1' : null), sleep: async () => {} });
  await r.ensure({ exe: process.execPath, model: process.execPath, host: 'http://127.0.0.1:5099' });
  r.stopNow();
  assert.throws(() => process.kill(child.pid, 0), /ESRCH/);
});

test('the text never leaves this PC, and another program at that address is not taken for the voice', async () => {
  const { w, o, sp } = pc(); await assert.rejects(sp.say('Hello.', { ...o, host: 'http://192.168.1.9:5011' }), /this PC/); assert.equal(w.said.length, 0);
  const other = pc({ external: true, tts: false }); await assert.rejects(other.sp.say('Hello.', other.o), /5011/); assert.equal(other.w.said.length, 0);
  await assert.rejects(sp.say('Hello.', { ...o, voice: '../x' }), /voice/);
});
