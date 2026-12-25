// Story outline (ADR 038, 046): its own view between Plan and Write, from big to small (the whole story, the arcs,
// the chapters), every part editable; with "Writers follow this outline" on, Write next takes chapter N from it.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { dragTo, launch, tempNovel } from './app.mjs';

test('the story outline: story, arcs and chapters shown and edited; the writers follow it once it is turned on', async () => {
  const dir = tempNovel();   // three chapters written, so the next one is chapter 4
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'setup.json'), JSON.stringify({ title: 'Harbour', done: true, values: {}, lists: {} }));
  fs.writeFileSync(path.join(dir, '.margin', 'roadmap.json'), JSON.stringify({ nodes: [], links: [], cards: [{ id: 'card-old', title: 'Old card', synopsis: 'x', order: 4 }] }));
  const chapters = [4, 5, 6].map(n => ({ number: n, title: `Tide ${n}`, summary: `What happens in ${n}.`, happens: [`Mara does ${n}`, `Teo hides ${n}`], purpose: `Why ${n}`, basedOn: 1 }));
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'outline.json'), JSON.stringify({ version: 2, follow: false, total: 6, story: { text: 'Mara keeps the light and hides a smuggler.', rev: 1 },
    arcs: [{ name: 'The Wreck', from: 1, to: 6, summary: 'Teo washes ashore and Mara hides him.', rev: 1, basedOn: 1 }], chapters, warnings: [] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const nav = page.locator('.nav');
    const labels = await nav.locator('button:not(.pin)').allTextContents();
    expect(labels.findIndex(t => /Story outline/.test(t))).toBe(labels.findIndex(t => /^\W*Plan$/.test(t.trim())) + 1);
    await nav.getByRole('button', { name: 'Story outline', exact: true }).click();
    const view = page.locator('.story-outline');
    await expect(view).toContainText('Mara keeps the light and hides a smuggler.');
    await expect(view.locator('.outline-arc')).toContainText('The Wreck · chapters 1–6');
    await expect(view.locator('.outline-list > li')).toHaveCount(3);
    await expect(view).toContainText('Mara does 5');

    // a longer book than the outline covers is pointed out, not cut
    await expect(view.locator('.warn', { hasText: 'The outline covers' })).toHaveCount(0);
    await view.getByLabel('Chapters in the whole book').fill('1500');
    await expect(view).toContainText('The outline covers chapters 1–6, but the book has 1,500. They were made for 6: work the whole story and the arcs out again, or Add an arc for chapters 7–1500.');
    await view.getByLabel('Chapters in the whole book').fill('6');
    // edit the arc: its chapters are marked as possibly out of date
    await view.getByRole('button', { name: 'Edit arc The Wreck' }).click();
    await view.getByLabel('What happens in the arc').fill('Teo washes ashore; Mara lies to the revenue men.');
    await view.getByRole('button', { name: 'Save' }).click();
    await expect(view.locator('.outline-list .tag.warn')).toHaveCount(3);
    // edit a chapter by hand: it is the author's now
    await view.getByRole('button', { name: 'Edit chapter 5' }).click();
    await view.getByLabel('Chapter title').fill('The Lie');
    await view.getByRole('button', { name: 'Save' }).click();
    await expect(view).toContainText('The Lie');
    await expect(view.locator('.outline-list .tag.warn')).toHaveCount(2);

    // turn it on: Write next takes chapter 4 from the outline
    await view.getByLabel('Writers follow this outline').check();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'inkwright', 'outline.json'), 'utf8')).follow).toBe(true);
    await nav.getByRole('button', { name: 'Write', exact: true }).click();
    await page.getByRole('button', { name: 'Write next' }).click();
    await expect(page.locator('.next-info')).toContainText('Story outline, chapter 4: Tide 4.');
    const map = JSON.parse(fs.readFileSync(path.join(dir, '.margin', 'roadmap.json'), 'utf8'));
    expect(map.cards.map(c => c.id)).toEqual(['card-old']);
  } finally { await app.close(); }
});

/** A fake Ollama whose /api/chat answers the outline chat: first a question, then a proposal for the arc. */
function fakeOllama(prompts, answers = [
    { reply: 'Should Teo betray her at the midpoint, or stay loyal?' },
    { reply: 'Here is the arc with the betrayal.', proposal: { arc: { name: 'The Wreck', from: 1, to: 6, summary: 'Teo sells Mara to the revenue men; she escapes.' } } },
]) {
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const b = body ? JSON.parse(body) : {};
      if (req.url === '/api/version') return res.end(JSON.stringify({ version: '0.9.9' }));
      if (req.url === '/api/tags') return res.end(JSON.stringify({ models: [{ name: 'fake:12b', size: 8e9, details: { family: 'llama', parameter_size: '12B', quantization_level: 'Q5_K_M', format: 'gguf' } }] }));
      if (req.url === '/api/ps') return res.end(JSON.stringify({ models: [] }));
      if (req.url === '/api/generate') return res.end(`${JSON.stringify({ response: '', done: true })}\n`);
      if (req.url === '/api/chat') {
        prompts.push(b.messages.at(-1).content);
        res.write(`${JSON.stringify({ message: { content: JSON.stringify(answers.shift() || { reply: 'ok' }) }, done: false })}\n`);
        return res.end(`${JSON.stringify({ message: { content: '' }, done: true })}\n`);
      }
      res.statusCode = 404; res.end('{}');
    });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ host: `http://127.0.0.1:${server.address().port}`, close: () => server.close() })));
}

test('talk the outline through: the author directs an arc in a chat with the local model and applies its proposal (ADR 054)', async () => {
  const dir = tempNovel();
  fs.mkdirSync(path.join(dir, '.margin', 'inkwright'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'setup.json'), JSON.stringify({ title: 'Harbour', done: true, values: {}, lists: {} }));
  fs.writeFileSync(path.join(dir, 'Story Bible.md'), '# Story Bible\n\nMara is 34. Teo has a scar on his left hand.\n');
  fs.writeFileSync(path.join(dir, '.margin', 'inkwright', 'outline.json'), JSON.stringify({ version: 2, follow: false, total: 6, story: { text: 'Mara keeps the light and hides a smuggler.', rev: 1 },
    arcs: [{ name: 'The Wreck', from: 1, to: 6, summary: 'Teo washes ashore and Mara hides him.', rev: 1, basedOn: 1 }],
    chapters: [4, 5, 6].map(n => ({ number: n, title: `Tide ${n}`, summary: `S${n}`, happens: ['x'], basedOn: 1 })), warnings: [] }));
  const prompts = [];
  const o = await fakeOllama(prompts);
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, settings: { ollamaHost: o.host, ollamaModel: 'fake:12b' } });
  try {
    await page.locator('.nav').getByRole('button', { name: 'Story outline', exact: true }).click();
    const view = page.locator('.story-outline');
    await view.getByLabel('Who works out the outline').selectOption('fake:12b');
    await view.getByRole('button', { name: 'Talk through the arc “The Wreck”' }).click();
    const chat = page.getByRole('dialog', { name: 'Talk through: the arc “The Wreck”' });
    await chat.getByLabel('Your message').fill('This arc is too slow. More betrayal.');
    await chat.getByLabel('Your message').press('Enter');
    await expect(chat).toContainText('Should Teo betray her at the midpoint', { timeout: 20000 });
    expect(prompts[0]).toContain('Teo has a scar on his left hand');
    await chat.getByLabel('Your message').fill('Betrayal, at the midpoint.');
    await chat.getByRole('button', { name: 'Send' }).click();
    await expect(chat).toContainText('Teo sells Mara to the revenue men', { timeout: 20000 });
    expect(prompts[1]).toMatch(/Author: This arc is too slow/);
    await expect(view.locator('.outline-arc')).toContainText('Teo washes ashore and Mara hides him.');
    await chat.getByRole('button', { name: 'Apply this change' }).click();
    await expect(view.locator('.outline-arc')).toContainText('Teo sells Mara to the revenue men; she escapes.');
    await expect(view.locator('.outline-list .tag.warn')).toHaveCount(3);
    await expect(chat.locator('.tag', { hasText: 'applied' })).toBeVisible();
    // closed and opened again, the conversation is still there
    await chat.getByRole('button', { name: 'Close the conversation' }).click();
    await view.getByRole('button', { name: 'Talk through the arc “The Wreck”' }).click();
    await expect(page.getByRole('dialog')).toContainText('Betrayal, at the midpoint.');
  } finally { await app.close(); o.close(); }
});

test('scenes: worked out by the local model, changed by hand, shown next to the editor, and the next chapter follows them (ADR 121)', async () => {
  const dir = tempNovel(), prompts = [], file = path.join(dir, '.margin', 'inkwright', 'outline.json');
  const scene = (title, pov = 'Mara') => ({ title, summary: `${title} happens.`, pov, place: 'Lamp room, night', cast: ['Mara', 'Teo'], goal: 'the truth', conflict: 'he lies', turn: 'she knows', steps: ['She asks.', 'He lies.'] });
  const server = await fakeOllama(prompts, [{ scenes: [scene('The question'), scene('The lie')] }]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(path.join(dir, '.margin', 'setup.json'), JSON.stringify({ title: 'Harbour', done: true, values: {}, lists: {} }));
  fs.writeFileSync(file, JSON.stringify({ version: 2, follow: false, total: 5, story: null, arcs: [], chapters: [4, 5].map(n => ({ number: n, title: `Tide ${n}`, summary: `Sum ${n}.`, happens: [`Mara does ${n}`] })) }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950, settings: { backend: 'ollama', ollamaHost: server.host, ollamaModel: 'fake:12b' } });
  try {
    const nav = page.locator('.nav'), view = page.locator('.story-outline'), kept = () => JSON.parse(fs.readFileSync(file, 'utf8')).chapters[0].scenes;
    await nav.getByRole('button', { name: 'Story outline', exact: true }).click();
    await view.getByLabel('Chapters', { exact: true }).fill('1');
    await view.getByRole('button', { name: 'Work out the scenes of the next 1 chapter', exact: true }).click();
    const four = view.locator('[data-chapter="4"]');
    await expect(four.locator('summary')).toHaveText('Scenes (2)', { timeout: 15000 });
    expect(prompts.at(-1)).toContain('Must happen: Mara does 4');
    await four.locator('summary').click();
    // what the AI did is one step, and a removed scene comes back (ADR 151)
    const undo = page.locator('.toast', { has: page.locator('button.act') });
    await expect(undo).toContainText('The AI worked on the outline.');
    await four.getByRole('button', { name: 'Remove scene 1' }).click();
    await expect(undo).toContainText('Removed the scene “The question”.');
    await undo.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => kept().map(s => s.title)).toEqual(['The question', 'The lie']);
    await view.locator('h1').click();
    await page.keyboard.press('Control+z');
    await expect.poll(() => kept()?.length || 0).toBe(0);
    await page.keyboard.press('Control+y');
    await expect.poll(() => kept()?.length).toBe(2);
    await four.getByRole('button', { name: 'Move scene 2 up' }).click();
    await expect.poll(() => kept().map(s => s.title)).toEqual(['The lie', 'The question']);
    await four.getByRole('button', { name: 'Edit scene 1' }).click();
    await four.getByLabel('Turn').fill('she hides it');
    await four.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => kept()[0].turn).toBe('she hides it');
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'scenes-outline.png') });

    await nav.getByRole('button', { name: 'Write', exact: true }).click();
    const tabs = page.locator('.side .tabs').first();
    expect((await tabs.getByRole('button').allTextContents()).slice(0, 3)).toEqual(['Write next', 'Scenes', 'Style']);
    await expect(page.locator('.next-info')).toContainText('Story outline, chapter 4: Tide 4.');   // followed although the outline is off
    await tabs.getByRole('button', { name: 'Scenes' }).click();
    const panel = page.locator('.scenes-panel');
    await expect(panel).toContainText('Chapter 3: not in the outline');   // the open chapter has no plan
    await panel.getByLabel('Chapter of the outline').selectOption('4');
    await expect(panel).toContainText('Mara does 4');
    await panel.getByLabel('Scene 1 is written').check();
    await expect.poll(() => kept()[0].done).toBe(true);
    if (process.env.SHOT_DIR) await page.screenshot({ path: path.join(process.env.SHOT_DIR, 'scenes-tab.png') });
    await panel.getByRole('button', { name: 'Chapter after' }).click();
    await expect(panel).toContainText('No scenes yet.');
    await panel.getByRole('button', { name: 'Write the scenes yourself' }).click();
    await panel.getByLabel('Scene title').fill('Low water');
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(panel).toContainText('1. Low water');
  } finally { await app.close(); server.close(); }
});

test('a scene goes to another chapter: dragged by its dots, or picked under the pencil, and Undo brings it back', async () => {
  const dir = tempNovel(), file = path.join(dir, '.margin', 'inkwright', 'outline.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 2, follow: false, total: 5, story: null, arcs: [], chapters: [{ number: 4, title: 'Tide', scenes: [{ title: 'The question' }, { title: 'The lie' }] }, { number: 5, title: 'Ebb' }] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const kept = () => JSON.parse(fs.readFileSync(file, 'utf8')).chapters.map(c => (c.scenes || []).map(s => s.title));
    await page.locator('.nav').getByRole('button', { name: 'Story outline', exact: true }).click();
    const four = page.locator('[data-chapter="4"]'), five = page.locator('[data-chapter="5"]');
    await four.locator('summary').click();
    await dragTo(page, four.locator('.scene-grip').first(), five.locator('b').first());
    await expect.poll(kept).toEqual([['The lie'], ['The question']]);
    await expect(five).not.toHaveClass(/takes/);
    const undo = page.locator('.toast', { has: page.locator('button.act') });
    await expect(undo).toContainText('Moved a scene from chapter 4 to chapter 5.');
    await undo.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(kept).toEqual([['The question', 'The lie'], []]);
    await four.getByRole('button', { name: 'Edit scene 2' }).click();
    await four.getByLabel('Scene title').fill('The big lie');
    await four.getByLabel('In chapter').selectOption('5');
    await four.getByRole('button', { name: 'Save' }).click();
    await expect.poll(kept).toEqual([['The question'], ['The big lie']]);
    await expect(four.getByLabel('Scene title')).toHaveCount(0);
  } finally { await app.close(); }
});

test('an open form follows its scene or arc when the list changes under it, and never saves over another', async () => {
  const dir = tempNovel(), file = path.join(dir, '.margin', 'inkwright', 'outline.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const arc = (name, from, to) => ({ name, from, to, summary: `About ${name}.`, rev: 1, basedOn: 1 });
  fs.writeFileSync(file, JSON.stringify({ version: 2, follow: false, total: 9, story: { text: 'The whole story.', rev: 1 }, arcs: [arc('One', 1, 3), arc('Two', 4, 6), arc('Three', 7, 9)], chapters: [{ number: 4, title: 'Tide', scenes: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] }] }));
  const { app, page } = await launch({ novel: dir, width: 1500, height: 950 });
  try {
    const kept = () => JSON.parse(fs.readFileSync(file, 'utf8')), scenes = () => kept().chapters[0].scenes.map(s => s.title), arcs = () => kept().arcs.map(a => a.name);
    await page.locator('.nav').getByRole('button', { name: 'Story outline', exact: true }).click();
    const four = page.locator('[data-chapter="4"]');
    await four.locator('summary').click();
    await four.getByRole('button', { name: 'Edit scene 2' }).click();
    await four.getByLabel('Scene title').fill('B again');
    await four.getByRole('button', { name: 'Remove scene 1' }).click();
    await expect.poll(scenes).toEqual(['B', 'C']);
    await expect(four.getByLabel('Scene title')).toHaveValue('B again');
    await four.getByRole('button', { name: 'Save' }).click();
    await expect.poll(scenes).toEqual(['B again', 'C']);
    await page.getByRole('button', { name: 'Remove arc One' }).click();
    await expect.poll(arcs).toEqual(['Two', 'Three']);
    await page.getByRole('button', { name: 'Edit arc Two' }).click();
    const form = page.locator('.outline-arc').filter({ has: page.getByRole('button', { name: 'Save' }) });
    await form.getByRole('textbox').first().fill('Two again');
    await page.locator('.toast button.act').last().click();
    await expect.poll(arcs).toEqual(['One', 'Two', 'Three']);
    await form.getByRole('button', { name: 'Save' }).click();
    await expect.poll(arcs).toEqual(['One', 'Two again', 'Three']);
  } finally { await app.close(); }
});
