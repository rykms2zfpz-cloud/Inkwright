// Studio makes its part models with Blender when they are needed (ADR 100). The Python runs for real, with a fake Blender.
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const here = path.resolve('studio/Content/Python');
const python = ['python3', 'python'].find(p => spawnSync(p, ['-c', 'print(1)'], { encoding: 'utf8' }).stdout?.trim() === '1');
const PLAY = `
import json, os, sys, types
sys.dont_write_bytecode = True
sys.path.insert(0, ${JSON.stringify(here)})
import part_models as pm
d = sys.argv[1]; parts = os.path.join(d, 'Parts'); script = os.path.join(d, 'make.py'); runs = []; out = []
def blender(args, **k):
    folder, ids = args[args.index('--') + 1], args[args.index('--') + 2:]
    runs.append(ids)
    for i in ids:
        if i != 'broken': open(os.path.join(folder, i + '.fbx'), 'w').write(open(script).read() + i)
    return types.SimpleNamespace(stdout='', stderr='boom' if 'broken' in ids else '')
def go(ids, exe='blender'): out.append(pm.ensure(ids, parts, exe, script, blender))
def read(i): return open(os.path.join(parts, i + '.fbx')).read()
open(script, 'w').write('v1')
go(['halo', 'tusks'], None); go(['halo', 'tusks', 'halo']); go(['halo'])
open(script, 'w').write('v2')
go(['halo'], None); go(['halo']); first_old = os.path.exists(os.path.join(parts, 'old'))
open(os.path.join(parts, 'halo.fbx'), 'w').write('mine'); open(script, 'w').write('v3'); go(['halo'])
go(['broken'])
old = [open(os.path.join(parts, 'old', f)).read() for f in os.listdir(os.path.join(parts, 'old'))]
print(json.dumps({'runs': runs, 'out': out, 'halo': read('halo'), 'tusks': read('tusks'), 'first_old': first_old, 'old': old}))
`;

describe('part models', () => {
  it('makes what is missing or outdated, once, and keeps a copy of a model changed by hand', () => {
    expect(python, 'Python is needed for this test').toBeTruthy();
    const r = spawnSync(python, ['-c', PLAY, fs.mkdtempSync(path.join(os.tmpdir(), 'iw-pm-'))], { encoding: 'utf8' });
    expect(r.stderr).toBe('');
    const o = JSON.parse(r.stdout);
    expect(o.runs).toEqual([['halo', 'tusks'], ['halo'], ['halo'], ['broken']]);
    expect(o.out).toEqual(['Studio needs Blender (free, blender.org) to make halo, tusks.', null, null, null, null, null, 'Blender could not make broken: boom.']);
    expect([o.halo, o.tusks]).toEqual(['v3halo', 'v1tusks']);
    expect([o.first_old, o.old]).toEqual([false, ['mine']]);
  });
});
