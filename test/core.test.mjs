// Core tests: run with `npm test`. No AI is called; the model is stubbed where the pipeline needs it.
// Vitest runs this file as an ES module; the app code is CommonJS, so it is loaded with require().
import { test } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createNovel, wordDelta } = require('../electron/core/novel.cjs');
const md = require('../electron/core/md.cjs');
const lint = require('../electron/core/lint.cjs');
const style = require('../electron/core/style.cjs');
const publish = require('../electron/core/publish.cjs');
const book = require('../electron/core/book.cjs');
const voice = require('../electron/core/voice.cjs');
const roadmap = require('../electron/core/roadmap.cjs');
const planner = require('../electron/core/planner.cjs');
const pipeline = require('../electron/core/pipeline.cjs');
const notes = require('../electron/core/notes.cjs');
const llm = require('../electron/ai/llm.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-test-'));
const PROSE = n => Array.from({ length: n }, (_, i) => `Mara pushed the door open and the cold came in with her. "Shut it," Oren said, not looking up from the ledger. She shut it. Line ${i}.`).join('\n\n');

test('novel: create, write, history, rename, remove', () => {
  const n = createNovel(tmp(), 'Test Novel');
  const rel = n.nextChapterPath('The Door');
  assert.equal(rel, 'Chapters/Chapter 001 - The Door.md');
  n.write(rel, '# The Door\n\nOne two three.');
  n.write(rel, '# The Door\n\nOne two three four five.', 'claude', 'AI');
  assert.equal(n.versions().length, 2);
  assert.deepEqual(wordDelta('a b c', 'a b d e'), [2, 1]);
  const next = n.renameChapter(rel, 'The Open Door');
  assert.match(next, /Chapter 001 - The Open Door\.md$/);
  assert.match(n.read(next), /^# The Open Door/);
  assert.ok(n.versions().every(v => v.path === next));
  n.removeChapter(next);
  assert.equal(n.chapters().length, 0);
  assert.ok(n.exists('Reference Material/Deleted/Chapter 001 - The Open Door.md'));
});

test('md: fiction markdown to HTML', () => {
  const h = md.toHTML('# Title\n\nShe said "hi" -- and left...\n\n* * *\n\n┌──────┐\n│ Lv 2 │\n└──────┘\n\n*Soft* and **hard**.', { dropFirstHeading: true });
  assert.ok(!h.includes('<h1>'));
  assert.match(h, /“hi” — and left…/);
  assert.match(h, /scene-break/);
  assert.match(h, /<pre class="system">┌/);
  assert.match(h, /<em>Soft<\/em> and <strong>hard<\/strong>/);
});

test('md: a fenced block (```system or ```) is a System window; the fence marks never reach the reader', () => {
  const h = md.toHTML('Before.\n\n```system\n[Skill gained: Lamplight]\nLevel 3 -> 4 *not italic*\n```\n\nAfter.');
  assert.ok(!h.includes('```'), h);
  assert.match(h, /<pre class="system">\[Skill gained: Lamplight\]\nLevel 3 -&gt; 4 \*not italic\*<\/pre>/);
  assert.match(h, /<p>After\.<\/p>/);
  const box = md.toHTML('```\n┌──┐\n│ A │\n└──┘\n```');
  assert.equal(box, '<pre class="system">┌──┐\n│ A │\n└──┘</pre>');
  assert.match(md.toHTML('```\nnever closed'), /<pre class="system">never closed<\/pre>/);
});

test('lint: finds anti-AI patterns', () => {
  const issues = lint.check('A testament to her will. She felt sad. Her voice was barely above a whisper. It was not fear, but rage.', 0, {});
  const rules = issues.map(i => i.rule);
  assert.ok(rules.includes('banned word'));
  assert.ok(rules.includes('named emotion'));
  assert.ok(rules.includes('banned phrase'));
});

test('style: runs checks, learns from feedback, custom rules', () => {
  const n = createNovel(tmp(), 'Style');
  const text = 'He suddenly realized that the the door was very old.  Then he began to run.';
  const flags = style.run(n, text);
  const ids = new Set(flags.map(f => f.check));
  for (const id of ['suddenly', 'repeated-word', 'double-space', 'started-to', 'weak-intensifiers']) assert.ok(ids.has(id), id);
  const rep = flags.find(f => f.check === 'repeated-word');
  assert.equal(rep.replace, 'the');
  for (let i = 0; i < 30; i++) style.feedback(n, 'weak-intensifiers', 'ignored');
  assert.ok(!style.run(n, text).some(f => f.check === 'weak-intensifiers'), 'ignored check goes quiet');
  style.saveCustom(n, { kind: 'words', words: ['ledger'], message: 'No ledgers.' });
  assert.ok(style.run(n, 'The ledger was open.').some(f => f.message === 'No ledgers.'));
  const st = style.stats(PROSE(20));
  assert.ok(st.words > 400 && st.dialogueShare > 0);
});

test('voice: profile and comparison', () => {
  const n = createNovel(tmp(), 'Voice');
  voice.create(n, 'Me', [{ name: 'a', text: PROSE(60) }]);
  const p = n.load('voice-profiles.json').profiles[0];
  const same = voice.compare(p, PROSE(30));
  const other = voice.compare(p, 'Notwithstanding the considerable complexities inherent in the aforementioned circumstances, the committee deliberated extensively; consequently, numerous recommendations were subsequently formulated. '.repeat(40));
  assert.ok(same.score > 80, `same voice ${same.score}`);
  assert.ok(other.score < same.score - 25, `different voice ${other.score}`);
});

test('publish: schedule, buffer and platform copy', () => {
  const n = createNovel(tmp(), 'Pub');
  for (const t of ['One', 'Two', 'Three']) n.write(n.nextChapterPath(t), `# ${t}\n\nText of ${t}.\n\n* * *\n\n┌─────┐\n│ XP +5 │\n└─────┘`);
  n.saveSchedule({ days: [1, 2, 3, 4, 5, 6, 7], perDay: 1, posted: {} });
  let p = publish.plan(n);
  assert.equal(p.buffer, 3);
  assert.equal(p.planned.length, 3);
  assert.ok(p.planned[0].date <= p.planned[2].date);
  p = publish.markPosted(n, p.planned[0].path);
  assert.equal(p.buffer, 2);
  const rr = publish.format(n, n.chapterPaths()[1], 'royalroad');
  assert.match(rr.html, /<table/);
  assert.ok(!rr.html.includes('<h1>'));
  const ao3 = publish.format(n, n.chapterPaths()[1], 'ao3');
  assert.equal(ao3.html, null);
  assert.match(ao3.text, /<hr \/>/);
});

test('book: EPUB and print HTML', async () => {
  const n = createNovel(tmp(), 'Book');
  for (const t of ['Dawn', 'Dusk']) n.write(n.nextChapterPath(t), `# ${t}\n\n${PROSE(5)}`);
  book.saveBookSettings(n, { author: 'A. Writer', dedication: 'For *you*.' });
  const out = path.join(n.root, 'b.epub');
  const r = await book.epub(n, out);
  assert.equal(r.chapters, 2);
  const JSZip = require('jszip');
  const z = await JSZip.loadAsync(fs.readFileSync(out));
  assert.equal(await z.file('mimetype').async('string'), 'application/epub+zip');
  assert.ok(z.file('OEBPS/ch001.xhtml'));
  assert.match(await z.file('OEBPS/content.opf').async('string'), /A\. Writer/);
  const p = book.printHTML(n);
  assert.match(p.html, /@page\{size:6in 9in/);
  assert.match(p.html, /Chapter 2<\/p><h1>Dusk<\/h1>/);
});

test('book: a map goes in front of chapter 1 in both exports; a missing one stops them (ADR 087)', async () => {
  const n = createNovel(tmp(), 'Book'), PNG = 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(200)]).toString('base64');
  n.write(n.nextChapterPath('Dawn'), `# Dawn\n\n${PROSE(5)}`);
  assert.deepEqual(book.bookSettings(n).maps, []);
  assert.throws(() => book.pngOf('data:image/png;base64,AAAA'), /could not be made/);
  const add = (place, title) => book.addMap(n, { place, name: 'The: Coast', title, png: book.pngOf(PNG) }).maps;
  add('a', 'Coast'); add('a', 'The <Coast>');
  const maps = add('b', 'Another');
  assert.deepEqual(maps.map(m => [m.place, m.title]), [['a', 'The <Coast>'], ['b', 'Another']], 'the same place replaces its map');
  assert.ok(maps[0].file !== maps[1].file && maps.every(m => n.exists(m.file)), 'two places of one name keep two files');
  const out = path.join(n.root, 'b.epub');
  assert.equal((await book.epub(n, out)).chapters, 1);
  const z = await require('jszip').loadAsync(fs.readFileSync(out)), opf = await z.file('OEBPS/content.opf').async('string');
  assert.equal((await z.file('OEBPS/map1.png').async('nodebuffer')).length, 208);
  assert.match(await z.file('OEBPS/map1.xhtml').async('string'), /<img src="map1\.png" alt="Map: The &lt;Coast&gt;"/);
  const spine = [...opf.matchAll(/idref="f(\d+)"/g)].length, order = [...opf.matchAll(/href="([a-z0-9]+)\.xhtml"/g)].map(m => m[1]).filter(x => x !== 'nav');
  assert.deepEqual([spine, order.slice(-3)], [order.length, ['map1', 'map2', 'ch001']]);
  assert.ok(book.printHTML(n).html.indexOf('class="map page"') < book.printHTML(n).html.indexOf('class="chapter"'));
  book.saveBookSettings(n, { maps: [{ file: '../secret.png', title: 'x' }, maps[0]] });
  assert.equal(book.printHTML(n).html.split('class="map page"').length, 2, 'only pictures in Art/Maps');
  fs.rmSync(n.abs(maps[0].file));
  assert.throws(() => book.printHTML(n), /The map “The <Coast>” is missing/);
  await assert.rejects(book.epub(n, out), /is missing/);
});

test('book: a renamed chapter stays in the hand-picked chapters, a deleted one leaves them', () => {
  const n = createNovel(tmp(), 'Book');
  for (const t of ['Dawn', 'Noon', 'Dusk']) n.write(n.nextChapterPath(t), `# ${t}\n\n${PROSE(5)}`);
  const [dawn, noon] = n.chapterPaths();
  book.saveBookSettings(n, { chapters: [dawn, noon] });
  const to = n.renameChapter(dawn, 'Daybreak');
  assert.deepEqual(book.selected(n).map(x => x.path), [to, noon]);
  n.removeChapter(noon);
  assert.deepEqual(book.bookSettings(n).chapters, [to]);
});

test('book: pictures stand under their chapter title and follow it; a forbidden or missing one stops the export (ADR 088)', async () => {
  const n = createNovel(tmp(), 'Book'), png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), Buffer.alloc(200)]), JSZip = require('jszip');
  for (const t of ['Dawn', 'Dusk']) n.write(n.nextChapterPath(t), `# ${t}\n\n${PROSE(5)}`);
  const [dawn, dusk] = n.chapterPaths(), out = path.join(n.root, 'b.epub'), art = (file, side) => { n.writeRaw(file, png); if (side) n.writeRaw(file.replace('.png', '.json'), JSON.stringify(side)); return file; };
  book.saveBookSettings(n, { cover: 'studio', pictures: [{ file: art('Art/a.png'), chapter: dusk, caption: 'The <storm>' }] });
  await assert.rejects(book.epub(n, out), /Cover studio could not be made/);
  await book.epub(n, out, { cover: Buffer.from('JPEG') });
  const z = await JSZip.loadAsync(fs.readFileSync(out)), opf = await z.file('OEBPS/content.opf').async('string');
  assert.match(await z.file('OEBPS/ch002.xhtml').async('string'), /<h1>Dusk<\/h1>\s*<figure class="pic"><img src="pic2-1\.png" alt="The &lt;storm&gt;"\/><figcaption>The &lt;storm&gt;/);
  assert.doesNotMatch(await z.file('OEBPS/ch001.xhtml').async('string'), /<figure/);
  assert.match(opf, /id="pic2-1" href="pic2-1\.png" media-type="image\/png"/);
  assert.match(opf, /href="cover\.jpg" media-type="image\/jpeg" properties="cover-image"/);
  assert.equal(await z.file('OEBPS/cover.jpg').async('string'), 'JPEG');
  assert.match(book.printHTML(n).html, /Dusk<\/h1><figure class="pic"><img src="data:image\/png;base64,/);
  const to = n.renameChapter(dusk, 'Night');
  assert.equal(book.bookSettings(n).pictures[0].chapter, to);
  const bad = p => { book.saveBookSettings(n, { pictures: [{ file: p, chapter: dawn, caption: '' }] }); return () => book.printHTML(n); };
  assert.throws(bad(art('Art/b.png', { modelId: 'flux1-dev', license: 'FLUX.1 [dev] Non-Commercial License' })), /commercial/i);
  assert.throws(bad('Art/gone.png'), /is gone/);
  assert.throws(bad('Art/../b.epub'), /Art folder/);
  bad('Art/a.png'); n.removeChapter(dawn);
  assert.deepEqual(book.bookSettings(n).pictures, []);
});

test('planner: fresh session, summary, answer, documents', () => {
  const n = createNovel(tmp(), 'Plan');
  const s = planner.fresh('Plan', { spark: '' });
  const m = planner.answerAction(s, [], 'A thief steals a god’s name.');
  assert.match(m, /^\[START\]/);
  assert.equal(s.spark, 'A thief steals a god’s name.');
  planner.apply(s, { react: 'Nice.', set: [{ key: 'core.premise', value: 'A thief steals the name of a god.' }], add: [{ list: 'characters', name: 'Mara Venn', fields: [{ key: 'role', value: 'Protagonist' }] }],
    next: { topic: 'spark', problem: 'p', question: 'Genre?', options: [{ title: 'Fantasy', detail: 'd', recommended: true }] } }, m);
  assert.equal(s.values['core.premise'], 'A thief steals the name of a god.');
  assert.equal(s.card.question, 'Genre?');
  const sum = planner.summary(s);
  assert.ok(sum.topics.length > 5 && !sum.canFinish);
  n.store('setup.json', s);
  planner.writeDocs(n, s);
  assert.match(n.read('Story Bible.md'), /A thief steals the name of a god\./);
  assert.ok(n.readData('brief.md').length > 50);
  planner.syncRoadmap(n, s);
  assert.ok(n.load('roadmap.json').nodes.some(x => x.title === 'Mara Venn' && x.proposed));
});

test('roadmap: proposals, settle, continuity check', () => {
  const map = roadmap.empty();
  const chapters = ['C/1.md', 'C/2.md'];
  const add = pipeline.toAdditions(map, { new_entities: [{ kind: 'character', name: 'Mara' }], events: [
    { title: 'Mara dies', summary: '', who: ['Mara'], states: [{ entity: 'Mara', key: 'status', value: 'dead' }] }] }, 'C/1.md');
  roadmap.mergeAdditions(map, add, chapters, () => '');
  const add2 = pipeline.toAdditions(map, { events: [{ title: 'Mara speaks', summary: '', who: ['Mara'] }] }, 'C/2.md');
  roadmap.mergeAdditions(map, add2, chapters, () => '');
  assert.ok(map.nodes.every(x => x.proposed));
  roadmap.settle(map, { accept: [...map.nodes.map(x => x.id), ...map.links.map(l => l.id)] });
  const issues = roadmap.check(map, chapters, () => '', {}, {});
  assert.ok(issues.some(i => /dead since/.test(i.text)), JSON.stringify(issues));
});

test('pipeline: protects system windows', () => {
  const [t, boxes] = pipeline.protect('Text.\n┌──┐\n│ a │\n└──┘\nMore.');
  assert.equal(boxes.length, 1);
  assert.match(t, /\[\[SYSTEM WINDOW 1\]\]/);
  assert.match(pipeline.restore(t, boxes), /│ a │/);
});

test('pipeline: writes a chapter end to end with a stubbed model', async () => {
  const n = createNovel(tmp(), 'Auto');
  n.write('Story Bible.md', '# Story Bible\n\nMara is a courier in the city of Hask. Oren keeps the ledger.');
  n.saveSettings({ chapterMin: 300, chapterMax: 2000, revise: true });
  const orig = llm.complete;
  const calls = [];
  llm.complete = async o => {
    calls.push(o.schema ? (o.schema.properties.scenes ? 'plan' : 'book') : 'text');
    if (o.schema?.properties.scenes) return { value: { title: 'Cold Door', ending_type: 'question', scenes: [{ summary: 'Arrive', words: 300, break_before: false }, { summary: 'Argue', words: 300, break_before: true }], system_windows: [], canon_risks: [] } };
    if (o.schema) return { value: { summary: 'Mara arrives; Oren refuses her.', ending_type: 'question', new_names: [], plants_payoffs: [], open_threads: 'Why Oren refuses.', ledger: [{ who: 'Mara', stat: 'Coins', change: 3 }], items: [], ledger_note: 'paid',
      new_entities: [{ kind: 'character', name: 'Oren', summary: 'Ledger keeper' }], events: [{ title: 'Oren refuses', summary: 'He says no.', who: ['Mara', 'Oren'] }], flags: [{ quote: 'Shut it', note: 'Is Oren this rude?' }], canon_additions: [], interlude_next: false } };
    return { value: PROSE(12) };
  };
  try {
    const events = [];
    const job = { signal: new AbortController().signal, say: m => events.push(m), setStage: m => events.push(m), token() {}, result: null };
    const r = await pipeline.writeChapter(n, job, {});
    assert.equal(r.title, 'Cold Door');
    assert.ok(n.exists(r.file));
    assert.match(n.read(r.file), /^# Cold Door/);
    assert.deepEqual(calls.slice(0, 1), ['plan']);
    assert.ok(calls.includes('book'));
    assert.equal(n.load('ledger.json').current.Mara.Coins, 3);
    assert.equal(pipeline.chapterLog(n).length, 1);
    assert.ok(n.load('roadmap.json').nodes.some(x => x.title === 'Oren refuses' && x.proposed));
    assert.ok(n.load('annotations.json').some(a => /rude/.test(a.note)));
    assert.equal(n.versions().find(v => v.path === r.file).kind, 'claude');
    // A second chapter must not repeat the ending type.
    assert.ok(!pipeline.nextInfo(n, 'auto').allowed.includes('question'));
    // "Write 2 chapters" writes two and stops by itself
    const many = { ...job, chapters: [], result: null };
    await pipeline.writeLoop(n, many, { chapters: 2 });
    assert.equal(many.chapters.length, 2);
    assert.equal(many.stage, 'Finished 2 chapters');
    assert.equal(n.chapters().length, 3);
  } finally { llm.complete = orig; }
});

test('notes desk: applies proposals', () => {
  const n = createNovel(tmp(), 'Desk');
  n.write('Style Guide.md', '# Style Guide\n\n## Voice\n\nPlain.\n\n## Dialogue\n\nShort.\n');
  n.store('notes-desk.json', { notes: [], turns: [], proposals: [
    { id: 'a', status: 'open', kind: 'edit', file: 'Style Guide.md', section: 'Voice', find: '', text: '- No weather openings.', why: 'note 1' },
    { id: 'b', status: 'open', kind: 'lesson', file: '.margin/lessons.md', text: 'Oren never swears.', why: 'note 2' },
    { id: 'c', status: 'open', kind: 'edit', file: 'Style Guide.md', find: 'Short.', text: 'Short and sharp.', why: 'note 3' }] });
  notes.applyProposal(n, 'a'); notes.applyProposal(n, 'b'); notes.applyProposal(n, 'c');
  const sg = n.read('Style Guide.md');
  assert.ok(sg.indexOf('No weather openings') < sg.indexOf('## Dialogue'));
  assert.match(sg, /Short and sharp\./);
  assert.match(n.readData('lessons.md'), /Oren never swears/);
  assert.ok(notes.desk(n).proposals.every(p => p.status === 'applied'));
});
