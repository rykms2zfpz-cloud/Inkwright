// The Universe page hands its places to Studio (M16a, ADR 062); a small web server answers like Unreal's bridge.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { launch, tempNovel } from './app.mjs';

async function fakeStudio() {
  const asked = [], root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-e2e-universe-'));
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const { functionName: fn, parameters } = JSON.parse(body), o = JSON.parse(parameters.payload);
      if (fn === 'universe') {
        asked.push(o);
        if (o.show) fs.cpSync(path.dirname(o.show), path.join(root, 'got'), { recursive: true });
      }
      res.end(JSON.stringify({ ReturnValue: JSON.stringify({ ok: true, here: 'x', engine: '5.9' }) }));
    });
  });
  await new Promise(r => { server.listen(0, '127.0.0.1', r); });
  const exe = path.join(root, 'UE_5.9', 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe'), project = path.join(root, 'Project');
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  fs.writeFileSync(exe, '');
  fs.mkdirSync(path.join(project, 'Saved'), { recursive: true });
  fs.writeFileSync(path.join(project, 'Test.uproject'), '{}');
  fs.writeFileSync(path.join(project, 'Saved', 'inkwright-bridge.json'), JSON.stringify({ objectPath: '/Test/Bridge' }));
  return { asked, got: path.join(root, 'got'), settings: { studioEngine: exe, studioProject: project }, host: `http://127.0.0.1:${server.address().port}`, close: () => { server.closeAllConnections(); server.close(); } };
}

test('universe in Studio: every place with its pictures goes over, then flying, layers and leaving (ADR 062)', async () => {
  test.setTimeout(120000);
  const studio = await fakeStudio(), dir = tempNovel();
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'novel.json'), JSON.stringify({ title: 'Tales of Saltmere' }));
  process.env.INKWRIGHT_STUDIO_HOST = studio.host;
  const { app, page } = await launch({ novel: dir, settings: studio.settings, width: 1500, height: 950 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    const view = page.locator('.world'), bar = view.getByRole('group', { name: 'The universe in Studio' }), tree = view.getByRole('navigation', { name: 'Places' });
    await expect(view.getByRole('button', { name: 'Start this universe' }).or(view.getByRole('button', { name: 'Pick one of each' })).first()).toBeVisible();
    await expect(bar).toHaveCount(0);   // nothing to show yet
    const ids = await page.evaluate(async name => {
      const call = (n, ...a) => window.inkwright.invoke(n, a).then(r => { if (r && r.ok === false) throw new Error(r.error?.message || 'failed'); return r && 'value' in r ? r.value : r; });
      const nodes = (await call('world.start', { cosmology: 'layered-realms', preset: 'cultivation-world', world: name })).nodes;
      const plane = nodes.find(n => n.scale === 'plane' && nodes.some(k => k.parent === n.id)), body = nodes.find(n => n.scale === 'body');
      const land = (await call('world.add', { parent: body.id, scale: 'region', name: 'The Glass Coast' })).node;
      const town = (await call('world.region', land.id)).map.towns[0];
      const kept = (await call('world.keepTown', land.id, town.key)).node;
      const galaxy = (await call('world.add', { parent: plane.id, scale: 'galaxy', name: 'The Pale Wheel' })).node;
      await call('world.add', { parent: galaxy.id, scale: 'system', name: 'Ember' });
      return { body: body.id, land: land.id, town: kept.id, galaxy: galaxy.id };
    }, 'Saltmere').catch(e => { throw new Error(`The universe could not be made: ${e.message}`); });
    await page.reload();   // the page was open before the places were made
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    await tree.getByRole('button', { name: 'Saltmere', exact: true }).click();
    await bar.getByRole('button', { name: 'Show in Studio' }).click();
    await expect(page.getByText('Your universe is in Studio.').first()).toBeVisible({ timeout: 60000 });
    if (process.env.SHOT_DIR) { await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'universe.png') }); fs.cpSync(studio.got, path.join(process.env.SHOT_DIR, 'world'), { recursive: true }); }

    const world = JSON.parse(fs.readFileSync(path.join(studio.got, 'universe.json'), 'utf8')), at = id => world.places.findIndex(p => p.id === id);
    expect(studio.asked[0].to).toBe(ids.body);
    expect(world.places[at(ids.galaxy)].stars.length % 4).toBe(0);
    expect(world.places[at(ids.town)].over).toBe(at(ids.land));
    for (const f of [`${at(ids.body)}-land.jpg`, `${at(ids.body)}-height.png`, `${at(ids.land)}-land.jpg`]) expect(fs.statSync(path.join(studio.got, f)).size).toBeGreaterThan(5000);

    await bar.getByLabel('Magic').check();
    await tree.getByRole('button', { name: 'The Glass Coast', exact: true }).click();
    await bar.getByRole('button', { name: 'Fly to The Glass Coast' }).click();
    await expect.poll(() => studio.asked.slice(1).map(o => (o.layers ? o.layers.magic : o.to))).toEqual([true, ids.land]);
    await bar.getByRole('button', { name: 'Leave the universe' }).click();
    await expect.poll(() => studio.asked.at(-1)).toEqual({ close: true });
    await expect(bar.getByRole('button', { name: 'Show in Studio' })).toBeVisible();
  } finally {
    delete process.env.INKWRIGHT_STUDIO_HOST;
    await app.close();
    studio.close();
  }
});
