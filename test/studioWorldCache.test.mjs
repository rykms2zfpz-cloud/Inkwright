// The files Studio reads for the universe (M16a, ADR 062).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import cache from '../electron/studio/worldCache.cjs';

let root;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'inkwright-world-cache-')); });
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });
const png = `data:image/png;base64,${Buffer.from('picture').toString('base64')}`, world = { version: 1, places: [{ id: 'u' }] };

describe('the universe on its way to Studio', () => {
  it('writes the places and their pictures, and replaces what was there before', () => {
    const first = cache.write(root, '/novels/a', world, { '0-land': png, '0-states': png }), dir = path.dirname(first);
    expect(JSON.parse(fs.readFileSync(first, 'utf8'))).toEqual({ ...world, files: { '0-land': '0-land.png', '0-states': '0-states.png' } });
    expect(fs.readFileSync(path.join(dir, '0-land.png'), 'utf8')).toBe('picture');
    expect(cache.write(root, '/novels/a', world, { '0-land': png })).toBe(first);
    expect(fs.readdirSync(dir).sort()).toEqual(['0-land.png', 'universe.json']);
  });
  it('takes only pictures with plain names, and leaves the last good one when something is wrong', () => {
    const file = cache.write(root, '/novels/a', world, { '0-land': png });
    for (const bad of [{ '../evil': png }, { '0-land/x': png }, { '0-land': 'data:text/html;base64,AAAA' }, { '0-land': 'C:/secret.png' }]) expect(() => cache.write(root, '/novels/a', world, bad)).toThrow('could not be used');
    expect(() => cache.write(root, '/novels/a', { places: [] }, {})).toThrow('Start one on the Universe page');
    expect(fs.existsSync(path.join(path.dirname(file), '0-land.png'))).toBe(true);
  });
  it('keeps the last three novels, without their names', () => {
    const files = ['a', 'b', 'c', 'd'].map((n, i) => { const f = cache.write(root, `/novels/${n}`, world, {}); fs.utimesSync(path.dirname(f), i + 1, i + 1); return f; });
    cache.write(root, '/novels/d', world, {});
    expect(files.map(f => fs.existsSync(f))).toEqual([false, true, true, true]);
    expect(files.some(f => f.includes('novels'))).toBe(false);
  });
});
