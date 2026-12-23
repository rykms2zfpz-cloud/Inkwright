// M15 14b (ADR 056): choices made in Studio's panel become the saved sheet, checked like the Cast view, and the
// stats go back. The chimera example from the Cast view's e2e test (test/e2e/chimera.e2e.mjs) must give the same sheet
// and the same numbers when it is built in Studio.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const C = require('../electron/studio/choices.cjs');
const { createLink } = require('../electron/studio/link.cjs');
const sheets = require('../electron/builders/sheets.cjs');
const { createNovel } = require('../electron/core/novel.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

// The vessel as the Cast view makes it at first: a new female character, human by default
const NEW = { schemaVersion: 1, id: 'the-vessel', name: 'The vessel', aliases: [], sex: 'other', age: 18, role: '', ancestry: [{ race: 'human', share: 1 }], look: {}, traits: [], handicaps: [], relations: [], notes: '' };
// What the author picks in Studio's panel
const PICKED = {
  sex: 'female',
  races: [{ race: 'homunculus', share: 0.4 }, { race: 'high-elf', share: 0.2 }, { race: 'dragonkin', share: 0.2 }, { race: 'beastkin-cat', share: 0.2 }],
  regions: { torso: 'homunculus', organs: 'homunculus', channels: 'homunculus', head: 'high-elf', eyes: 'high-elf', ears: 'high-elf', arms: 'dragonkin', blood: 'dragonkin', legs: 'beastkin-cat', tail: 'beastkin-cat' },
  soulRace: null, overlays: ['soulless-vessel', 'reincarnated'], integration: 0,
};
const FRESH = { STR: 9.2, AGI: 9.9, VIT: 9.1, INT: 11, WIS: 11, PER: 8.1, CHA: 10, MAN: 9.7 };   // the e2e test's numbers
const GROWN = { STR: 11.4, AGI: 12.2, VIT: 11.3, PER: 10, MAN: 12 };

function fakeStudio() {
  const calls = [], queue = [], moves = [];
  return {
    calls, queue, moves,
    call: async (fn, payload) => { calls.push({ fn, payload }); if (fn === 'poll_choices') return { choices: queue.shift() ?? null }; if (fn === 'poll_changes') return moves.shift() ?? { changes: {}, values: {} }; return {}; },
  };
}
function setup() {
  const novel = createNovel(fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-studio-')));
  sheets.save(novel, NEW, lib);
  const studio = fakeStudio();
  const saved = [];
  const link = createLink({
    call: studio.call, load: id => sheets.get(novel, id), save: s => sheets.save(novel, s, lib),
    preview: s => sheets.preview(novel, s, null, lib), payload: s => ({ sheet: s }), onSaved: id => saved.push(id),
    timers: { set: () => 1, clear: () => {} },
  });
  return { novel, studio, link, saved };
}
const round1 = s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Math.round(v * 10) / 10]));

describe('choices in Studio (M15 14b)', () => {
  it('the chimera example built in Studio saves the Cast view test\'s sheet and shows its numbers', async () => {
    const { novel, studio, link, saved } = setup();
    expect((await link.start('the-vessel')).choices).toMatchObject({ sex: 'other', races: [{ race: 'human', share: 1 }] });
    expect(studio.calls[0].payload.panel.open).toBe(true);

    studio.queue.push(PICKED);
    await link.tick();
    const sheet = sheets.get(novel, 'the-vessel');
    expect(sheet.ancestry.map(a => [a.race, a.regions.sort()])).toEqual([
      ['homunculus', ['channels', 'organs', 'torso']], ['high-elf', ['ears', 'eyes', 'head']], ['dragonkin', ['arms', 'blood']], ['beastkin-cat', ['legs', 'tail']]]);
    expect(sheet.soul.race).toBeNull();
    expect(sheet.overlays).toEqual(['soulless-vessel', 'reincarnated']);
    expect(round1(sheets.preview(novel, sheet, null, lib).stats)).toMatchObject(FRESH);
    expect(saved).toEqual(['the-vessel']);
    // The body changed, so Studio reshapes it, and the panel gets the stats
    const shown = studio.calls.at(-1);
    expect(shown.fn).toBe('apply_sheet');
    expect(shown.payload.panel.stats).toMatch(/^STR 9\.2 {2}Strength/m);
    expect(shown.payload.panel.stats).toMatch(/Body not yet integrated/);

    // Integration only changes stats: no reshape, just the numbers
    studio.queue.push({ ...PICKED, integration: 1 });
    await link.tick();
    expect(studio.calls.at(-1).fn).toBe('show_stats');
    expect(round1(sheets.preview(novel, sheets.get(novel, 'the-vessel'), null, lib).stats)).toMatchObject(GROWN);
    expect(sheets.get(novel, 'the-vessel').integration).toBe(1);
  });

  it('a change the rules refuse is not saved; the panel says why and gets the saved choices back', async () => {
    const { novel, studio, link } = setup();
    await link.start('the-vessel');
    studio.queue.push({ races: [{ race: 'no-such-race', share: 1 }] });
    await link.tick();
    const last = studio.calls.at(-1);
    expect(last.fn).toBe('show_stats');
    expect(last.payload.error).toMatch(/^Not saved: /);
    expect(last.payload.choices.races).toEqual([{ race: 'human', share: 1 }]);
    expect(sheets.get(novel, 'the-vessel').ancestry[0].race).toBe('human');
  });

  it('a choice in Studio keeps what was saved in the Cast view after the link began', async () => {
    const { novel, studio, link } = setup();
    await link.start('the-vessel');
    sheets.save(novel, { ...sheets.get(novel, 'the-vessel'), notes: 'written in the Cast view' }, lib);
    studio.queue.push({ sex: 'female' });
    await link.tick();
    expect(sheets.get(novel, 'the-vessel')).toMatchObject({ sex: 'female', notes: 'written in the Cast view' });
  });

  it('nothing to do when the author changed nothing; a Studio that stops answering unlinks', async () => {
    const { studio, link } = setup();
    const stops = [];
    await link.start('the-vessel');
    const n = studio.calls.length;
    await link.tick();
    expect(studio.calls.slice(n).map(c => c.fn)).toEqual(['poll_choices', 'poll_changes']);
    const dead = createLink({ call: async fn => { if (fn === 'poll_choices') throw new Error('down'); return {}; }, load: () => NEW, save: s => ({ sheet: s }), preview: () => ({ stats: {} }), payload: s => s, onStop: r => stops.push(r), timers: { set: () => 1, clear: () => {} } });
    await dead.start('x');
    for (let i = 0; i < 10; i++) await dead.tick();
    expect(dead.linked).toBeNull();
    expect(stops[0]).toMatch(/stopped answering/);
  });

  it('applyChoices keeps the rest of the sheet, merges a race picked twice and drops regions of races not in the list', () => {
    const sheet = { ...NEW, traits: ['keen-senses'], notes: 'kept', ancestry: [{ race: 'human', share: 1, regions: [], note: 'kept too' }] };
    const out = C.applyChoices(sheet, { races: [{ race: 'human', share: 0.5 }, { race: 'human', share: 0.25 }, { race: 'high-elf', share: 0.25 }], regions: { head: 'high-elf', tail: 'dragonkin', nose: 'human' } });
    expect(out.traits).toEqual(['keen-senses']);
    expect(out.notes).toBe('kept');
    expect(out.ancestry).toEqual([{ race: 'human', share: 0.75, regions: [], note: 'kept too' }, { race: 'high-elf', share: 0.25, regions: ['head'] }]);
    expect(C.applyChoices(sheet, { integration: 7 }).integration).toBe(1);
    expect(C.fromSheet(C.applyChoices(sheet, PICKED)).regions).toEqual(PICKED.regions);
  });

  it('only sex, races, regions and parts reshape the body', () => {
    const a = C.applyChoices(NEW, PICKED);
    expect(C.reshapes(a, C.applyChoices(a, { integration: 0.5, overlays: [] }))).toBe(false);
    expect(C.reshapes(a, C.applyChoices(a, { sex: 'male' }))).toBe(true);
    expect(C.reshapes(a, C.applyChoices(a, { regions: { ...PICKED.regions, tail: 'dragonkin' } }))).toBe(true);
    expect(C.reshapes(a, C.applyChoices(a, { parts: ['long-elf-ears'] }))).toBe(true);
  });

  it('the panel library lists races, overlays, parts and body regions by name', () => {
    const p = C.panelLibrary(lib);
    expect(p.races.find(r => r.id === 'high-elf').name).toBe('High elf');
    expect(p.overlays.length).toBe(lib.overlays.size);
    const region = id => p.parts.find(x => x.id === id).region;   // what a click on the part paints
    expect([region('ram-horns'), region('cat-tail'), region('bat-wings'), region('horse-body'), region('hooves')]).toEqual(['horns', 'tail', 'wings', 'legs', 'feet']);
    expect(p.parts.every(x => C.REGIONS.includes(x.region))).toBe(true);
    expect(p.parts.length).toBe(lib.parts.size);
    expect(p.regions).toContain('channels');
  });
});
