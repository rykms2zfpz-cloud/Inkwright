// M2: provider layer, claudeGuard (the content firewall), fake-claude and fake-ollama tests (HANDOFF Part 4, 7.2).
// No real AI is called: Claude is a fake child process, Ollama a tiny local HTTP server.
import { test, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { mainSource } from './mainSource.mjs';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const settings = require('../electron/core/settings.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const guard = require('../electron/ai/guard.cjs');
const claude = require('../electron/ai/providers/claude.cjs');
const ollama = require('../electron/ai/providers/ollama.cjs');
const residency = require('../electron/ai/residency.cjs');
const llm = require('../electron/ai/llm.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const notes = require('../electron/core/notes.cjs');
const voice = require('../electron/core/voice.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-ai-'));
const EXPLICIT = 'Her breath caught as he traced the line of her collarbone, slow and certain, and she pulled him closer in the dark of the cabin while the storm hammered the shutters outside.';
const PROSE = n => Array.from({ length: n }, (_, i) => `The courier counted the coins twice before the ledger keeper looked up from page ${i}.`).join(' ');

// ---------- fake claude ----------
/** @type {{ args: string[], stdin: string, cwd: string }[]} */
let spawned = [];
/** Lines the fake prints for one run (the default is a plain successful answer). */
let script = (/** @type {string[]} */ _args, /** @type {string} */ _stdin) => [JSON.stringify({ type: 'result', result: 'ok', session_id: 's1' })];
const realDeps = { ...claude.deps };

function fakeChild(args, opts) {
  const p = new EventEmitter();
  p.stdout = new EventEmitter(); p.stderr = new EventEmitter();
  p.exitCode = null; p.pid = 4242;
  const rec = { args, stdin: '', cwd: opts.cwd };
  spawned.push(rec);
  let killed = false;
  const close = code => { if (p.exitCode != null) return; p.exitCode = code; p.emit('close', code); };
  p.kill = () => { killed = true; setImmediate(() => close(1)); };
  p.stdin = {
    on() {},
    end(data) {
      rec.stdin = String(data || '');
      const lines = script(args, rec.stdin);
      let i = 0;
      const next = () => {
        if (killed) return;
        if (i < lines.length) { p.stdout.emit('data', lines[i++] + '\n'); setImmediate(next); } else close(0);
      };
      setImmediate(next);
    },
  };
  fakeChild.last = p;
  return p;
}

beforeEach(() => {
  settings.init(tmp());
  settings.set({ backend: 'claude', claudeEffort: '' });
  spawned = [];
  script = () => [JSON.stringify({ type: 'result', result: 'ok', session_id: 's1' })];
  claude.deps.find = () => 'fake-claude';
  claude.deps.spawn = (_exe, args, opts) => fakeChild(args, opts);
  claude.deps.execFile = (_cmd, _args, _o, cb) => { fakeChild.last?.kill(); cb?.(null, ''); };
  guard.setSource(() => new guard.Firewall());
});
afterEach(() => { Object.assign(claude.deps, realDeps); guard.setSource(() => new guard.Firewall()); });

/** A novel with one normal and one explicit chapter, wired to the firewall like main.cjs does. */
function explicitNovel() {
  const n = createNovel(tmp(), 'Guarded');
  n.write('Story Bible.md', '# Story Bible\n\nMara is a courier in the city of Hask.');
  const calm = n.nextChapterPath('Calm');
  n.write(calm, `# Calm\n\n${PROSE(8)}`);
  const hot = n.nextChapterPath('Storm');
  n.write(hot, `# Storm\n\nThe cabin door stuck in the wet frame and the lamp guttered twice. ${EXPLICIT}`);
  guard.setLevel(n, hot, 'sexual');
  guard.setSource(() => guard.Firewall.forNovel(n));
  return { n, calm, hot };
}
const blocked = e => e.code === 'CLAUDE_BLOCKED';

// ---------- the firewall itself ----------

test('guard: a quote of 8+ words from an explicit chapter is blocked, ordinary text passes', () => {
  const { n, hot } = explicitNovel();
  const fw = guard.Firewall.forNovel(n);
  assert.throws(() => fw.check({ purpose: 't', text: 'Make this better: "she pulled him closer in the dark of the cabin"' }), blocked);
  assert.throws(() => fw.check({ purpose: 't', text: '*Her* BREATH caught — as he traced the line of her collarbone' }), blocked, 'formatting and case do not hide it');
  assert.throws(() => fw.check({ purpose: 't', sceneIds: [hot], text: 'summary only' }), blocked, 'naming the scene is enough');
  fw.check({ purpose: 't', text: `Plan the next chapter. ${PROSE(2)}` });
  assert.throws(() => fw.check({ text: 'anything' }), blocked, 'no purpose, no call');
});

test('guard: older History versions of an explicit chapter are blocked too, and the flag follows a rename', () => {
  const { n, hot } = explicitNovel();
  n.write(hot, '# Storm\n\nA cleaned-up version with nothing in it.');
  assert.throws(() => guard.Firewall.forNovel(n).check({ purpose: 't', text: EXPLICIT }), blocked);
  const next = n.renameChapter(hot, 'Tempest');
  assert.equal(guard.load(n).files[next], 'sexual');
  assert.throws(() => guard.Firewall.forNovel(n).check({ purpose: 't', sceneIds: [next], text: '' }), blocked);
});

test('guard: explicit output of the local writer is remembered by fingerprint only', () => {
  const n = createNovel(tmp(), 'Prints');
  guard.registerExplicit(n, EXPLICIT);
  assert.doesNotMatch(fs.readFileSync(path.join(n.dir, guard.STORE), 'utf8'), /collarbone/);
  assert.throws(() => guard.Firewall.forNovel(n).check({ purpose: 't', text: EXPLICIT }), blocked);
});

test('guard fails closed: if the flags cannot be read, nothing goes to Claude', async () => {
  const n = createNovel(tmp(), 'Broken');
  fs.mkdirSync(path.join(n.dir, 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(n.dir, guard.STORE), '"not an object"');
  guard.setSource(() => guard.Firewall.forNovel(n));
  await assert.rejects(llm.complete({ guard: { purpose: 'muse' }, prompt: 'hi' }), blocked);
  guard.setSource(() => { throw new Error('disk gone'); });
  await assert.rejects(llm.complete({ guard: { purpose: 'muse' }, prompt: 'hi' }), blocked);
  assert.equal(spawned.length, 0);
});

test('guard: deny rules for Claude file tools are relative to the novel and escape pattern characters', () => {
  const fw = new guard.Firewall({ flagged: [{ path: 'Chapters/Chapter 003 - Night [draft]*.md', texts: [] }] });
  assert.deepEqual(fw.denyRules().slice(0, 2), ['Read(./Chapters/Chapter 003 - Night \\[draft\\]\\*.md)', 'Read(./.margin/history/**)']);
  assert.ok(fw.touches('/n', '/n/Chapters/Chapter 003 - Night [draft]*.md'));
  assert.ok(!fw.touches('/n', '/n/Chapters/Chapter 001.md'));
  assert.deepEqual(new guard.Firewall().denyRules(), []);
});

// ---------- every Claude call site (HANDOFF Part 4 P0 #1: "push a sexual-flagged scene through every call site") ----------

test('call sites: write next chapter after an explicit chapter is stopped before Claude starts', async () => {
  const { n } = explicitNovel();
  const job = { signal: new AbortController().signal, say() {}, setStage() {}, token() {}, result: null };
  await assert.rejects(pipeline.writeChapter(n, job, {}), blocked);
  assert.equal(spawned.length, 0);
});

test('call sites: map, revise and rewrite of an explicit chapter are stopped', async () => {
  const { n, hot } = explicitNovel();
  const job = { signal: new AbortController().signal, say() {}, setStage() {}, token() {}, result: null };
  await assert.rejects(pipeline.mapChapter(n, hot, job), blocked);
  await assert.rejects(pipeline.reviseChapter(n, hot, job), blocked);
  await assert.rejects(pipeline.rewritePassage(n, 'A brand-new sentence not saved yet.', 'tighten', { rel: hot }), blocked, 'unsaved text of an explicit chapter');
  await assert.rejects(pipeline.rewritePassage(n, EXPLICIT, 'tighten'), blocked, 'a selection copied from it');
  assert.equal(spawned.length, 0);
});

test('call sites: notes desk, muse and voice never carry explicit text', async () => {
  const { n } = explicitNovel();
  await assert.rejects(notes.send(n, `Fix this: ${EXPLICIT}`), blocked);
  await assert.rejects(notes.museSend(n, 'ideas?', { selection: EXPLICIT }), blocked);
  const p = voice.addProfile ? voice.addProfile(n, { name: 'Mine', sample: `${PROSE(4)} ${EXPLICIT}` }) : null;
  if (p) await assert.rejects(voice.describe(n, p.id), blocked);
  assert.equal(spawned.length, 0);
});

test('call sites: Claude file tools are switched off while the novel has explicit chapters', async () => {
  const { n } = explicitNovel();
  await notes.museSend(n, 'What could happen next in Hask?');
  const args = spawned[0].args;
  assert.equal(args[args.indexOf('--tools') + 1], '', 'no Read/Grep for Claude');
});

test('call sites: a normal novel still gets read-only file tools', async () => {
  const n = createNovel(tmp(), 'Normal');
  n.write(n.nextChapterPath('A'), `# A\n\n${PROSE(4)}`);
  guard.setSource(() => guard.Firewall.forNovel(n));
  await notes.museSend(n, 'Ideas?');
  const args = spawned[0].args;
  assert.equal(args[args.indexOf('--tools') + 1], 'Read,Glob,Grep');
});

// ---------- the agent ----------

test('agent: explicit chapters get deny rules, and Grep is off', async () => {
  const { n, hot } = explicitNovel();
  await claude.agent({ guard: { purpose: 'agent' }, prompt: 'Tidy the Story Bible', system: 's', cwd: n.root });
  const a = spawned[0].args;
  assert.ok(!a[a.indexOf('--tools') + 1].includes('Grep'));
  const deny = a[a.indexOf('--disallowedTools') + 1];
  assert.ok(deny.includes(`Read(./${hot})`) && deny.includes('Bash') && deny.includes('Grep') && deny.includes('Read(./.margin/history/**)'));
});

test('agent watchdog: opening an explicit chapter stops the run at once', async () => {
  const { n, hot } = explicitNovel();
  script = () => [
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: path.join(n.root, hot) } }] } }),
    JSON.stringify({ type: 'result', result: 'done' }),
  ];
  await assert.rejects(claude.agent({ guard: { purpose: 'agent' }, prompt: 'Read chapter 2', system: 's', cwd: n.root }), blocked);
});

test('agent watchdog: a tool result carrying explicit text stops the run', async () => {
  const { n } = explicitNovel();
  fs.writeFileSync(path.join(n.root, 'Reference Material', 'copy.md'), EXPLICIT);
  script = () => [
    JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: [{ type: 'text', text: EXPLICIT }] }] } }),
    JSON.stringify({ type: 'result', result: 'done' }),
  ];
  await assert.rejects(claude.agent({ guard: { purpose: 'agent' }, prompt: 'Read the copy', system: 's', cwd: n.root }), blocked);
});

// ---------- the Claude runner (fake claude) ----------

test('fake claude: prompt goes over stdin, never on the command line; lean flags are set', async () => {
  const r = await claude.once({ guard: { purpose: 't' }, system: 'sys', prompt: 'Hello "quoted" & <tags>', kind: 'chat' });
  assert.equal(r.value, 'ok');
  assert.equal(spawned[0].stdin, 'Hello "quoted" & <tags>');
  assert.ok(!spawned[0].args.some(a => a.includes('Hello')));
  for (const f of ['-p', '--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']) assert.ok(spawned[0].args.includes(f), f);
});

test('fake claude: streaming tokens and structured output are parsed', async () => {
  script = () => [
    JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hel' } } }),
    JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'lo' } } }),
    JSON.stringify({ type: 'result', result: 'Hello' }),
  ];
  let got = '';
  assert.equal((await claude.once({ guard: { purpose: 't' }, prompt: 'x', onToken: t => { got += t; } })).value, 'Hello');
  assert.equal(got, 'Hello');
  script = () => [JSON.stringify({ type: 'result', result: '', structured_output: { a: 1 }, session_id: 's9' })];
  assert.deepEqual(await claude.once({ guard: { purpose: 't' }, prompt: 'x', schema: { type: 'object' } }), { value: { a: 1 }, session: 's9' });
  assert.ok(spawned[1].args.includes('--json-schema'));
});

test('fake claude: errors become plain sentences', async () => {
  script = () => [JSON.stringify({ type: 'result', is_error: true, result: 'Invalid API key · Please run /login' })];
  await assert.rejects(claude.once({ guard: { purpose: 't' }, prompt: 'x' }), /not signed in/);
});

test('every AI call declares a purpose (llm.complete refuses one without)', async () => {
  await assert.rejects(llm.complete({ prompt: 'x' }), blocked);
  assert.equal(spawned.length, 0);
  const src = ['notes', 'pipeline', 'planner', 'voice'].map(f => fs.readFileSync(path.join('electron/core', `${f}.cjs`), 'utf8')).join('\n');
  const calls = src.match(/llm\.complete\(\{[\s\S]{0,40}/g) || [];
  assert.ok(calls.length >= 8);
  for (const c of calls) assert.match(c, /guard:/, c);
  const main = mainSource();
  for (const c of main.match(/claude\.(agent|once)\(\{[^]{0,30}/g) || []) assert.match(c, /guard:/, c);
});

// ---------- fake ollama ----------

/** A small Ollama: /api/version, /api/tags, /api/ps, /api/generate (load/unload), /api/chat (streaming). */
function fakeOllama({ installed, loaded = [] }) {
  const calls = [];
  const state = { loaded: [...loaded] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const b = body ? JSON.parse(body) : null;
      calls.push({ path: req.url, body: b });
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/version') return res.end(JSON.stringify({ version: '0.13.0' }));
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: installed }));
      if (req.url === '/api/ps') return res.end(JSON.stringify({ models: state.loaded.map(name => ({ name, model: name, size: 9e9, size_vram: 9e9, context_length: 16384 })) }));
      if (req.url === '/api/generate') {
        if (b.keep_alive === 0) state.loaded = state.loaded.filter(x => x !== b.model); else if (!state.loaded.includes(b.model)) state.loaded.push(b.model);
        return res.end(JSON.stringify({ done: true, done_reason: b.keep_alive === 0 ? 'unload' : 'load' }));
      }
      if (req.url === '/api/chat') {
        res.write(JSON.stringify({ message: { content: 'Local ' } }) + '\n');
        res.end(JSON.stringify({ message: { content: 'prose.' }, done: true }) + '\n');
        return;
      }
      res.statusCode = 404; res.end('{}');
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ host: `http://127.0.0.1:${server.address().port}`, calls, state, close: () => server.close() })));
}
const GB = 1024 ** 3;
const WRITER = { name: 'rocinante:12b', size: 8.7 * GB, details: { family: 'llama', parameter_size: '12B', quantization_level: 'Q5_K_M', format: 'gguf' } };
const HELPER = { name: 'gemma4:12b', size: 8 * GB, details: { quantization_level: 'Q4_K_M', format: 'gguf' } };
const CLOUD = { name: 'gpt-oss:120b-cloud', size: 384, details: {} };

test('fake ollama: discovery lists models with size, quant and GPU share', async () => {
  const o = await fakeOllama({ installed: [WRITER, CLOUD], loaded: ['rocinante:12b'] });
  try {
    const d = await residency.discover(o.host);
    assert.equal(d.version, '0.13.0');
    assert.deepEqual(d.models.map(m => [m.name, m.quant, m.local]), [['rocinante:12b', 'Q5_K_M', true], ['gpt-oss:120b-cloud', '', false]]);
    assert.equal(d.loaded[0].gpu, 1);
    assert.equal((await residency.discover('http://127.0.0.1:9')).running, false);
  } finally { o.close(); }
});

test('fake ollama: residency unloads the other model (keep_alive 0) before loading the wanted one', async () => {
  const o = await fakeOllama({ installed: [WRITER, HELPER], loaded: ['gemma4:12b'] });
  try {
    const r = await residency.ensureOnly(o.host, 'rocinante:12b');
    assert.deepEqual(r.unloaded, ['gemma4:12b']);
    assert.deepEqual(o.state.loaded, ['rocinante:12b']);
    const gen = o.calls.filter(c => c.path === '/api/generate').map(c => [c.body.model, c.body.keep_alive]);
    assert.deepEqual(gen, [['gemma4:12b', 0], ['rocinante:12b', '30m']]);
    const again = await residency.ensureOnly(o.host, 'rocinante:12b');
    assert.deepEqual(again, { unloaded: [], loadedMs: 0, gpu: 1 }, 'nothing to do the second time');
  } finally { o.close(); }
});

test('fake ollama: explicit chapters go to a local model, never to a cloud model or another computer', async () => {
  const o = await fakeOllama({ installed: [WRITER, CLOUD] });
  try {
    const { hot } = explicitNovel();
    settings.set({ backend: 'ollama', ollamaHost: o.host, ollamaModel: 'rocinante:12b' });
    const r = await llm.complete({ guard: { purpose: 'write.rewrite', sceneIds: [hot] }, prompt: `Continue: ${EXPLICIT}` });
    assert.equal(r.value, 'Local prose.');
    settings.set({ ollamaModel: 'gpt-oss:120b-cloud' });
    await assert.rejects(llm.complete({ guard: { purpose: 'write.rewrite' }, prompt: `Continue: ${EXPLICIT}` }), e => e.code === 'MATURE_REMOTE');
    settings.set({ ollamaHost: o.host.replace('127.0.0.1', 'gpu-box.local'), ollamaModel: 'rocinante:12b' });
    await assert.rejects(llm.complete({ guard: { purpose: 'write.rewrite' }, prompt: `Continue: ${EXPLICIT}` }), e => e.code === 'MATURE_REMOTE');
    assert.ok(!o.calls.some(c => c.path === '/api/chat' && c.body.model.includes('cloud')), 'nothing explicit reached the cloud model');
    settings.set({ ollamaHost: o.host, ollamaModel: 'gpt-oss:120b-cloud' });
    assert.equal((await llm.complete({ guard: { purpose: 'plan.turn' }, prompt: 'Plan the next arc.' })).value, 'Local prose.', 'normal work may use any model');
  } finally { o.close(); }
});

test('ollama is started with one model at a time and cloud models off', () => {
  assert.deepEqual(ollama.SERVE_ENV, { OLLAMA_MAX_LOADED_MODELS: '1', OLLAMA_NUM_PARALLEL: '1', OLLAMA_FLASH_ATTENTION: '1', OLLAMA_KV_CACHE_TYPE: 'q8_0', OLLAMA_NO_CLOUD: '1' });
  assert.ok(ollama.isLocalHost('http://localhost:11434') && !ollama.isLocalHost('http://192.168.1.5:11434'));
});

test('providers report capabilities instead of callers assuming them', () => {
  assert.equal(claude.capabilities.jsonSchema, true);
  assert.equal(claude.capabilities.local, false);
  assert.equal(ollama.capabilities.local, true);
  assert.equal(ollama.capabilities.dry, false, 'Ollama has no DRY sampler (HANDOFF Part 4 #6)');
});

test('fake ollama: a model for searching is never offered as a writer', async () => {
  const SEARCH = { name: 'qwen3-embedding:0.6b', size: 0.6 * GB, details: { family: 'qwen3' } }, OLD = { name: 'all-minilm:latest', size: 0.6 * GB, details: { family: 'bert' } };
  const o = await fakeOllama({ installed: [SEARCH, WRITER, OLD] });
  try {
    const d = await residency.discover(o.host);
    assert.deepEqual(d.models.map(m => [m.name, m.writes]), [['qwen3-embedding:0.6b', false], ['rocinante:12b', true], ['all-minilm:latest', false]]);
    assert.deepEqual(residency.writers(d.models), ['rocinante:12b']);
  } finally { o.close(); }
});
