// Part B, PR B5 (ADR 059): the profile reaches the writing. A portrayal card (≤ 250 tokens) for the scene prompt, a
// generated section in the codex entry, Story Bible seeding into empty fields only, and "Brainstorm this" questions.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const templates = require('../electron/builders/templates.cjs');
const psych = require('../electron/builders/psych.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const codex = require('../electron/core/codex.cjs');
const planner = require('../electron/core/planner.cjs');
const { estTokens } = require('../electron/ai/promptBuilder.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = templates.loadAll();

const KAEL = { schemaVersion: 1, id: 'kael', name: 'Kael', aliases: ['the regressor'], age: 19, sex: 'male', role: 'protagonist', ancestry: [{ race: 'human', share: 1 }],
  psych: { ids: ['tsundere', 'ptsd', 'fearful-avoidant', 'freeze', 'grit'], dims: { neuroticism: 80, 'trust-baseline': 15, openness: 50 },
    text: { core: 'Want: to undo the first life\nNeed: to trust someone again\nNever: abandons a child', speech: 'Short, clipped sentences; insults when moved.', arc: 'Learns to accept help, slowly; relapses under betrayal.' } } };

test('the portrayal card names the types, clear leanings, speech, never and change, and stays within 250 tokens', () => {
  const c = psych.card(KAEL, lib);
  for (const s of ['Tsundere', 'Post-traumatic stress disorder', 'high neuroticism', 'low trust baseline', 'Short, clipped sentences', 'Never: abandons a child', 'Change: Learns to accept help', 'fearful-avoidant']) assert.ok(c.toLowerCase().includes(s.toLowerCase()), s);
  assert.ok(!/openness/.test(c), 'a middle slider is not a leaning');
  assert.ok(estTokens(c) <= psych.CARD_TOKENS);
  const everything = { ...KAEL, psych: { ...KAEL.psych, ids: [...lib.psychology.values()].filter(p => p.kind !== 'dimension').map(p => p.id).slice(0, 40), text: { ...KAEL.psych.text, arc: 'x '.repeat(2000) } } };
  assert.ok(estTokens(psych.card(everything, lib)) <= psych.CARD_TOKENS, 'a huge profile is cut, never over budget');
  assert.equal(psych.card({ ...KAEL, psych: undefined }, lib), '', 'no psychology, no card');
});

test('the token estimate and cut are the prompt builder\'s own', () => {
  const pb = require('../electron/ai/promptBuilder.cjs');
  const text = 'word '.repeat(500);
  for (const n of [10, 120, 250, 2000]) assert.equal(psych.head(text, n), pb.head(text, n));
  assert.equal(psych.estTokens(text), pb.estTokens(text));
});

test('the codex section has the parts with content: snapshot types with badges, dimensions with what they look like, warnings', () => {
  const md = psych.profileMarkdown(KAEL, lib);
  for (const h of ['Snapshot', 'Dimensions', 'Core', 'Speech', 'Under stress', 'Relationships', 'Arc limits', 'Portrayal notes']) assert.match(md, new RegExp(`#### ${h}\\n`), h);
  assert.match(md, /Post-traumatic stress disorder \(clinical, rough description, not a diagnosis\)/);
  assert.match(md, /Tsundere \(fiction type\)/);
  assert.match(md, new RegExp(`Neuroticism: 80/100 \\(${lib.psychology.get('neuroticism').high.replace(/[()]/g, '.')}`));
  const warned = psych.profileMarkdown({ ...KAEL, age: 15, psych: { ...KAEL.psych, ids: ['antisocial-pd'] } }, lib);
  assert.match(warned, /#### Warnings\n- Antisocial personality disorder/);
});

test('saving a sheet puts the card and the profile into its codex entry; the writer\'s codex selection carries the card', () => {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-psych-')));
  sheets.save(novel, KAEL, lib);
  const e = novel.load('inkwright/codex.json', []).find((/** @type {any} */ x) => x.name === 'Kael');
  assert.match(e.portrayal, /^Portrayal: /);
  assert.match(e.psychology, /#### Snapshot/);
  const rows = codex.select([e], { text: 'The regressor drew his sword.', chapter: 1 });
  assert.ok(rows[0].included);
  assert.match(rows[0].text, /Portrayal: .*Tsundere/s);
  // a sheet without psychology leaves no stale card behind
  sheets.save(novel, { ...KAEL, psych: { ids: [], dims: {}, text: {} } }, lib);
  const again = novel.load('inkwright/codex.json', []).find((/** @type {any} */ x) => x.name === 'Kael');
  assert.equal(again.portrayal, undefined);
  assert.equal(again.psychology, undefined);
});

test('Story Bible seeding fills only empty fields of the matching entry (by name or alias) and never overwrites', () => {
  assert.deepEqual(psych.coreParts('Want: gold\n- Lie: nobody stays\nnever – lies to kin\nrandom line'), { want: 'gold', wound: 'nobody stays', never: 'lies to kin' });
  const s = planner.fresh('Test', { spark: '' });
  planner.upsert(s, 'characters', 'The Regressor', undefined, { role: 'protagonist', voice: 'The author wrote this.' });
  const filled = psych.seedBible(s, KAEL, lib, planner);
  const e = s.lists.characters.find((/** @type {any} */ x) => x.name === 'The Regressor');
  assert.equal(e.fields.voice, 'The author wrote this.');
  assert.equal(e.fields.want, 'to undo the first life');
  assert.equal(e.fields.never, 'abandons a child');
  assert.match(e.fields.personality, /Tsundere.*leans low trust baseline, high neuroticism/);
  assert.ok(filled.includes('Personality') && !filled.includes('Voice'));
  assert.deepEqual(psych.seedBible(s, KAEL, lib, planner), [], 'a second run has nothing left to fill');
  assert.equal(s.lists.characters.length, 1);
  // no entry yet: one is made
  const s2 = planner.fresh('Test', { spark: '' });
  psych.seedBible(s2, KAEL, lib, planner);
  assert.equal(s2.lists.characters[0].name, 'Kael');
});

test('"Brainstorm this" asks about one part, keeps its own history per character and gives what is known', () => {
  const b = psych.brainstormCard(KAEL, lib, 'behaviour');
  assert.equal(b.topic, 'psych-kael');
  assert.match(b.question, /How does Kael behave/);
  assert.match(b.problem, /Kael is the protagonist\. Portrayal: /);
  assert.ok(b.problem.length <= 1200);
});
