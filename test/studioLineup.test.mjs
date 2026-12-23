import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const L = require('../electron/studio/lineup.cjs');

const names = { a: 'Ada', b: 'Bo', c: 'Cy' };
const deps = (over = {}) => {
  const sent = [], steps = [];
  return { sent, steps, load: id => ({ id, name: names[id] }), payload: s => ({ sheet: s, metahuman: { notes: s.id === 'b' ? ['A note.'] : [] } }),
    problems: () => [], call: async (fn, p) => { sent.push([fn, p.sheet.id, p.lineup]); return { report: { parts: {} } }; }, onStep: s => steps.push(s), ...over };
};

describe('the cast side by side in Studio (ADR 109)', () => {
  it('sends each character in order; only the first empties the stage', async () => {
    const d = deps();
    const r = await L.run(['b', 'a', 'c', 'a'], d);
    expect(d.sent).toEqual([['apply_sheet', 'b', { first: true, name: 'Bo' }], ['apply_sheet', 'a', { first: false, name: 'Ada' }], ['apply_sheet', 'c', { first: false, name: 'Cy' }]]);
    expect(r).toEqual({ shown: ['Bo', 'Ada', 'Cy'], ids: ['b', 'a', 'c'], problems: ['Bo: A note.'] });
    expect(d.steps.at(-1)).toEqual({ at: 3, of: 3, name: 'Cy' });
  });
  it('one that fails is named and does not stop the others, and the next one empties the stage', async () => {
    const d = deps();
    const send = d.call;
    const r = await L.run(['a', 'b'], { ...d, call: async (fn, p) => { if (p.sheet.id === 'a') throw new Error('Too heavy.'); return send(fn, p); } });
    expect(r).toEqual({ shown: ['Bo'], ids: ['b'], problems: ['Ada is not in the line-up. Too heavy.', 'Bo: A note.'] });
    expect(d.sent[0][2].first).toBe(true);
    await expect(L.run(['a', 'b'], { ...d, call: async () => { throw new Error('Closed.'); } })).rejects.toThrow('Ada is not in the line-up. Closed.');
  });
  it('takes two to six characters, and only texts', () => {
    expect(() => L.pick(['a'])).toThrow('at least two');
    expect(() => L.pick(['a', 'a', 7, null])).toThrow('at least two');
    expect(() => L.pick('ab')).toThrow('at least two');
    expect(() => L.pick(['1', '2', '3', '4', '5', '6', '7'])).toThrow('6 characters');
  });
  it('the window allows as many as the app does', () => {
    expect(fs.readFileSync('src/components/CastStudio.jsx', 'utf8')).toContain(`const MAX_LINE = ${L.MAX};`);
  });
});
