// Starts the packaged Mac app with an empty profile and looks whether it stays up, is signed and is the Claude edition (ADR 173).
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const app = path.resolve(process.argv[2] || 'release-mac/mac-arm64/Inkwright.app');
execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-smoke-'));
const p = spawn(path.join(app, 'Contents/MacOS/Inkwright'), [], { env: { ...process.env, INKWRIGHT_USER_DATA: profile }, stdio: ['ignore', 'pipe', 'pipe'] });
let said = '';
p.stdout.on('data', d => { said += d; }); p.stderr.on('data', d => { said += d; });
let ended = /** @type {string | null} */ (null);
p.on('exit', (code, signal) => { ended = `${code ?? signal}`; });
await new Promise(r => { setTimeout(r, 15000); });
const windows = ended === null ? execFileSync('ps', ['-axo', 'ppid,command']).toString().split('\n').filter(l => l.trim().startsWith(`${p.pid} `) && l.includes('--type=renderer')) : [];
const edition = windows.some(l => l.includes('--inkwright-edition=claude'));
const reports = fs.existsSync(path.join(profile, 'crash-reports')) ? fs.readdirSync(path.join(profile, 'crash-reports')).length : 0;
p.kill();
if (ended !== null || !edition || reports) {
  console.error(`The app did not start as it should (ended: ${ended}, window of the Claude edition: ${edition}, crash reports: ${reports}).\n${said}`);
  process.exit(1);
}
console.log('The packaged app starts, stays up, is signed, and is the Claude edition.');
