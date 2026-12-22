// M6 in the real app: the model recommender opens, and a voice bake-off runs against a fake Ollama on this PC,
// is judged blind, and the winner becomes the writer.
import { test, expect } from '@playwright/test';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

/** A fake Ollama: two installed models; each writes a different, recognisable sample (no model name in it). */
function fakeOllama() {
  const prose = { 'alpha:12b': 'The lamp hissed. Marrow counted the stairs, forty-one, and wrung out his coat.', 'beta:12b': 'Rain everywhere. The tower was cold and the ledger was open on the desk.' };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const b = body ? JSON.parse(body) : {};
      if (req.url === '/api/version') return res.end(JSON.stringify({ version: '0.9.9' }));
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: Object.keys(prose).map(name => ({ name, size: 8e9, details: { family: 'llama', parameter_size: '12B', quantization_level: 'Q5_K_M', format: 'gguf' } })) }));
      if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [] }));
      if (req.url === '/api/generate') {
        if (!b.prompt) return res.end(JSON.stringify({ done: true }));   // load / unload
        res.write(`${JSON.stringify({ response: ` ${prose[b.model]}`, done: false })}\n`);
        return res.end(`${JSON.stringify({ response: '', done: true, done_reason: 'stop', eval_count: 20 })}\n`);
      }
      res.statusCode = 404; res.end('{}');
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ host: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

test('bake-off: two models, blind pairs, the preferred one becomes the writer; the recommender opens', async () => {
  const o = await fakeOllama();
  const { app, page, userData } = await launch({ novel: tempNovel(), width: 1500, height: 1000, settings: { ollamaHost: o.host } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Recommend models for my PC' }).click();
    await expect(page.locator('.model-advisor')).toContainText(/Graphics card|No NVIDIA/, { timeout: 20000 });
    await expect(page.locator('.model-advisor')).toContainText('Writer (prose)');

    await page.getByText('Voice bake-off: compare models by reading').click();
    await expect(page.getByRole('checkbox', { name: 'alpha:12b' })).toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'beta:12b' })).toBeChecked();
    await page.getByRole('button', { name: 'Start the bake-off' }).click();
    await expect(page.getByText(/Pair 1 of 2/)).toBeVisible({ timeout: 20000 });
    await expect(page.locator('[data-tour="bakeoff"] .bakeoff')).not.toContainText('alpha:12b');   // blind while judging
    for (let i = 0; i < 2; i++) {
      // always prefer the "Marrow counted the stairs" sample, wherever it lands; the second vote uses the key
      const aIsAlpha = (await page.getByLabel('Sample A').textContent()).includes('forty-one');
      if (i === 0) await page.getByRole('button', { name: aIsAlpha ? 'A reads better' : 'B reads better' }).click();
      else await page.keyboard.press(aIsAlpha ? 'a' : 'b');
      if (i === 0) await expect(page.getByText(/Pair 2 of 2/)).toBeVisible();
    }
    const result = page.locator('[data-tour="bakeoff"] .bakeoff-result');
    await expect(result).toContainText('alpha:12b');
    await result.getByRole('button', { name: 'Use alpha:12b as the writer' }).click();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).ollamaModel).toBe('alpha:12b');
    const elo = JSON.parse(fs.readFileSync(path.join(userData, 'bakeoff', 'elo.json'), 'utf8'));
    expect(elo.ratings['alpha:12b']).toBeGreaterThan(elo.ratings['beta:12b']);
  } finally { await app.close(); o.close(); }
});
