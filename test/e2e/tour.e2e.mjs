import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { launch } from './app.mjs';

/** The step's place is lit up, and it is in the window: the tour scrolls to it. @param {import('@playwright/test').Page} page @param {number} i */
async function onScreen(page, i) {
  await expect(page.locator(`.tour-hole[data-step="${i}"]`)).toBeVisible();
  await page.waitForTimeout(250);   // the light glides to its place, and a page may still load above it
  await expect.poll(() => page.evaluate(() => {
    const hole = /** @type {HTMLElement} */ (document.querySelector('.tour-hole')), at = hole?.getBoundingClientRect(), r = document.querySelector(`[data-tour="${hole?.dataset.target}"]`)?.getBoundingClientRect();
    if (!at || !r) return 'gone';
    if (Math.abs(at.top + 4 - r.top) > 3 || Math.abs(at.left + 4 - r.left) > 3) return 'beside its target';
    return r.top < innerHeight - 20 && r.bottom > 20 ? 'seen' : 'outside the window';
  }), { message: `step ${i}` }).toBe('seen');
}

// HANDOFF Part 16.5: start tour chapter 1 from the wizard and walk it end to end on the sample novel.
test('tour chapter 1 runs end to end on a fresh copy of the sample novel', async () => {
  const { app, page, userData } = await launch({ settings: { onboarded: false }, width: 1600, height: 960 });
  try {
    const wiz = page.getByRole('dialog', { name: 'Set up Inkwright' });
    for (let i = 0; i < 2; i++) await wiz.getByRole('button', { name: 'Skip this step' }).click();
    await wiz.getByRole('button', { name: 'Take the tour' }).click();

    // the sample copy lives in the app's data folder, never in the Novels folder
    await expect(page.locator('.titlebar .tb-novel')).toHaveText('The Keeper’s Light');
    expect(fs.existsSync(path.join(userData, 'sample-novel', 'The Keeper’s Light', 'Chapters'))).toBe(true);
    expect(fs.existsSync(path.join(userData, 'Novels'))).toBe(false);

    const card = page.getByRole('dialog', { name: /./ }).filter({ has: page.locator('#tour-title') });
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      // a missing target is an error, never a silent skip
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      if (await card.getByText('Try it, or').isVisible()) {
        await page.keyboard.press('Control+K');               // teaches by doing: open the palette
        await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
        await page.keyboard.press('Escape');
      } else {
        await card.getByRole('button', { name: i === total ? 'Finish' : 'Next' }).click();
      }
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.basics).toBe('done');
  } finally { await app.close(); }
});

test('in the tour, AI answers come from the recordings (no real AI call)', async () => {
  const { app, page } = await launch({ width: 1600, height: 960 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Find');
    await page.keyboard.press('Enter');
    await expect(page.locator('.titlebar .tb-novel')).toHaveText('The Keeper’s Light');
    await page.locator('.tour-card').press('Escape');          // leave the tour, stay in the sample
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Write');
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Muse', exact: true }).click();
    const box = page.getByPlaceholder(/Ask anything/);
    await box.fill('Where could the lamps lead?');
    await box.press('Enter');
    await expect(page.getByText('Three ideas for where the lamps could lead')).toBeVisible();
  } finally { await app.close(); }
});

test('in a narrow window the tour opens the hidden chapter list itself', async () => {
  const { app, page } = await launch({ width: 1080, height: 1000 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Find');
    await page.keyboard.press('Enter');
    await expect(page.locator('.tour-count')).toContainText('1 of');
    await page.locator('.tour-card').getByRole('button', { name: 'Next' }).click();   // Today
    await page.locator('.tour-card').getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('.tour-count')).toContainText('3 of');
    await expect(page.locator('.tour-card')).not.toContainText('not open right now');
    await expect(page.locator('[data-tour="binder"]')).toBeVisible();
    await page.locator('.tour-card').getByRole('button', { name: 'Next' }).click();
    await expect(page.locator('[data-tour="binder"]')).toBeHidden();   // the slide-out closes again afterwards
  } finally { await app.close(); }
});

// M4 step 6 (HANDOFF 16.4): the "Write with your local model" chapter runs end to end on the sample novel, including
// opening the sample draft's review by doing it.
test('tour chapter "Write with your local model" runs end to end, the review opens by doing it', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 960 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Write with');
    await page.keyboard.press('Enter');
    await expect(page.locator('.titlebar .tb-novel')).toHaveText('The Keeper’s Light');
    const card = page.locator('.tour-card');
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      if (await card.getByText('Try it, or').isVisible()) {
        await page.locator('[data-tour="local-draft"]').getByRole('button', { name: 'Review' }).click();   // the tour overlay lets clicks through
        await expect(page.getByRole('dialog', { name: /Review draft The Plate Under the Weed/ })).toBeVisible();
      } else {
        if (i === 4) { await page.waitForTimeout(250); await page.screenshot({ path: 'test-results/tour-draft-review.png' }); }
        await card.getByRole('button', { name: i === total ? 'Finish' : 'Next' }).click();
      }
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.['local-writer']).toBe('done');
  } finally { await app.close(); }
});

// M5 (HANDOFF 16.4): the brainstorm chapter, by doing: start the brainstorm, pick and merge with the keys.
test('tour chapter "Brainstorm with 8 cards" runs end to end by doing it', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 1000 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Brainstorm');
    await page.keyboard.press('Enter');
    await expect(page.locator('.titlebar .tb-novel')).toHaveText('The Keeper’s Light');
    const card = page.locator('.tour-card');
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      if (i === 1) await page.getByRole('button', { name: 'Brainstorm 8 ideas' }).click();
      else if (i === 2) { await expect(page.locator('.bs-card:not(.skeleton)')).toHaveCount(8); await page.keyboard.press('5'); await page.keyboard.press('6'); await page.keyboard.press('Enter'); }
      else await card.getByRole('button', { name: i === total ? 'Finish' : 'Next' }).click();
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.brainstorm).toBe('done');
  } finally { await app.close(); }
});

// M13, M14: the "Build your characters and their powers" chapter: every step finds its target on the sample novel.
test('tour chapter "Build your characters and their powers" runs end to end', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 960 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Build your characters');
    await page.keyboard.press('Enter');
    const card = page.locator('.tour-card');
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    expect(total).toBe(11);
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      await card.getByRole('button', { name: i === total ? 'Finish' : 'Next' }).click();
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.characters).toBe('done');
  } finally { await app.close(); }
});

// M6 (HANDOFF 16.4): the "Pick and compare models" chapter: every step finds its target on the sample novel.
test('tour chapter "Pick and compare models" runs end to end', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 960 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Pick and compare');
    await page.keyboard.press('Enter');
    const card = page.locator('.tour-card');
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    expect(total).toBe(7);
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      if (i === total) await page.screenshot({ path: 'test-results/tour-style-checks.png' });
      await expect(card).toBeFocused(); await page.keyboard.press('Enter');   // this chapter with the keyboard only
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.models).toBe('done');
  } finally { await app.close(); }
});

// M7 (HANDOFF 16.4): the "Keep the story straight" chapter: every step finds its target on the sample novel.
test('tour chapter "Keep the story straight" runs end to end', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 960 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Keep the story');
    await page.keyboard.press('Enter');
    const card = page.locator('.tour-card');
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    expect(total).toBe(15);   // + flashbacks and side stories (ADR 137), undo (ADR 151)
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      await card.getByRole('button', { name: i === total ? 'Finish' : 'Next' }).click();
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.continuity).toBe('done');
  } finally { await app.close(); }
});

// M8 (HANDOFF 16.4): the "Make pictures of your story" chapter: every step finds its target on the sample novel.
test('tour chapter "Make pictures of your story" runs end to end', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 960 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Make pictures');
    await page.keyboard.press('Enter');
    const card = page.locator('.tour-card');
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    expect(total).toBe(7);   // + 3D models (ADR 124)
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      await card.getByRole('button', { name: i === total ? 'Finish' : 'Next' }).click();
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.images).toBe('done');
  } finally { await app.close(); }
});

// M9 (HANDOFF 16.4): the "Make a cover" chapter: every step finds its target in the Book view of the sample novel.
test('tour chapter "Make a cover" runs end to end', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 960 });
  try {
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Make a cover');
    await page.keyboard.press('Enter');
    const card = page.locator('.tour-card');
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    expect(total).toBe(8);   // art, 3D title, series look, size, preview, export, pictures in the book, A+ content
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      await card.getByRole('button', { name: i === total ? 'Finish' : 'Next' }).click();
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.covers).toBe('done');
  } finally { await app.close(); }
});

// M10 (HANDOFF 16.4): the "Plan your releases" chapter opens the right Publish tab for every step. The CPU is slowed
// down 6×, like a busy CI machine: the tab loads its data after the tour starts looking for the target.
test('tour chapter "Plan your releases" runs end to end, also on a slow machine', async () => {
  const { app, page, userData } = await launch({ width: 1600, height: 960 });
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await page.keyboard.press('Control+K');
    await page.keyboard.type('Tour: Plan your releases');
    await page.keyboard.press('Enter');
    const card = page.locator('.tour-card');
    const total = Number((await page.locator('.tour-count').textContent()).match(/of (\d+)/)[1]);
    expect(total).toBe(4);
    for (let i = 1; i <= total; i++) {
      await expect(page.locator('.tour-count')).toContainText(`${i} of ${total}`);
      await expect(card).not.toContainText('not open right now');
      await onScreen(page, i);
      await card.getByRole('button', { name: i === total ? 'Finish' : 'Next' }).click();
    }
    await expect(page.getByTestId('tour')).toBeHidden();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')).tour?.releases).toBe('done');
  } finally { await app.close(); }
});
