// Claude through the Claude Code command-line tool, signed in with the user's own Claude account.
// No API key: every call runs the user's local `claude` (the copy that ships with the Claude desktop app,
// or a standalone install), so usage counts against their own Claude plan.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const settings = require('../core/settings.cjs');

const isWin = process.platform === 'win32';
const exeName = isWin ? 'claude.exe' : 'claude';

function newest(list) {
  let best = null;
  for (const p of list) {
    try {
      const t = fs.statSync(p).mtimeMs;
      if (!best || t > best.t) best = { p, t };
    } catch { /* not there */ }
  }
  return best ? best.p : null;
}

function subdirs(d) {
  try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(d, e.name)); } catch { return []; }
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

const live = new Set();   // every child we started, so none is left running when Inkwright quits

function run(exe, args, opts = {}) {
  // .cmd shims need a shell on Windows; real executables don't. Arguments never contain user text
  // (prompts go over stdin, the system prompt goes in a temp file), so the shell path can't be injected.
  const shell = isWin && /\.cmd$/i.test(exe);
  const p = spawn(exe, args, { cwd: opts.cwd || os.tmpdir(), env: { ...process.env, ...(opts.env || {}) }, shell, windowsHide: true });
  live.add(p);
  p.on('close', () => live.delete(p));
  return p;
}

/** Stops a child and everything it started. On Windows, killing the parent alone leaves its children running. */
function killTree(p) {
  if (!p || p.exitCode != null) return;
  try {
    if (isWin && p.pid) execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => {});
    else p.kill('SIGINT');
  } catch { /* already gone */ }
}

function killAll() { for (const p of live) killTree(p); }

/** {installed, loggedIn, path, method, email} */
function status() {
  return new Promise(resolve => {
    const exe = find();
    if (!exe) return resolve({ installed: false, loggedIn: false });
    execFile(exe, ['auth', 'status'], { windowsHide: true, timeout: 20000, shell: isWin && /\.cmd$/i.test(exe) }, (err, stdout) => {
      try {
        const o = JSON.parse(String(stdout).trim());
        resolve({ installed: true, path: exe, loggedIn: !!o.loggedIn, method: o.authMethod, email: o.email || o.account || null });
      } catch {
        resolve({ installed: true, path: exe, loggedIn: false, error: String(stdout || err?.message || '').slice(0, 300) });
      }
    });
  });
}

/** Opens a console window running Claude's own sign-in (Claude subscription). The user signs in in their browser. */
function login() {
  const exe = find();
  if (!exe) throw new Error('Claude Code was not found. Install the Claude desktop app first.');
  if (isWin) {
    spawn('cmd.exe', ['/c', 'start', '"Sign in to Claude"', 'cmd', '/k', `""${exe}" auth login --claudeai"`], { detached: true, windowsHide: false, shell: false, windowsVerbatimArguments: true }).unref();
  } else {
    spawn('open', ['-a', 'Terminal', exe], { detached: true }).unref();
  }
}

// Lean runs: Inkwright's own short system prompt, no MCP servers, no user settings, no slash commands.
const LEAN = ['--strict-mcp-config', '--setting-sources', '', '--disable-slash-commands'];

function tmpFile(text, ext = '.txt') {
  const dir = path.join(os.tmpdir(), 'inkwright');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, crypto.randomUUID() + ext);
  fs.writeFileSync(f, text, 'utf8');
  return f;
}

function model(kind) {
  const s = settings.get();
  return (kind === 'plan' ? s.claudePlanModel : kind === 'write' ? s.claudeWriteModel : s.claudeChatModel) || 'sonnet';
}

function friendly(msg) {
  const m = String(msg || '');
  if (/not logged in|\/login|no_credential/i.test(m)) return 'Claude is not signed in. Use “Sign in with Claude” on the start screen (or in Settings).';
  if (/usage limit|rate limit|limit reached/i.test(m)) return 'Your Claude plan’s usage limit is reached. It resets after a while; try again later, or switch to Ollama in Settings.';
  return m.slice(0, 600);
}

/**
 * One tool-less call. Returns the reply text, or (with `schema`) the parsed structured object.
 * opts: {system, prompt, schema, kind, session: {id, resume}, signal, cwd, onToken, readTools (read-only file tools in cwd)}
 */
function once(opts) {
  return new Promise((resolve, reject) => {
    const exe = find();
    if (!exe) return reject(new Error('Claude Code was not found. Install the Claude desktop app, or set its path in Settings.'));
    const sysFile = tmpFile(opts.system || 'You are a helpful writing assistant.');
    const stream = !!opts.onToken && !opts.schema;
    const args = ['-p', '--output-format', stream ? 'stream-json' : 'json', '--model', opts.model || model(opts.kind), ...(opts.readTools ? ['--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep'] : ['--tools', '']), ...LEAN, '--system-prompt-file', sysFile];
    if (stream) args.push('--verbose', '--include-partial-messages');
    if (opts.schema) args.push('--json-schema', JSON.stringify(opts.schema));
    if (opts.session?.id) args.push(...(opts.session.resume ? ['--resume', opts.session.id] : ['--session-id', opts.session.id]));
    else args.push('--no-session-persistence');
    const effort = settings.get().claudeEffort;
    if (effort) args.push('--effort', effort);
    const p = run(exe, args, { cwd: opts.cwd });
    let out = '', err = '', buf = '', final = null;
    const cleanup = () => { try { fs.unlinkSync(sysFile); } catch { /* gone */ } };
    if (opts.signal) {
      if (opts.signal.aborted) { killTree(p); }
      opts.signal.addEventListener('abort', () => { killTree(p); }, { once: true });
    }
    p.stdout.on('data', d => {
      if (!stream) { out += d; return; }
      buf += d;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line) continue;
        let o; try { o = JSON.parse(line); } catch { continue; }
        if (o.type === 'stream_event' && o.event?.type === 'content_block_delta' && o.event.delta?.type === 'text_delta') opts.onToken(o.event.delta.text);
        else if (o.type === 'result') final = o;
      }
    });
    p.stderr.on('data', d => { err += d; if (err.length > 8000) err = err.slice(-4000); });
    p.on('error', e => { cleanup(); reject(e); });
    p.stdin.on('error', () => {});
    p.stdin.end(opts.prompt || '', 'utf8');
    p.on('close', code => {
      cleanup();
      if (opts.signal?.aborted) return reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
      let o = final;
      if (!stream) { try { o = JSON.parse(out.trim().split('\n').filter(Boolean).pop()); } catch { o = null; } }
      if (!o) return reject(new Error(friendly(err || out || `Claude stopped (exit ${code}).`)));
      if (o.is_error) return reject(new Error(friendly(o.result || o.api_error || err)));
      if (opts.schema) {
        if (o.structured_output) return resolve({ value: o.structured_output, session: o.session_id });
        try { return resolve({ value: JSON.parse(o.result), session: o.session_id }); } catch { return reject(new Error('Claude did not return the expected JSON.')); }
      }
      resolve({ value: o.result || '', session: o.session_id });
    });
  });
}

/**
 * An agent run inside the novel's folder with file tools only (no shell, no web). Streams readable lines.
 * opts: {prompt, system, cwd, onLine({kind,text}), signal}
 */
function agent(opts) {
  return new Promise((resolve, reject) => {
    const exe = find();
    if (!exe) return reject(new Error('Claude Code was not found.'));
    const sysFile = tmpFile(opts.system);
    const tools = 'Read,Edit,MultiEdit,Write,Glob,Grep';
    // File tools only; shell, web and sub-agents are explicitly off (defence in depth against prompt injection
    // from imported reference files). A turn cap stops runaway loops.
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--model', opts.model || model('write'), '--tools', tools, '--allowedTools', tools,
      '--disallowedTools', 'Bash,WebFetch,WebSearch,Task', '--max-turns', String(opts.maxTurns || 40),
      '--permission-mode', 'acceptEdits', ...LEAN, '--system-prompt-file', sysFile];
    const p = run(exe, args, { cwd: opts.cwd });
    let buf = '', err = '', result = null;
    if (opts.signal) opts.signal.addEventListener('abort', () => { killTree(p); }, { once: true });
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
            if (c.type === 'text' && c.text.trim()) opts.onLine?.({ kind: 'claude', text: c.text.trim() });
            if (c.type === 'tool_use') {
              const i = c.input || {};
              const target = i.file_path ? path.basename(i.file_path) : (i.pattern || '');
              opts.onLine?.({ kind: 'tool', text: `${verbs[c.name] || c.name} ${target}` });
            }
          }
        } else if (o.type === 'result') result = o;
      }
    });
    p.stderr.on('data', d => { err += d; });
    p.stdin.end(opts.prompt, 'utf8');
    p.on('close', code => {
      try { fs.unlinkSync(sysFile); } catch { /* gone */ }
      if (opts.signal?.aborted) return reject(Object.assign(new Error('Cancelled'), { cancelled: true }));
      if (!result) return reject(new Error(friendly(err || `Claude stopped (exit ${code}).`)));
      if (result.is_error) return reject(new Error(friendly(result.result)));
      resolve({ text: result.result || '', seconds: (result.duration_ms || 0) / 1000 });
    });
  });
}

module.exports = { find, status, login, once, agent, friendly, killAll, killTree };
