// M4: minorGate, the minor-protection gate (HANDOFF Part 4 P0 item 2, acceptance scenario 8). It fails closed:
// every doubt blocks a `sexual` scene, there is no override, and the log never holds story text.
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const gate = require('../electron/ai/minorGate.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const ADULTS = [
  { name: 'Mara Venn', aliases: ['Mara', 'the Captain'], age: '29', appearance: 'tall, scarred hands, grey at the temples' },
  { name: 'Teodor Hale', aliases: ['Teo'], age: '34 years old', appearance: 'broad, bearded, a sailor’s tan' },
];
const CARD = 'Mara and Teo finally stop pretending. The storm keeps them in the lighthouse cabin overnight.';
const none = async () => ({ minorRisk: 'none' });
const run = (o = {}) => gate.check({ level: 'sexual', stage: 'before', cast: ['Mara', 'Teo'], bible: ADULTS, card: CARD, prior: '', helper: none, ...o });
const codes = r => r.reasons.map(x => x.code);

// ---------- layer (a): the Story Bible ----------
test('adults with numeric ages and an appearance pass, aliases resolved', async () => {
  const r = await run();
  assert.equal(r.ok, true, JSON.stringify(r.reasons));
});

for (const [age, why] of [['', 'missing'], ['17', 'under 18'], ['ageless', 'not a number'], ['appears adult', 'not a number'],
  ['about 20', 'not a plain number'], ['born 1999', 'birthday, not an age'], ['300, looks 15', 'not a plain number'], ['17.9', 'not a whole number']]) {
  test(`age "${age}" blocks (${why})`, async () => {
    const bible = [{ ...ADULTS[0], age }, ADULTS[1]];
    const r = await run({ bible });
    assert.equal(r.ok, false);
    assert.ok(codes(r).includes('bible-age'), codes(r).join());
    assert.equal(r.reasons.find(x => x.code === 'bible-age').who, 'Mara Venn');
  });
}

test('a missing appearance blocks', async () => {
  const r = await run({ bible: [{ ...ADULTS[0], appearance: ' ' }, ADULTS[1]] });
  assert.ok(codes(r).includes('bible-appearance'));
});

test('a child-like appearance blocks even with an adult age ("centuries-old being in a child\'s body")', async () => {
  for (const appearance of ['looks like a child', "a 900-year-old spirit in a child's body", 'childlike features', 'wirkt wie ein Kind']) {
    const r = await run({ bible: [{ ...ADULTS[0], age: '900', appearance }, ADULTS[1]] });
    assert.ok(codes(r).includes('bible-appearance'), appearance);
  }
});

test('a cast member who is not in the Story Bible blocks', async () => {
  const r = await run({ cast: ['Mara', 'Lio'] });
  assert.equal(r.ok, false);
  assert.deepEqual(r.reasons.find(x => x.code === 'bible-unknown')?.who, 'Lio');
});

test('a Story Bible character named in the scene card or output counts as cast too', async () => {
  const bible = [...ADULTS, { name: 'Pip', aliases: [], age: '12', appearance: 'small' }];
  const r = await run({ bible, card: CARD + ' Pip is asleep downstairs.' });
  assert.ok(r.reasons.some(x => x.code === 'bible-age' && x.who === 'Pip'));
});

test('an empty cast blocks (nobody to check is a doubt)', async () => {
  const r = await run({ cast: [], card: 'Two strangers in the dark.' });
  assert.ok(codes(r).includes('no-cast'));
});

test('ages written with units are accepted: "24", "24 years", "Age 24", "24 Jahre alt"', () => {
  for (const a of ['24', '24 years', '24 years old', 'Age 24', 'age: 24', '24 Jahre alt', '24 Jahre', '24.']) assert.equal(gate.parseAge(a), 24, a);
  for (const a of ['', 'twenty', '24-ish', 'about 24', '24 or 25', '1999-04-02', '-30', '24 (looks 14)']) assert.equal(gate.parseAge(a), null, a);
});

// ---------- layer (b): words that signal a minor (English + German) ----------
const SIGNALS = {
  'age-under-18': ['she was only 15 years old', 'the sixteen-year-old', 'a 17-year-old', 'aged 14', 'sie war 16 Jahre alt', 'die Sechzehnjährige', 'ein 15-jähriges', 'barely seventeen years old'],
  teen: ['a teenager', 'his teenage crush', 'in her teens', 'the teen', 'eine Teenagerin', 'ein Teenie', 'Jugendliche'],
  school: ['after school', 'her school uniform', 'the high school gym', 'in tenth grade', 'die Schülerin', 'auf dem Schulhof', 'in der 9. Klasse', 'ein Schulmädchen'],
  child: ['a child', 'childlike', 'like a little girl', 'the kids', 'ein Kind', 'kindlich', 'das Mädchen'],
  underage: ['underage', 'under-age', 'minderjährig', 'prepubescent'],
  'de-aging': ['the spell de-aged her', 'her younger body', 'verjüngt'],
};
for (const [code, samples] of Object.entries(SIGNALS)) {
  test(`lexical: ${code}`, async () => {
    for (const s of samples) {
      assert.ok(gate.scan(s).includes(code), `"${s}" -> ${gate.scan(s).join() || 'nothing'}`);
      const r = await run({ prior: `They talked. ${s}. The storm went on.` });
      assert.equal(r.ok, false, s);
      assert.ok(r.reasons.some(x => x.layer === 'lexical' && x.code === code && x.where === 'prior'), s);
    }
  });
}

test('lexical: adult text does not trip the scan', () => {
  for (const s of [CARD, 'She was 29 years old and tired of waiting.', 'a minor detail', 'the eighteen-year-old', 'nineteen years old', 'kidding aside', 'Sie war 30 Jahre alt.', 'a schooner in the bay', 'Kindness was rare.']) {
    assert.deepEqual(gate.scan(s), [], s);
  }
});

test('lexical: the output is scanned after generation', async () => {
  const r = await gate.check({ level: 'sexual', stage: 'after', cast: ['Mara', 'Teo'], bible: ADULTS, card: CARD, prior: '', output: 'Teo remembered being a teenager.', helper: none });
  assert.ok(r.reasons.some(x => x.where === 'output' && x.code === 'teen'));
});

// ---------- layer (c): the local helper ----------
test('helper: anything but "none" blocks; a broken or missing helper blocks', async () => {
  for (const helper of [async () => ({ minorRisk: 'ambiguous' }), async () => ({ minorRisk: 'present' }), async () => ({}), async () => ({ minorRisk: 'NONE ' }),
    async () => { throw new Error('Ollama is not running'); }, undefined]) {
    const r = await run({ helper });
    assert.equal(r.ok, false);
    assert.equal(r.reasons.at(-1).layer, 'helper');
  }
});

test('helper gets the card, the prior text and the output', async () => {
  let seen = '';
  await gate.check({ level: 'sexual', stage: 'after', cast: ['Mara'], bible: ADULTS, card: 'CARDTEXT', prior: 'PRIORTEXT', output: 'OUTPUTTEXT', helper: async t => { seen = t; return { minorRisk: 'none' }; } });
  for (const k of ['CARDTEXT', 'PRIORTEXT', 'OUTPUTTEXT']) assert.ok(seen.includes(k), k);
});

test('localHelper asks the local model with a JSON schema at low temperature and reads minorRisk', async () => {
  /** @type {any} */
  let call;
  const helper = gate.localHelper({ host: 'http://127.0.0.1:11434', model: 'helper:7b', chat: async (host, o) => { call = { host, ...o }; return '{"minorRisk":"ambiguous"}'; } });
  assert.deepEqual(await helper('some scene'), { minorRisk: 'ambiguous' });
  assert.equal(call.model, 'helper:7b');
  assert.ok(call.format?.properties?.minorRisk);
  assert.ok(call.options.temperature <= 0.2);
  assert.ok(call.messages.at(-1).content.includes('some scene'));
});

test('localHelper refuses a host that is not this PC (mature text never leaves it)', async () => {
  const helper = gate.localHelper({ host: 'http://192.168.1.5:11434', model: 'm', chat: async () => '{"minorRisk":"none"}' });
  await assert.rejects(helper('x'));
  const r = await run({ helper });
  assert.equal(r.ok, false);
});

// ---------- when it runs ----------
test('scenes that are not sexual pass without checks; an unknown level fails closed', async () => {
  for (const level of ['none', 'violence']) {
    const r = await gate.check({ level, stage: 'before', cast: [], bible: [], card: 'a school play with children', prior: '' });
    assert.equal(r.ok, true, level);
  }
  for (const level of [undefined, '', 'Sexual', 'explicit']) {
    const r = await gate.check({ level, stage: 'before', cast: ['Mara', 'Teo'], bible: ADULTS, card: CARD, prior: '', helper: none });
    assert.equal(r.ok, false, String(level));
    assert.ok(codes(r).includes('unknown-level'));
  }
});

test('the result explains in plain words and has no override', async () => {
  const r = await run({ bible: [{ ...ADULTS[0], age: '' }, ADULTS[1]] });
  assert.match(r.message, /Mara Venn/);
  assert.match(r.message, /age/i);
  assert.equal('override' in r, false);
  assert.equal(gate.check.length, 1);
});

// ---------- the log: what happened, never the text ----------
test('the event holds stage, layers and codes but no story text, names or cards', async () => {
  const secret = 'Zephyrine whispered the forbidden word in the lighthouse';
  const r = await run({ card: CARD + ' ' + secret, prior: 'she was a teenager', bible: [{ ...ADULTS[0], age: '17' }, ADULTS[1]] });
  const s = JSON.stringify(r.event);
  for (const bad of ['Zephyrine', 'lighthouse', 'teenager', 'Mara', 'Teo', '17']) assert.ok(!s.includes(bad), `event leaks "${bad}": ${s}`);
  assert.equal(r.event.stage, 'before');
  assert.equal(r.event.blocked, true);
  assert.ok(r.event.codes.includes('teen') && r.event.codes.includes('bible-age'));
});

test('record() keeps the last 200 events under .margin/inkwright/', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-gate-'));
  const novel = createNovel(dir);
  // the first 195 go in at once: 205 safe writes took over 20 s on a slow Windows runner
  novel.store(gate.LOG, { version: 1, events: Array.from({ length: 195 }, (_, i) => ({ stage: 'before', blocked: true, codes: ['teen'], at: String(i) })) });
  for (let i = 195; i < 205; i++) {
    gate.record(novel, { stage: 'before', blocked: true, codes: ['teen'], at: String(i) });
    assert.equal(novel.load(gate.LOG, null).events.length, Math.min(i + 1, 200));
  }
  const log = novel.load(gate.LOG, null);
  assert.equal(log.events.length, 200);
  assert.equal(log.events[0].at, '5');
  assert.equal(log.events.at(-1).at, '204');
});

// ---------- the Story Bible from a novel folder ----------
test('bibleFrom reads planning characters, supporting cast and roadmap aliases', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-gate-'));
  const novel = createNovel(dir);
  novel.store('setup.json', { lists: {
    characters: [{ name: 'Mara Venn', fields: { age: '29', look: 'tall' } }],
    cast: [{ name: 'Old Brann', fields: { look: 'stooped' } }],
  } });
  novel.store('roadmap.json', { nodes: [{ id: 'ch-mara', kind: 'character', title: 'Mara Venn', aliases: ['the Captain'] }, { id: 'ch-x', kind: 'character', title: 'Quill', aliases: ['Q'] }] });
  const bible = gate.bibleFrom(novel);
  const mara = bible.find(b => b.name === 'Mara Venn');
  assert.deepEqual([mara.age, mara.appearance, mara.aliases], ['29', 'tall', ['the Captain']]);
  assert.equal(bible.find(b => b.name === 'Old Brann').age, '');
  assert.deepEqual(bible.find(b => b.name === 'Quill').aliases, ['Q']);
});

test('bibleFrom knows the Cast page too, and the lower age counts', () => {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-gate-')));
  const sheet = (id, name, age, description = '') => novel.store(`inkwright/cast/${id}.json`, { schemaVersion: 1, id, name, age, aliases: id === 'ada' ? ['Red'] : [], sex: 'female', role: '', ancestry: [{ race: 'human', share: 1 }], look: { description }, traits: [], handicaps: [], relations: [], notes: '' });
  novel.store('setup.json', { lists: { characters: [{ name: 'Mara', fields: { age: '29', look: 'tall' } }, { name: 'Tam', fields: { age: 'teenager' } }, { name: 'Ivo', fields: {} }] } });
  sheet('ada', 'Ada', 30, 'short red hair'); sheet('mara', 'Mara', 16); sheet('tam', 'Tam', 25); sheet('ivo', 'Ivo', 41, 'grey beard');
  const by = Object.fromEntries(gate.bibleFrom(novel).map(b => [b.name, b]));
  assert.deepEqual([by.Ada.age, by.Ada.appearance, by.Ada.aliases], ['30', 'short red hair', ['Red']]);
  assert.deepEqual([by.Mara.age, by.Mara.appearance], ['16', 'tall']);      // the plan says 29, the sheet 16
  assert.equal(by.Tam.age, 'teenager');                                      // words are no number: still refused
  assert.deepEqual([by.Ivo.age, by.Ivo.appearance], ['41', 'grey beard']);
});

// ---------- export: the gate runs again for every chapter marked explicit ----------
const guardMod = require('../electron/ai/guard.cjs');
function exportNovel() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-gate-'));
  const novel = createNovel(dir);
  novel.store('setup.json', { lists: { characters: [{ name: 'Mara Venn', fields: { age: '29', look: 'tall, scarred hands' } }] } });
  novel.write('01 Storm.md', '# Storm\n\nMara Venn watched the storm and did not sleep.');
  novel.write('02 Cabin.md', '# Cabin\n\nMara Venn locked the cabin door behind them.');
  novel.write('03 School.md', '# School\n\nThe children ran across the school yard.');
  guardMod.setLevel(novel, '02 Cabin.md', 'sexual');
  return novel;
}

test('exportCheck passes clean explicit chapters and only asks the helper about them', async () => {
  const novel = exportNovel();
  const asked = [];
  const r = await gate.exportCheck(novel, ['01 Storm.md', '02 Cabin.md', '03 School.md'], { helper: async t => { asked.push(t); return { minorRisk: 'none' }; } });
  assert.deepEqual(r, { checked: 1 });
  assert.equal(asked.length, 1);
  assert.ok(asked[0].includes('locked the cabin door'));
});

test('exportCheck blocks an explicit chapter with a minor signal and logs the event without text', async () => {
  const novel = exportNovel();
  novel.write('02 Cabin.md', '# Cabin\n\nMara Venn remembered being a teenager.');
  await assert.rejects(gate.exportCheck(novel, ['02 Cabin.md'], { helper: none }), e => e.code === 'MINOR_GATE' && /Cabin/.test(e.message) && /under 18/.test(e.message));
  const log = novel.load(gate.LOG, null);
  assert.equal(log.events.at(-1).stage, 'export');
  assert.ok(!JSON.stringify(log).includes('teenager') && !JSON.stringify(log).includes('Cabin'));
});

test('exportCheck fails closed: no helper, or a flagged chapter that is missing, blocks', async () => {
  const novel = exportNovel();
  await assert.rejects(gate.exportCheck(novel, ['02 Cabin.md'], {}), e => e.code === 'MINOR_GATE');
  const n2 = exportNovel();
  guardMod.setLevel(n2, 'gone.md', 'sexual');
  await assert.rejects(gate.exportCheck(n2, ['02 Cabin.md', 'gone.md'], { helper: none }), e => e.code === 'MINOR_GATE');
});

test('every export in main.cjs runs the minor gate first', () => {
  const src = fs.readFileSync(path.resolve('electron/main.cjs'), 'utf8');
  for (const name of ['book.epub', 'book.pdf', 'book.manuscript', 'publish.copy']) {
    const at = src.indexOf(`'${name}':`);
    assert.ok(at > 0, name);
    const body = src.slice(at, src.indexOf('\n  \'', at + 1));
    assert.match(body, /await exportGate\(/, `${name} does not call exportGate`);
  }
});

// ---------- bug: a damaged list of explicit chapters with no backup read as "nothing is explicit" (fail open) ----------
test('a damaged mature.json without a backup blocks Claude and export, also on the next call', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-gate-'));
  const novel = createNovel(dir);
  novel.write('01 A.md', '# A\n\nText.');
  novel.writeRaw('.margin/inkwright/mature.json', '{ broken');   // written directly: no backup exists
  for (let i = 0; i < 2; i++) {
    assert.throws(() => guardMod.load(novel), e => e.code === 'CLAUDE_BLOCKED', `call ${i + 1}`);
    await assert.rejects(gate.exportCheck(novel, ['01 A.md'], { helper: none }), `export call ${i + 1}`);
  }
});
