// S17 (ADR 147): Kokoro reads aloud. KoboldCpp is a stand-in that answers with a short quiet sound; the player is the real one.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

const wav = (/** @type {number} */ n) => { const b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24); b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b; };
async function fakeVoice() {
  const said = /** @type {any[]} */ ([]);
  const server = http.createServer((req, res) => {
    if (req.url === '/api/extra/version') return res.end(JSON.stringify({ result: 'KoboldCpp', version: '1.126.2', tts: true }));
    let s = ''; req.on('data', d => (s += d)); req.on('end', () => { said.push(JSON.parse(s)); res.setHeader('content-type', 'audio/wav'); res.end(wav(24000)); });
    return undefined;
  });
  await new Promise(r => server.listen(0, '127.0.0.1', () => r(undefined)));
  return { host: `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`, said, close: () => { server.closeAllConnections(); server.close(); } };
}
const novel = () => { const dir = tempNovel(); fs.writeFileSync(path.join(dir, 'Chapters', '01 Arrival.md'), '# Arrival\n\nThe tide came in. Mara waited.\n'); return dir; };

test('Kokoro reads sentence by sentence, and the next one is ready in time', async () => {
  const voice = await fakeVoice(), { app, page } = await launch({ novel: novel(), width: 1400, height: 900, settings: { voiceHost: voice.host, readVoice: 'kokoro:bm_george' } });
  try {
    await page.locator('.files').getByText('Arrival').click();
    await expect(page.locator('.prose')).toContainText('Mara waited.');
    await page.getByRole('button', { name: 'Read aloud' }).click();
    const bar = page.getByRole('group', { name: 'Read aloud' }), mark = page.locator('.prose .reading');
    await expect(bar.getByLabel('Voice')).toHaveValue('kokoro:bm_george');
    await expect(mark).toHaveText('Arrival');
    await page.screenshot({ path: 'test-results/kokoro-voice.png' });
    await expect(mark).toHaveText('The tide came in.');   // the sound has ended by itself
    await expect(mark).toHaveText('Mara waited.');
    await expect(bar.getByRole('button', { name: 'Read on' })).toBeVisible();
    expect(voice.said.map(s => [s.input, s.voice])).toEqual([['Arrival', 'bm_george'], ['The tide came in.', 'bm_george'], ['Mara waited.', 'bm_george']]);   // each asked for once
    await bar.getByRole('button', { name: 'From the cursor' }).click(); await bar.getByRole('button', { name: 'Pause' }).click();
    await expect(bar.getByRole('button', { name: 'Read on' })).toBeVisible();
  } finally { await app.close(); voice.close(); }
});

test('without the voice, the bar offers it and says what it needs', async () => {
  const dir = novel(), exe = path.join(dir, 'koboldcpp.exe'); fs.writeFileSync(exe, '');
  const { app, page } = await launch({ novel: dir, width: 1400, height: 900, settings: { voiceHost: 'http://127.0.0.1:9', koboldExe: exe } });
  try {
    await page.locator('.files').getByText('Arrival').click();
    await page.getByRole('button', { name: 'Read aloud' }).click();
    const bar = page.getByRole('group', { name: 'Read aloud' });
    await bar.getByRole('button', { name: 'A more natural voice…' }).click();
    await expect(bar).toContainText('a download of 198 MB, once');
    await expect(bar.getByRole('button', { name: 'Download the voice' })).toBeVisible();   // not pressed: tests download nothing
    await page.screenshot({ path: 'test-results/kokoro-offer.png' });
    await bar.getByRole('button', { name: 'Not now' }).click();
    await expect(bar).not.toContainText('198 MB');
  } finally { await app.close(); }
});
