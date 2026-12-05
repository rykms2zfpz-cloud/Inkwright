// Claude Code hook for working on the Inkwright source (not for novel folders).
//   quick: after every edit to code, run the tests; failures go back to Claude (exit 2) so it fixes them right away.
//   full:  before Claude may finish, run `npm run check` (tests + build). On the second attempt in a row it lets
//          Claude stop (stop_hook_active) so it can never loop forever; Claude must then report the failure.
const { spawnSync } = require('child_process');

let input = {};
try { input = JSON.parse(require('fs').readFileSync(0, 'utf8') || '{}'); } catch { /* no input */ }
const mode = process.argv[2] || 'quick';

if (mode === 'quick') {
  const file = input.tool_input?.file_path || '';
  if (!/\.(c|m)?[jt]sx?$|package\.json$/.test(file)) process.exit(0);
}
if (mode === 'full' && input.stop_hook_active) process.exit(0);

const cmd = mode === 'full' ? 'npm run check' : 'npm test --silent';
const r = spawnSync(cmd, { shell: true, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
if (r.status === 0) process.exit(0);
const out = `${r.stdout || ''}\n${r.stderr || ''}`;
const lines = out.split('\n').filter(l => /not ok|Error|error|expected|actual|fail/i.test(l)).slice(0, 60).join('\n');
process.stderr.write(`\`${cmd}\` failed. Fix this before continuing (never weaken or skip a test):\n${lines || out.slice(-4000)}\n`);
process.exit(2);
