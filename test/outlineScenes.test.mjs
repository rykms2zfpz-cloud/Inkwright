// The scenes of a planned chapter (ADR 121): worked out from the outline, kept in it, and followed by every writer.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const ol = require('../electron/core/outline.cjs'), sc = require('../electron/core/outlineScenes.cjs'), director = require('../electron/core/director.cjs'), pipeline = require('../electron/core/pipeline.cjs');
const { createNovel } = require('../electron/core/novel.cjs');

const S = (title, more = {}) => ({ title, summary: `${title} happens.`, pov: 'Mara', place: 'Lamp room, night', cast: ['Mara', 'Teo'], goal: 'the truth', conflict: 'he lies', turn: 'she knows', steps: ['She asks.', 'He lies.', 'She sees the wound.'], ...more });
const ch = (number, more = {}) => ({ number, title: `T${number}`, summary: `Sum ${number}.`, happens: [`event ${number}`], purpose: '', ...more });
function make(follow = false) {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-scenes-')));
  novel.store('setup.json', { title: 'The Keeper', values: {}, lists: {} });
  novel.writeData('brief.md', '# Brief\n\nPOV: Mara, close third.');
  novel.write('Chapters/01 Storm.md', '# Storm\n\nMara watched the sea.');
  ol.save(novel, { version: 2, story: { text: 'Mara hides Teo.', rev: 1 }, arcs: [], chapters: [ch(1, { written: true }), ch(2), ch(3), ch(4)], follow, total: 4 });
  return novel;
}
const of = (novel, n) => ol.load(novel).chapters.find(c => c.number === n);

describe('scenes in the story outline', () => {
  it('moves a scene to another planned chapter: last there, not ticked, and each chapter keeps its own warning', () => {
    const novel = make();
    sc.set(novel, 2, [S('A'), S('B', { done: true })]); sc.set(novel, 3, [S('C')]);
    ol.edit(novel, 3, { summary: 'Changed.' });
    expect(sc.stale(ol.load(novel))).toEqual([3]);
    sc.move(novel, { from: 2, index: 1, to: 3 });
    expect([of(novel, 2), of(novel, 3)].map(c => c.scenes.map(s => [s.title, !!s.done]))).toEqual([[['A', false]], [['C', false], ['B', false]]]);
    expect(sc.stale(ol.load(novel))).toEqual([3]);
    sc.move(novel, { from: 2, index: 0, to: 4, scene: { ...S('A'), title: 'A2' } });
    expect(of(novel, 2)).not.toHaveProperty('scenes');
    expect(of(novel, 2)).not.toHaveProperty('scenesFrom');
    expect(of(novel, 4).scenes[0].title).toBe('A2');
    expect(sc.stale(ol.load(novel))).toEqual([3]);
  });

  it('keeps a scene that has a goal or a place but no title yet', () => {
    const novel = make();
    sc.set(novel, 2, [{ goal: 'the truth', place: 'Lamp room' }, { cast: ['Mara'] }, { title: '  ' }]);
    expect(of(novel, 2).scenes).toEqual([{ goal: 'the truth', place: 'Lamp room' }, { cast: ['Mara'] }]);
  });

  it('a tick or another order keeps the warning and who made them; a changed text is the author’s and up to date', () => {
    const novel = make();
    sc.set(novel, 2, [S('A'), S('B')], 'claude'); ol.edit(novel, 2, { summary: 'Changed.' });
    sc.set(novel, 2, [S('B'), S('A', { done: true })]);
    expect([sc.stale(ol.load(novel)), of(novel, 2).scenesBy, of(novel, 2).scenes.map(s => [s.title, !!s.done])]).toEqual([[2], 'claude', [['B', false], ['A', true]]]);
    sc.set(novel, 2, [S('B2'), S('A', { done: true })]);
    expect([sc.stale(ol.load(novel)), of(novel, 2).scenesBy]).toEqual([[], 'you']);
  });

  it('says so when a ninth scene does not fit', () => {
    const novel = make(), nine = Array.from({ length: 9 }, (_, i) => S(`S${i}`));
    expect(() => sc.set(novel, 2, nine)).toThrow(/8 scenes/);
    expect(of(novel, 2).scenes).toBeUndefined();
  });

  it('refuses a move that would lose a scene, and changes nothing', () => {
    const novel = make();
    sc.set(novel, 2, [S('A')]); sc.set(novel, 3, Array.from({ length: 8 }, (_, i) => S(`C${i}`)));
    const before = JSON.stringify(ol.load(novel).chapters);
    expect(() => sc.move(novel, { from: 2, index: 0, to: 3 })).toThrow(/already has 8/);
    expect(() => sc.move(novel, { from: 2, index: 0, to: 1 })).toThrow(/still to be written/);
    expect(() => sc.move(novel, { from: 2, index: 0, to: 9 })).toThrow(/still to be written/);
    expect(() => sc.move(novel, { from: 2, index: 0, to: 2 })).toThrow(/already in that chapter/);
    expect(() => sc.move(novel, { from: 2, index: 5, to: 4 })).toThrow(/not in the outline any more/);
    expect(JSON.stringify(ol.load(novel).chapters)).toBe(before);
  });

  it('works out the next chapters one by one, each knowing the scenes of the one before, and leaves the rest alone', async () => {
    const novel = make(), prompts = [];
    const numbers = sc.pick(ol.load(novel), { from: 2, most: 2 });
    expect(numbers).toEqual([2, 3]);
    await sc.make(novel, { plan: 'P', bible: 'B', words: 3000, numbers, written: [] }, { by: 'claude', ask: async o => { prompts.push(o.prompt); return { scenes: [S(`Scene for ${prompts.length}`)] }; } });
    expect(of(novel, 2)).toMatchObject({ title: 'T2', happens: ['event 2'], scenesBy: 'claude', scenes: [{ title: 'Scene for 1', steps: ['She asks.', 'He lies.', 'She sees the wound.'] }] });
    expect(prompts[1]).toContain('Its scenes:\nScene 1: Scene for 1.');
    expect(prompts[0]).toMatch(/about 3,000 words, so 2–3 scenes/);
    expect(of(novel, 4).scenes).toBeUndefined();
    expect(sc.pick(ol.load(novel), { from: 2, most: 5 })).toEqual([4]);
    expect(sc.pick(ol.load(novel), { from: 2, numbers: [1, 2] })).toEqual([2]);   // asked for again; a written one never
  });
  it('stopping keeps the chapters that are done; a wrong number of scenes is asked for once more', async () => {
    const novel = make(), stop = new AbortController();
    await expect(sc.make(novel, { plan: 'P', words: 3000, numbers: [2, 3] }, { by: 'x', signal: stop.signal, ask: async () => ({ scenes: [S('A')] }), onProgress: () => stop.abort() })).rejects.toMatchObject({ cancelled: true });
    expect(of(novel, 2).scenes).toHaveLength(1);
    let n = 0;
    await sc.make(novel, { plan: 'P', words: 3000, numbers: [3], count: 2 }, { by: 'x', ask: async () => (++n === 1 ? { scenes: [S('A')] } : { scenes: [S('A'), S('B')] }) });
    expect(of(novel, 3).scenes).toHaveLength(2);
  });
  it('keeps the author’s edits clean, takes scenes away, and marks them when the chapter changes', () => {
    const novel = make();
    sc.set(novel, 2, [S('A', { extra: 'x', steps: ['one', '', 'two'], done: true }), {}, S('B')]);
    expect(of(novel, 2).scenes.map(s => [s.title, s.steps.length, s.done, s.extra])).toEqual([['A', 2, true, undefined], ['B', 3, undefined, undefined]]);
    expect(sc.stale(ol.load(novel))).toEqual([]);
    ol.edit(novel, 2, { summary: 'Something else.' });
    expect(of(novel, 2).scenes).toHaveLength(2);
    expect(sc.stale(ol.load(novel))).toEqual([2]);
    sc.set(novel, 2, []);
    expect(of(novel, 2)).not.toHaveProperty('scenes');
    expect(() => sc.set(novel, 9, [S('A')])).toThrow('not in the story outline');
  });
});

describe('writers and the scenes', () => {
  const card = s => ({ summary: s, cast: ['Mara'], mature: 'none', words: 1000, beats: [{ goal: 'a', words: 500 }, { goal: 'b', words: 500 }] });
  const run = async (novel, plans) => {
    const asked = [];
    const r = await director.draftChapter(novel, {}, { model: 'mistral-nemo:12b', helper: async () => ({ minorRisk: 'none' }), write: async () => 'Mara waited by the lamp. '.repeat(100),
      direct: async o => { if (o.guard.purpose === 'canon-check') return { conflicts: [] }; asked.push(o); return { title: 'T', scenes: plans[Math.min(asked.length, plans.length) - 1].map(card) }; } });
    return { r, asked };
  };
  it('a chapter with scenes is followed by the local writer even while the outline is off', async () => {
    const novel = make(false);
    expect(ol.guide(novel, 2)).toBeNull();
    sc.set(novel, 2, [S('The question'), S('The lie')]);
    const { r, asked } = await run(novel, [['only one'], ['one', 'two']]);
    expect(asked).toHaveLength(2);
    expect(asked[0].prompt).toContain('Scene 2: The lie. The lie happens.');
    expect(asked[0].prompt).toContain('Step by step: She asks. → He lies.');
    expect(asked[0].prompt).toContain('exactly one scene card for each of them');
    expect(asked[0].schema.properties.scenes).toMatchObject({ minItems: 2, maxItems: 2 });
    expect(r.scenes).toHaveLength(2);
    expect(r.canonRisks.join(' ')).not.toContain('your outline has');
  });
  it('says so in the review when the plan still has another number of scenes', async () => {
    const novel = make();
    sc.set(novel, 2, [S('A'), S('B')]);
    const { r } = await run(novel, [['only one']]);
    expect(r.canonRisks[0]).toBe('the plan has 1 scene, your outline has 2: check that nothing is missing');
  });
  it('Claude gets the scenes too', () => {
    const novel = make();
    sc.set(novel, 2, [S('The question')]);
    const info = pipeline.nextInfo ? pipeline.nextInfo(novel) : null;
    expect(ol.guideText(ol.guide(novel, 2))).toContain('THE SCENES OF THIS CHAPTER, WORKED OUT BY THE AUTHOR');
    if (info) expect(info.card).toMatchObject({ outline: true, title: 'T2' });
  });
});
