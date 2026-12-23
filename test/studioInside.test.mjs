// What glows inside a character in Studio (M15 item 16, ADR 106): the layout chosen, and the points and lines sent.
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const lib = require('../electron/builders/templates.cjs').loadAll();
const I = require('../electron/studio/inside.cjs');
const B = require('../electron/studio/bridge.cjs');
const sheet = (over = {}) => ({ id: 'x', sex: 'female', ancestry: [{ race: 'human', share: 1 }], look: {}, parts: [], ...over });
const human = lib.races.get('human');

describe('mana channels in Studio', () => {
  it('takes the layout of the sheet, else of the power system, else of the race', () => {
    const race = { anatomy: { manaLayout: 'dragon-heart-network' } };
    expect(I.layoutOf(sheet({ anatomy: { manaLayout: 'meridians' }, powerSystem: 'aura' }), race, lib).id).toBe('meridians');
    expect(I.layoutOf(sheet({ powerSystem: 'aura' }), race, lib).id).toBe('seven-gates');
    expect(I.layoutOf(sheet(), race, lib).id).toBe('dragon-heart-network');
    expect(I.layoutOf(sheet({ anatomy: { manaLayout: 'gone' } }), { anatomy: {} }, lib)).toBeNull();
  });
  it('every layout has a colour and lines between points that are there', () => {
    for (const id of lib.manaLayouts.keys()) {
      expect(I.COLOURS[id], id).toMatch(/^#[0-9a-f]{6}$/);
      const c = I.channelsFor(sheet({ anatomy: { manaLayout: id } }), human, lib);
      const ids = new Set(c.nodes.map(n => n.id));
      expect(c.channels.length, id).toBeGreaterThan(0);
      expect(c.channels.every(x => ids.has(x.from) && ids.has(x.to)), id).toBe(true);
    }
  });
  it('leaves out tail and wing points of a character without a tail or wings', () => {
    const s = sheet({ anatomy: { manaLayout: 'chimera-grafted' } });
    const ids = parts => I.channelsFor(s, human, lib, parts).nodes.map(n => n.id);
    expect(ids([])).not.toContain('tail-out');
    expect(ids(['cat-tail'])).toContain('tail-out');
    expect(ids(['cat-tail'])).not.toContain('wing-root');
  });
  it("uses the sheet's own channel widths", () => {
    const c = I.channelsFor(sheet({ anatomy: { manaLayout: 'mana-core-veins', channels: [{ id: 'core-to-brow', width: 0.9 }] } }), human, lib);
    expect(c.channels.find(x => x.to === 'brow').width).toBe(0.9);
    expect(c.channels.find(x => x.to === 'navel').width).toBe(0.5);
  });
  it('is sent only when asked for, and says so when there is nothing to show', () => {
    const s = sheet({ anatomy: { manaLayout: 'meridians' } });
    expect(B.applyPayload(s, lib)).not.toHaveProperty('inside');
    expect(B.applyPayload(s, lib, [], { channels: true }).inside.channels.layout).toBe('meridians');
    const bare = { ...lib, races: new Map([['human', { ...human, anatomy: { ...human.anatomy, manaLayout: undefined } }]]) };
    const none = B.applyPayload(sheet(), bare, [], { channels: true });
    expect(none).not.toHaveProperty('inside');
    expect(none.metahuman.notes.join()).toContain('no mana channels');
  });
  it('tells the author when Studio could not show the inside', () => {
    expect(B.partProblems({ inside_error: 'Could not show the inside: x' })).toEqual(['Could not show the inside: x']);
  });
});
