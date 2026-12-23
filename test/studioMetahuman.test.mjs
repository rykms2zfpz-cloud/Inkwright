import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import zlib from 'zlib';
const require = createRequire(import.meta.url);
const M = require('../electron/studio/metahuman.cjs');
const { METAHUMAN_BODY, TEMPLATE_KINDS } = require('../electron/builders/schemas.cjs');
const lib = require('../electron/builders/templates.cjs').loadAll();

const sheet = (over = {}) => ({ schemaVersion: 1, id: 'aelith', name: 'Aelith', sex: 'female', ancestry: [{ race: 'high-elf', share: 1 }], look: {}, ...over });

describe('sheet → MetaHuman (M15 PR 14)', () => {
  it('every race preset uses real MetaHuman constraint names only', () => {
    expect(METAHUMAN_BODY).toHaveLength(30);
    for (const r of lib.races.values())
      for (const sex of ['male', 'female'])
        for (const k of Object.keys(r.presets[sex].metahuman)) expect(METAHUMAN_BODY, `${r.id} ${sex}: ${k}`).toContain(k);
  });

  it('the schema refuses a made-up constraint name', () => {
    const races = lib.races.get('human');
    const bad = structuredClone(races); bad.presets.male.metahuman = { 'Chest Circumference': 98 };
    const r = TEMPLATE_KINDS.races.safeParse({ schemaVersion: 1, kind: 'races', races: [bad], overlays: [] });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error.issues)).toMatch(/not a MetaHuman body constraint/);
  });

  it('the body comes from the race preset, scaled to the sheet, with muscle, fat and sex converted', () => {
    const elf = lib.races.get('high-elf').presets.female;
    const c = M.bodyConstraints(sheet(), lib.races.get('high-elf'));
    expect(c.Height).toBe(elf.heightCm);
    expect(c.Chest).toBe(elf.metahuman.Chest);
    expect(c['Masculine/Feminine']).toBe(1.5);
    expect(c.Muscularity).toBeCloseTo((elf.muscle - 0.35) * 6, 2);
    expect(c.Fat).toBeCloseTo((elf.bodyFat - 0.25) * 8, 2);
    // Taller: lengths grow with height; same weight → thinner circumferences
    const tall = M.bodyConstraints(sheet({ body: { heightCm: elf.heightCm * 1.1, weightKg: elf.weightKg } }), lib.races.get('high-elf'));
    expect(tall.Inseam).toBeCloseTo(elf.metahuman.Inseam * 1.1, 0);
    expect(tall.Waist).toBeLessThan(elf.metahuman.Waist);
    // The sheet's own values win; unknown names are dropped
    const own = M.bodyConstraints(sheet({ body: { metahuman: { Waist: 60, Wings: 3 } } }), lib.races.get('high-elf'));
    expect(own.Waist).toBe(60);
    expect(own).not.toHaveProperty('Wings');
    expect(M.bodyConstraints(sheet({ sex: 'other' }), null)).toEqual({});
  });

  it('skin and eyes come from the sheet or the race, inside MetaHuman\'s palettes', () => {
    const mh = M.toMetaHuman(sheet({ look: { skin: 'Olive', eyes: 'hazel' } }), lib);
    expect(mh.skin).toEqual({ u: M.COLOURS.skin.olive.u, v: M.COLOURS.skin.olive.v });
    expect(mh.iris).toEqual({ u: M.COLOURS.eyes.hazel.u, v: M.COLOURS.eyes.hazel.v });
    expect(mh.coverage).toBe(true);
    expect(mh.notes).toEqual([]);
    // Nothing on the sheet: the race's first known word (high elf: porcelain skin, green eyes)
    const race = lib.races.get('high-elf');
    const def = M.toMetaHuman(sheet(), lib);
    expect(def.skin).not.toBeNull();
    expect(M.pickWord('', race.look.skin, M.COLOURS.skin)).toBe(race.look.skin.find(w => w.toLowerCase() in M.COLOURS.skin).toLowerCase());
  });

  it('colours MetaHuman cannot paint are tinted', () => {
    const mh = M.toMetaHuman(sheet({ look: { skin: 'green', eyes: 'violet', hair: 'silver' } }), lib);
    expect(mh.tint).toBe(M.COLOURS.skin.green.rgb);
    expect(mh.skin).toEqual({ u: M.COLOURS.skin.fair.u, v: M.COLOURS.skin.fair.v });
    expect(M.toMetaHuman(sheet({ look: { skin: 'olive' } }), lib).tint).toBeNull();
    expect(mh.iris.tint).toEqual(M.tintOf('#7a50a0'));
    expect(mh.iris.tint.b).toBe(1);
    expect(M.toMetaHuman(sheet({ look: { skin: 'plaid' } }), lib).notes[0]).toMatch(/not a colour Studio knows/);
  });

  it('the colour map covers every natural word and keeps green, blue and crimson skin out', () => {
    for (const w of ['porcelain', 'fair', 'olive', 'tan', 'brown', 'deep brown', 'copper']) expect(M.COLOURS.skin[w].out, w).toBeUndefined();
    for (const w of ['green', 'blue', 'crimson', 'grey']) expect(M.COLOURS.skin[w].out, w).toBe(true);
    for (const w of ['brown', 'blue', 'green', 'hazel', 'grey', 'amber']) expect(M.COLOURS.eyes[w].out, w).toBeUndefined();
    for (const w of ['violet', 'red', 'gold']) expect(M.COLOURS.eyes[w].out, w).toBe(true);
    for (const k of ['skin', 'eyes']) for (const v of Object.values(M.COLOURS[k])) { expect(v.u).toBeGreaterThanOrEqual(0); expect(v.v).toBeLessThanOrEqual(1); }
  });

  it('a chimera uses its base race and a non-humanoid race is reported', () => {
    expect(M.baseRace({ ancestry: [{ race: 'human', share: 0.3 }, { race: 'high-elf', share: 0.7 }] })).toBe('high-elf');
    const odd = [...lib.races.values()].find(r => r.render.metahuman === 'custom-body');
    expect(M.toMetaHuman(sheet({ ancestry: [{ race: odd.id, share: 1 }] }), lib).notes[0]).toMatch(/not humanoid enough/);
  });

  it('the palette tool reads a PNG (all five row filters)', () => {
    const { readPng, mapWords } = require('../studio/tools/colour_map.cjs');
    const w = 4, h = 5, rows = [];
    for (let y = 0; y < h; y++) { const r = Buffer.alloc(1 + w * 3); r[0] = 0; for (let x = 0; x < w; x++) r.set([x * 60, y * 50, 100], 1 + x * 3); rows.push(r); }
    // Re-encode each row with its own filter, so the reader must undo Sub, Up, Average and Paeth
    const raw = Buffer.concat(rows.map((r, y) => {
      const f = y % 5, out = Buffer.alloc(r.length); out[0] = f;
      for (let i = 1; i < r.length; i++) {
        const a = i > 3 ? r[i - 3] : 0, b = y ? rows[y - 1][i] : 0, c = i > 3 && y ? rows[y - 1][i - 3] : 0;
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        out[i] = (r[i] - [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255;
      }
      return out;
    }));
    const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); return Buffer.concat([len, Buffer.from(t), d, Buffer.alloc(4)]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
    const png = readPng(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) expect(png.at(x, y)).toEqual([x * 60, y * 50, 100]);
    const m = mapWords(png, { a: '#000064' }, () => true);
    expect(m.a).toEqual({ u: 0.125, v: 0.1, rgb: '#000064' });
  });
});

describe('parts a character has (M15 step 15)', () => {
  const ids = (over) => M.partsOf(sheet(over), lib);
  it('takes the race parts, and says which Studio can build now', () => {
    const r = ids({ ancestry: [{ race: 'oni', share: 1 }] });
    expect(r.parts).toEqual(['oni-horns', 'tusks']);
    expect(r.studio).toEqual(['oni-horns', 'tusks']);
    expect(ids({ ancestry: [{ race: 'kobold', share: 1 }] }).studio).toContain('muzzle');
    expect(ids({ ancestry: [{ race: 'insectkin', share: 1 }] }).studio).toContain('extra-arms');
    expect(ids({ ancestry: [{ race: 'treefolk', share: 1 }] }).later).toEqual([]);
    expect(ids({ ancestry: [{ race: 'high-elf', share: 1 }] }).studio).toEqual(['long-elf-ears']);
  });
  it('a hybrid without regions has the base race parts only', () => {
    expect(ids({ ancestry: [{ race: 'human', share: 0.4 }, { race: 'satyr', share: 0.6 }] }).parts).toEqual(['ram-horns', 'hooves', 'digitigrade-legs']);
    expect(ids({ ancestry: [{ race: 'human', share: 0.6 }, { race: 'satyr', share: 0.4 }] }).parts).toEqual([]);
  });
  it('a chimera takes each part from the race that supplies its body region', () => {
    const r = ids({ ancestry: [
      { race: 'homunculus', share: 0.4, regions: ['torso'] },
      { race: 'high-elf', share: 0.2, regions: ['head', 'eyes', 'ears'] },
      { race: 'dragonkin', share: 0.2, regions: ['arms', 'hands', 'horns'] },
      { race: 'beastkin-cat', share: 0.2, regions: ['legs', 'tail'] }] });
    expect(r.parts).toEqual(['graft-seams', 'rune-seams', 'long-elf-ears', 'dragon-horns', 'claws', 'cat-tail']); // the seams: skin, from the base body
    expect(r.studio).toEqual(r.parts); expect(r.later).toEqual([]);
  });
  it('the sheet’s own parts replace race parts in the same slot', () => {
    expect(ids({ ancestry: [{ race: 'fiend', share: 1 }], parts: ['ram-horns', 'halo', 'no-such-part'] }).parts)
      .toEqual(['demon-tail', 'glowing-eyes', 'fangs', 'ram-horns', 'halo']);
  });
  it('the Studio list names real parts', () => {
    for (const p of M.STUDIO_PARTS) expect(lib.parts.has(p), p).toBe(true);
  });
});

describe('custom bodies (M15 step 15f)', () => {
  const ids = (race) => M.partsOf(sheet({ ancestry: [{ race, share: 1 }] }), lib);
  it('sends the lower bodies and feet Studio can now build', () => {
    expect(ids('centaur').studio).toEqual(['horse-body', 'horse-tail', 'hooves']);
    expect(ids('lamia').studio).toContain('snake-body');
    expect(ids('arachne').studio).toContain('spider-body');
    expect(ids('merfolk').studio).toContain('fish-tail');
    expect(ids('satyr').studio).toEqual(['ram-horns', 'hooves', 'digitigrade-legs']);
    expect(ids('harpy').studio).toEqual(['arm-wings', 'talons', 'feathers']);
    expect(ids('minotaur').studio).toEqual(['muzzle', 'bull-horns', 'hooves', 'full-fur']);
  });
});

describe('face parts (M15 step 15i)', () => {
  const ids = (race) => M.partsOf(sheet({ ancestry: [{ race, share: 1 }] }), lib);
  it('sends muzzles, fangs, insect and spider faces to Studio', () => {
    expect(ids('insectkin').studio).toEqual(expect.arrayContaining(['antennae', 'compound-eyes', 'mandibles']));
    expect(ids('arachne').studio).toEqual(expect.arrayContaining(['extra-eyes', 'fangs']));
    expect(ids('lizardfolk').studio).toContain('muzzle');
    for (const p of ['beak', 'whiskers']) expect(M.STUDIO_PARTS.has(p), p).toBe(true);
    expect(ids('dryad').studio).toContain('leaf-hair');
  });
});

describe('effects (M15 step 15k)', () => {
  const of = (race) => sheet({ ancestry: [{ race, share: 1 }] });
  it('sends flame hair and the aura, coloured by element', () => {
    const ember = M.partsOf(of('ember-kin'), lib);
    expect(ember.studio).toEqual(expect.arrayContaining(['flame-hair', 'elemental-aura']));
    expect(ember.later).toEqual([]);
    const aura = (race) => M.tonesOf(of(race), lib.races.get(race), lib).aura;
    expect(aura('ember-kin')).toBe('#ff6a10');
    expect(aura('tide-kin')).toBe('#2a9cff');
    expect(aura('human')).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('part colours (M15 step 15b)', () => {
  it('skin parts take the skin word, fur the hair word', () => {
    const elf = lib.races.get('high-elf');
    expect(M.tonesOf(sheet({ look: { skin: 'fair', hair: 'red', eyes: 'blue' } }), elf)).toEqual({ skin: M.COLOURS.skin.fair.rgb, fur: M.FUR.red, eyes: M.COLOURS.eyes.blue.rgb, mark: '#ffc860', aura: '#ffc860' });
    const cat = lib.races.get('beastkin-cat');
    expect(M.tonesOf(sheet({ ancestry: [{ race: 'beastkin-cat', share: 1 }], look: {} }), cat).fur).toBe(M.FUR.black);   // the race's first hair word
    expect(M.tonesOf(sheet({ look: { skin: 'fair', hair: 'rainbow' } }), null).fur).toBe(M.COLOURS.skin.fair.rgb);      // unknown hair: skin colour
  });
  it('marks take the glowing markings colour when the character has them, else rune gold', () => {
    const fairy = sheet({ ancestry: [{ race: 'fairy', share: 1 }] });
    expect(M.tonesOf(fairy, lib.races.get('fairy'), lib).mark).toBe(lib.parts.get('glowing-markings').params.colour);
  });
  it('every colour word has its own colour', () => {
    for (const k of ['skin', 'eyes']) for (const [w, c] of Object.entries(M.COLOURS[k])) expect(c.rgb, w).toMatch(/^#[0-9a-f]{6}$/);
  });
});
