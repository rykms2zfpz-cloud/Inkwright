// M10 leftover: a ComfyUI that Inkwright started and couldn't stop (Inkwright crashed or was killed) is stopped on the
// next start. Only that exact process: the pid file plus its command line must match, so the author's own ComfyUI and
// a different program that got the same process number are never touched.
import { test, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import orphan from '../electron/comfy/orphan.cjs';

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-orphan-')), 'comfyui.pid.json');
const entry = { pid: 4242, python: 'E:\\StableDiffusion\\ComfyUI\\venv\\Scripts\\python.exe', root: 'E:\\StableDiffusion\\ComfyUI', port: 8188 };
const OURS = '"E:\\StableDiffusion\\ComfyUI\\venv\\Scripts\\python.exe" main.py --listen 127.0.0.1 --port 8188 --disable-auto-launch';

function deps({ alive = true, cmd = OURS } = {}) {
  const killed = [];
  return { killed, alive: () => alive, commandLine: async () => cmd, kill: async pid => { killed.push(pid); } };
}

test('no pid file: nothing to do', async () => {
  expect(await orphan.cleanup(tmp(), deps())).toBe('none');
});

test('the process we started is still running: it is stopped and the file removed', async () => {
  const f = tmp(); orphan.record(f, entry);
  const d = deps();
  expect(await orphan.cleanup(f, d)).toBe('stopped');
  expect(d.killed).toEqual([4242]);
  expect(fs.existsSync(f)).toBe(false);
});

test('the process is gone: only the file is removed', async () => {
  const f = tmp(); orphan.record(f, entry);
  const d = deps({ alive: false });
  expect(await orphan.cleanup(f, d)).toBe('gone');
  expect(d.killed).toEqual([]);
  expect(fs.existsSync(f)).toBe(false);
});

test('another program has that process number now, or another ComfyUI: never touched', async () => {
  for (const cmd of ['C:\\Windows\\notepad.exe', '"E:\\StableDiffusion\\ComfyUI\\venv\\Scripts\\python.exe" main.py --port 8188', '"D:\\Other\\python.exe" main.py --listen 127.0.0.1 --port 8188 --disable-auto-launch', OURS.replace('8188', '8190'), '']) {
    const f = tmp(); orphan.record(f, entry);
    const d = deps({ cmd });
    expect(await orphan.cleanup(f, d), cmd).toBe('not-ours');
    expect(d.killed).toEqual([]);
    expect(fs.existsSync(f)).toBe(false);
  }
});

test('the command line matches in any case and with forward slashes', async () => {
  const f = tmp(); orphan.record(f, entry);
  const d = deps({ cmd: OURS.toLowerCase().replace(/\\/g, '/') });
  expect(await orphan.cleanup(f, d)).toBe('stopped');
});

test('a broken pid file is removed, nothing is stopped', async () => {
  const f = tmp(); fs.writeFileSync(f, '{oops');
  const d = deps();
  expect(await orphan.cleanup(f, d)).toBe('none');
  expect(d.killed).toEqual([]);
  expect(fs.existsSync(f)).toBe(false);
});

test('forget removes the file; recording again replaces it', () => {
  const f = tmp();
  orphan.record(f, entry); orphan.record(f, { ...entry, pid: 7 });
  expect(JSON.parse(fs.readFileSync(f, 'utf8')).pid).toBe(7);
  orphan.forget(f); orphan.forget(f);
  expect(fs.existsSync(f)).toBe(false);
});
