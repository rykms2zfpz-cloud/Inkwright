// Step 1.5b (ADR 067): the window loads from app://, really shows the novel's pictures and clips, and every page works
// under the strict page rules. Nothing on the PC outside the novel's Art folder can be loaded.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { launch, tempNovel } from './app.mjs';

test('pictures and clips show, every page opens without blocked content, and files on the PC stay out of reach', async () => {
  const novel = tempNovel();
  const art = path.join(novel, 'Art', 'Clips');
  fs.mkdirSync(art, { recursive: true });
  const { app, page } = await launch({ novel, width: 1500, height: 1000, settings: { ollamaHost: 'http://127.0.0.1:9', comfyHost: 'http://127.0.0.1:9' } });
  const blocked = [];
  page.on('console', m => { if (/Content Security Policy|Refused to|ERR_/.test(m.text())) blocked.push(m.text()); });
  page.on('pageerror', e => blocked.push(String(e)));
  try {
    expect(page.url()).toBe('app://inkwright/index.html');
    for (const b of await page.locator('.nav button:not(.pin)').all()) {
      const name = await b.getAttribute('title');
      if (!name || /close novel|dark mode|light mode|help$/i.test(name)) continue;
      await b.click();
      await expect(page.locator('.view-loading')).toHaveCount(0);
    }
    expect(blocked).toEqual([]);

    // a real picture and a real clip, made in the page and written into the novel
    const made = await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 48;
      const x = c.getContext('2d');
      const b64 = async blob => { const a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const n of a) s += String.fromCharCode(n); return btoa(s); };
      x.fillRect(0, 0, 64, 48);
      const png = await b64(await new Promise(r => c.toBlob(r)));
      const rec = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' }), parts = [];
      rec.ondataavailable = e => parts.push(e.data);
      const done = new Promise(r => { rec.onstop = r; });
      rec.start(100);
      // on a busy PC the recorder starts late: go on until it has given pictures a few times
      for (let i = 0; i < 20 || (i < 300 && parts.filter(p => p.size > 0).length < 5); i++) { x.fillStyle = i % 2 ? 'red' : 'blue'; x.fillRect(0, 0, 64, 48); await new Promise(r => setTimeout(r, 40)); }
      rec.stop(); await done;
      return { png, webm: await b64(new Blob(parts)) };
    });
    fs.writeFileSync(path.join(novel, 'Art', "Mara's (1) #2.png"), Buffer.from(made.png, 'base64'));
    fs.writeFileSync(path.join(art, 'night.webm'), Buffer.from(made.webm, 'base64'));
    fs.writeFileSync(path.join(novel, 'outside.png'), Buffer.from(made.png, 'base64'));
    const load = (tag, src) => page.evaluate(([t, s]) => new Promise(r => { const e = document.createElement(t); e.onload = e.onloadeddata = () => r(e.naturalWidth || e.videoWidth); e.onerror = () => r('refused'); e.src = s; document.body.append(e); }), [tag, src]);
    expect(await load('img', 'app://media/Art/Mara%27s%20%281%29%20%232.png')).toBe(64);
    expect(await load('video', 'app://media/Art/Clips/night.webm')).toBe(64);
    expect(await load('img', 'app://media/outside.png')).toBe('refused');
    expect(await load('img', pathToFileURL(path.join(novel, 'outside.png')).href)).toBe('refused');
    // text put into the page as a script does not run
    expect(await page.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.ran = 1'; document.body.append(s); return window.ran; })).toBeUndefined();
  } finally { await app.close(); }
});
