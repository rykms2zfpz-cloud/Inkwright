// ADR 068 in the real app: Fresh against Classic word choice with a fake KoboldCpp, read blind, stopped halfway and
// finished after a restart. The keys never judge a pair that is folded away.
import { test, expect } from '@playwright/test';
import http from 'http';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

function fakeKobold() {
  const calls = [];
  const server = http.createServer((req, res) => {
    let s = '';
    req.on('data', d => { s += d; });
    req.on('end', () => {
      if (req.url === '/api/extra/version') return res.end(JSON.stringify({ result: 'KoboldCpp', version: '1.110' }));
      if (req.url === '/api/v1/model') return res.end(JSON.stringify({ result: 'koboldcpp/Fake-Writer' }));
      if (req.url !== '/api/extra/generate/stream') return res.end('{}');
      const b = JSON.parse(s);
      calls.push(b);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const text = `${b.adaptive_target ? 'The lamp hissed' : 'Rain everywhere'}, and somebody counted to ${b.sampler_seed}.`;
      res.end(`event: message\ndata: ${JSON.stringify({ token: text, finish_reason: 'stop' })}\n\n`);
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ calls, host: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

test('blind comparison: 10 pairs, half today and half after a restart; the setting names show only at the end', async () => {
  const kobold = await fakeKobold(), ollama = await fakeOllama();
  const novel = tempNovel();
  const open = async page => {
    await page.locator('.nav').getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByText('Blind comparison: does a setting help?').click();
  };
  let { app, page, userData } = await launch({ novel, width: 1500, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.base || ollama.host, ollamaModel: 'fake-writer:12b', writerBackend: 'koboldcpp', koboldHost: kobold.host } });
  const box = () => page.locator('[data-tour="compare"]');
  const judge = async i => {
    await expect(box()).toContainText(`Pair ${i} of 10.`, { timeout: 30000 });
    const freshIsA = (await page.getByLabel('Sample A').textContent()).includes('hissed');
    if (i % 2) await box().getByRole('button', { name: freshIsA ? 'A reads better' : 'B reads better' }).click();
    else await page.keyboard.press(freshIsA ? 'a' : 'b');
  };
  try {
    await open(page);
    await box().getByLabel('Pairs to read').selectOption('10');
    await box().getByRole('button', { name: 'Start the comparison' }).click();
    await expect(box()).toContainText('Pair 1 of 10.', { timeout: 30000 });
    expect(kobold.calls).toHaveLength(20);
    expect(kobold.calls[0].sampler_seed).toBe(kobold.calls[1].sampler_seed);
    expect(kobold.calls[0].prompt).toBe(kobold.calls[1].prompt);
    await expect(box()).not.toContainText(/Fresh|Classic|Fake-Writer/);
    // the task panel must not show the texts either: they are written in a fixed order
    const job = await page.evaluate(() => window.inkwright.invoke('job.current', []));
    expect(JSON.stringify(job)).not.toMatch(/hissed|Rain everywhere/);
    if (process.env.INKWRIGHT_SHOT) await page.screenshot({ path: `${process.env.INKWRIGHT_SHOT}-read.png` });

    // folded away: the key does nothing
    await page.getByText('Blind comparison: does a setting help?').click();
    await page.keyboard.press('a');
    await page.getByText('Blind comparison: does a setting help?').click();
    for (let i = 1; i <= 5; i++) await judge(i);
    await expect(box()).toContainText('Pair 6 of 10.');
    await app.close();

    ({ app, page } = await launch({ novel, userData }));
    await open(page);
    for (let i = 6; i <= 10; i++) await judge(i);
    await expect(box()).toContainText('Fresh (Adaptive-P): 10 · Classic (DRY + XTC): 0');
    await expect(box()).toContainText('Written by Fake-Writer');
    await expect(box()).toContainText('Fresh (Adaptive-P) is ahead');
    if (process.env.INKWRIGHT_SHOT) await page.screenshot({ path: `${process.env.INKWRIGHT_SHOT}-result.png` });
  } finally { await app.close(); kobold.close(); ollama.close(); }
});
