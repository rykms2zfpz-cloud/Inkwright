// The Studio bar of the Cast view against a stand-in for Unreal: a small web server that answers like the bridge.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
const Files = createRequire(import.meta.url)('../../electron/studio/files3d.cjs');

/** A grey picture big enough for a video. */
function grey(shade, wide = 180, tall = 240) {
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0]);
  head.writeUInt32BE(wide); head.writeUInt32BE(tall, 4);
  const rows = Buffer.alloc((wide + 1) * tall, shade);
  for (let y = 0; y < tall; y++) rows[y * (wide + 1)] = 0;
  return Buffer.concat([Buffer.from('iVBORw0KGgo=', 'base64'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** A body and a head with a picture each, the way Studio writes them: not in the file's scene. */
function tinyModel() {
  const skin = { pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }, mesh = { primitives: [{ material: 0, attributes: {} }] };
  return Files.close({ asset: { version: '2.0' }, scenes: [{}], nodes: [{ name: 'Body', mesh: 0 }, { name: 'Face', mesh: 1 }], meshes: [mesh, mesh], materials: [skin] }, Buffer.alloc(8));
}

/** Answers every bridge call and keeps what was sent. */
async function fakeStudio() {
  const sent = [], pictures = [];
  let files = [];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const { functionName: fn, parameters } = JSON.parse(body);
      if (fn === 'apply_sheet') sent.push(JSON.parse(parameters.payload));
      const shoot = fn === 'export' && JSON.parse(parameters.payload).pictures;
      if (shoot?.folder) { pictures.push(shoot.shots); files = shoot.shots.flatMap(s => (s === 'turn' ? Array.from({ length: 12 }, (_, i) => `turn_0${String(i).padStart(2, '0')}.png`) : [`${s}.png`])); for (const f of files) fs.writeFileSync(path.join(shoot.folder, f), f.startsWith('turn') ? grey(Number(f.slice(5, 8)) * 20) : png); }
      if (shoot) return res.end(JSON.stringify({ ReturnValue: JSON.stringify({ ok: true, state: 'done', files, turn: 12 }) }));
      const model = fn === 'export' && JSON.parse(parameters.payload).model;
      if (model?.folder) fs.writeFileSync(path.join(model.folder, 'character.glb'), tinyModel());
      if (model) return res.end(JSON.stringify({ ReturnValue: JSON.stringify({ ok: true, state: 'done', left: ['eyelashes'] }) }));
      const answer = fn === 'apply_sheet' ? { ok: true, report: { applied: ['height'], clamped: [], parts: { attached: [], missing: [] } } } : { ok: true, engine: '5.9', changes: {}, values: {} };
      res.end(JSON.stringify({ ReturnValue: JSON.stringify(answer) }));
    });
  });
  await new Promise(r => { server.listen(0, '127.0.0.1', r); });
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-studio-'));
  const exe = path.join(root, 'UE_5.9', 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe'), project = path.join(root, 'Project');
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, '');
  fs.mkdirSync(path.join(project, 'Saved'), { recursive: true });
  fs.writeFileSync(path.join(project, 'Test.uproject'), '{}');
  fs.writeFileSync(path.join(project, 'Saved', 'inkwright-bridge.json'), JSON.stringify({ objectPath: '/Test/Bridge' }));
  return { sent, pictures, settings: { studioEngine: exe, studioProject: project }, host: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

test('Studio bar: layers and moods are sent, a minor stands still, and a line-up sends each character in order (ADR 107 to 109)', async () => {
  const dir = tempNovel();
  const studio = await fakeStudio();
  process.env.INKWRIGHT_STUDIO_HOST = studio.host;
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, settings: studio.settings });
  try {
    await page.evaluate(async () => {
      for (const [id, name, age] of [['ada', 'Ada', 30], ['bo', 'Bo', 12], ['cy', 'Cy', 44]])
        await window.inkwright.invoke('cast.save', [{ schemaVersion: 1, id, name, age, aliases: [], sex: 'female', role: '', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' }]);
    });
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    const bar = page.getByLabel('Inkwright Studio', { exact: true });
    await expect(bar).toContainText('ready');
    const open = name => page.locator('.cast').getByRole('button', { name: new RegExp(`^${name}`) }).first().click();

    await open('Ada');
    await bar.getByLabel('Bones').check();
    await bar.getByLabel('What the character does in Studio').selectOption('walking');
    await bar.getByRole('button', { name: 'Show in Studio' }).click();
    await expect(page.getByText('Sent to Studio:').first()).toBeVisible();
    expect(studio.sent.at(-1)).toMatchObject({ sheet: { id: 'ada' }, mood: 'walking', inside: { bones: { skeleton: 'standard' } } });

    // Pictures of whoever stands on the stage (ADR 111)
    await bar.getByRole('button', { name: 'Pictures…' }).click();
    const views = bar.getByRole('group');
    await views.getByLabel('Back').uncheck();
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'pictures.png') });
    await views.getByRole('button', { name: 'Take pictures' }).click();
    await expect(page.getByText('3 pictures saved in Art/Characters/Ada.').first()).toBeVisible();
    expect(studio.pictures).toEqual([['front', 'side', 'face']]);
    expect(fs.readdirSync(path.join(dir, 'Art', 'Characters', 'Ada')).filter(f => /^Studio (front|side|face)\b.*\.png$/.test(f))).toHaveLength(3);

    // The turntable (ADR 118): the window makes a real video from Studio's pictures
    await bar.getByRole('button', { name: 'Pictures…' }).click();
    for (const v of ['Front', 'Side', 'Back', 'Face']) await views.getByLabel(v, { exact: true }).uncheck();
    await views.getByLabel('Once around (video)').check();
    await views.getByRole('button', { name: 'Take pictures' }).click();
    await expect(page.getByText('The video is saved as Art/Clips/Ada turntable.mp4.').first()).toBeVisible({ timeout: 20000 });

    // A 3D file for other programs (ADR 123)
    await bar.getByRole('button', { name: '3D file…' }).click();
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'file3d.png') });
    await bar.getByRole('button', { name: 'Save 3D file' }).click();
    await expect(page.getByText('Saved in Art/Characters/Ada/3D: Ada.glb.').first()).toBeVisible();
    await expect(page.getByText("A 3D file can't hold: eyelashes.").first()).toBeVisible();
    expect(Files.open(fs.readFileSync(path.join(dir, 'Art', 'Characters', 'Ada', '3D', 'Ada.glb'))).json.scenes).toEqual([{ name: 'Ada', nodes: [0, 1] }]);

    // The figure beside the sheet (ADR 110): something is drawn, it changes with the sheet, and a minor has none
    const figure = page.getByLabel('Figure', { exact: true }), canvas = figure.locator('canvas');
    await expect(canvas).toBeVisible();
    await expect.poll(async () => (await canvas.screenshot()).length).toBeGreaterThan(8000);
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'figure.png') });
    await page.getByRole('tab', { name: 'Body' }).click();
    const before = await canvas.screenshot();
    await page.getByLabel('Weight (kg)').fill('120');
    await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false);
    await figure.getByRole('button', { name: 'Face' }).click();
    await expect(figure.getByRole('button', { name: 'Whole body' })).toBeVisible();
    if (process.env.SHOT_DIR) { await page.waitForTimeout(300); await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'figure2.png') }); }
    await page.locator('.cast').getByRole('button', { name: 'Save', exact: true }).click();

    await open('Bo');
    await expect(figure).toContainText('Only adults (18 or older) are drawn');
    await expect(canvas).toHaveCount(0);
    await bar.getByRole('button', { name: 'Show in Studio' }).click();
    await expect(page.getByText('Only adults (18 or older) are posed').first()).toBeVisible();
    expect(studio.sent.at(-1).sheet.id).toBe('bo');
    expect(studio.sent.at(-1)).not.toHaveProperty('mood');
    await bar.getByRole('button', { name: 'Pictures…' }).click();
    await bar.getByRole('button', { name: 'Take pictures' }).click();
    await expect(page.getByText('Pictures are only taken of adults').first()).toBeVisible();
    expect(studio.pictures).toHaveLength(2);
    await bar.getByRole('group').getByRole('button', { name: 'Cancel' }).click();

    studio.sent.length = 0;
    await bar.getByRole('button', { name: 'Line-up…' }).click();
    const line = bar.getByRole('group');
    await expect(line.getByLabel('Bo')).toBeChecked();   // the open character is picked already
    await line.getByLabel('Bo').uncheck();
    await expect(line.getByRole('button', { name: 'Show line-up' })).toBeDisabled();
    await line.getByLabel('Cy').check();
    await line.getByLabel('Ada').check();
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'lineup.png') });
    await line.getByRole('button', { name: 'Show line-up' }).click();
    await expect(page.getByText('Side by side in Studio: Cy, Ada.').first()).toBeVisible();
    expect(studio.sent.map(p => [p.sheet.id, p.lineup, p.mood])).toEqual([['cy', { first: true, name: 'Cy' }, 'walking'], ['ada', { first: false, name: 'Ada' }, 'walking']]);
    await expect(line).toHaveCount(0);
    await bar.getByRole('button', { name: 'Pictures…' }).click();
    await expect(bar.getByLabel('Face', { exact: true })).toHaveCount(0);
    await bar.getByRole('button', { name: 'Take pictures' }).click();
    await expect(page.getByText('One picture saved in Art/Cast.').first()).toBeVisible();
    await page.locator('.nav').getByRole('button', { name: 'Images', exact: true }).click();
    await expect(page.getByText('photographed in Studio')).toHaveCount(4);
    const video = page.getByLabel('Clip from Art/Clips/Ada turntable.mp4');
    await expect.poll(() => video.evaluate(v => [v.videoWidth, v.videoHeight, Math.round(v.duration * 100) / 100])).toEqual([180, 240, 0.5]);
    await expect(page.getByText('Ada, once around, filmed in Studio')).toBeVisible();
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'gallery.png') });
  } finally { await app.close(); studio.close(); }
});
