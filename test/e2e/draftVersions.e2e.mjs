// S2 (ADR 132): in the draft review a part is written again (fake Ollama), both versions stay, the keyboard switches and
// decides, and only the picked version lands.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch, tempNovel } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const plan = { title: 'Lamp Room', scenes: [{ summary: 'Mara keeps the light.', pov: 'Mara', place: 'lamp room', goal: 'g', conflict: 'c', turn: 't', cast: ['Mara'], mature: 'none', words: 1400, beats: [{ goal: 'one', words: 700 }, { goal: 'two', words: 700 }] }] };
const beat = (id, text) => ({ id, goal: `goal ${id}`, text, words: text.split(' ').length, model: 'nemo:12b', provenance: 'ai-generated', decision: 'pending' });

test('another version of a part: the first one stays, the keyboard switches and decides, the picked one lands', async () => {
  const ollama = await fakeOllama({ plan: () => plan, beat: n => `Fresh ${n}. ${'The lamp burned on over the water. '.repeat(70)}`.trim() });
  const novel = tempNovel();
  const staging = path.join(novel, '.margin', 'inkwright', 'staging');
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, '2026-12-24-abcd1234.json'), JSON.stringify({ version: 1, id: '2026-12-24-abcd1234', status: 'open', created: '2026-12-24T10:00:00Z', title: 'Lamp Room', model: 'nemo:12b', swaps: [], plan, note: '',
    scenes: [{ summary: 'Mara keeps the light.', mature: 'none', cast: ['Mara'], beats: [beat('s1b1', 'Mara lit the lamp.'), beat('s1b2', ' The flame was dull.')] }] }));
  const { app, page } = await launch({ novel, width: 1600, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.getByRole('button', { name: 'Write next' }).click();
    // a key pressed in the very moment the review appears counts too: on a slow PC the review showed before it listened
    await page.evaluate(() => new MutationObserver((_m, o) => {
      if (!document.querySelector('.draft-beat.here')) return;
      o.disconnect(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }));
    }).observe(document.body, { childList: true, subtree: true }));
    await page.locator('[data-tour="local-draft"]').getByRole('button', { name: 'Review' }).click();
    const dlg = page.getByRole('dialog', { name: /Review draft Lamp Room/ });
    const [one, two] = [dlg.locator('.draft-beat').nth(0), dlg.locator('.draft-beat').nth(1)];
    await expect(two).toHaveClass(/here/);
    await page.keyboard.press('k'); await expect(one).toHaveClass(/here/);

    await page.keyboard.press('a');                                   // accepts and goes to the next part
    await expect(one).toHaveClass(/accepted/); await expect(two).toHaveClass(/here/);
    await two.getByRole('button', { name: 'Another version' }).click();
    await expect(two).toContainText('2 of 2', { timeout: 30000 });
    await expect(two).toContainText('Fresh 1.'); await expect(two).not.toContainText('The flame was dull.');
    expect(ollama.calls.generate[0].prompt).toContain('Mara lit the lamp.');
    await expect(dlg.getByRole('button', { name: 'Put into a new chapter' })).toBeDisabled();   // the new text is not decided yet
    // what the writer saw (ADR 154): a bar over the new version, none over a part of an older Inkwright
    const bar = two.locator('.writer-saw-bar');
    await expect(one.locator('.writer-saw-bar')).toHaveCount(0);
    await expect(bar).toContainText('What the writer saw');
    await bar.locator('[data-part="card"]').click();
    await expect(two.locator('.ctx-table tr[aria-current]')).toContainText('Scene card');
    await expect(two.locator('.writer-saw-more')).toContainText('Text so far');
    await page.screenshot({ path: 'test-results/draft-versions.png' });
    await bar.locator('[data-part="card"]').click();
    await expect(two.locator('.writer-saw-more')).toHaveCount(0);

    // all versions in a list; the others are set aside when one is kept, and come back
    await two.getByRole('button', { name: '2 of 2' }).click();
    const all = two.getByRole('group', { name: 'All versions of this part' });
    await expect(all.locator('li')).toHaveCount(2); await expect(all.locator('li').first()).toContainText('The flame was dull.');
    await expect(all.getByRole('button', { name: 'Keep only the accepted one' })).toBeDisabled();
    await page.screenshot({ path: 'test-results/draft-list.png' });
    await two.getByRole('button', { name: 'Accept', exact: true }).click();
    await dlg.getByRole('button', { name: 'Keep only the accepted versions' }).click();
    await expect(two).toContainText('One other version is set aside.'); await expect(two).not.toContainText('2 of 2'); await expect(two).toHaveClass(/accepted/);
    await two.getByRole('button', { name: 'Bring back' }).click();
    await expect(two).toContainText('2 of 2'); await expect(two.locator('.draft-text')).toContainText('Fresh 1.');

    await page.keyboard.press('ArrowLeft');
    await expect(two).toContainText('1 of 2'); await expect(two).toContainText('The flame was dull.');
    await page.keyboard.press('ArrowRight');
    await expect(two).toContainText('2 of 2');
    await page.keyboard.press('r'); await expect(two).toHaveClass(/rejected/);
    await page.keyboard.press('a'); await expect(two).toHaveClass(/accepted/);
    await dlg.getByRole('button', { name: 'Put into a new chapter' }).click();
    await expect(dlg).toHaveCount(0);
    const added = fs.readdirSync(path.join(novel, 'Chapters')).find(f => /Lamp Room/.test(f));
    const text = fs.readFileSync(path.join(novel, 'Chapters', String(added)), 'utf8');
    expect(text).toContain('Mara lit the lamp.'); expect(text).toContain('Fresh 1.'); expect(text).not.toContain('The flame was dull.');
  } finally { await app.close(); await ollama.close(); }
});

test('other words: double-click or keyboard, and the rest of the part is written anew from the chosen one (ADR 143)', async () => {
  const ollama = await fakeOllama({ plan: () => plan, beat: () => ` as ice. ${'The lamp burned on over the water. '.repeat(120)}`.trimEnd(), next: [[' dull', 0.5], [' cold', 0.25], ['.', 0.1], [' low', 0.004]] });
  const novel = tempNovel(), staging = path.join(novel, '.margin', 'inkwright', 'staging');
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, '2026-12-24-abcd1234.json'), JSON.stringify({ version: 1, id: '2026-12-24-abcd1234', status: 'open', created: '2026-12-24T10:00:00Z', title: 'Lamp Room', model: 'nemo:12b', swaps: [], plan, note: '',
    scenes: [{ summary: 'Mara keeps the light.', mature: 'none', cast: ['Mara'], beats: [beat('s1b1', 'Mara lit the lamp.\n\nThe flame was dull. She waited.'), beat('s1b2', ' Then the bell rang.')] }] }));
  const { app, page } = await launch({ novel, width: 1600, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b', helperModel: '' } });
  try {
    await page.locator('.files .file', { hasText: 'Arrival' }).first().click();
    await page.getByRole('button', { name: 'Write next' }).click();
    await page.locator('[data-tour="local-draft"]').getByRole('button', { name: 'Review' }).click();
    const dlg = page.getByRole('dialog', { name: /Review draft Lamp Room/ }), one = dlg.locator('.draft-beat').first(), box = dlg.getByRole('group', { name: 'Other words' }), mark = one.locator('mark');
    await expect(one).toHaveClass(/here/);
    // a double click on "dull": where that word is on screen
    const at = await one.locator('.draft-text p').nth(1).evaluate(p => { const r = document.createRange(), i = p.textContent.indexOf('dull'); r.setStart(p.firstChild, i); r.setEnd(p.firstChild, i + 4); const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    await page.mouse.dblclick(at.x, at.y);
    await expect(mark).toHaveText('dull');
    await expect(box.getByRole('button', { name: /%/ })).toHaveText(['dull 50%', 'cold 25%', 'low <1%'], { timeout: 30000 });
    await expect(box.getByRole('button', { name: /^dull/ })).toBeDisabled();
    expect(ollama.calls.words[0].prompt).toMatch(/The flame was$/);
    expect(ollama.calls.generate).toHaveLength(0);
    await page.screenshot({ path: 'test-results/draft-words.png' });
    await page.keyboard.press('Escape'); await expect(box).toHaveCount(0); await expect(dlg).toBeVisible();
    // by keyboard: W, eight words on, Enter, and the second word
    await page.keyboard.press('w'); await expect(mark).toHaveText('Mara');
    for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowRight');
    await expect(mark).toHaveText('dull');
    await page.keyboard.press('Enter');
    await expect(box.getByRole('button', { name: /%/ })).toHaveCount(3, { timeout: 30000 });
    expect(ollama.calls.words, 'the same word is not asked for twice').toHaveLength(1);
    await page.keyboard.press('2');
    await expect(one).toContainText('2 of 2', { timeout: 30000 });
    await expect(one.locator('.draft-text')).toContainText('The flame was cold as ice.'); await expect(one.locator('.draft-text')).not.toContainText('She waited.');
    await expect(box).toHaveCount(0);
    expect(ollama.calls.generate[0].prompt).toMatch(/The flame was cold$/);
    await page.keyboard.press('ArrowLeft');                                     // the arrows switch versions again
    await expect(one.locator('.draft-text')).toContainText('The flame was dull. She waited.');
  } finally { await app.close(); await ollama.close(); }
});

test('a finished draft opens its review once: not again after another page, another panel, or when the draft is gone', async () => {
  const novel = tempNovel(), staging = path.join(novel, '.margin', 'inkwright', 'staging'), id = '2026-12-24-abcd1234';
  fs.mkdirSync(staging, { recursive: true });
  fs.writeFileSync(path.join(staging, `${id}.json`), JSON.stringify({ version: 1, id, status: 'open', created: '2026-12-24T10:00:00Z', title: 'Lamp Room', model: 'nemo:12b', swaps: [], plan, note: '',
    scenes: [{ summary: 'Mara keeps the light.', mature: 'none', cast: ['Mara'], beats: [beat('s1b1', 'Mara lit the lamp.')] }] }));
  const { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const finished = (/** @type {string} */ draft) => app.evaluate(async (_e, d) => { globalThis.inkwrightTest.jobs.start('draft', async job => { job.result = { draft: d }; }); }, draft);
  const nav = (/** @type {string} */ name) => page.locator('.nav').getByRole('button', { name, exact: true }).click(), dlg = page.getByRole('dialog', { name: /Review draft/ });
  const quiet = async () => { await expect(page.locator('[data-tour="local-draft"]')).toContainText('Lamp Room'); await page.waitForTimeout(400); await expect(dlg).toHaveCount(0); };
  try {
    await nav('Cast');
    await finished(id);                             // it ends while the author is elsewhere
    // the list of drafts takes a moment, and the author looks at another page in that moment
    await app.evaluate(({ ipcMain }) => {
      const all = /** @type {any} */ (ipcMain)._invokeHandlers, handler = all.get('call');
      all.set('call', async (/** @type {any[]} */ ...a) => { const r = await handler(...a); if (a.includes('draft.list')) await new Promise(ok => setTimeout(ok, 500)); return r; });
    });
    await nav('Write'); await nav('Cast');
    await page.waitForTimeout(800);
    await nav('Write');
    await expect(dlg).toBeVisible();                // the first visit shows it
    await dlg.getByTitle('Close (the draft stays open)').click();
    await page.locator('.side').getByRole('button', { name: 'Notes', exact: true }).click();
    await page.locator('.side').getByRole('button', { name: 'Write next', exact: true }).click();
    await quiet();
    await nav('Cast'); await nav('Write');
    await quiet();
    await finished('2026-12-24-00000000');          // thrown away meanwhile, or of another novel
    await quiet();
    await expect(page.locator('.toast.error')).toHaveCount(0);
    await finished(id);
    await expect(dlg).toBeVisible();                // a new job is news again
  } finally { await app.close(); }
});
