// The Universe page (Builders M16, ADR 078): start a universe, change laws down the tree, and find it all again.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'node:module';
import { fakeOllama } from '../fakes/ollama.mjs';
import { launch, tempNovel as plain } from './app.mjs';

/** A novel with a fixed title: a universe's seed comes from the title, so these tests get the same planets each time. */
function tempNovel() {
  const dir = plain();
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'novel.json'), JSON.stringify({ title: 'Tales of Saltmere' }));
  return dir;
}
import { azgaarMap } from '../azgaarFixture.mjs';

const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const axe = async (page, root = '.world') => {
  await page.evaluate(AXE);
  const r = await page.evaluate(on => /** @type {any} */ (window).axe.run(on, { runOnly: ['wcag2a', 'wcag2aa'] }), root);
  expect(r.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([]);
};

test('universe: start it, add a place, switch a law off, see the planes, and remove a place', async () => {
  const dir = tempNovel(), folder = path.join(dir, '.margin', 'inkwright', 'world');
  const read = id => JSON.parse(fs.readFileSync(path.join(folder, `${id}.json`), 'utf8'));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const nav = page.locator('.nav'), view = page.locator('.world');
    await nav.getByRole('button', { name: 'Universe', exact: true }).click();
    await view.getByRole('group', { name: 'How the universe is built' }).getByRole('button', { name: /^Single world/ }).click();
    await view.getByRole('group', { name: 'Laws' }).getByRole('button', { name: /^Classic high fantasy/i }).click();
    await view.getByLabel('Name of the first world').fill('Saltmere');
    await axe(page);
    expect(fs.existsSync(folder), 'nothing is written before the start').toBe(false);
    await view.getByRole('button', { name: 'Start this universe' }).click();
    const tree = view.getByRole('navigation', { name: 'Places' });
    await expect(tree.getByRole('button', { name: 'Saltmere', exact: true })).toBeVisible();
    await page.screenshot({ path: 'test-results/world-about.png' });

    await tree.getByRole('button', { name: 'Saltmere', exact: true }).click();
    await view.getByLabel('Name', { exact: true }).nth(1).fill('The Glass Coast');
    await view.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(tree.getByRole('button', { name: 'The Glass Coast', exact: true })).toBeVisible();
    await view.getByLabel('Notes').fill('Tides twice a night.');
    await view.getByRole('tab', { name: 'Laws' }).click();
    await expect(view.getByText('from The universe').first()).toBeVisible();
    await view.getByRole('button', { name: 'Switch off Ley lines' }).click();
    await view.getByLabel('Tilt of the axis, in degrees').fill('40');
    await expect(view.getByText('Switched off here:')).toBeVisible();
    await expect.poll(() => [read('saltmere').without, read('saltmere').params, read('saltmere').notes]).toEqual([['ley-lines'], { 'seasons.tiltDeg': 40 }, 'Tides twice a night.']);
    await page.screenshot({ path: 'test-results/world-laws.png' });
    await axe(page);
    await tree.getByRole('button', { name: 'The Glass Coast', exact: true }).click();
    await view.getByRole('tab', { name: 'Laws' }).click();
    await expect(view.getByLabel('Tilt of the axis, in degrees')).toHaveValue('40');
    await expect(view.getByRole('button', { name: 'Switch off Ley lines' })).toHaveCount(0);

    await tree.getByRole('button', { name: 'The universe', exact: true }).click();
    await view.getByRole('tab', { name: 'Picture' }).click();
    await expect(view.locator('.plane-node')).toHaveCount(4);
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/world-planes.png' });
    await axe(page);
    await view.locator('.plane-node').getByRole('button', { name: /^Mortal world/ }).click();
    await expect(view.getByLabel('Name', { exact: true }).first()).toHaveValue('Mortal world');

    page.once('dialog', d => { expect(d.message()).toContain('the 3 places inside it'); d.accept(); });
    await view.getByRole('button', { name: 'Remove Mortal world…' }).click();
    await expect(tree.getByRole('button', { name: 'Saltmere', exact: true })).toHaveCount(0);
    expect(fs.existsSync(path.join(folder, 'saltmere.json'))).toBe(false);
    expect(await view.evaluate(e => e.scrollWidth <= e.clientWidth), 'nothing sticks out of the page').toBe(true);
  } finally { await app.close(); }
});

test('a planet: made from its seed, changed with the sliders, the same again after leaving the page (ADR 079)', async () => {
  const dir = tempNovel(), folder = path.join(dir, '.margin', 'inkwright', 'world');
  const read = id => JSON.parse(fs.readFileSync(path.join(folder, `${id}.json`), 'utf8'));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 1150 });
  try {
    const nav = page.locator('.nav'), view = page.locator('.world'), map = view.getByRole('img', { name: /^Map of Saltmere/ });
    const pixels = () => map.evaluate(c => { const d = /** @type {HTMLCanvasElement} */ (c).getContext('2d').getImageData(0, 0, 1200, 600).data; let h = 0; for (let i = 0; i < d.length; i += 41) h = (h * 31 + d[i]) >>> 0; return h; });
    const open = async () => {
      await nav.getByRole('button', { name: 'Universe', exact: true }).click();
      await view.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Saltmere', exact: true }).click();
      await view.getByRole('tab', { name: 'Map' }).click();
      await expect(view.getByRole('img', { name: /^Globe of Saltmere/ })).toBeVisible();   // the globe comes first
      await view.locator('label', { hasText: /^As/ }).locator('select').selectOption('flat');
      await expect(map).toBeVisible();
    };
    await nav.getByRole('button', { name: 'Universe', exact: true }).click();
    await expect(view.getByRole('button', { name: 'Pick one of each' })).toBeVisible();
    expect((await page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('world.start', [{ cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }]))).ok).toBe(true);
    await nav.getByRole('button', { name: 'Cast', exact: true }).click();
    await expect(page.locator('.cast')).toBeVisible();
    await open();
    await expect(view).toContainText('70% water');
    const first = await pixels();
    await map.click({ position: { x: 300, y: 200 } });
    await expect(view.locator('.planet [role=status]')).toContainText('°C');
    await page.screenshot({ path: 'test-results/world-map.png' });
    await axe(page);
    await view.getByLabel('Show').selectOption('height');
    await expect.poll(pixels).not.toBe(first);

    await view.getByLabel(/^Water/).fill('30');
    await expect(view).toContainText('30% water');
    await expect.poll(() => read('saltmere').edits).toEqual([{ path: 'water', value: 30 }]);
    await nav.getByRole('button', { name: 'Cast', exact: true }).click();
    await expect(page.locator('.cast')).toBeVisible();
    await open();
    await expect(view).toContainText('30% water');
    await view.getByRole('button', { name: /^Water.*back to/ }).click();
    await expect(view).toContainText('70% water');
    await expect.poll(pixels).not.toBe(0);
    page.once('dialog', d => d.accept());
    const seed = read('saltmere').seed;
    await view.getByRole('button', { name: 'Another planet' }).click();
    await expect.poll(() => read('saltmere').seed).not.toBe(seed);
    expect(fs.readdirSync(folder).every(f => fs.statSync(path.join(folder, f)).size < 5000), 'nothing generated is stored').toBe(true);
  } finally { await app.close(); }
});

test('from the planes into a star system, a planet and back out; keep a suggested planet; turn the globe and a galaxy (ADR 080)', async () => {
  const dir = tempNovel(), folder = path.join(dir, '.margin', 'inkwright', 'world');
  const { app, page } = await launch({ novel: dir, width: 1500, height: 1100 });
  try {
    const nav = page.locator('.nav'), view = page.locator('.world'), invoke = (n, a) => page.evaluate(([x, y]) => /** @type {any} */ (window).inkwright.invoke(x, y), [n, a]);
    const started = await invoke('world.start', [{ cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }]);
    const plane = started.value.nodes.find(n => n.name === 'Mortal world').id;
    const galaxy = await invoke('world.add', [{ parent: plane, scale: 'galaxy', name: 'The Lantern Drift', template: 'spiral-galaxy' }]);
    await invoke('world.add', [{ parent: galaxy.value.node.id, scale: 'system', name: 'Far Lamp', template: 'red-dwarf' }]);
    await nav.getByRole('button', { name: 'Universe', exact: true }).click();
    const tree = view.getByRole('navigation', { name: 'Places' });
    await tree.getByRole('button', { name: 'Home system', exact: true }).click();
    await view.getByRole('tab', { name: 'Orbits' }).click();
    await expect(view.locator('.orbits').getByRole('button', { name: 'Saltmere' })).toBeVisible();
    await page.screenshot({ path: 'test-results/world-orbits.png' });
    await axe(page);
    await view.getByLabel('Real distances and sizes').check();
    await expect(view).toContainText('True to scale');
    await view.getByLabel('Real distances and sizes').uncheck();
    const idea = view.locator('.orbits li').filter({ hasText: 'an idea' }).filter({ hasNotText: 'belt' }).first();
    await idea.getByRole('button').click();
    await view.getByRole('button', { name: 'Keep this planet' }).click();
    await expect(view.getByRole('button', { name: /^Open Home system/ })).toBeVisible();
    expect(fs.readdirSync(folder).some(f => /^home-system-[ivx]+\.json$/.test(f))).toBe(true);

    await view.locator('.orbits').getByRole('button', { name: 'Saltmere' }).click();
    await view.getByRole('button', { name: 'Open Saltmere' }).click();
    const globe = view.getByRole('img', { name: /^Globe of Saltmere/ });
    const pixels = c => c.evaluate(e => { const d = /** @type {HTMLCanvasElement} */ (e).getContext('2d').getImageData(0, 0, e.width, e.height).data; let h = 0; for (let i = 0; i < d.length; i += 41) h = (h * 31 + d[i]) >>> 0; return h; });
    await expect(globe).toBeVisible();
    await expect.poll(() => pixels(globe)).not.toBe(0);
    const before = await pixels(globe), b = await globe.boundingBox();
    await page.mouse.move(b.x + 200, b.y + 200); await page.mouse.down(); await page.mouse.move(b.x + 330, b.y + 230, { steps: 5 }); await page.mouse.up();
    await expect.poll(() => pixels(globe)).not.toBe(before);
    await expect(view.locator('.planet [role=status]')).toContainText('Click the map');   // turning is not a click
    await globe.click({ position: { x: 250, y: 250 } });
    await expect(view.locator('.planet [role=status]')).toContainText('°C');
    const turned = await pixels(globe);
    await globe.press('ArrowLeft'); await globe.press('+');
    await expect.poll(() => pixels(globe)).not.toBe(turned);
    await page.screenshot({ path: 'test-results/world-globe.png' });
    await axe(page);
    await view.getByRole('button', { name: '↑ Out to Home system' }).click();
    await expect(view.getByRole('tab', { name: 'Orbits' })).toHaveAttribute('aria-selected', 'true');

    await tree.getByRole('button', { name: 'The Lantern Drift', exact: true }).click();
    await view.getByRole('tab', { name: 'Picture' }).click();
    const sky = view.getByRole('img', { name: /^The Lantern Drift/ });
    await expect.poll(() => pixels(sky)).not.toBe(0);
    await page.screenshot({ path: 'test-results/world-galaxy.png' });
    await axe(page);
    await view.locator('.star-name', { hasText: 'Far Lamp' }).click();
    await expect(view.locator('.orbits li').first()).toBeVisible();
  } finally { await app.close(); }
});

test('a region cut from the globe: the map, a kept town, another width; and a map imported from Azgaar’s generator (ADR 081)', async () => {
  const dir = tempNovel(), folder = path.join(dir, '.margin', 'inkwright', 'world'), file = path.join(dir, 'vellmere.json');
  fs.writeFileSync(file, JSON.stringify(azgaarMap()));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 1250 });
  try {
    const nav = page.locator('.nav'), view = page.locator('.world'), tree = view.getByRole('navigation', { name: 'Places' });
    await page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('world.start', [{ cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }]));
    await nav.getByRole('button', { name: 'Universe', exact: true }).click();
    await tree.getByRole('button', { name: 'Saltmere', exact: true }).click();
    await view.getByRole('tab', { name: 'Map' }).click();
    const cut = view.getByRole('button', { name: 'Make a map of the region here' });
    await expect(cut).toBeDisabled();
    const where = view.locator('.planet [role=status]'), WET = /^(Deep ocean|Coastal sea|Ice sheet)/;   // by its name: a desert's description has "sand seas"
    for (const [x, y] of [[280, 280], [280, 200], [200, 280], [360, 280], [280, 360], [200, 200], [360, 200], [420, 300], [140, 300]]) { await view.getByRole('img', { name: /^Globe of Saltmere/ }).click({ position: { x, y } }); if (!WET.test(await where.innerText())) break; }   // on land
    await expect(where).not.toHaveText(WET);
    await cut.click();
    const map = view.getByRole('img', { name: /^Map of Region of Saltmere, 1,200 km wide/ });
    await expect(map).toBeVisible();
    await page.screenshot({ path: 'test-results/world-region.png' });
    await axe(page);
    await view.locator('.region .orbits button').first().click();
    await view.getByRole('button', { name: 'Keep this town' }).click();
    await expect(view.getByRole('button', { name: /^Open / }).last()).toBeVisible();
    expect(fs.readdirSync(folder).filter(f => f.endsWith('.json')).some(f => JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8')).scale === 'settlement')).toBe(true);
    await view.locator('label', { hasText: /^Width/ }).locator('select').selectOption('600');
    await expect(view.getByRole('img', { name: /^Map of Region of Saltmere, 600 km wide/ })).toBeVisible();

    await tree.getByRole('button', { name: 'Saltmere', exact: true }).click();
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }); }, file);
    await view.getByRole('button', { name: /^Import a map from Azgaar/ }).click();
    await expect(view.getByRole('img', { name: /^Map of Vellmere, .* with 3 towns: Vellmark/ })).toBeVisible();
    await expect(view.locator('.region')).toContainText('Kingdom of Vell');
    await page.screenshot({ path: 'test-results/world-import.png' });
    await axe(page);
    await view.locator('.region').getByRole('button', { name: 'Dry Ostra' }).click();
    await expect(view.locator('.region [role=status]')).toContainText('Town, capital of Ostran Republic, about 4,200 people, with a harbour.');
    expect(fs.existsSync(path.join(folder, 'maps', 'vellmere.json'))).toBe(true);
  } finally { await app.close(); }
});

test('peoples: pick them, rename a state, change a relation, see states on the globe and in the region; realms in a star system (ADR 082)', async () => {
  const dir = tempNovel(), { app, page } = await launch({ novel: dir, width: 1500, height: 1250 });
  try {
    const nav = page.locator('.nav'), view = page.locator('.world'), tree = view.getByRole('navigation', { name: 'Places' });
    await page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('world.start', [{ cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }]));
    await nav.getByRole('button', { name: 'Universe', exact: true }).click();
    await tree.getByRole('button', { name: 'Saltmere', exact: true }).click();
    await view.getByRole('tab', { name: 'Peoples' }).click();
    await view.getByRole('button', { name: /^Start with human/ }).click();
    const states = view.locator('.peoples .orbits button');
    await expect(states.nth(3)).toBeVisible();
    await states.first().click();
    await view.getByLabel('Name', { exact: true }).fill('Velmora');
    await expect(states.first()).toHaveText('Velmora');
    await expect(view.getByLabel('Name', { exact: true })).toHaveValue('Velmora');
    const with1 = view.locator('.relations select').first();
    if (await with1.count()) { await with1.selectOption('at-war'); await expect(with1).toHaveValue('at-war'); }
    await page.screenshot({ path: 'test-results/world-peoples.png' });
    await axe(page);
    await view.getByLabel('How many states').fill('6');
    page.once('dialog', d => d.accept());
    await view.getByLabel('How many states').press('Enter');
    await expect(states).toHaveCount(6);
    await states.first().click();
    await view.getByLabel('Name', { exact: true }).fill('Velmora');
    await expect(states.first()).toHaveText('Velmora');

    await view.getByRole('tab', { name: 'Map' }).click();
    await expect(view.getByRole('img', { name: /^Globe of Saltmere/ })).toBeVisible();
    await view.locator('label', { hasText: /^Show/ }).locator('select').selectOption('state');
    await page.screenshot({ path: 'test-results/world-states.png' });
    const where = view.locator('.planet [role=status]'), names = (await page.evaluate(async () => { const { invoke } = /** @type {any} */ (window).inkwright, { value } = await invoke('world.state', []); return (await invoke('world.people', [value.nodes.find((/** @type {any} */ n) => n.name === 'Saltmere').id])).value.people.states.map((/** @type {any} */ s) => s.name); }));
    const owned = async () => { const s = await where.innerText(); return names.some((/** @type {string} */ n) => s.includes(n)); };
    for (let i = 0; i < 49 && !(await owned()); i++) await view.getByRole('img', { name: /^Globe of Saltmere/ }).click({ position: { x: 130 + (i % 7) * 50, y: 130 + Math.floor(i / 7) * 50 } });
    await expect(where).toContainText('Here:');
    expect(await owned()).toBe(true);
    await view.getByRole('button', { name: 'Make a map of the region here' }).click();
    await expect(view.getByRole('checkbox', { name: 'States' })).toBeChecked();
    await page.screenshot({ path: 'test-results/world-region-states.png' });
    await axe(page);

    await tree.getByRole('button', { name: 'Home system', exact: true }).click();
    await view.getByRole('tab', { name: 'Peoples' }).click();
    await view.getByLabel('Add a people').selectOption('high-elf');
    await expect(view.getByRole('heading', { name: /^Realms/ })).toBeVisible();
    await view.getByRole('tab', { name: 'Orbits' }).click();
    await expect(view.locator('.orbits').first()).toContainText('High elf');
  } finally { await app.close(); }
});

test('factions and relationships on the story graph: a state joins the story, a guild gets a member, the slider shows a chapter (ADR 083)', async () => {
  const dir = tempNovel(), { app, page } = await launch({ novel: dir, width: 1600, height: 1100 });
  try {
    const nav = page.locator('.nav'), view = page.locator('.world'), graph = page.locator('.graph-view');
    await page.evaluate(async () => {
      const { invoke } = /** @type {any} */ (window).inkwright, { value } = await invoke('world.start', [{ cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }]);
      await invoke('world.save', [{ ...value.nodes.find((/** @type {any} */ n) => n.name === 'Saltmere'), seed: 3, edits: [{ path: 'races', value: ['human', 'orc'] }, { path: 'state.0.name', value: 'Velmora' }] }]);
      const base = { schemaVersion: 1, aliases: [], sex: 'other', role: '', ancestry: [{ race: 'human', share: 1 }] };
      await invoke('cast.save', [{ ...base, id: 'ada', name: 'Ada Reed', relations: [] }]);
      await invoke('cast.save', [{ ...base, id: 'bran', name: 'Bran Holt', relations: [{ to: 'ada', type: 'friend', strength: 2 }, { to: 'ada', type: 'enemy', strength: -2, fromChapter: 3 }] }]);
    });
    await nav.getByRole('button', { name: 'Universe', exact: true }).click();
    await view.getByRole('button', { name: 'Saltmere', exact: true }).click();
    await view.getByRole('tab', { name: 'Peoples' }).click();
    await view.getByRole('button', { name: 'Velmora', exact: true }).click();
    await view.getByRole('button', { name: 'Add to the story' }).click();
    await expect(view.getByText('In your story.')).toBeVisible();

    await nav.getByRole('button', { name: 'Story graph', exact: true }).click();
    await graph.getByLabel('Name of a new faction').fill('Tide Guild');
    await graph.getByRole('button', { name: 'Add a faction' }).click();
    const form = graph.locator('.faction-form');
    await form.getByLabel('Kind').selectOption({ label: 'Thieves\' guild' });
    await form.getByLabel('Add a member').selectOption({ label: 'Ada Reed' });
    await form.getByLabel('Ada Reed: role').fill('spy');
    await form.getByLabel('Add a relation').selectOption({ label: 'Velmora' });
    await form.getByLabel('Relation to Velmora', { exact: true }).selectOption('at-war');
    await expect(graph.locator('.graph-details')).toContainText('at war: Velmora');
    await expect(graph.locator('.graph-details')).toContainText('Ada Reed: spy');
    await graph.getByRole('button', { name: 'Relationships only' }).click();
    await expect(graph.locator('.edge.cold')).toHaveCount(2);
    await expect(graph.locator('.edge.warm')).toHaveCount(2);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: 'test-results/graph-relationships.png' });
    await axe(page, '.graph-view');
    await graph.getByLabel('Relationships in chapter').fill('1');
    await expect(graph.locator('.edge.cold')).toHaveCount(1);   // Ada and Bran are still friends
    await graph.getByLabel('Relationships in chapter').fill('3');
    await expect(graph.locator('.edge.warm')).toHaveCount(1);
    page.once('dialog', d => d.accept());
    await form.getByRole('button', { name: 'Remove this faction' }).click();
    await expect(form).toHaveCount(0);
    await expect(graph.locator('.edge')).toHaveCount(1);
  } finally { await app.close(); }
});

test('the path of the main character: two stops, a warning for a trip that is too quick, and it goes with a faster way (ADR 084)', async () => {
  const dir = tempNovel(), { app, page } = await launch({ novel: dir, width: 1500, height: 1100 });
  try {
    const view = page.locator('.world');
    await page.evaluate(async () => {
      const { invoke } = /** @type {any} */ (window).inkwright, { value } = await invoke('world.start', [{ cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }]), body = value.nodes.find((/** @type {any} */ n) => n.name === 'Saltmere').id;
      await invoke('world.add', [{ parent: body, scale: 'region', name: 'Westmark', at: { lat: 10, lon: 20, km: 1200 } }]);
      await invoke('world.add', [{ parent: body, scale: 'region', name: 'Eastmark', at: { lat: 10, lon: 60, km: 1200 } }]);
    });
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    await view.getByRole('button', { name: 'Path', exact: true }).click();
    await view.getByRole('button', { name: 'Add a stop' }).click();
    const one = view.getByRole('listitem', { name: 'Stop 1' }), two = view.getByRole('listitem', { name: 'Stop 2' });
    await one.getByLabel('Place').selectOption({ label: '\u2003\u2003\u2003\u2003Westmark' });
    await one.getByLabel('What for').fill('Find a ship');
    await view.getByRole('button', { name: 'Add a stop' }).click();
    await two.getByLabel('Place').selectOption({ label: '\u2003\u2003\u2003\u2003Eastmark' });
    await expect(two).toContainText('No chapter lies between');
    await expect(view.locator('.story-path [role=status]')).toHaveText('2 stops, 1 thing to look at');
    await page.screenshot({ path: 'test-results/world-path.png' });
    await axe(page);
    await two.getByLabel('The way there').selectOption('flying-mount');
    await two.getByLabel('Days it takes in the story').fill('9');
    await expect(two).toContainText('on a flying mount: about 9 days');
    await expect(view.locator('.story-path [role=status]')).toHaveText('2 stops');
    // it is there again after leaving the page
    await page.locator('.nav').getByRole('button', { name: 'Cast', exact: true }).click();
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    await view.getByRole('button', { name: 'Path', exact: true }).click();
    await expect(one.getByLabel('What for')).toHaveValue('Find a ship');
    await one.getByRole('button', { name: 'Open Westmark' }).click();
    await expect(view.getByRole('button', { name: 'Westmark', exact: true })).toHaveAttribute('aria-current', 'true');
  } finally { await app.close(); }
});

test('ideas for a place: keep one, put it on the roadmap; a place in the story gets a codex entry and a page (ADR 085)', async () => {
  // The model answers for every pattern there is; only the eight on screen may be used
  const ollama = await fakeOllama({ plan: () => ({ cards: JSON.parse(fs.readFileSync('resources/templates/hooks.json', 'utf8')).hooks.map((/** @type {any} */ h) => ({ hook: h.id, title: `Saltmere calls: ${h.name}`, text: 'The harbour needs her.' })) }) });
  const dir = tempNovel(), { app, page } = await launch({ novel: dir, width: 1500, height: 1200, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b' } }), read = (/** @type {string[]} */ ...p) => JSON.parse(fs.readFileSync(path.join(dir, '.margin', ...p), 'utf8'));
  try {
    const view = page.locator('.world');
    await page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('world.start', [{ cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }]));
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    await view.getByRole('button', { name: 'Saltmere', exact: true }).click();
    await view.getByLabel('This place is in the story').check();
    await expect.poll(() => fs.existsSync(path.join(dir, 'Reference Material', 'World', 'Saltmere.md'))).toBe(true);
    expect(read('inkwright', 'codex.json').map((/** @type {any} */ e) => e.name)).toContain('Saltmere');
    await view.getByRole('tab', { name: 'Ideas' }).click();
    const cards = view.locator('.skill-cards > li');
    await expect(cards).toHaveCount(8);
    const name = await cards.first().locator('b').first().innerText();
    await page.screenshot({ path: 'test-results/world-ideas.png' });
    await axe(page);
    await cards.first().getByRole('button', { name: 'Keep' }).click();
    await expect(cards).toHaveCount(7);
    await view.getByLabel('Idea', { exact: true }).fill('The storm tournament');
    await view.getByRole('button', { name: 'Put it on the roadmap' }).click();
    await expect(view.getByText('On the roadmap.')).toBeVisible();
    expect(read('roadmap.json').nodes.map((/** @type {any} */ n) => [n.kind, n.title])).toContainEqual(['thread', 'The storm tournament']);
    await expect.poll(() => fs.readFileSync(path.join(dir, 'Reference Material', 'World', 'Saltmere.md'), 'utf8')).toContain('The storm tournament');
    await axe(page);
    await view.getByRole('button', { name: 'Other ideas' }).click();
    await expect(cards.first().locator('b').first()).not.toHaveText(name);
    await view.getByRole('button', { name: 'Drop The storm tournament' }).click();
    await expect(view.getByLabel('Idea', { exact: true })).toHaveCount(0);
    await view.getByRole('button', { name: 'Make them fit' }).click();
    await expect(cards.filter({ hasText: 'Saltmere calls: ' })).toHaveCount(8);
    await expect(cards).toHaveCount(8);
  } finally { await app.close(); await ollama.close(); }
});

test('the offline map: one small file that opens anywhere, zooms from the universe to a town and asks the network for nothing (ADR 086)', async () => {
  const dir = tempNovel(), { app, page } = await launch({ novel: dir, width: 1400, height: 900 }), out = path.join(dir, 'Tales of Saltmere map.html');
  const errors = /** @type {string[]} */ ([]);
  try {
    await app.evaluate(({ dialog, shell }, file) => { dialog.showSaveDialog = /** @type {any} */ (async () => ({ canceled: false, filePath: file })); shell.showItemInFolder = () => {}; }, out);
    await page.evaluate(async () => {
      const call = async (/** @type {string} */ name, /** @type {any[]} */ ...a) => { const r = await /** @type {any} */ (window).inkwright.invoke(name, a); if (!r.ok) throw new Error(r.error?.message || name); return r.value; };
      const { nodes } = await call('world.start', { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }), body = nodes.find((/** @type {any} */ n) => n.scale === 'body');
      await call('world.save', { ...body, edits: [{ path: 'races', value: ['human', 'dwarf'] }], notes: 'Storms </script> never end.' });
      const land = (await call('world.add', { parent: body.id, scale: 'region', name: 'The Coast' })).node, map = (await call('world.region', land.id)).map;
      const town = (await call('world.keepTown', land.id, map.towns[0].key)).node;
      await call('world.save', { ...town, name: 'Aldgate' });
      await call('path.save', { who: '', stops: [{ id: 'a', place: town.id, from: 1, to: 2, goal: 'Find a ship' }, { id: 'b', place: body.id, from: 3 }] });
    });
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    await page.getByRole('button', { name: 'Offline map…' }).click();
    await expect(page.getByText(/Tales of Saltmere map\.html is saved/)).toBeVisible({ timeout: 60000 });
    expect(fs.statSync(out).size).toBeLessThan(2.5e6);

    const opened = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, file) => {   // unseen, but not hidden: a hidden window draws once a second
      const w = new BrowserWindow({ show: false, opacity: 0, skipTaskbar: true, focusable: false, width: 1300, height: 850, webPreferences: { backgroundThrottling: false } });
      w.setIgnoreMouseEvents(true); w.showInactive(); w.loadFile(file);
    }, out);
    const map = await opened;
    map.on('pageerror', e => errors.push(e.message)); map.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); map.on('request', r => { if (/^(https?|wss?):/.test(r.url())) errors.push(r.url()); });
    await map.waitForFunction(() => 'inkwrightMap' in window);
    const at = () => map.evaluate(() => /** @type {any} */ (window).inkwrightMap.at());
    /** The flight goes from place to place and takes longer on a busy PC: it is over when the map stands still. */
    const landed = () => { let was = ''; return expect.poll(async () => { const now = JSON.stringify(await at()), still = now === was; was = now; return still; }, { intervals: [500], timeout: 20000 }).toBe(true); };
    await map.screenshot({ path: 'test-results/offline-universe.png' });
    for (const [name, file] of [['Home system', 'system'], ['Saltmere', 'planet'], ['The Coast', 'region'], ['Aldgate', 'town']]) {
      await map.getByLabel('Find a place').fill(name);
      await map.locator('#found button').first().click();
      await expect.poll(async () => (await at()).name, { timeout: 15000 }).toBe(name);
      await map.waitForTimeout(400);
      await map.screenshot({ path: `test-results/offline-${file}.png` });
    }
    await expect(map.locator('#right')).toContainText('Chapters 1 to 2: Find a ship');
    await expect(map.locator('#bar')).toContainText(/ (km|m)$/);
    // scroll out to the whole universe and in again to the planet, on the dot
    const box = { x: 650, y: 425 };
    await map.mouse.move(box.x, box.y);
    for (let i = 0; i < 90; i++) await map.mouse.wheel(0, 300);
    expect((await at()).f).toBe(0);
    for (const name of ['Home system', 'Saltmere']) {
      const spot = await map.evaluate(n => { const m = /** @type {any} */ (window).inkwrightMap; return m.where(m.P.findIndex((/** @type {any} */ p) => p.name === n)); }, name);
      await map.mouse.move(spot.x + 4, spot.y - 3);   // not quite on it
      for (let i = 0; i < 60 && (await at()).name !== name; i++) await map.mouse.wheel(0, -200);
      expect((await at()).name).toBe(name);
    }
    await map.getByLabel('Find a place').fill('Saltmere');
    await map.locator('#found button').first().click();
    await map.waitForTimeout(1500);
    await expect(map.locator('#right')).toContainText('Storms </script> never end.');
    // a small laptop and a phone: "fit on the screen" must not be so small that the map hands over to the place around
    for (const [width, height] of [[1008, 700], [390, 760]]) {
      await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find(x => x.webContents.getURL().startsWith('file:'))?.setContentSize(w, h), [width, height]);
      await expect.poll(() => map.evaluate(() => innerWidth)).toBe(width);
      for (const name of ['Home system', 'The Coast']) {
        await map.evaluate(n => { const m = /** @type {any} */ (window).inkwrightMap; m.go(m.P.findIndex((/** @type {any} */ p) => p.name === n)); }, name);
        await landed();
        expect((await at()).name, `${name} at ${width} pixels`).toBe(name);
      }
    }
    await map.getByLabel('Show').selectOption('states');
    await map.waitForTimeout(300);
    await map.screenshot({ path: 'test-results/offline-states.png' });
    await axe(map, 'body');
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});

test('a region as a page of the book: preview, PNG and SVG, and in front of chapter 1 (ADR 087)', async () => {
  const dir = tempNovel(), { app, page } = await launch({ novel: dir, width: 1500, height: 1300 }), out = (/** @type {string} */ f) => path.join(dir, f);
  try {
    await app.evaluate(({ dialog, shell }, file) => { dialog.showSaveDialog = /** @type {any} */ (async (/** @type {any} */ _w, /** @type {any} */ o) => ({ canceled: false, filePath: file + o.filters[0].extensions[0] })); shell.showItemInFolder = () => {}; }, out('out.'));
    await page.evaluate(async () => {
      const call = async (/** @type {string} */ name, /** @type {any[]} */ ...a) => (await /** @type {any} */ (window).inkwright.invoke(name, a)).value;
      const { nodes } = await call('world.start', { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }), body = nodes.find((/** @type {any} */ n) => n.scale === 'body');
      await call('world.save', { ...body, edits: [{ path: 'races', value: ['human', 'dwarf'] }] });
      await call('world.add', { parent: body.id, scale: 'region', name: 'The Coast' });
    });
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    const view = page.locator('.world');
    await view.getByRole('button', { name: 'The Coast', exact: true }).click();
    await view.getByRole('tab', { name: 'Map' }).click();
    await view.getByText('Map for the book').click();
    const preview = view.getByAltText('Preview: The Coast as a page');
    await expect(preview).toBeVisible();
    await expect.poll(() => preview.evaluate(i => /** @type {HTMLImageElement} */ (i).naturalWidth)).toBe(1395);
    await view.getByLabel('Title on the map').fill('The Storm Coast');
    await view.getByLabel('States', { exact: true }).last().check();
    await axe(page);
    await page.screenshot({ path: 'test-results/print-map.png' });
    await view.getByRole('button', { name: 'Save as PNG…' }).click();
    await expect.poll(() => fs.existsSync(out('out.png')) && fs.statSync(out('out.png')).size).toBeGreaterThan(100000);
    const png = fs.readFileSync(out('out.png'));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1395, 2220]);
    await view.getByRole('button', { name: 'Save as SVG…' }).click();
    await expect.poll(() => fs.existsSync(out('out.svg')) && fs.readFileSync(out('out.svg'), 'utf8')).toContain('The Storm Coast');
    await view.getByRole('button', { name: 'Put it in the book' }).click();
    await expect(page.getByText('The map is in your book, before the first chapter.')).toBeVisible();
    fs.copyFileSync(out('out.png'), 'test-results/print-page.png');
    await page.locator('.nav').getByRole('button', { name: 'Book', exact: true }).click();
    const r = await page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('book.previewHTML', []));
    expect(r.value.html || r.value).toContain('class="map page"');
    await page.getByRole('button', { name: 'Take The Storm Coast out of the book' }).click();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'book.json'), 'utf8')).maps).toEqual([]);
  } finally { await app.close(); }
});

test('the maps up to a chapter: a slider on the region, one in the offline map, and a map for readers without a secret in it (ADR 138)', async () => {
  const dir = tempNovel(), out = path.join(dir, 'Readers.html'), full = path.join(dir, 'Full.html'), files = fs.readdirSync(path.join(dir, 'Chapters')).filter(f => f.endsWith('.md')).sort();
  fs.appendFileSync(path.join(dir, 'Chapters', files[1]), '\n\nThe lamps of Aldgate burned. <!-- Doomhold is where she dies -->\n');
  fs.appendFileSync(path.join(dir, 'Chapters', files[2]), '\n\nThen Port Vey.\n');
  const { app, page } = await launch({ novel: dir, width: 1400, height: 900 }), errors = /** @type {string[]} */ ([]);
  const saveAs = (/** @type {string} */ file) => app.evaluate(({ dialog, shell }, f) => { dialog.showSaveDialog = /** @type {any} */ (async (/** @type {any} */ _, /** @type {any} */ o) => { /** @type {any} */ (globalThis).asked = (o || _).defaultPath; return { canceled: false, filePath: f }; }); shell.showItemInFolder = () => {}; }, file);
  const openMap = async (/** @type {string} */ file) => {
    const opened = app.waitForEvent('window');
    await app.evaluate(({ BrowserWindow }, f) => { const w = new BrowserWindow({ show: false, opacity: 0, skipTaskbar: true, focusable: false, width: 1300, height: 850, webPreferences: { backgroundThrottling: false } }); w.setIgnoreMouseEvents(true); w.showInactive(); w.loadFile(f); }, file);
    const map = await opened; map.on('pageerror', e => errors.push(e.message));
    await map.waitForFunction(() => 'inkwrightMap' in window);
    return map;
  };
  try {
    await page.evaluate(async () => {
      const call = async (/** @type {string} */ name, /** @type {any[]} */ ...a) => { const r = await /** @type {any} */ (window).inkwright.invoke(name, a); if (!r.ok) throw new Error(r.error?.message || name); return r.value; };
      const { nodes } = await call('world.start', { cosmology: 'single-world', preset: 'classic-high-fantasy', world: 'Saltmere' }), body = nodes.find((/** @type {any} */ n) => n.scale === 'body');
      await call('world.save', { ...body, edits: [{ path: 'races', value: ['human', 'dwarf'] }], notes: 'SECRET notes' });
      const land = (await call('world.add', { parent: body.id, scale: 'region', name: 'Hidden Coast' })).node, towns = (await call('world.region', land.id)).map.towns, kept = [];
      for (const [i, name] of ['Aldgate', 'Port Vey', 'Doomhold'].entries()) { const t = (await call('world.keepTown', land.id, towns[i].key)).node; await call('world.save', { ...t, name, notes: `SECRET of ${name}` }); kept.push(t.id); }
      await call('path.save', { who: '', stops: [{ id: 'a', place: kept[0], from: 1, to: 2, goal: 'SECRET goal' }, { id: 'b', place: kept[1], from: 3 }, { id: 'c', place: kept[2], from: 7 }] });
    });
    await page.locator('.nav').getByRole('button', { name: 'Universe', exact: true }).click();
    await page.getByRole('button', { name: 'Hidden Coast', exact: true }).click();
    await page.getByRole('tab', { name: 'Map' }).click();
    const soFar = page.locator('.path-so-far'), slider = page.getByRole('slider', { name: 'Up to chapter' });
    await expect(soFar).toHaveText('The path here: Aldgate (chapter 1) → Port Vey (chapter 3) → Doomhold (chapter 7).');
    await expect(page.locator('.region-path path')).toHaveCount(2);
    await slider.fill('4');
    await expect(soFar).toHaveText('The path up to chapter 4: Aldgate (chapter 1) → Port Vey (chapter 3).');
    await expect(page.locator('.region-path path')).toHaveCount(1);
    await page.screenshot({ path: 'test-results/region-path.png' });
    await axe(page, '.region');

    await saveAs(out);
    await page.getByRole('button', { name: 'Map for readers…' }).click();
    const box = page.getByRole('dialog', { name: 'Map for readers' });
    await expect(box.locator('.reader-places li')).toHaveText([/Aldgate visited in chapter 1/, /Port Vey visited in chapter 3/]);
    await box.getByLabel('Up to chapter').fill('2');
    await expect(box.locator('.reader-places li')).toHaveText([/Aldgate visited in chapter 1/]);
    await page.screenshot({ path: 'test-results/reader-map-window.png' });
    await axe(page, '.reader-map');
    await box.getByRole('button', { name: 'Make the map…' }).click();
    await expect(page.getByText(/Look through it once before you share it/)).toBeVisible({ timeout: 60000 });
    expect(await app.evaluate(() => /** @type {any} */ (globalThis).asked)).toMatch(/map up to chapter 2\.html$/);
    const html = fs.readFileSync(out, 'utf8'), data = JSON.parse(/** @type {any} */ (html.match(/id="data">(.*)<\/script>/))[1]);
    const told = html.replaceAll('Tales of Saltmere', '');   // the title of the novel; the planet has the same name, and that one readers don't know yet
    expect([...told.matchAll(/SECRET|doomhold|port.vey|hidden.coast|saltmere/gi)].map(m => told.slice(Math.max(0, m.index - 60), m.index + 40))).toEqual([]);
    expect(data.places.map((/** @type {any} */ p) => p.name).filter((/** @type {string} */ n) => !/^(Universe|Plane or realm|Star system|Planet or moon|Region)$/.test(n))).toEqual(['Aldgate']);
    const readers = await openMap(out);
    await expect(readers.locator('#left')).toContainText('The places known by chapter 2.');
    await expect(readers.getByLabel('Show')).toHaveCount(0);
    await readers.getByLabel('Find a place').fill('Aldgate'); await readers.locator('#found button').first().click();
    await readers.waitForTimeout(1500);
    await readers.screenshot({ path: 'test-results/reader-map.png' });
    await expect(readers.locator('#right')).toContainText('Chapters 1 to 2');

    await saveAs(full);
    await page.getByRole('button', { name: 'Offline map…' }).click();
    await expect(page.getByText(/Full\.html is saved/)).toBeVisible({ timeout: 60000 });
    const all = await openMap(full), upTo = all.getByRole('slider', { name: /Path up to chapter/ });
    await expect(upTo).toHaveAttribute('max', '7');
    await upTo.fill('3');
    await expect(upTo).toHaveAttribute('aria-valuetext', 'chapter 3');
    await axe(all, 'body');
    expect(errors).toEqual([]);
  } finally { await app.close(); }
});
