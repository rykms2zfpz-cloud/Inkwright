// Body sliders moved in Studio come back into the sheet (step 5.4, ADR 095).
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { applySliders } = require('../electron/studio/sliders.cjs');
const { bodyConstraints } = require('../electron/studio/metahuman.cjs');
const { createLink } = require('../electron/studio/link.cjs');
const S = require('../electron/builders/schemas.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const race = lib.races.get('high-elf');
const elf = (body = {}) => S.CharacterSheet.parse({ schemaVersion: 1, id: 'e', name: 'E', sex: 'female', ancestry: [{ race: 'high-elf', share: 1 }], body });
/** Moves sliders the way Studio reports them. */
const move = (sheet, changes) => { const values = { ...bodyConstraints(sheet, race), ...changes }; return { next: S.CharacterSheet.parse(applySliders(sheet, race, changes, values)), values }; };

describe('sliders moved in Studio', () => {
  it.each([['another height', { Height: 171.3 }], ['muscle and fat', { Muscularity: 0.6, Fat: -0.8 }], ['past what the sheet can say', { Muscularity: -2.6, Fat: 7 }], ['waist and the sex axis', { Waist: 71.5, 'Masculine/Feminine': 0.4 }], ['all at once', { Height: 150, Waist: 60, Fat: 1 }]])('%s: sent again, the character looks as it was left', (_, changes) => {
    for (const body of [{}, { heightCm: 190, weightKg: 70 }, { heightCm: 180, metahuman: { Waist: 80, Height: 181, Fat: 1 } }]) {
      const { next, values } = move(elf(body), changes);
      const again = bodyConstraints(next, race);
      for (const [k, v] of Object.entries(values)) expect(Math.abs(again[k] - v), k).toBeLessThanOrEqual(0.05);
    }
  });

  it('height, muscle and fat become the sheet\'s own fields; only what differs is pinned', () => {
    const { next } = move(elf(), { Waist: 71.5 });
    expect(next.body.metahuman).toEqual({ Waist: 71.5 }); expect(next.body.heightCm).toBeUndefined();
    const { next: b } = move(elf(), { Muscularity: 0.6 });
    expect(b.body.muscle).toBe(0.45); expect(b.body.metahuman ?? {}).toEqual({});
    expect(move(elf(), { Height: 171.3 }).next.body.heightCm).toBe(171.3);
  });

  it('ignores sliders and values Inkwright does not know', () => {
    const s = elf();
    expect(applySliders(s, race, { Nose: 3 }, { Nose: 3 })).toBe(s);
    expect(applySliders(s, race, { Waist: NaN }, {})).toBe(s);
    expect(applySliders(s, null, { Height: 160 }).body.heightCm).toBe(160);
  });

  it('is saved once the slider stands still, or before a choice reshapes the body', async () => {
    let sheet = elf(); const calls = [], saves = [], moves = [], picks = [];
    const link = createLink({
      call: async (fn, p) => { calls.push(fn); return fn === 'poll_changes' ? moves.shift() ?? { changes: {} } : fn === 'poll_choices' ? { choices: picks.shift() ?? null } : { p }; },
      load: () => sheet, save: s => { sheet = S.CharacterSheet.parse(s); saves.push(sheet.body.metahuman); return { sheet }; }, preview: () => ({ stats: {} }), payload: s => s, race: () => race, timers: { set: () => 1, clear: () => {} },
    });
    await link.start('e');
    const at = w => ({ changes: { Waist: w }, values: { ...bodyConstraints(sheet, race), Waist: w } });
    moves.push(at(70), at(72));
    await link.tick(); await link.tick();
    expect(saves).toEqual([]);
    await link.tick(); await link.tick();
    expect(saves).toEqual([{ Waist: 72 }]);
    expect(calls.at(-3)).toBe('show_stats');        // the panel is told; the body is not sent again
    moves.push(at(74)); picks.push({ sex: 'male' });
    await link.tick();
    expect(saves[1]).toEqual({ Waist: 74 });
    expect(sheet).toMatchObject({ sex: 'male', body: { metahuman: { Waist: 74 } } });
  });

  it('a Studio that cannot answer about sliders stays linked and is not asked for ever', async () => {
    let asked = 0;
    const link = createLink({ call: async fn => { if (fn === 'poll_changes') { asked++; throw new Error('old Studio'); } return { choices: null }; }, load: () => elf(), save: s => ({ sheet: s }), preview: () => ({ stats: {} }), payload: s => s, timers: { set: () => 1, clear: () => {} } });
    await link.start('e');
    for (let i = 0; i < 12; i++) await link.tick();
    expect(asked).toBe(3);
    expect(link.linked).toBe('e');
  });
});
