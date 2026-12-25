import { test, expect } from '@playwright/test';
import { launch, tempNovel } from './app.mjs';

/** Elements that look clickable (hand cursor) but can't be reached with Tab. */
const unreachable = () => {
  const focusable = (/** @type {Element} */ el) => el.matches('a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]');
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (getComputedStyle(el).cursor !== 'pointer' || !el.getClientRects().length) continue;
    let ok = false;
    for (let e = el; e && !ok; e = e.parentElement) ok = focusable(e) || (e.tagName === 'LABEL' && !!e.querySelector('input, select, textarea'));
    if (!ok && el.querySelector('button, input, select, a[href], summary')) ok = true;   // a wrapper around real controls
    if (!ok) out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${(el.textContent || '').trim().slice(0, 30)}"`);
  }
  return out;
};

test('the Library is usable with the keyboard alone: Tab to the novel, Enter opens it', async () => {
  const novel = tempNovel();
  const { app, page } = await launch({ settings: { recent: [novel] } });
  try {
    expect(await page.evaluate(unreachable)).toEqual([]);
    const tile = page.locator('.tile').first();
    for (let i = 0; i < 25 && !(await tile.evaluate(el => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await expect(tile).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.titlebar .tb-novel')).toBeVisible();
  } finally { await app.close(); }
});

test('every view: nothing clickable is out of reach of the Tab key', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1600, height: 1000 });
  try {
    for (const name of ['Plan', 'Cast', 'Write', 'Roadmap', 'Style & voice', 'Notes desk', 'Revise', 'Publish', 'Book', 'Settings']) {
      await page.locator('.nav').getByRole('button', { name, exact: true }).click();
      await page.waitForTimeout(300);
      expect({ view: name, bad: await page.evaluate(unreachable) }).toEqual({ view: name, bad: [] });
    }
  } finally { await app.close(); }
});

test('Write: chapters open with Enter; F6 jumps between areas; focus is always visible', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1600, height: 1000 });
  try {
    const regionOf = () => page.evaluate(() => document.activeElement?.closest('[data-region]')?.getAttribute('data-region') ?? null);
    await expect(page.locator('.files .file.on')).toBeVisible();   // the Write view loads on demand; wait until a chapter is open
    await page.keyboard.press('F6');
    expect(await regionOf()).toBe('nav');
    await page.keyboard.press('F6');
    expect(await regionOf()).toBe('binder');
    const ledger = page.locator('.files .file', { hasText: 'The Ledger' });
    // F6 lands on the open chapter (the last one); Shift+Tab walks back through the list, including each chapter's buttons.
    await expect(page.locator('.files .file.on')).toBeFocused();
    const seen = [];
    for (let i = 0; i < 12 && !(await ledger.evaluate(el => el === document.activeElement)); i++) {
      await page.keyboard.press('Shift+Tab');
      seen.push(await page.evaluate(() => document.activeElement.getAttribute('title') || ''));
    }
    await expect(ledger).toBeFocused();
    expect(seen).toContain('Rename');   // the chapter buttons are reachable, not hover-only
    const ring = await ledger.evaluate(el => getComputedStyle(el).outlineStyle);
    expect(ring).not.toBe('none');
    await page.keyboard.press('Enter');
    await expect(page.locator('.editor-content')).toContainText('The Ledger');
    await page.keyboard.press('F6');
    expect(await regionOf()).toBe('page');
    await page.keyboard.press('F6');
    expect(await regionOf()).toBe('inspector');
    await page.keyboard.press('Shift+F6');
    expect(await regionOf()).toBe('page');
  } finally { await app.close(); }
});

test('reduced motion: no transitions or animations when Windows says so', async () => {
  const { app, page } = await launch({ novel: tempNovel(), width: 1600, height: 1000 });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const d = await page.evaluate(() => {
      const b = document.querySelector('.nav button');
      return { t: getComputedStyle(b).transitionDuration, a: getComputedStyle(document.querySelector('.spinner') || b).animationDuration };
    });
    expect(parseFloat(d.t)).toBeLessThan(0.01);
    expect(parseFloat(d.a)).toBeLessThan(0.01);
  } finally { await app.close(); }
});

test('Settings: a checkbox and a field each show that they have the focus', async () => {
  const { app, page } = await launch({ width: 1500, height: 950 });
  try {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.locator('.main input[type="checkbox"]:visible').first()).toBeVisible();
    const look = (/** @type {string} */ kind) => page.evaluate(k => {
      const e = [...document.querySelectorAll('.main input')].find(x => k.split(',').includes(x.type) && x.checkVisibility()), s = getComputedStyle(e), of = () => `${s.outlineStyle} ${s.outlineWidth} ${e.type === 'checkbox' ? '' : s.borderColor}`, was = of();
      e.focus({ focusVisible: true }); const now = of(); e.blur(); return { was, now };
    }, kind);
    await page.keyboard.press('Tab');
    for (const kind of ['checkbox', 'number,text,search']) { const { was, now } = await look(kind); expect(now, kind).not.toBe(was); }
  } finally { await app.close(); }
});
