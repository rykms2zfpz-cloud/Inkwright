// Ideas one by one (ADR 177): what the model has finished is on the page while it still writes the rest.
import { test, expect } from '@playwright/test';
import { emptyNovel, launch } from './app.mjs';
import { fakeOllama } from '../fakes/ollama.mjs';

const TITLES = ['Salt in the walls', 'The borrowed name', 'A bell nobody rings'];

/** A model that writes the next card only when it is told to. */
function slowModel() {
  /** @type {(() => void)[]} */
  const waiting = [];
  const go = async () => { await expect.poll(() => waiting.length).toBeGreaterThan(0); waiting.shift()?.(); };
  const say = async function* () {
    yield '{"cards":[';
    for (const [i, title] of TITLES.entries()) {
      await new Promise(r => { waiting.push(() => r(undefined)); });
      yield `${i ? ',' : ''}{"title":"${title}",`;
      yield '"text":"It costs her something."}';
    }
    await new Promise(r => { waiting.push(() => r(undefined)); });
    yield ']}';
  };
  return { say, go };
}

async function openCards(page) {
  await page.locator('.nav').getByRole('button', { name: 'Plan', exact: true }).click();
  await page.getByRole('button', { name: 'Set up my story (recommended)' }).click();
  const sheet = page.getByRole('dialog', { name: 'Story setup' });
  await sheet.getByRole('button', { name: 'Genre and story cards' }).click();
  await sheet.getByRole('group', { name: /^Genres/ }).getByRole('checkbox', { name: /Epic fantasy/ }).click();
  await sheet.getByRole('button', { name: 'Continue to Story cards' }).click();
  await expect(sheet.locator('.story-card')).toHaveCount(6);
  return sheet;
}
const start = async () => {
  const model = slowModel(), ollama = await fakeOllama({ say: model.say });
  const { app, page } = await launch({ novel: emptyNovel(), width: 1600, height: 1000, settings: { backend: 'ollama', ollamaHost: ollama.host, ollamaModel: 'fake-writer:12b' } });
  return { model, ollama, app, page };
};

test('story cards: each new card can be read and kept while the others are still being written', async () => {
  const { model, ollama, app, page } = await start();
  try {
    const sheet = await openCards(page), coming = sheet.locator('.deck-hand.coming .story-card');
    await sheet.getByRole('button', { name: 'New ideas from the AI' }).click();
    await model.go();
    await expect(coming).toHaveCount(1);
    await expect(coming.first()).toContainText(TITLES[0]);
    await expect(sheet.getByText('(1 so far)')).toBeVisible();
    await coming.first().click();
    await expect(coming.first()).toHaveAttribute('aria-checked', 'true');
    await expect(sheet.getByRole('list', { name: 'Kept cards' })).toHaveCount(0);       // it shows itself: nothing above it moves
    await expect(sheet.locator('.story-card')).toHaveCount(7);
    await page.screenshot({ path: 'test-results/ideas-early.png' });
    await model.go(); await expect(coming).toHaveCount(2);
    await model.go(); await expect(coming).toHaveCount(3);
    await model.go();
    await expect(coming).toHaveCount(0);                                                // now they lie in the hand, in the same order
    await expect(sheet.locator('.story-card b')).toHaveCount(6);
    expect((await sheet.locator('.story-card b').allTextContents()).slice(0, 3)).toEqual(TITLES);
    await expect(sheet.locator('.story-card').first()).toHaveAttribute('aria-checked', 'true');
  } finally { await app.close(); await ollama.close(); }
});

test('story cards: Stop keeps the cards that are there already', async () => {
  const { model, ollama, app, page } = await start();
  try {
    const sheet = await openCards(page), coming = sheet.locator('.deck-hand.coming .story-card');
    await sheet.getByRole('button', { name: 'New ideas from the AI' }).click();
    await model.go(); await model.go();
    await expect(coming).toHaveCount(2);
    await sheet.getByRole('button', { name: 'Stop' }).click();
    await expect(coming).toHaveCount(0);
    expect((await sheet.locator('.story-card b').allTextContents()).slice(0, 2)).toEqual(TITLES.slice(0, 2));
    await expect(sheet.getByRole('button', { name: 'New ideas from the AI' })).toBeEnabled();
  } finally { await app.close(); await ollama.close(); }
});
