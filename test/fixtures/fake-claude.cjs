// Stand-in for the Claude Code CLI in E2E tests: signed in, and always at its plan limit.
// It counts its calls in calls.txt next to the .cmd that starts it (FAKE_CLAUDE_DIR).
const fs = require('fs');
const path = require('path');
const args = process.argv.slice(2);
if (args[0] === 'auth') console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }));
else if (args[0] === '--version') console.log('2.1.348 (Claude Code)');
else {
  process.stdin.resume();
  process.stdin.on('end', () => {
    fs.appendFileSync(path.join(String(process.env.FAKE_CLAUDE_DIR), 'calls.txt'), 'x');
    const t = new Date(Date.now() + 2 * 3600000);
    const at = `${t.getHours() % 12 || 12}:${String(t.getMinutes()).padStart(2, '0')}${t.getHours() < 12 ? 'am' : 'pm'}`;
    console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: true, api_error_status: 429, result: `You've hit your session limit · resets ${at}` }));
    process.exitCode = 1;
  });
}
