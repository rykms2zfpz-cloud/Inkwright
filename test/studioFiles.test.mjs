// Studio's Python files in the author's Unreal project (ADR 097).
import { describe, it, expect, beforeEach } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const F = require('../electron/studio/files.cjs');
const tmp = p => fs.mkdtempSync(path.join(os.tmpdir(), p));
const put = (d, f, t) => { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); };
const get = (d, f) => fs.readFileSync(path.join(d, f), 'utf8');

describe('Studio files', () => {
  let from, project;
  beforeEach(() => { from = tmp('iw-sf-'); project = tmp('iw-sp-'); put(from, 'inkwright_bridge.py', 'v1\n'); put(from, 'glow.py', 'g1\n'); put(project, 'InkwrightStudio.uproject', '{}'); });

  it('fills a new project, then does nothing until the app brings newer files', () => {
    expect(F.sync(from, project).updated).toEqual(['glow.py', 'inkwright_bridge.py']);
    expect(F.sync(from, project)).toEqual({ updated: [], kept: [], backup: '' });
    put(from, 'glow.py', 'g2\n');
    expect(F.sync(from, project)).toEqual({ updated: ['glow.py'], kept: [], backup: '' });
    expect(get(project, 'Content/Python/glow.py')).toBe('g2\n');
  });

  it('keeps a copy of a file changed by hand, and leaves the author\'s own files alone', () => {
    F.sync(from, project);
    put(project, 'Content/Python/glow.py', 'my own glow\n'); put(project, 'Content/Python/mine.py', 'mine\n');
    const r = F.sync(from, project);
    expect(r.kept).toEqual(['glow.py']);
    expect(get(r.backup, 'glow.py')).toBe('my own glow\n');
    expect(get(project, 'Content/Python/glow.py')).toBe('g1\n');
    expect(get(project, 'Content/Python/mine.py')).toBe('mine\n');
  });

  it('files copied by hand before: older ones are backed up; other line endings are no change', () => {
    put(project, 'Content/Python/glow.py', 'g1\r\n'); put(project, 'Content/Python/inkwright_bridge.py', 'v0\n');
    const r = F.sync(from, project);
    expect([r.updated, r.kept]).toEqual([['inkwright_bridge.py'], ['inkwright_bridge.py']]);
  });

  it('never writes into another Unreal project', () => {
    const other = tmp('iw-so-'); put(other, 'MyGame.uproject', '{}');
    expect(F.sync(from, other).updated).toEqual([]);
    expect(fs.readdirSync(other)).toEqual(['MyGame.uproject']);
  });

  it('the app brings every file Studio needs, in development and installed', () => {
    const dev = F.source({ isPackaged: false });
    expect(fs.readdirSync(dev)).toEqual(expect.arrayContaining(['init_unreal.py', 'inkwright_bridge.py', 'region_paint.py']));
    expect(fs.readdirSync(dev).filter(f => f.endsWith('.py')).every(f => /^[a-z_]+\.py$/.test(f))).toBe(true);
    const { build } = require('../package.json');
    expect(build.extraResources).toContainEqual({ from: 'studio/Content/Python', to: path.basename(F.source({ isPackaged: true, resourcesPath: 'r' })), filter: ['*.py'] });
  });
});
