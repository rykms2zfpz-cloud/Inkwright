import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../electron/core/poster.cjs');

const traits = new Map([['calm', { name: 'Calm' }], ['blind', { name: 'Blind' }]]), skills = new Map([['fire', { name: 'Fire & Ash' }], ['step', { name: 'Wind Step' }], ['old', { name: 'Old Trick' }]]);
const sheet = { name: 'Ada', role: 'Hero', age: 30, traits: ['calm', 'my-own'], handicaps: ['blind'],
  skills: [{ skill: 'fire', status: 'known', fromChapter: 2 }, { skill: 'step', status: 'planned', fromChapter: 1 }, { skill: 'old', status: 'lost', untilChapter: 3 }, { skill: 'late', status: 'known', fromChapter: 9 }] };
const all = Object.keys(P.PARTS), stats = { STR: 12, AGI: 40 };
const make = (over = {}) => P.content(sheet, { show: all, chapter: null, stats, race: 'Human', rank: 'Iron', traits, skills, ...over });

describe('the poster of a character (ADR 120)', () => {
  it('shows what is ticked and nothing else', () => {
    const c = make();
    expect(c.facts).toEqual(['Hero', 'Human', '30 years old']);
    expect(c.traits).toEqual(['Calm', 'my-own']);
    expect(c.stats.slice(0, 2)).toEqual([{ label: 'Strength', value: 12, part: 30 }, { label: 'Agility', value: 40, part: 100 }]);
    expect(make({ show: ['traits'] })).toMatchObject({ facts: [], rank: '', stats: [], handicaps: [], skills: [], traits: ['Calm', 'my-own'] });
  });
  it('skills follow the chapter: nothing planned, nothing learned later, and a lost one only while it was there', () => {
    expect(make().skills).toEqual(['Fire & Ash', 'late']);
    expect(make({ chapter: 1 }).skills).toEqual(['Old Trick']);
    expect(make({ chapter: 3 }).skills).toEqual(['Fire & Ash', 'Old Trick']);
    expect(make({ chapter: 5 }).skills).toEqual(['Fire & Ash']);
  });
  it('counts what does not fit', () => {
    const c = P.content({ name: 'X', handicaps: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] }, { show: all, chapter: null, stats: {}, race: '', traits, skills });
    expect(c.handicaps).toEqual(['a', 'b', 'c', 'd', '… and 3 more']);
  });
  it('escapes every text, takes only a picture from this PC, and only the looks it knows', () => {
    const o = { fontDir: path.resolve('resources/fonts') }, c = P.content({ ...sheet, name: '<b>Ada</b>' }, { show: all, chapter: 4, line: '<script>x</script>', stats, race: 'A&B', traits, skills });
    const h = P.html(c, { ...o, look: 'system' });
    expect(h).toContain('&lt;b&gt;Ada&lt;/b&gt;');
    expect(h).not.toMatch(/<script|<b>Ada/);
    expect(h).toContain('As of chapter 4');
    expect(h).not.toContain('<div class="art">');
    expect(() => P.html(c, { ...o, art: 'https://example.com/a.png' })).toThrow('picture on this PC');
    expect(() => P.html(c, { ...o, look: 'x' })).toThrow('looks');
  });
});
