// ADR 089: the card about a name, typewriter scrolling and dimmed paragraphs.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { launch, tempNovel } from './app.mjs';
const AXE = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

test('a name shows its card by mouse and F2; typewriter keeps the line in the middle after typing, not after a click', async () => {
  const novel = tempNovel(), dir = path.join(novel, 'Chapters'), file = path.join(dir, fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort()[0]);
  const body = '# One\n\nZorvane opened the door.\n\n' + Array.from({ length: 60 }, (_, i) => `Paragraph ${i + 1} is only here to fill the page with some text.`).join('\n\n') + '\n';
  fs.writeFileSync(file, body);
  fs.mkdirSync(path.join(novel, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(novel, '.margin', 'inkwright', 'codex.json'), JSON.stringify([{ id: 'z', name: 'Zorvane', kind: 'character', aliases: [], activation: 'mention', priority: 5, tokenBudget: 300, text: 'Smells of rain.', progressions: [{ fromChapter: 2, text: 'Is dead.' }] }]));
  const { app, page } = await launch({ novel, width: 1400, height: 900 });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Write', exact: true }).click();
    await page.locator('.file-list .file').first().click();
    const prose = page.locator('.prose'), card = page.locator('.name-card'), first = prose.locator('p', { hasText: 'Zorvane opened' });
    await expect(first).toBeVisible();
    const box = await first.boundingBox();
    await page.mouse.move(box.x + 300, box.y + 10); await page.mouse.move(box.x + 30, box.y + 12, { steps: 3 });
    await expect(card).toContainText('Smells of rain.');
    await expect(card).not.toContainText('dead');
    await page.evaluate(AXE);
    expect(await page.evaluate(() => /** @type {any} */ (window).axe.run('.name-card', { runOnly: ['wcag2a', 'wcag2aa'] }).then((/** @type {any} */ r) => r.violations.map((/** @type {any} */ v) => v.id)))).toEqual([]);
    await page.screenshot({ path: 'test-results/name-card.png' });
    await page.mouse.move(box.x + 60, box.y + 60); await page.waitForTimeout(500);
    await expect(card, 'the mouse may go onto the card').toBeVisible();
    await page.mouse.move(box.x + 500, box.y + 12);
    await expect(card).toHaveCount(0);
    await first.click({ position: { x: 20, y: 10 } });
    await page.keyboard.press('F2');
    await expect(card).toContainText('Zorvane');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);

    // a long chapter: only the text scrolls, the toolbar and the side panel stay
    await prose.locator('p').last().scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => /** @type {any} */ (document.querySelector('.editor-scroll')).scrollTop)).toBeGreaterThan(500);
    await expect(page.getByTitle('Bold (Ctrl+B)')).toBeInViewport();
    await expect(page.locator('.side .tabs')).toBeInViewport();

    // typewriter
    await page.keyboard.press('Control+K'); await page.keyboard.type('Typewriter'); await page.keyboard.press('Enter');
    await expect(page.locator('.editor-scroll.typewriter')).toBeVisible();
    const off = () => page.evaluate(() => { const b = /** @type {any} */ (document.querySelector('.editor-scroll')).getBoundingClientRect(), r = /** @type {any} */ (document.querySelector('.prose .here')).getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - (b.top + b.height / 2)); });
    const later = prose.locator('p', { hasText: 'Paragraph 20 ' });
    await later.scrollIntoViewIfNeeded(); await prose.locator('p', { hasText: 'Paragraph 23 ' }).click({ position: { x: 60, y: 10 } });
    await page.waitForTimeout(300);
    const top = await page.evaluate(() => document.querySelector('.editor-scroll')?.scrollTop);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => document.querySelector('.editor-scroll')?.scrollTop)).toBe(top);
    expect(await off(), 'a click leaves the page where it is').toBeGreaterThan(100);
    await page.keyboard.type('x');
    await expect.poll(off).toBeLessThan(20);
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
    await expect.poll(off).toBeLessThan(20);

    // dimmed paragraphs, only in focus mode
    await page.evaluate(() => /** @type {any} */ (window).inkwright.invoke('settings.get', []));
    await page.keyboard.press('Control+K'); await page.keyboard.type('Focus mode: dim'); await page.keyboard.press('Enter');
    await prose.locator('p', { hasText: 'Paragraph 25 ' }).click();
    const light = (/** @type {string} */ t) => prose.locator('p', { hasText: t }).evaluate(e => Number(getComputedStyle(e).opacity));
    expect(await light('Paragraph 24 ')).toBe(1);
    await page.keyboard.press('Control+.');
    await prose.locator('p', { hasText: 'Paragraph 25 ' }).click();
    await expect.poll(() => light('Paragraph 24 ')).toBeCloseTo(0.4);
    expect(await light('Paragraph 25 ')).toBe(1);
    await page.screenshot({ path: 'test-results/dimmed.png' });
    await expect.poll(() => fs.readFileSync(file, 'utf8').length, { timeout: 8000 }).toBe(body.length + 1);   // one x, nothing else
  } finally { await app.close(); }
});
