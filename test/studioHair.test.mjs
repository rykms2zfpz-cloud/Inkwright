import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const H = require('../electron/studio/hair.cjs');
const { applyPayload } = require('../electron/studio/bridge.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();
const hair = (look, o = {}, race = null, parts = []) => H.hairFor({ sex: 'female', look, ...o }, race, parts);

describe('hair in Studio (ADR 103)', () => {
  it('takes colour and style from the hair words', () => {
    const h = hair({ hair: 'long red' });
    expect(h.slots.Hair).toBe('WI_Hair_L_Straight');
    expect([h.color.Melanin, h.color.Redness, h.color.Whiteness]).toEqual(H.NATURAL.red);
    expect(h.dye).toBeNull();
    expect(hair({ hair: 'short curly black' }).slots.Hair).toBe('WI_Hair_S_Coil');
    expect(hair({ hair: 'dark brown' }).color.Melanin).toBe(0.9);
    expect(hair({ hair: 'Platinum blond' }).color.Melanin).toBe(0.2);
    expect(hair({ hair: 'blue' })).toMatchObject({ color: { Melanin: 0, Whiteness: 0 }, dye: '#2060d0' });
  });

  it('reads the look, and only what it says about hair', () => {
    expect(hair({ description: 'Tall, with long legs and short hair.' }).slots.Hair).toBe('WI_Hair_S_Casual');
    expect(hair({ description: 'Short and stout, long, dark brown hair.' })).toMatchObject({ slots: { Hair: 'WI_Hair_L_Straight' }, color: { Melanin: 0.9 } });
    expect(hair({ description: 'She wears a red coat. Grey eyes, black hair in a braid.' })).toMatchObject({ slots: { Hair: 'WI_Hair_M_TwistedBraids' }, color: { Melanin: 1 } });
    expect(hair({ hair: 'silver', description: 'A ponytail.' })).toMatchObject({ slots: { Hair: 'WI_Hair_S_LowPonytail' }, color: { Whiteness: 0.8 } });
  });

  it('beards only when they are there', () => {
    const m = d => hair({ hair: 'brown', description: d }, { sex: 'male' }).slots;
    expect(m('A long grey beard.').Beard).toBe('WI_Beard_L_Full');
    expect(m('Stubble and a moustache.')).toMatchObject({ Beard: 'WI_Beard_S_Stubble', Mustache: 'WI_Mustache_L_Full' });
    expect(m('He has no beard.')).not.toHaveProperty('Beard');
    expect(m('Broad shoulders.')).not.toHaveProperty('Beard');
  });

  it('bald heads, races without hair, and parts in its place', () => {
    const bald = hair({ hair: 'black', description: 'A bald head.' });
    expect(bald.slots).not.toHaveProperty('Hair');
    expect(bald.slots.Eyebrows).toBeTruthy();
    expect(hair({}, {}, { look: { hair: ['none'] } })).toBeNull();
    expect(hair({ description: 'Scaly.' }, {}, { look: { hair: ['none', 'black'] } })).toBeNull();
    expect(hair({ description: 'Long white hair.' }, {}, { look: { hair: ['none'] } }).color.Whiteness).toBe(1);
    expect(hair({}, {}, lib.races.get('harpy')).slots.Hair).toBeTruthy();
    expect(hair({}, {}, lib.races.get('satyr')).slots.Hair).toBe('WI_Hair_L_AfroCurly');
    for (const p of ['muzzle', 'flame-hair', 'leaf-hair', 'mushroom-cap']) expect(hair({ hair: 'red' }, {}, null, [p]), p).toBeNull();
  });

  it('says nothing: the usual style for the sex, in the colour of the race', () => {
    expect(hair({}).slots.Hair).toBe('WI_Hair_L_Straight');
    expect(hair({}, { sex: 'male' }).slots.Hair).toBe('WI_Hair_S_Casual');
    for (const r of lib.races.values()) expect(() => hair({}, {}, r), r.id).not.toThrow();
  });

  it('goes to Studio with the character', () => {
    const p = applyPayload({ id: 'a', sex: 'female', look: { hair: 'white' }, ancestry: [] }, lib);
    expect(p.hair.color.Whiteness).toBe(1);
    expect(p.metahuman.notes).toEqual([]);
  });
});
