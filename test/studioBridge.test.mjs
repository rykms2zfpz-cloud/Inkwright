import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const B = require('../electron/studio/bridge.cjs');

const OBJ = '/Game/Python/inkwright_bridge_PY.Default__InkwrightBridge';
/** A fake Remote Control server: records the request, answers like UE 5.9 did in the spike. */
function fakeFetch(answer, status = 200) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { ok: status < 400, status, text: async () => (typeof answer === 'string' ? answer : JSON.stringify({ ReturnValue: JSON.stringify(answer) })) };
  };
  return { fetch, calls };
}
const client = f => B.createClient({ projectDir: 'X', fetch: f, info: () => ({ objectPath: OBJ }) });

describe('Studio bridge (M15 PR 13)', () => {
  it('calls a bridge function with one JSON payload and returns its answer', async () => {
    const { fetch, calls } = fakeFetch({ ok: true, engine: '5.9.0', studio: '0.1.0' });
    expect(await client(fetch).ping()).toEqual({ engine: '5.9.0', studio: '0.1.0' });
    expect(calls[0].url).toBe('http://127.0.0.1:30010/remote/object/call');
    expect(calls[0].init.method).toBe('PUT');
    expect(calls[0].body).toEqual({ objectPath: OBJ, functionName: 'ping', parameters: { payload: '{}' } });
  });

  it('only calls the allowed functions', async () => {
    const { fetch, calls } = fakeFetch({ ok: true });
    await expect(client(fetch).call('ExecutePythonCommand')).rejects.toThrow(/no function called/);
    expect(calls).toHaveLength(0);
    expect(B.FUNCTIONS).toEqual(['ping', 'apply_sheet', 'poll_changes', 'export', 'render_turntable', 'poll_choices', 'show_stats', 'universe']);
  });

  it('turns failures into plain sentences', async () => {
    await expect(client(fakeFetch({ ok: false, error: 'Could not apply the character: bad' }).fetch).call('apply_sheet', {})).rejects.toThrow('Could not apply the character: bad');
    await expect(client(fakeFetch('Function ping is not allowed by remote control settings', 403).fetch).ping()).rejects.toThrow(/allow-list/);
    await expect(client(fakeFetch('Object: /Game/X does not exist', 400).fetch).ping()).rejects.toThrow(/bridge is not loaded/);
    await expect(client(fakeFetch('<html>', 200).fetch).ping()).rejects.toThrow(/cannot read/);
    const down = async () => { const e = new TypeError('fetch failed'); e.cause = { code: 'ECONNREFUSED' }; throw e; };
    await expect(client(down).ping()).rejects.toThrow(/not running/);
    const none = B.createClient({ projectDir: 'X', fetch: fakeFetch({ ok: true }).fetch, info: () => null });
    await expect(none.ping()).rejects.toThrow(/has not started yet/);
  });

  it('reads the bridge path Studio writes at start-up', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-'));
    expect(B.bridgeInfo(dir)).toBeNull();
    fs.mkdirSync(path.join(dir, 'Saved'));
    fs.writeFileSync(path.join(dir, 'Saved', 'inkwright-bridge.json'), JSON.stringify({ objectPath: OBJ, engine: '5.9.0' }));
    expect(B.bridgeInfo(dir).objectPath).toBe(OBJ);
    fs.writeFileSync(path.join(dir, 'InkwrightStudio.uproject'), '{}');
    expect(B.findProject(dir)).toBe(path.join(dir, 'InkwrightStudio.uproject'));
    expect(B.findProject('')).toBeNull();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('finds the newest UE 5 install, or the configured one', () => {
    const have = new Set([
      path.join('E:\\Epic Games', 'UE_5.7', 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe'),
      path.join('E:\\Epic Games', 'UE_5.9', 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe'),
      path.join('D:\\UE', 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe'),
    ]);
    const o = { roots: ['C:\\Epic Games', 'E:\\Epic Games'], exists: p => have.has(p), list: d => (d === 'E:\\Epic Games' ? ['UE_5.7', 'Launcher', 'UE_5.9'] : []) };
    expect(B.findEngine(o)).toEqual({ exe: path.join('E:\\Epic Games', 'UE_5.9', 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe'), version: '5.9' });
    expect(B.findEngine({ ...o, configured: 'D:\\UE' }).exe).toBe(path.join('D:\\UE', 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe'));
    expect(B.findEngine({ ...o, list: () => [] })).toBeNull();
  });

  it('the GPU queue frees the card before Studio opens', async () => {
    const { createQueue } = require('../electron/comfy/gpuQueue.cjs');
    const calls = [];
    const q = createQueue({
      unloadOllama: async () => { calls.push('ollama'); return ['mistral-nemo']; },
      comfyBase: () => 'x', free: async () => { calls.push('comfy'); }, stopKobold: async () => { calls.push('kobold'); }, onStage: m => calls.push(m),
    });
    expect(await q.run('studio', async () => 'open')).toBe('open');
    expect(calls).toEqual(['ollama', 'comfy', 'kobold', 'Freed the graphics card for Inkwright Studio (unloaded mistral-nemo)']);
  });

  it('says what Studio could not do', () => {
    expect(B.partProblems({ attached: ['cat-ears'], ear_error: 'Could not hide the human ears: x', groom_error: { mane: 'no strands' } }))
      .toEqual(['Could not hide the human ears: x', 'Hair or fur mane: no strands']);
    expect(B.partProblems({ attached: [] })).toEqual([]);
    expect(B.partProblems(undefined)).toEqual([]);
  });

  it('sends the sheet with its main race and a safe asset path', () => {
    const lib = { races: new Map([['high-elf', { id: 'high-elf' }], ['human', { id: 'human' }]]) };
    const p = B.applyPayload({ id: 'aelith-2', ancestry: [{ race: 'human', share: 0.25 }, { race: 'high-elf', share: 0.75 }] }, lib);
    expect(p.race).toEqual({ id: 'high-elf' });
    expect(p.asset).toBe('/Game/Inkwright/Characters/aelith_2');
    expect(B.applyPayload({ id: 'x' }, lib).race).toBeNull();
  });

  it('sends the registered models for the character\'s parts and race, with the rigs they borrow an idle from (15a)', () => {
    const lib = require('../electron/builders/templates.cjs').loadAll();
    const reg = (id, kind, forWhat, extra = {}) => ({ id, kind, for: forWhat, skeleton: 'own', skeletonName: 'SK', models: ['m.fbx'], textures: [], idle: '', idleFrom: '', sha256: id, ...extra });
    const registered = [reg('pony', 'rig', {}, { idle: 'pony.fbx' }), reg('horse', 'part', { part: 'horse-body' }, { idleFrom: 'pony' }),
      reg('wings', 'part', { part: 'bat-wings' }), reg('elf-body', 'body', { race: 'high-elf' })];
    const centaur = { id: 'c', sex: 'male', ancestry: [{ race: 'centaur', share: 1 }], look: {} };
    expect(B.applyPayload(centaur, lib, registered).assets.map(a => a.id)).toEqual(['horse', 'pony']);
    expect(B.applyPayload({ ...centaur, ancestry: [{ race: 'high-elf', share: 1 }] }, lib, registered).assets.map(a => a.id)).toEqual(['elf-body']);
    expect(B.applyPayload(centaur, lib).assets).toEqual([]);
  });
});
