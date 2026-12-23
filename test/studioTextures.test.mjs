// A model's textures, sorted by their file names (ADR 093).
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
const require = createRequire(import.meta.url);
const { sort, explain } = require('../electron/studio/textures.cjs');
const A = require('../electron/studio/assets.cjs');

describe('textures of a model', () => {
  it('knows the names Blender, Substance, Poly Haven and Character Creator use', () => {
    expect(sort(['horse_BaseColor.png', 'horse_Normal.png', 'horse_OcclusionRoughnessMetallic.png']).sets).toEqual([{ name: 'horse', base: 'horse_BaseColor.png', normal: 'horse_Normal.png', orm: 'horse_OcclusionRoughnessMetallic.png' }]);
    expect(sort(['bark_diff_4k.jpg', 'bark_nor_gl_4k.jpg', 'bark_rough_4k.jpg', 'bark_ao_4k.jpg']).sets).toEqual([{ name: 'bark', base: 'bark_diff_4k.jpg', normal: 'bark_nor_gl_4k.jpg', flip: true, rough: 'bark_rough_4k.jpg', ao: 'bark_ao_4k.jpg' }]);
    expect(sort(['Std Skin_Diffuse.png', 'Std Skin_Opacity.png', 'Horn_D.tga', 'Horn_N.tga']).sets).toEqual([{ name: 'std_skin', base: 'Std Skin_Diffuse.png', opacity: 'Std Skin_Opacity.png' }, { name: 'horn', base: 'Horn_D.tga', normal: 'Horn_N.tga' }]);
    expect(sort(['Base_Color.png', 'Ambient Occlusion.png', 'NormalGL.png']).sets).toEqual([{ name: '', base: 'Base_Color.png', ao: 'Ambient Occlusion.png', normal: 'NormalGL.png', flip: true }]);
  });

  it('one picture is the colour; a set without a colour is left out and said so', () => {
    expect(sort(['ears.png'])).toEqual({ sets: [{ name: 'ears', base: 'ears.png' }], ignored: [] });
    expect(sort(['ears_normal.png', 'notes.png'])).toEqual({ sets: [], ignored: ['notes.png', 'ears_normal.png'] });
    expect(explain(['ears_normal.png']).message).toContain('character’s colours');
    expect(explain(['a_color.png', 'a_normal.png', 'x.png']).message).toBe('Recognised: colour, bumps. Not used: x.png.');
    expect(explain([]).message).toBe('');
  });

  it('Studio gets full paths', () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'iw-tex-')), file = (n, b) => { fs.writeFileSync(path.join(d, n), b); return path.join(d, n); };
    const files = [file('ears.fbx', Buffer.concat([Buffer.from('Kaydara FBX Binary  \0'), Buffer.alloc(64, 7)])), file('ears_color.png', 'x'), file('ears_n.png', 'x')];
    A.add(d, { id: 'ears', kind: 'part', for: { part: 'long-elf-ears' }, source: 'blender', licence: 'CC0', skeleton: 'none', files }, { parts: ['long-elf-ears'] });
    const [set] = A.forStudio(d)[0].textures;
    expect(set.name).toBe('ears');
    expect(path.isAbsolute(set.base) && fs.existsSync(set.base) && fs.existsSync(set.normal)).toBe(true);
  });
});
