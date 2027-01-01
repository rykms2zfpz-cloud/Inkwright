// Claude through the Claude Code command-line tool, signed in with the user's own Claude account.
// No API key: every call runs the user's local `claude` (the copy that ships with the Claude desktop app,
// or a standalone install), so usage counts against their own Claude plan.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const settings = require('../../core/settings.cjs');
const limit = require('../claudeLimit.cjs');
const { itemReader } = require('../jsonItems.cjs');

const isWin = process.platform === 'win32';
const exeName = isWin ? 'claude.exe' : 'claude';

/** @param {string[]} list */
function newest(list) {
  /** @type {{ p: string, t: number } | null} */
  let best = null;
  for (const p of list) {
    try {
      const t = fs.statSync(p).mtimeMs;
      if (!best || t > best.t) best = { p, t };
    } catch { /* not there */ }
  }
  return best ? best.p : null;
}

/** @param {string} d */
function subdirs(d) {
  try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(d, e.name)); } catch { return []; }
}

/** An app started from the Dock gets a short PATH: a `claude` from npm or Homebrew then doesn't find its Node. @param {string} [platform] @param {string} [has] */
function widePath(platform = process.platform, has = process.env.PATH || '') {
  if (platform !== 'darwin') return has;
  const all = has.split(':').filter(Boolean);
  return [...all, ...['/opt/homebrew/bin', '/usr/local/bin'].filter(d => !all.includes(d))].join(':');
}

/** Every place the CLI is known to live, newest copy first. */
function candidates() {
  const home = os.homedir();
  const out = [];
  if (isWin) {
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const roaming = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    // Claude desktop app (Store / MSIX build): %LOCALAPPDATA%\Claude-Data\claude_<id>\claude-code\<version>\<hash>\claude.exe
    for (const base of [...subdirs(path.join(local, 'Claude-Data')).map(d => path.join(d, 'claude-code')), path.join(roaming, 'Claude', 'claude-code'), path.join(local, 'AnthropicClaude', 'claude-code')]) {
      for (const v of subdirs(base)) {
        out.push(path.join(v, exeName));
        for (const h of subdirs(v)) out.push(path.join(h, exeName));
      }
    }
    out.push(path.join(home, '.local', 'bin', exeName), path.join(home, '.claude', 'local', exeName), path.join(roaming, 'npm', 'claude.cmd'));
  } else {
    const base = path.join(home, 'Library', 'Application Support', 'Claude', 'claude-code');
    for (const v of subdirs(base)) {
      out.push(path.join(v, 'claude.app', 'Contents', 'MacOS', 'claude'));
      for (const h of subdirs(v)) out.push(path.join(h, 'claude.app', 'Contents', 'MacOS', 'claude'));
    }
    out.push(path.join(home, '.local', 'bin', 'claude'), path.join(home, '.claude', 'local', 'claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude');
  }
  return out.filter(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
}

function find() {
  const custom = settings.get().claudePath;
  if (custom && fs.existsSync(custom)) return custom;
  if (process.env.INKWRIGHT_E2E) return null;   // tests in the real app never start the Claude of this PC; they bring a fake one
  const found = candidates();
  const desktop = newest(found.filter(p => /claude-code/i.test(p)));
  if (desktop) return desktop;
  if (found.length) return found[0];
  // Last resort: on PATH.
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const n of isWin ? ['claude.exe', 'claude.cmd'] : ['claude']) {
      const p = path.join(dir, n);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

const guard = require('../guard.cjs');

/** Swappable for tests (a fake `claude` process); production uses child_process and the search above. */
const deps = { spawn, execFile, find };

const live = new Set();   // every child we started, so none is left running when Inkwright quits

/** @param {string} exe @param {string[]} args @param {{ cwd?: string | undefined, env?: Record<string, string> }} [opts] */
function run(exe, args, opts = {}) {
  // .cmd shims need a shell on Windows; real executables don't. Arguments never contain user text
  // (prompts go over stdin, the system prompt goes in a temp file), so the shell path can't be injected.
  const shell = isWin && /\.cmd$/i.test(exe);
  const p = deps.spawn(exe, args, { cwd: opts.cwd || os.tmpdir(), env: { ...process.env, ...(opts.env || {}) }, shell, windowsHide: true });
  live.add(p);
  p.on('close', () => live.delete(p));
  return p;
}

/** Stops a child and everything it started. On Windows, killing the parent alone leaves its children running. */
/** @param {import('child_process').ChildProcess | null | undefined} p */
function killTree(p) {
  if (!p || p.exitCode != null) return;
  try {
    if (isWin && p.pid) deps.execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {});
    else p.kill('SIGINT');
  } catch { /* already gone */ }
}

function killAll() { for (const p of live) killTree(p); }

/** {installed, loggedIn, path, method, email, version} */
function status() {
  return new Promise(resolve => {
    const exe = deps.find();
    if (!exe) return resolve({ installed: false, loggedIn: false });
    const shell = isWin && /\.cmd$/i.test(exe);
    deps.execFile(exe, ['auth', 'status'], { windowsHide: true, timeout: 20000, shell }, (err, stdout) => {
      deps.execFile(exe, ['--version'], { windowsHide: true, timeout: 20000, shell }, (_e, vout) => {
        const version = (String(vout || '').match(/\d+\.\d+\.\d+/) || [null])[0];
        try {
          const o = JSON.parse(String(stdout).trim());
          resolve({ installed: true, path: exe, version, loggedIn: !!o.loggedIn, method: o.authMethod, email: o.email || o.account || null });
        } catch {
          resolve({ installed: true, path: exe, version, loggedIn: false, error: String(stdout || err?.message || '').slice(0, 300) });
        }
      });
    });
  });
}

/** Opens a console window running Claude's own sign-in (Claude subscription). The user signs in in their browser. */
function login() {
  const exe = deps.find();
  if (!exe) throw new Error('Claude Code was not found. Install the Claude desktop app first.');
  if (isWin) {
    spawn('cmd.exe', ['/c', 'start', '"Sign in to Claude"', 'cmd', '/k', `""${exe}" auth login --claudeai"`], { detached: true, windowsHide: false, shell: false, windowsVerbatimArguments: true }).unref();
  } else {
    spawn('open', ['-a', 'Terminal', exe], { detached: true }).unref();
  }
}

// Lean runs: Inkwright's own short system prompt, no MCP servers, no user settings, no slash commands.
const LEAN = ['--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands'];

/** @param {string} text */
function tmpFile(text, ext = '.txt') {
  const dir = path.join(os.tmpdir(), 'inkwright');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, crypto.randomUUID() + ext);
  fs.writeFileSync(f, text, 'utf8');
  return f;
}

/** @param {string | undefined} kind */
function model(kind) {
  const s = settings.get();
  return (kind === 'plan' ? s.claudePlanModel : kind === 'write' ? s.claudeWriteModel : s.claudeChatModel) || 'sonnet';
}

/** @param {unknown} msg */
function friendly(msg) {
  const m = String(msg || '');
  if (/not logged in|\/login|no_credential/i.test(m)) return 'Claude is not signed in. Use “Sign in with Claude” on the start screen (or in Settings).';
  if (limit.isLimit(m)) return limit.limitError(m).message;
  return m.slice(0, 600);
}

/** The error for what Claude said; the usage limit has a code and, when known, the reset time (ADR 065). @param {unknown} msg @returns {Error} */
const failure = msg => (limit.isLimit(msg) ? limit.limitError(msg) : new Error(friendly(msg)));

/** Everything a call would send to Claude, for the firewall. @param {{ system?: string | undefined, prompt?: string | undefined, history?: { content?: string }[] | undefined }} opts */
function payloadText(opts) {
  return [opts.system || '', opts.prompt || '', ...(opts.history || []).map(h => h.content || '')].join('\n\n');
}

/**
 * The command line of a tool-less (or read-only) call. Pure, so it can be checked against the CLI's documented flags.
 * @param {{ model: string, sysFile: string, stream: boolean, schema?: object, readTools?: boolean, session?: { id: string, resume?: boolean }, effort?: string }} o
 */
function onceArgs(o) {
  const args = ['-p', '--output-format', o.stream ? 'stream-json' : 'json', '--model', o.model,
    ...(o.readTools ? ['--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep'] : ['--tools', '']), ...LEAN, '--system-prompt-file', o.sysFile];
  if (o.stream) args.push('--verbose', '--include-partial-messages');
  if (o.schema) args.push('--json-schema', JSON.stringify(o.schema));
  if (o.session?.id) args.push(...(o.session.resume ? ['--resume', o.session.id] : ['--session-id', o.session.id]));
  else args.push('--no-session-persistence');
  if (o.effort) args.push('--effort', o.effort);
  return args;
}

/**
 * The command line of an agent run: file tools only, never shell/web/sub-agents, a turn cap, and (when the novel has
 * explicit chapters) deny rules for them and no Grep, since Read rules apply to Grep only "best-effort".
 * @param {{ model: string, sysFile: string, maxTurns?: number, deny?: string[] }} o
 */
function agentArgs(o) {
  const deny = o.deny || [];
  const tools = deny.length ? 'Read,Edit,MultiEdit,Write,Glob' : 'Read,Edit,MultiEdit,Write,Glob,Grep';
  return ['-p', '--output-format', 'stream-json', '--verbose', '--model', o.model, '--tools', tools, '--allowedTools', tools,
    '--disallowedTools', ['Bash', 'WebFetch', 'WebSearch', 'Task', ...(deny.length ? ['Grep'] : []), ...deny].join(','),
    '--max-turns', String(o.maxTurns || 40), '--permission-mode', 'acceptEdits', ...LEAN, '--system-prompt-file', o.sysFile];
}

/** The command line of a web lookup: web search is the only tool there is. @param {{ model: string, sysFile: string, schema: object }} o */
function searchArgs(o) {
  return ['-p', '--output-format', 'stream-json', '--verbose', '--model', o.model, '--tools', 'WebSearch', '--allowedTools', 'WebSearch', '--max-turns', '30',
    ...LEAN, '--system-prompt-file', o.sysFile, '--json-schema', JSON.stringify(o.schema), '--no-session-persistence'];
}

/**
 * Claude with web search and no other tool. Also returns what each search gave back, so the caller can check the answer against it.
 * @param {{ guard: { purpose: string }, system: string, prompt: string, schema: object, signal?: AbortSignal | undefined }} opts
 * @returns {Promise<{ value: any, searches: { query: string, text: string }[] }>}
 */
function search(opts) {
  return new Promise((resolve, reject) => {
    try { guard.current().check({ text: payloadText(opts), purpose: opts.guard.purpose }); } catch (e) { return reject(e); }
    const exe = deps.find();
    if (!exe) return reject(new Error('Claude Code was not found. Install the Claude desktop app, or set its path in Settings.'));
    const sysFile = tmpFile(opts.system);
    const cleanup = () => { try { fs.unlinkSync(sysFile); } catch { /* gone */ } };
    const p = run(exe, searchArgs({ model: model('chat'), sysFile, schema: opts.schema }));
    /** @type {Buffer[]} */
    const out = [];
    let err = '';
    if (opts.signal) {
      if (opts.signal.aborted) killTree(p);
      opts.signal.addEventListener('abort', () => { killTree(p); }, { once: true });
    }
    p.stdout.on('data', d => { out.push(Buffer.from(d)); });
    p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    p.on('error', e => { cleanup(); reject(e); });
    p.stdin.on('error', () => {});
    p.stdin.end(opts.prompt, 'utf8');
    p.on('close', code => {
      cleanup();
      if (opts.signal?.aborted) return reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
      /** @type {Map<string, string>} */
      const queries = new Map();
      const searches = [];
      /** @type {any} */
      let final = null;
      for (const line of Buffer.concat(out).toString('utf8').split('\n')) {
        let o; try { o = JSON.parse(line); } catch { continue; }
        if (o.type === 'result') final = o;
        const content = Array.isArray(o.message?.content) ? o.message.content : [];
        for (const c of content) {
          if (o.type === 'assistant' && c.type === 'tool_use' && c.name === 'WebSearch') queries.set(c.id, String(c.input?.query ?? ''));
          if (o.type === 'user' && c.type === 'tool_result' && queries.has(c.tool_use_id)) searches.push({ query: queries.get(c.tool_use_id) ?? '', text: toolResultText({ message: { content: [c] } }) });
        }
      }
      if (!final) return reject(failure(err || `Claude stopped (exit ${code}).`));
      if (final.is_error) return reject(failure(final.result || err));
      if (!final.structured_output) return reject(new Error('Claude did not return the expected JSON.'));
      resolve({ value: final.structured_output, searches });
    });
  });
}

/**
 * One tool-less call. Returns the reply text, or (with `schema`) the parsed structured object.
 * opts: {guard: {purpose, sceneIds?}, system, prompt, history?, schema, kind, session: {id, resume}, signal, cwd,
 *        onToken, onItem (with a schema: each object of the answer's list as soon as it is complete, not checked yet), readTools (read-only file tools in cwd; switched off while the novel has explicit chapters)}
 * @param {import('../llm.cjs').CompleteOpts} opts @returns {Promise<{ value: any, session?: any }>}
 */
function once(opts) {
  return new Promise((resolve, reject) => {
    // The firewall runs first: a blocked call never starts Claude.
    let fw;
    try {
      fw = guard.current();
      fw.check({ text: payloadText(opts), ...(opts.guard?.purpose ? { purpose: opts.guard.purpose } : {}), ...(opts.guard?.sceneIds ? { sceneIds: opts.guard.sceneIds } : {}) });
    } catch (e) { return reject(e); }
    const exe = deps.find();
    if (!exe) return reject(new Error('Claude Code was not found. Install the Claude desktop app, or set its path in Settings.'));
    const sysFile = tmpFile(opts.system || 'You are a helpful writing assistant.');
    const items = opts.schema && opts.onItem ? itemReader(opts.onItem) : null;
    const stream = !!items || (!!opts.onToken && !opts.schema);
    const args = onceArgs({ model: opts.model || model(opts.kind), sysFile, stream, schema: opts.schema, readTools: !!opts.readTools && !fw.active,
      ...(opts.session?.id ? { session: { id: opts.session.id, resume: !!opts.session.resume } } : {}), effort: settings.get().claudeEffort });
    const p = run(exe, args, { cwd: opts.cwd });
    let out = '', err = '', buf = '';
    /** @type {any} */
    let final = null;
    const cleanup = () => { try { fs.unlinkSync(sysFile); } catch { /* gone */ } };
    if (opts.signal) {
      if (opts.signal.aborted) { killTree(p); }
      opts.signal.addEventListener('abort', () => { killTree(p); }, { once: true });
    }
    // Claude needs up to 0.7 s to go away after its answer. Only a conversation waits for that: it has to be on the disk for the next question.
    const over = (/** @type {any} */ o) => { if (o?.type === 'result' && !opts.session?.id && !opts.signal?.aborted) finish(o, null); };
    p.stdout.on('data', d => {
      if (!stream) { out += d; if (/\n\s*$/.test(out)) over(lastLine(out)); return; }
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let o; try { o = JSON.parse(line); } catch { continue; }
        if (o.type === 'stream_event' && o.event?.type === 'content_block_delta' && o.event.delta?.type === 'text_delta') { if (!items) opts.onToken?.(o.event.delta.text); }
        else if (items && o.type === 'stream_event' && o.event?.type === 'content_block_start') items.reset();   // also when it answers again because the first answer did not fit the schema
        else if (items && o.type === 'stream_event' && o.event?.delta?.type === 'input_json_delta') items.push(String(o.event.delta.partial_json ?? ''));
        else if (o.type === 'result') { final = o; over(o); }
      }
    });
    p.stderr.on('data', d => { err += d; if (err.length > 8000) err = err.slice(-4000); });
    p.on('error', e => { cleanup(); reject(e); });
    p.stdin.on('error', () => {});
    p.stdin.end(opts.prompt || '', 'utf8');
    p.on('close', code => {
      cleanup();
      if (opts.signal?.aborted) return reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
      finish(stream ? final : lastLine(out), code);
    });
    const finish = (/** @type {any} */ o, /** @type {number | null} */ code) => {
      if (!o) return reject(failure(err || out || `Claude stopped (exit ${code}).`));
      if (o.is_error) return reject(failure(o.result || o.api_error || err));
      if (opts.schema) {
        if (o.structured_output) return resolve({ value: o.structured_output, session: o.session_id });
        try { return resolve({ value: JSON.parse(o.result), session: o.session_id }); } catch { return reject(new Error('Claude did not return the expected JSON.')); }
      }
      resolve({ value: o.result || '', session: o.session_id });
    };
  });
}
/** The JSON on the last line, or null. @param {string} out */
function lastLine(out) { try { return JSON.parse(out.trim().split('\n').filter(Boolean).pop() ?? ''); } catch { return null; } }

/** Text a tool returned to Claude (a stream-json "user" message), for the firewall's watchdog. @param {any} o */
function toolResultText(o) {
  /** @type {string[]} */
  const parts = [];
  for (const c of o.message?.content || []) {
    if (c.type !== 'tool_result') continue;
    if (typeof c.content === 'string') parts.push(c.content);
    else for (const x of c.content || []) if (x.type === 'text') parts.push(x.text || '');
  }
  return parts.join('\n');
}

/**
 * An agent run inside the novel's folder with file tools only (no shell, no web). Streams readable lines.
 * While the novel has explicit chapters, a watchdog stops the run the moment a tool touches one of them or a tool
 * result carries explicit text (the deny rules should already prevent both; this is the second layer).
 * opts: {guard: {purpose}, prompt, system, cwd, onLine({kind,text}), signal, maxTurns}
 * @param {{ guard?: { purpose?: string, sceneIds?: string[] }, prompt: string, system: string, cwd?: string, model?: string, maxTurns?: number,
 *   onLine?: (l: { kind: string, text: string }) => void, signal?: AbortSignal }} opts
 * @returns {Promise<{ text: string, seconds: number }>}
 */
function agent(opts) {
  return new Promise((resolve, reject) => {
    let fw;
    try {
      fw = guard.current();
      fw.check({ text: payloadText(opts), ...(opts.guard?.purpose ? { purpose: opts.guard.purpose } : {}), ...(opts.guard?.sceneIds ? { sceneIds: opts.guard.sceneIds } : {}) });
    } catch (e) { return reject(e); }
    const exe = deps.find();
    if (!exe) return reject(new Error('Claude Code was not found.'));
    const sysFile = tmpFile(opts.system);
    const args = agentArgs({ model: opts.model || model('write'), sysFile, deny: fw.denyRules(), ...(opts.maxTurns ? { maxTurns: opts.maxTurns } : {}) });
    const p = run(exe, args, { cwd: opts.cwd });
    let buf = '', err = '';
    /** @type {any} */
    let result = null;
    /** @type {Error | null} */
    let blocked = null;
    const stop = (/** @type {string} */ why) => {
      if (blocked) return;
      blocked = Object.assign(new Error(`Stopped the Claude agent: ${why}. Explicit chapters stay on this PC.`), { code: 'CLAUDE_BLOCKED' });
      killTree(p);
    };
    if (opts.signal) opts.signal.addEventListener('abort', () => { killTree(p); }, { once: true });
    /** @type {Record<string, string>} */
    const verbs = { Edit: 'Edited', MultiEdit: 'Edited', Write: 'Wrote', Read: 'Read', Glob: 'Looked for', Grep: 'Searched for' };
    p.stdout.on('data', d => {
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let o; try { o = JSON.parse(line); } catch { continue; }
        if (o.type === 'assistant') {
          for (const c of o.message?.content || []) {
            if (c.type === 'tool_use' && fw.active) {
              const i = c.input || {};
              if (c.name === 'Grep') stop('it tried to search the novel while it has explicit chapters');
              else if (fw.touches(opts.cwd || '', i.file_path || i.path || i.notebook_path || '')) stop(`it tried to open “${path.basename(i.file_path || i.path)}”, which is marked as explicit`);
            }
            if (blocked) return;
            if (c.type === 'text' && c.text.trim()) opts.onLine?.({ kind: 'claude', text: c.text.trim() });
            if (c.type === 'tool_use') {
              const i = c.input || {};
              const target = i.file_path ? path.basename(i.file_path) : (i.pattern || '');
              opts.onLine?.({ kind: 'tool', text: `${verbs[c.name] || c.name} ${target}` });
            }
          }
        } else if (o.type === 'user' && fw.active) {
          const hit = fw.match(toolResultText(o));
          if (hit != null) stop(hit ? `a file it read contains text from “${path.basename(hit)}”, which is marked as explicit` : 'a file it read contains explicit text');
        } else if (o.type === 'result') result = o;
      }
    });
    p.stderr.on('data', d => { err += d; });
    p.on('error', e => { try { fs.unlinkSync(sysFile); } catch { /* gone */ } reject(blocked || e); });   // e.g. Claude Code was moved
    p.stdin.on('error', () => {});
    p.stdin.end(opts.prompt, 'utf8');
    p.on('close', code => {
      try { fs.unlinkSync(sysFile); } catch { /* gone */ }
      if (blocked) return reject(blocked);
      if (opts.signal?.aborted) return reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
      if (!result) return reject(failure(err || `Claude stopped (exit ${code}).`));
      if (result.is_error) return reject(failure(result.result));
      resolve({ text: result.result || '', seconds: (result.duration_ms || 0) / 1000 });
    });
  });
}

/** What this backend can do (HANDOFF Part 4 #6), so callers ask instead of assuming. */
const capabilities = Object.freeze({ jsonSchema: true, sessions: true, fileTools: true, rawCompletion: false, minP: false, dry: false, xtc: false, phraseBan: false, logitBias: false, local: false });

module.exports = { widePath, id: 'claude', capabilities, deps, find, status, login, once, search, agent, onceArgs, agentArgs, searchArgs, friendly, killAll, killTree };
