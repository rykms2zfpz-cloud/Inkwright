// Free, local alternative to Claude: any model in Ollama (ported from Webnovel Writer).
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');

function request(host, pathName, body, /** @type {{ signal?: AbortSignal, timeout?: number, onLine?: (o: any) => void }} */ { signal, timeout = 3600000, onLine } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(pathName, host);
    const lib = u.protocol === 'https:' ? https : http;
    const data = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = lib.request(u, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(data ? { 'Content-Length': data.length } : {}) }, timeout }, res => {
      let buf = '', all = '';
      res.setEncoding('utf8');
      res.on('data', d => {
        if (!onLine) { all += d; return; }
        buf += d;
        let nl;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
          if (line) { try { onLine(JSON.parse(line)); } catch (e) { if (e.ollama) return req.destroy(e); } }
        }
      });
      res.on('end', () => {
        if (res.statusCode >= 400) return reject(new Error(`Ollama error ${res.statusCode}: ${all.slice(0, 300)}`));
        if (onLine) { if (buf.trim()) { try { onLine(JSON.parse(buf)); } catch { /* tail */ } } return resolve(undefined); }
        try { resolve(JSON.parse(all)); } catch { resolve(all); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('Ollama timed out.')));
    req.on('error', e => reject(/** @type {any} */ (e).ollama ? e : new Error(`Can't reach Ollama at ${host} (${e.message}). Is Ollama running?`)));
    if (signal) signal.addEventListener('abort', () => req.destroy(Object.assign(new Error('Cancelled'), { cancelled: true })), { once: true });
    if (data) req.write(data);
    req.end();
  });
}

async function version(host) {
  try { return (await request(host, '/api/version', null, { timeout: 3000 })).version || null; } catch { return null; }
}

async function models(host) {
  try { return ((await request(host, '/api/tags', null, { timeout: 5000 })).models || []).map(m => m.name); } catch { return []; }
}

/** messages: [{role, content}] → full reply text. */
async function chat(host, { model, messages, options, format, onToken, signal }) {
  let out = '';
  await request(host, '/api/chat', { model, messages, stream: true, options, keep_alive: '30m', ...(format ? { format } : {}) }, {
    signal,
    onLine: o => {
      if (o.error) throw Object.assign(new Error('Ollama: ' + o.error), { ollama: true });
      const t = o.message?.content || '';
      if (t) { out += t; onToken?.(t); }
    },
  });
  return out;
}

async function pull(host, model, { onProgress, signal }) {
  await request(host, '/api/pull', { model, stream: true }, {
    signal, timeout: 7200000,
    onLine: o => {
      if (o.error) throw Object.assign(new Error('Ollama: ' + o.error), { ollama: true });
      onProgress?.({ status: o.status || '', completed: o.completed || 0, total: o.total || 0 });
    },
  });
}

/** Starts `ollama serve` if Ollama is installed but not running. */
function ensureRunning() {
  try { spawn('ollama', ['serve'], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch { /* not installed */ }
}

module.exports = { version, models, chat, pull, ensureRunning };
