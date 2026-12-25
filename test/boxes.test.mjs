// A system window is no prose, however its frame is drawn: the checks count and correct only the story around it.
import { test, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const lint = require('../electron/core/lint.cjs'), style = require('../electron/core/style.cjs'), voice = require('../electron/core/voice.cjs'), revision = require('../electron/core/revision.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const story = ['Mara closed the door and waited for the tide.', 'Teo said nothing at all.'];
const text = 'the the very very LEVEL gained really really';   // no banned word: those are looked for in windows too
/** @type {Record<string, string>} */
const FRAMES = {
  thin: `┌─────┐\n│ ${text} │\n├─────┤\n│ ${text} │\n└─────┘`, double: `╔═════╗\n║ ${text} ║\n╠═════╣\n║ ${text} ║\n╚═════╝`,
  heavy: `┏━━━━━┓\n┃ ${text} ┃\n┣━━━━━┫\n┃ ${text} ┃\n┗━━━━━┛`, round: `╭─────╮\n│ ${text} │\n╰─────╯`, 'a stat block': `\`\`\`stat-status\n[${text}]\nHP: 12\n\`\`\``,
};
const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-boxes-')));
for (const [name, box] of Object.entries(FRAMES)) test(`${name}: the same findings and numbers as without it`, () => {
  const plain = story.join('\n\n'), boxed = `${story[0]}\n\n${box}\n\n${story[1]}`;
  expect(lint.check(boxed, 20).map((/** @type {any} */ i) => i.rule)).toEqual(lint.check(plain, 20).map((/** @type {any} */ i) => i.rule));
  expect(style.run(novel, boxed).map((/** @type {any} */ f) => f.excerpt)).toEqual(style.run(novel, plain).map((/** @type {any} */ f) => f.excerpt));
  expect(style.stats(boxed)).toEqual(style.stats(plain));
  expect(voice.features(boxed)).toEqual(voice.features(plain));
  expect(revision.paragraphs(boxed).map((/** @type {any} */ p) => p.text)).toEqual(story);
});
test('three windows are too many, whatever their frames', () => {
  const three = [FRAMES.thin, FRAMES.double, FRAMES.heavy].join('\n\nMara read it.\n\n');
  expect(lint.check(three, 20).some((/** @type {any} */ i) => i.rule === 'too many System windows')).toBe(true);
});
