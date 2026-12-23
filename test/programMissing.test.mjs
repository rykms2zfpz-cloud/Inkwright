// A program that is not installed, or can't be started, gives a sentence; it never takes Inkwright down with it.
// (A failed spawn sends an "error" event later; without a listener Node treats it as an uncaught error.)
import { test } from 'vitest';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ollama = require('../electron/ai/providers/ollama.cjs');
const comfy = require('../electron/comfy/client.cjs');

test('starting Ollama on a PC without it says so', async () => {
  const PATH = process.env.PATH;
  process.env.PATH = '';
  try { await assert.rejects(ollama.ensureRunning(), /Ollama was not found/); } finally { process.env.PATH = PATH; }
});

test('a Python that can\'t be started stops the wait for ComfyUI at once', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-comfy-'));
  const python = path.join(root, 'python.exe');
  fs.writeFileSync(python, 'not a program');
  const t = Date.now();
  await assert.rejects(comfy.start({ root, python }, { port: 9, waitMs: 20000 }), /could not be started/);
  assert.ok(Date.now() - t < 5000);
});

test('a Claude Code that can\'t be started ends the chapter agent with its reason', async () => {
  const claude = require('../electron/ai/providers/claude.cjs');
  const old = { ...claude.deps };
  const gone = path.join(os.tmpdir(), 'inkwright-no-claude', 'claude.exe');
  Object.assign(claude.deps, { find: () => gone });
  try { await assert.rejects(claude.agent({ guard: { purpose: 'write' }, prompt: 'x', system: 'y', cwd: os.tmpdir() }), /ENOENT/); } finally { Object.assign(claude.deps, old); }
});
