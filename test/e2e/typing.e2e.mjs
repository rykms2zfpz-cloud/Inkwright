// The editor hands the chapter over every 0.3 s, not at every key (ADR 175). Whatever the author does inside that time, no word is lost.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fakeJob, launch, tempNovel } from './app.mjs';

const file = (dir, name) => fs.readFileSync(path.join(dir, 'Chapters', name), 'utf8');
const row = (page, name) => page.locator('.files .file', { hasText: name }).first();
async function atEnd(page, name) {
  await row(page, name).click();
  await expect(page.locator('.prose h1')).toHaveText(name);
  await page.locator('.prose').focus();
  await page.keyboard.press('Control+End');
}

test('words typed just before another chapter, view or page is opened are kept, each in its own chapter', async () => {
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await atEnd(page, 'Arrival');
    await page.keyboard.insertText(' First words.');
    await row(page, 'The Ledger').click();
    await expect(page.locator('.prose h1')).toHaveText('The Ledger');
    await expect.poll(() => file(novel, '01 Arrival.md')).toContain('First words.');

    await atEnd(page, 'The Ledger');
    await page.keyboard.insertText(' Second words.');
    await page.locator('.seg').getByRole('button', { name: 'Markdown' }).click();
    await expect(page.locator('.md-area')).toHaveValue(/Second words\./);
    await page.locator('.seg').getByRole('button', { name: 'Write', exact: true }).click();
    await expect(page.locator('.prose')).toContainText('Second words.');

    await atEnd(page, 'Low Tide');
    await page.keyboard.insertText(' Third words.');
    await page.locator('.nav').getByRole('button', { name: 'Style & voice', exact: true }).click();
    await expect.poll(() => file(novel, '03 Low Tide.md')).toContain('Third words.');

    expect(file(novel, '02 The Ledger.md')).toContain('Second words.');
    for (const [name, own] of [['01 Arrival.md', 'First'], ['02 The Ledger.md', 'Second'], ['03 Low Tide.md', 'Third']]) expect(file(novel, name).match(/(First|Second|Third) words\./g)).toEqual([`${own} words.`]);
  } finally { await app.close(); }
});

// A page takes a moment to load, longer while a save waits for the disk (ADR 176). Words typed in that moment stay in their page.
for (const [name, to, next] of [['the open chapter is clicked again', 'Arrival', ''], ['another chapter is loading', 'Low Tide', ' New page.']]) {
  test(`words typed while ${name} are kept`, async () => {
    const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
    try {
      await atEnd(page, 'Arrival');
      await app.evaluate(() => { const t = /** @type {any} */ (globalThis).inkwrightTest, load = t.api['novel.load']; t.loads = 0; t.api['novel.load'] = async rel => { const was = load(rel); t.loads++; await new Promise(r => { setTimeout(r, 500); }); return was; }; });
      await row(page, to).click();
      await expect.poll(() => app.evaluate(() => /** @type {any} */ (globalThis).inkwrightTest.loads)).toBe(1);
      await page.locator('.prose').focus(); await page.keyboard.press('Control+End');
      await page.keyboard.insertText(' Typed meanwhile.');
      if (next) {   // and at once on, in the new page
        await expect(page.locator('.prose h1')).toHaveText(to);
        await page.locator('.prose').focus(); await page.keyboard.press('Control+End');
        await page.keyboard.insertText(next);
        await expect.poll(() => file(novel, '03 Low Tide.md')).toContain(next.trim());
      } else {
        await page.waitForTimeout(1200);
        await expect(page.locator('.prose')).toContainText('Typed meanwhile.');
        await page.keyboard.insertText(' And on.');   // without a click: the cursor is still there
        await expect.poll(() => file(novel, '01 Arrival.md')).toContain('Typed meanwhile. And on.');
      }
      expect(file(novel, '01 Arrival.md').match(/Typed meanwhile\./g)).toHaveLength(1);
      expect(file(novel, '03 Low Tide.md')).not.toContain('Typed meanwhile.');
    } finally { await app.close(); }
  });
}

// The words are saved meanwhile by something else (here the Markdown button), so nothing is waiting any more when the older text arrives.
for (const how of ['the open chapter is clicked again', 'the AI finishes a job']) {
  test(`words typed and saved while a page is read again stay on the screen: ${how}`, async () => {
    const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
    try {
      await atEnd(page, 'Arrival');
      const job = how.includes('job') ? await fakeJob(app) : null;
      if (job) await expect(page.getByText('Writing scene 1').first()).toBeVisible();
      await app.evaluate(() => { const t = /** @type {any} */ (globalThis).inkwrightTest, load = t.api['novel.load']; t.loads = 0; t.api['novel.load'] = async rel => { const was = await load(rel); t.loads++; await new Promise(r => { setTimeout(r, 900); }); return was; }; });
      if (job) await job.finish(); else await row(page, 'Arrival').click();
      await expect.poll(() => app.evaluate(() => /** @type {any} */ (globalThis).inkwrightTest.loads)).toBeGreaterThan(0);
      await page.locator('.prose').focus(); await page.keyboard.press('Control+End');
      await page.keyboard.insertText(' Typed meanwhile.');
      await page.locator('.seg').getByRole('button', { name: 'Markdown' }).click();
      await expect(page.locator('.md-area')).toHaveValue(/Typed meanwhile\./);
      await page.waitForTimeout(2500);                                       // the older text has arrived by now
      await expect(page.locator('.md-area')).toHaveValue(/Typed meanwhile\./);
      await page.locator('.md-area').focus(); await page.keyboard.press('Control+End');
      await page.keyboard.insertText('And on.');
      await expect.poll(() => file(novel, '01 Arrival.md')).toContain('And on.');
      expect(file(novel, '01 Arrival.md').match(/Typed meanwhile\./g)).toHaveLength(1);
    } finally { await app.close(); }
  });
}

test('a click on the chapter that is open already leaves the editor and its cursor alone', async () => {
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await atEnd(page, 'Arrival');
    await app.evaluate(() => { const t = /** @type {any} */ (globalThis).inkwrightTest, load = t.api['novel.load']; t.loads = 0; t.api['novel.load'] = async rel => { const was = await load(rel); await new Promise(r => { setTimeout(r, 400); }); t.loads++; return was; }; });
    await row(page, 'Arrival').click();
    await page.locator('.prose').focus(); await page.keyboard.press('Control+End');
    await expect.poll(() => app.evaluate(() => /** @type {any} */ (globalThis).inkwrightTest.loads)).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    await page.keyboard.insertText(' Still here.');   // without a click: a new editor would have no cursor, and the words would go nowhere
    await expect.poll(() => file(novel, '01 Arrival.md')).toContain('Still here.');
  } finally { await app.close(); }
});

test('keys pressed at every moment of a chapter change stay in their own chapter, and none is lost (ADR 179)', async () => {
  const files = { Arrival: '01 Arrival.md', 'The Ledger': '02 The Ledger.md', 'Low Tide': '03 Low Tide.md' };
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
  try {
    await expect(page.locator('.prose h1')).toBeVisible();
    await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 3 });   // a slow PC: the changes take longer
    await app.evaluate(() => { const t = /** @type {any} */ (globalThis).inkwrightTest, load = t.api['novel.load']; t.api['novel.load'] = async rel => { const was = await load(rel); await new Promise(r => { setTimeout(r, Math.random() * 30); }); return was; }; });
    const typed = await page.evaluate(async names => {
      const out = /** @type {[string, string][]} */ ([]), wait = (/** @type {number} */ ms) => new Promise(r => { setTimeout(r, ms); }), end = performance.now() + 10000;
      for (let k = 0; performance.now() < end; k++) {
        /** @type {HTMLElement | undefined} */ ([...document.querySelectorAll('.files .file')].find(e => e.textContent?.includes(names[k % 3] || '')))?.click();
        for (let i = 0; i < 12; i++) {
          await wait(Math.random() * 30);
          const p = /** @type {HTMLElement | null} */ (document.querySelector('.prose'));
          if (!p) continue;
          if (document.activeElement !== p) { p.focus(); getSelection()?.selectAllChildren(p.lastElementChild || p); getSelection()?.collapseToEnd(); await wait(0); }
          const word = `q${k}x${i}z`, chapter = p.querySelector('h1')?.textContent || '';
          if (document.querySelector('.prose') === p && document.execCommand('insertText', false, ` ${word}`) && p.textContent?.includes(word)) out.push([word, chapter]);
        }
      }
      return out;
    }, Object.keys(files));
    expect(typed.length).toBeGreaterThan(50);
    await expect(page.locator('.save')).toHaveText('Saved', { timeout: 10000 });
    await page.waitForTimeout(1500);
    const text = Object.fromEntries(Object.entries(files).map(([name, f]) => [name, file(novel, f)]));
    for (const name of Object.keys(files)) expect(text[name].startsWith(`# ${name}\n`)).toBe(true);
    expect(typed.filter(([word, chapter]) => Object.keys(files).some(name => text[name].includes(word) !== (name === chapter)))).toEqual([]);
  } finally { await app.close(); }
});

test('a heading and a list item that end with bold words keep their first letters (ADR 178)', async () => {
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const bold = async (/** @type {string} */ word) => { await page.keyboard.press('Control+b'); await page.keyboard.type(word); await page.keyboard.press('Control+b'); };
  try {
    await atEnd(page, 'Arrival');
    await page.keyboard.press('Enter'); await page.keyboard.type('## The '); await bold('lantern');
    await page.keyboard.press('Enter'); await page.keyboard.type('- Salt from the '); await bold('sea');
    await expect.poll(() => file(novel, '01 Arrival.md')).toContain('**sea**');
    expect(file(novel, '01 Arrival.md').trimEnd().split('\n').filter(Boolean).slice(-2)).toEqual(['## The **lantern**', '- Salt from the **sea**']);
  } finally { await app.close(); }
});

test('typing on without a pause keeps every letter, the cursor and a copy for a crash', async () => {
  const novel = tempNovel(), { app, page } = await launch({ novel, width: 1600, height: 1000 });
  const line = ' ' + Array.from({ length: 60 }, (_, i) => `w${i}`).join(' ') + ' end.';
  try {
    await atEnd(page, 'Arrival');
    await app.evaluate(() => { const t = /** @type {any} */ (globalThis).inkwrightTest; t.kept = 0; const keep = t.api['recovery.keep']; t.api['recovery.keep'] = (...a) => { t.kept++; return keep(...a); }; });
    await page.keyboard.type(line, { delay: 12 });
    expect(await app.evaluate(() => /** @type {any} */ (globalThis).inkwrightTest.kept)).toBeGreaterThan(3);   // during the typing, not after it
    await expect(page.locator('.save')).toHaveText('Saved', { timeout: 10000 });
    expect(file(novel, '01 Arrival.md').trimEnd().endsWith(line)).toBe(true);
    await page.keyboard.type(' More.');
    await expect.poll(() => file(novel, '01 Arrival.md').trimEnd().endsWith(`${line} More.`)).toBe(true);
  } finally { await app.close(); }
});
