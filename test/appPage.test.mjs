// Step 1.5b (ADR 067): the window's page comes from app://inkwright and the novel's pictures from app://media.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const page = require('../electron/core/appPage.cjs');
const guard = require('../electron/core/windowGuard.cjs');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-page-'));
const dist = path.join(tmp, 'dist'), novel = path.join(tmp, 'My Novel');
for (const [f, t] of [['dist/index.html', '<p>home'], ['dist/assets/a-1.js', 'export {}'], ['secret.txt', 'secret'], ['My Novel/Story Bible.md', 'bible'],
  ['My Novel/Art/Clips/Night (1) #2 100%.mp4', '0123456789'], ['My Novel/Art/note.md', 'x'], ['My Novel/Art/a.png', 'png'], ['My Novel/.margin/b.png', 'x']]) {
  fs.mkdirSync(path.dirname(path.join(tmp, f)), { recursive: true }); fs.writeFileSync(path.join(tmp, f), t);
}
const get = (url, headers = {}, method = 'GET') => page.respond(new Request(url, { headers, method }), { dist, novelRoot: novel });

test('the page and its files are served with the right type and strict rules', async () => {
  const r = await get('app://inkwright/index.html');
  assert.equal(r.status, 200);
  assert.equal(await r.text(), '<p>home');
  assert.match(r.headers.get('content-type'), /text\/html/);
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, /default-src 'none'/); assert.match(csp, /script-src 'self';/);
  assert.doesNotMatch(csp, /file:|localhost|unsafe-eval/);
  assert.match((await get('app://inkwright/assets/a-1.js')).headers.get('content-type'), /text\/javascript/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
});

test('nothing outside dist and the novel’s pictures is served', async () => {
  for (const u of ['app://inkwright/../secret.txt', 'app://inkwright/..%2fsecret.txt', 'app://inkwright/%2e%2e%5csecret.txt', 'app://inkwright/assets', 'app://inkwright/nope.js', 'app://inkwright/%',
    'app://other/index.html', 'app://media/Story%20Bible.md', 'app://media/Art/note.md', 'app://media/.margin/b.png', 'app://media/Art/../.margin/b.png', 'app://media/Art/..%2f..%2fsecret.txt'])
    assert.equal((await get(u)).status, 404, u);
  assert.equal((await get('app://inkwright/index.html', {}, 'POST')).status, 404);
  assert.equal((await page.respond(new Request('app://media/Art/a.png'), { dist, novelRoot: '' })).status, 404, 'no novel open');
});

test('a clip can be played from the middle', async () => {
  const url = page.mediaUrl('Art/Clips/Night (1) #2 100%.mp4');
  assert.doesNotMatch(url, /[()' #]/);
  const all = await get(url);
  assert.equal(all.status, 200); assert.equal(await all.text(), '0123456789');
  assert.equal(all.headers.get('content-type'), 'video/mp4'); assert.equal(all.headers.get('accept-ranges'), 'bytes');
  const part = await get(url, { range: 'bytes=3-5' });
  assert.equal(part.status, 206); assert.equal(await part.text(), '345'); assert.equal(part.headers.get('content-range'), 'bytes 3-5/10'); assert.equal(part.headers.get('content-length'), '3');
  assert.equal(await (await get(url, { range: 'bytes=7-' })).text(), '789');
  assert.equal(await (await get(url, { range: 'bytes=-2' })).text(), '89');
  assert.equal((await get(url, { range: 'bytes=10-' })).status, 416);
});

test('the shipped program can’t be started as Node or with a debugger, and only loads its own unchanged code', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync('package.json', 'utf8')).build.electronFuses, { runAsNode: false, enableNodeOptionsEnvironmentVariable: false, enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true, onlyLoadAppFromAsar: true, grantFileProtocolExtraPrivileges: false });
});

test('only app://inkwright/index.html counts as Inkwright’s page', () => {
  const home = 'app://inkwright/index.html';
  assert.equal(guard.isHome(`${home}#x`, home), true);
  for (const u of ['app://media/index.html', 'app://media/Art/x.png', 'app://inkwright/assets/a.js', 'file:///C:/x/index.html', 'data:text/html,x', 'about:blank']) assert.equal(guard.isHome(u, home), false, u);
});

test('the window builds the same picture addresses as the app answers (ADR 126)', async () => {
  const { mediaUrl } = await import('../src/mediaUrl.js');
  for (const f of ['Art/a.png', "Art/Characters/Mara's (1) #2/ä ö!*.png"]) assert.equal(mediaUrl(f), page.mediaUrl(f));
  const again = new URL(mediaUrl('Art/a.png', '2026-12-24T00:00:00Z'));
  assert.equal(again.pathname, '/Art/a.png');
  assert.notEqual(again.href, mediaUrl('Art/a.png', '2026-12-25T00:00:00Z'));
});
