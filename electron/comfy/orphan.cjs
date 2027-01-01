// A ComfyUI that Inkwright started but couldn't stop (Inkwright crashed or was killed) keeps the graphics card busy.
// Inkwright writes down the process it started; on the next start it stops that process, and only if the same
// process is still running: its command line must be exactly the one Inkwright used. The author's own ComfyUI is
// never written down, so it is never stopped.
// Checked live on Windows (2026-12-06): there Node puts the child in a job object that Windows closes with Inkwright,
// so ComfyUI stopped by itself even after a hard Electron crash (`process.crash()`). This is the safety net for Linux
// and macOS, where a child keeps running when its parent dies.
const fs = require('fs');
const { execFile } = require('child_process');

/** @param {string} file @param {{ pid: number, python: string, root: string, port: number }} e */
function record(file, e) {
  try { fs.writeFileSync(file, JSON.stringify({ pid: e.pid, python: e.python, root: e.root, port: e.port, at: new Date().toISOString() })); } catch { /* best effort */ }
}
/** @param {string} file */
function forget(file) { try { fs.unlinkSync(file); } catch { /* not there */ } }

const norm = (/** @type {any} */ s) => String(s || '').replace(/\\/g, '/').toLowerCase();
/** Is this the command line Inkwright started ComfyUI with? */
function isOurs(/** @type {any} */ cmd, /** @type {any} */ e) {
  const c = norm(cmd);
  return !!c && c.includes(norm(e.python)) && /(^|[\s"/])main\.py\b/.test(c) && c.includes('--listen 127.0.0.1')
    && new RegExp(`--port ${Number(e.port)}(\\s|$)`).test(c) && c.includes('--disable-auto-launch');
}

const real = {
  alive: (/** @type {number} */ pid) => { try { process.kill(pid, 0); return true; } catch (e) { return /** @type {NodeJS.ErrnoException} */ (e).code === 'EPERM'; } },
  /** @returns {Promise<string>} */
  commandLine: (/** @type {number} */ pid) => new Promise(resolve => {
    if (process.platform === 'win32') {
      execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`],
        { windowsHide: true, timeout: 15000 }, (_err, out) => resolve(String(out || '').trim()));
    } else {
      try { resolve(fs.readFileSync(`/proc/${Number(pid)}/cmdline`, 'utf8').split('\0').join(' ').trim()); } catch { resolve(''); }
    }
  }),
  kill: (/** @type {number} */ pid) => /** @type {Promise<void>} */ (new Promise(resolve => {
    if (process.platform === 'win32') execFile('taskkill', ['/PID', String(Number(pid)), '/T', '/F'], { windowsHide: true }, () => resolve());
    else { try { process.kill(pid, 'SIGINT'); } catch { /* gone */ } resolve(); }
  })),
};

/**
 * Stops the ComfyUI a previous run left behind. Returns 'none' (nothing written down), 'gone' (it had stopped),
 * 'not-ours' (that process number belongs to something else now) or 'stopped'.
 * @param {string} file
 */
async function cleanup(file, deps = real) {
  let e;
  try { e = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') forget(file); return 'none'; }
  forget(file);
  if (!e || !Number.isInteger(e.pid) || e.pid <= 0) return 'none';
  if (!deps.alive(e.pid)) return 'gone';
  if (!isOurs(await deps.commandLine(e.pid), e)) return 'not-ours';
  await deps.kill(e.pid);
  return 'stopped';
}

module.exports = { record, forget, cleanup, isOurs };
