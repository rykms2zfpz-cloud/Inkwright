// S4 (ADR 134): the novel's own names are no style mistakes, and everything set to "never flag again" can be taken back.
import { test, beforeEach } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const style = require('../electron/core/style.cjs'), lint = require('../electron/core/lint.cjs'), names = require('../electron/core/names.cjs');

let n;
beforeEach(() => { n = require('../electron/core/novel.cjs').createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-names-'))); });
const codex = (...list) => n.store('inkwright/codex.json', list.map(([name, aliases = [], kind = 'lore'], i) => ({ id: `e${i}`, name, aliases, kind, activation: 'mention', priority: 5, tokenBudget: 300, text: 'x', progressions: [] })));
const echoes = text => style.run(n, text, { only: ['echo'] }).map(f => f.excerpt);
const inside = (text, list) => names.ranges(text, list).map(([a, b]) => text.slice(a, b));

test('names are found as written: whole words, possessive and plural, longest first', () => {
  assert.deepEqual(inside('Storm Step took her. A storm broke; the Storm Step’s light, two Storm Steps, Stormy.', ['Storm', 'Storm Step']), ['Storm Step', 'Storm Step’s', 'Storm Steps']);
  assert.deepEqual(inside('Mana burned. The mana was gone. MANA!', ['mana']), ['Mana', 'mana', 'MANA']);
  assert.deepEqual(inside("O'Hara and O’Hara", ['O’Hara']), ["O'Hara", 'O’Hara']);
  assert.deepEqual(inside('Nothing here.', ['', '  ']), []);
});

test('a name from the codex is no repeated word, the ordinary word still is', () => {
  const text = 'The Lantern Guild opened the gate. Nobody at the Lantern Guild looked up. She lifted her lantern, and the lantern went out.';
  assert.deepEqual(echoes(text), ['Lantern', 'Guild', 'lantern', 'lantern'], 'without a codex every one counts');
  codex(['Lantern Guild']);
  assert.deepEqual(echoes(text), ['lantern']);
});

test('aliases count, and one name of a full name, but only for people', () => {
  codex(['Marabel Thornwood', ['Lady Ash'], 'character'], ['Copper Harbour', [], 'place']);
  assert.deepEqual(echoes('Thornwood nodded. Thornwood left. Marabel stayed, Marabel always did.'), []);
  assert.deepEqual(echoes('Copper is cheap. Copper is soft.'), ['Copper']);
});

test('skills count: the author’s own, and ready-made ones that stand on a sheet', () => {
  const text = 'She cast Glass Hammer. Glass Hammer hit. Then Hollow Breath, and Hollow Breath again.';
  assert.equal(echoes(text).length, 4);
  n.store('inkwright/powers/skills.json', { schemaVersion: 1, skills: [{ id: 'own-glass-hammer', name: 'Glass Hammer' }] });
  assert.equal(require('../electron/builders/skills.cjs').own(n).skills.length, 1, 'the file is valid');
  assert.deepEqual(echoes(text), ['Hollow', 'Breath']);
});

test('a phrase that is a name is not flagged, the author’s own rules still are', () => {
  codex(['Deafening Silence']);
  const text = 'The Deafening Silence sailed. There was a deafening silence.';
  assert.deepEqual(style.run(n, text, { only: ['cliches'] }).map(f => f.index), [text.lastIndexOf('deafening')]);
  const rule = style.saveCustom(n, { kind: 'phrases', phrases: ['Deafening Silence'], message: 'Too often' });
  assert.equal(style.run(n, text, { only: [rule.id] }).length, 2);
});

test('the anti-AI check leaves the novel’s names alone, not the Style Guide’s bans', () => {
  const text = 'Nova ran. The Sanctuary closed. The Sanctuary opened. A sanctuary, a sanctuary.';
  const rules = o => lint.check(text, 12, o).filter(i => /banned|overused/.test(i.rule)).map(i => i.detail);
  assert.deepEqual(rules({}), ['sanctuary ×4', 'Nova']);
  assert.deepEqual(rules({ own: ['Nova', 'Sanctuary'] }), ['sanctuary ×2']);
  assert.deepEqual(rules({ own: ['Nova', 'Sanctuary'], banned: ['Nova'] }), ['sanctuary ×2', 'Nova']);
});

test('never flag again: listed newest first, taken back with what it taught', () => {
  const text = 'She suddenly ran. The the door.';
  const flags = () => style.run(n, text, { only: ['suddenly', 'repeated-word'] }).map(f => f.check);
  assert.deepEqual(flags(), ['suddenly', 'repeated-word']);
  assert.deepEqual(style.muted(n), []);
  style.feedback(n, 'suddenly', 'ignored', 'suddenly', true); style.feedback(n, 'repeated-word', 'ignored', 'The the', true); style.feedback(n, 'suddenly', 'ignored', 'suddenly', false);
  assert.deepEqual(flags(), []);
  assert.deepEqual(style.muted(n).map(m => [m.check, m.text]), [['repeated-word', 'the the'], ['suddenly', 'suddenly']]);
  assert.ok(style.muted(n)[0].message);
  assert.deepEqual(style.unmute(n, 'suddenly', 'suddenly').map(m => m.check), ['repeated-word']);
  assert.deepEqual(flags(), ['suddenly']);
  assert.equal(style.checks(n).find(c => c.id === 'suddenly').ignored, 1, 'only the wrong press is taken back');
  style.unmute(n, 'suddenly', 'suddenly');
  assert.equal(style.checks(n).find(c => c.id === 'suddenly').ignored, 1, 'twice changes nothing');
});

test('a text with a bar in it, and one whose check is gone, can be taken back too', () => {
  const rule = style.saveCustom(n, { kind: 'regex', pattern: 'a\\|b', message: 'Bar' });
  style.feedback(n, rule.id, 'ignored', 'a|b', true); style.removeCustom(n, rule.id);
  assert.deepEqual(style.muted(n).map(m => [m.text, m.message]), [['a|b', '']]);
  assert.deepEqual(style.unmute(n, rule.id, 'a|b'), []);
});

test('the style check reads the scenes between two --- lines, and skips only the front matter', () => {
  const line = 'He suddenly stopped.', t = `---\nnote: suddenly\n---\n# One\n\n${line}\n\n---\n\n${line}\n\n---\n\n${line}\n`;
  assert.equal(style.run(n, t, { only: ['suddenly'] }).length, 3);
  assert.equal(style.run(n, `---\n\n${line}\n\n---\n\n${line}\n`, { only: ['suddenly'] }).length, 2);
});

test('a word that JavaScript knows too is counted like any other', () => {
  // used more than six times, a word belongs to the chapter and is no slip
  const often = (/** @type {string} */ w) => style.run(n, `The ${w} went on. `.repeat(8), { only: ['echo'] }).length;
  assert.equal(often('carpenter'), 0);
  assert.equal(often('constructor'), 0);
});
