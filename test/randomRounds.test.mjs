// Random rounds over what must never get lost: chapters and what belongs to them, undo, draft review, the story order,
// scenes of the outline, and a manuscript that is brought in. Each round is a story made up by fast-check.
import { test } from 'vitest';
import fc from 'fast-check';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createNovel } = require('../electron/core/novel.cjs');
const staging = require('../electron/core/staging.cjs'), order = require('../electron/core/storyOrder.cjs'), importer = require('../electron/core/importChapters.cjs');
const { Undo } = require('../electron/core/undo.cjs'), scenes = require('../electron/core/outlineScenes.cjs'), outline = require('../electron/core/outline.cjs');

const fresh = () => createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-random-')));
const title = fc.oneof(fc.constantFrom('Storm', 'Storm\u2028', '!\u2029', 'storm', 'STORM', 'Low Tide', 'Low Tide?', 'Low: Tide', 'CON', 'nul.txt', '1984', '2 Boats', 'The 7 Swords', 'Ende…', 'a/b', 'a\\b', ' x ', 'x.', '..', 'Kapitel 3', 'Ünder', 'Ünder', '$& $1', '*', '"Who?"', 'x'.repeat(300)), fc.string({ unit: 'grapheme', minLength: 1, maxLength: 30 }).filter(s => /\S/.test(s)));

const FRONT = '---\ntags: sea\n---\n';   // properties, as Obsidian writes them

/** Everything a chapter owns, each marked with whose it is. */
const STORES = {
  'inkwright/mature.json': { put: (p, k) => v => ({ version: 1, files: { ...v?.files, [p]: k % 2 ? 'sexual' : 'suggestive' } }), all: v => Object.entries(v?.files || {}).map(([p, x]) => [p, x]), of: k => (k % 2 ? 'sexual' : 'suggestive'), deleted: true },
  'inkwright/revision.json': { put: (p, k) => v => ({ ...v, version: 1, done: { threads: { ...v?.done?.threads, [p]: `sha${k}` } } }), all: v => Object.entries(v?.done?.threads || {}), of: k => `sha${k}` },
  'inkwright/whereabouts.json': { put: (p, k) => v => ({ version: 1, chapters: { ...v?.chapters, [p]: [{ at: k }] } }), all: v => Object.entries(v?.chapters || {}).map(([p, x]) => [p, x[0].at]), of: k => k, deleted: true },
  'inkwright/chapter-revisions.json': { put: (p, k) => v => ({ version: 1, chapters: { ...v?.chapters, [p]: { id: `r${k}`, before: 'a', after: 'b' } } }), all: v => Object.entries(v?.chapters || {}).map(([p, x]) => [p, x.id]), of: k => `r${k}`, deleted: true },
  'author-notes.json': { put: (p, k) => v => ({ ...v, chapters: { ...v?.chapters, [p]: { before: `n${k}` } } }), all: v => Object.entries(v?.chapters || {}).map(([p, x]) => [p, x.before]), of: k => `n${k}`, deleted: true },
  'schedule.json': { put: (p, k) => v => ({ ...v, posted: { ...v?.posted, [p]: `2026-01-0${k + 1}` } }), all: v => Object.entries(v?.posted || {}), of: k => `2026-01-0${k + 1}` },
  'annotations.json': { put: (p, k) => v => [...(v || []), { path: p, id: k }], all: v => (v || []).map(a => [a.path, a.id]), of: k => k, deleted: true },
  'chapter-log.json': { put: (p, k) => v => [...(v || []), { path: p, number: k }], all: v => (v || []).map(a => [a.path, a.number]), of: k => k, deleted: true },
  'roadmap.json': { put: (p, k) => v => ({ version: 1, links: [], nodes: [...(v?.nodes || []), { id: `e${k}`, kind: 'event', title: 'E', chapter: p }], mapped: { ...v?.mapped, [p]: `m${k}` } }), all: v => (v?.nodes || []).map(n => [n.chapter, n.id]), of: k => `e${k}`, deleted: true },
};

test('random round: a chapter that is renamed or deleted keeps its text, its history and all that belongs to it', () => {
  fc.assert(fc.property(fc.array(fc.record({ i: fc.nat(2), title: fc.option(fc.oneof({ weight: 3, arbitrary: title }, { weight: 2, arbitrary: fc.constantFrom('+.', '+…', '+?', '+ ', 'case') }), { freq: 5 }) }), { minLength: 1, maxLength: 7 }), steps => {
    const n = fresh(), at = {}, now = {}, dead = new Set();
    for (let k = 0; k < 3; k++) {
      now[k] = `Day ${k}`; at[k] = `Chapters/0${k + 1} Day ${k}.md`;
      n.write(at[k], `${k === 1 ? FRONT : k === 2 ? '\n' : ''}# Day ${k}\n\nText of ${k}.\n`);
      for (const [f, s] of Object.entries(STORES)) n.store(f, s.put(at[k], k)(n.load(f, null)));
    }
    for (const s of steps) {
      if (dead.has(s.i)) continue;
      if (s.title === null) { at[s.i] = n.removeChapter(at[s.i]); dead.add(s.i); continue; }
      // the old title with a little more, as people correct one: it can come out as the same file name
      const to = s.title === 'case' ? now[s.i].toUpperCase() : /^\+./.test(s.title) ? now[s.i] + s.title.slice(1) : s.title;
      try { at[s.i] = n.renameChapter(at[s.i], to); now[s.i] = to.replace(/[\r\n\u2028\u2029]+/g, ' '); } catch (e) { assert.match(e.message, /already exists/); continue; }
      const text = n.read(at[s.i]);
      if (s.i === 1) assert.ok(text.startsWith(FRONT), 'the properties stay on top');
      assert.deepEqual(text.match(/^#[^\n]*/gm), [`# ${now[s.i]}`], 'one heading: the title that was typed');
    }
    assert.deepEqual(n.chapterPaths().slice().sort(), Object.entries(at).filter(([k]) => !dead.has(Number(k))).map(([, p]) => p).sort());
    for (const [k, p] of Object.entries(at)) {
      assert.match(n.read(p), new RegExp(`Text of ${k}\\.`));
      assert.ok(n.versions().filter(v => v.path === p).length >= 1, 'its history');
    }
    for (const [f, s] of Object.entries(STORES)) {
      const want = Object.entries(at).filter(([k]) => s.deleted || !dead.has(Number(k))).map(([k, p]) => `${p} ${s.of(Number(k))}`).sort();
      assert.deepEqual(s.all(n.load(f, null)).map(([p, v]) => `${p} ${v}`).sort(), want, f);
    }
  }), { numRuns: 25 });
}, 120000);

test('random round: undo to the start and forward again gives the same files, byte for byte', () => {
  const file = fc.constantFrom('a.json', 'b.json', 'dir/x.json', 'dir/y.md');
  fc.assert(fc.property(fc.array(fc.record({ file, text: fc.option(fc.string({ maxLength: 12 }), { freq: 4 }), page: fc.constantFrom('one', 'two') }), { maxLength: 14 }), steps => {
    const n = fresh(), kind = page => ({ pages: [page], files: ['.margin/t/a.json', '.margin/t/b.json', '.margin/t/dir/'], about: () => ({ says: 'x' }) });
    const u = new Undo({ steps: { one: kind('one'), two: kind('two') } }), all = () => Object.fromEntries(['a.json', 'b.json', 'dir/x.json', 'dir/y.md'].map(f => [f, fs.existsSync(n.abs(`.margin/t/${f}`)) ? fs.readFileSync(n.abs(`.margin/t/${f}`), 'utf8') : null]));
    const before = [all()];
    for (const s of steps) {
      const done = u.start(n, s.page, []), p = n.abs(`.margin/t/${s.file}`);
      if (s.text === null) fs.rmSync(p, { force: true }); else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s.text); }
      if (done()) before.push(all());
    }
    const last = () => u.done.at(-1), next = () => u.undone.at(-1);
    for (let i = before.length - 2; i >= 0; i--) { u.go(n, { id: last().id }); assert.deepEqual(all(), before[i]); }
    assert.equal(u.done.length, 0);
    for (let i = 1; i < before.length; i++) { u.go(n, { id: next().id, again: true }); assert.deepEqual(all(), before[i]); }
  }), { numRuns: 40 });
}, 60000);

test('random round: whatever is clicked in the draft review, no version is lost and only what is accepted lands', () => {
  const part = fc.constantFrom('s1b1', 's1b2', 's2b1');
  const act = fc.oneof(
    fc.record({ do: fc.constant('add'), part: fc.constant('s1b1') }), fc.record({ do: fc.constant('add'), part }), fc.record({ do: fc.constant('pick'), part, i: fc.nat(5) }), fc.record({ do: fc.constant('decide'), part, as: fc.constantFrom('accepted', 'rejected', 'pending') }),
    fc.record({ do: fc.constant('tidy'), part: fc.option(part), back: fc.boolean() }), fc.record({ do: fc.constant('keep'), part, i: fc.nat(2) }), fc.record({ do: fc.constant('all'), as: fc.constantFrom('accepted', 'rejected') }));
  fc.assert(fc.property(fc.array(act, { maxLength: 25 }), acts => {
    const n = fresh(), made = { s1b1: ['T1.'], s1b2: ['T2.'], s2b1: ['T3.'] };
    let c = 3;
    const id = staging.stage(n, { title: 'D', model: 'm', scenes: [{ summary: 'a', mature: 'none', beats: [{ text: 'T1.', words: 1 }, { text: 'T2.', words: 1 }] }, { summary: 'b', mature: 'none', beats: [{ text: 'T3.', words: 1 }] }] });
    const beats = () => staging.get(n, id).scenes.flatMap(s => s.beats);
    for (const a of acts) {
      try {
        if (a.do === 'add') { const text = `T${++c}.`; staging.addVersion(n, id, a.part, { text, words: 1, model: 'm' }); made[a.part].push(text); }
        if (a.do === 'pick') staging.pick(n, id, a.part, a.i);
        if (a.do === 'decide') staging.decide(n, id, a.part, a.as);
        if (a.do === 'tidy') staging.tidy(n, id, { beat: a.part ?? undefined, back: a.back });
        if (a.do === 'keep') { staging.pick(n, id, a.part, a.i); staging.decide(n, id, a.part, 'accepted'); staging.tidy(n, id, { beat: a.part }); }
        if (a.do === 'all') staging.decideAll(n, id, a.as);
      } catch (e) { assert.ok(['BAD_DRAFT', 'DRAFT_FULL'].includes(e.code), e.stack); }
      for (const b of beats()) {
        const now = b.versions || [{ text: b.text }], kept = [...(b.aside?.before || []), ...now, ...(b.aside?.after || [])].map(v => v.text);
        assert.deepEqual(kept.slice().sort(), made[b.id].slice().sort(), 'every version is still there');
        assert.equal(now[b.pick || 0].text, b.text, 'the one on screen is the one that counts');
      }
    }
    for (const b of beats()) if (b.decision === 'pending') staging.decide(n, id, b.id, 'rejected');
    const yes = beats().filter(b => b.decision === 'accepted').map(b => b.text);
    if (!yes.length) return assert.throws(() => staging.land(n, id), e => e.code === 'DRAFT_EMPTY');
    const text = n.read(staging.land(n, id).file);
    assert.deepEqual(text.match(/T\d+\./g), yes);
  }), { numRuns: 25 });
}, 120000);

test('random round: the story order holds every event once, and every "before" and "after" that can be followed', () => {
  const id = fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'), chapters = ['1', '2', '3'];
  const happens = fc.dictionary(id, fc.record({ how: fc.constantFrom('before', 'after', 'with'), to: fc.oneof(id, fc.constantFrom(null, 'gone')) }).filter(h => h.to !== null || h.how === 'before'));
  fc.assert(fc.property(fc.array(fc.record({ id, chapter: fc.option(fc.constantFrom('1', '2', '3', 'other')) }), { maxLength: 6 }), happens, (list, h) => {
    const nodes = [...new Map(list.map(e => [e.id, { ...e, kind: 'event', title: e.id }])).values()], r = order.arrange({ nodes, links: [] }, chapters, h);
    assert.deepEqual([...r.placed.map(p => p.id), ...r.unplaced].sort(), nodes.map(n => n.id).sort());
    const rank = new Map(r.placed.map(p => [p.id, p.rank]));
    r.placed.forEach((p, i) => i && assert.ok(p.rank >= r.placed[i - 1].rank));
    for (const p of r.placed) {
      const w = h[p.id];
      if (!p.moved || !w || w.to === null) continue;
      const to = rank.get(w.to);
      assert.ok(w.how === 'with' ? p.rank === to : w.how === 'before' ? p.rank < to : p.rank > to, `${p.id} ${w.how} ${w.to}: ${JSON.stringify(r.placed)}`);
    }
  }), { numRuns: 1500 });
});

test('random round: a scene that is moved is in one chapter, and no other scene changes', () => {
  fc.assert(fc.property(fc.array(fc.record({ from: fc.integer({ min: 1, max: 5 }), to: fc.integer({ min: 1, max: 5 }), index: fc.integer({ min: -1, max: 3 }) }), { maxLength: 12 }), moves => {
    const n = fresh(); n.write('Chapters/01 A.md', '# A\n\nText.');
    n.store('inkwright/outline.json', { version: 2, total: 5, chapters: [1, 2, 3, 4, 5].map(k => ({ number: k, title: `C${k}`, scenes: [1, 2, 3].map(s => ({ title: `S${k}${s}` })) })) });
    const titles = () => outline.load(n).chapters.flatMap(c => (c.scenes || []).map(s => s.title)).sort(), all = titles();
    for (const m of moves) try { scenes.move(n, m); } catch (e) { assert.ok(['OUTLINE_NONE', 'OUTLINE_FULL'].includes(e.code) || /already in that chapter/.test(e.message), e.stack); }
    assert.deepEqual(titles(), all);
  }), { numRuns: 20 });
}, 60000);

test('random round: a manuscript is cut into chapters without losing a line', () => {
  const line = fc.oneof(fc.constantFrom('', '', '# One', '# Two', '## Part', '#Tag', 'Chapter 1', 'Chapter 2: The Ledger', 'CHAPTER IV', 'Prologue', 'Chapter one was long.', '* * *', '---', '\t', '  indented', '```', '# '), fc.string({ maxLength: 20 }).map(s => s.replace(/[\r\n]/g, ' ')));
  fc.assert(fc.property(fc.array(line, { maxLength: 30 }), fc.constantFrom('\n', '\r\n'), (lines, nl) => {
    const got = importer.split(lines.join(nl), 'My Book.txt'), words = s => s.replace(/^#+/gm, '').match(/\S+/g) || [];
    const shown = s => s.replace(/^(\d+)\\([.)])(?=\s|$)/gm, '$1$2');   // "2025. A new year." is kept as "2025\.", or it would become a list
    const bag = list => { const m = {}; for (const w of list) m[w] = (m[w] || 0) + 1; return m; };
    const had = bag(words(shown(lines.join('\n')))), have = bag(got.flatMap(c => [...words(c.title), ...words(shown(c.text))]));
    for (const c of got) { assert.ok(c.title.trim()); assert.ok(c.text.trim()); }
    // a heading without any text under it (a part page, a table of contents) is left out on purpose
    const bare = bag(lines.filter(l => /^#|^(chapter|prologue)/i.test(l.trim())).flatMap(l => words(shown(l))));
    for (const [w, k] of Object.entries(had)) assert.ok((have[w] || 0) + (bare[w] || 0) >= k, `lost “${w}”`);
  }), { numRuns: 1500, examples: [[['0\\)'], '\n']] });   // the example: a manuscript that has the sign "\" itself
});
