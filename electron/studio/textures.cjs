// Which picture of a 3D model is what: colour, bumps, roughness … read from the file names every texture tool uses (ADR 093).

/** @typedef {{ name: string, base?: string, normal?: string, flip?: boolean, rough?: string, metal?: string, ao?: string, orm?: string, opacity?: string, glow?: string }} TextureSet */

const WORDS = /** @type {[string, RegExp][]} */ ([
  ['orm', /^(orm|arm|occlusionroughnessmetallic|aoroughnessmetallic)$/],
  ['base', /^(basecolou?r|base|colou?r|albedo|diffuse|diff|col|bc)$/],
  ['normal', /^(normals?|normal(gl|dx|opengl|directx)|nrm|nor|norm)$/],
  ['rough', /^(roughness|rough|rgh)$/],
  ['metal', /^(metallic|metalness|metal|mtl)$/],
  ['ao', /^(ao|occlusion|ambientocclusion|mixedao)$/],
  ['opacity', /^(opacity|alpha|transparency)$/],
  ['glow', /^(emissive|emission|emit|glow)$/],
]);
const LETTERS = /** @type {Record<string, string>} */ ({ d: 'base', c: 'base', n: 'normal', r: 'rough', m: 'metal', o: 'ao', e: 'glow' });
const SIZE = /^(\d{1,2}k|256|512|1024|2048|4096|8192|1001|png|jpe?g)$/;

/** @param {string} file @returns {{ name: string, kind: string, flip: boolean, letter: boolean }} */
function one(file) {
  const parts = file.replace(/\.[^.]+$/, '').replace(/([a-z\d])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z\d]+/).filter(Boolean);
  while (parts.length > 1 && SIZE.test(String(parts[parts.length - 1]))) parts.pop();
  let gl = false;
  if (parts.length > 1 && /^(gl|opengl|dx|directx)$/.test(String(parts[parts.length - 1]))) gl = /gl$/.test(String(parts.pop()));
  for (const n of [3, 2, 1]) {   // "occlusion roughness metallic", "base color", "normal"
    if (parts.length < n) continue;
    const word = parts.slice(-n).join(''), hit = WORDS.find(([, re]) => re.test(word));
    if (hit) return { name: parts.slice(0, -n).join('_'), kind: hit[0], flip: hit[0] === 'normal' && (gl || /gl$/.test(word)), letter: false };
  }
  const last = String(parts[parts.length - 1] || '');
  if (parts.length > 1 && LETTERS[last]) return { name: parts.slice(0, -1).join('_'), kind: String(LETTERS[last]), flip: gl, letter: true };
  return { name: parts.join('_'), kind: '', flip: false, letter: false };
}

/**
 * One set per material ("mane_basecolor", "mane_normal" are the set "mane"). A single picture without a known word is the colour. Sets without a colour are
 * left out: such a model is painted in the character's colours, as before. @param {string[]} files @returns {{ sets: TextureSet[], ignored: string[] }}
 */
function sort(files) {
  const seen = files.map(f => ({ f, ...one(f) }));
  if (seen.length === 1 && seen[0] && (!seen[0].kind || seen[0].letter)) return { sets: [{ name: seen[0].name, base: seen[0].f }], ignored: [] };
  /** @type {Map<string, any>} */ const by = new Map();
  /** @type {string[]} */ const ignored = [];
  for (const s of seen) {
    const set = by.get(s.name) || { name: s.name };
    if (!s.kind || set[s.kind]) { ignored.push(s.f); continue; }
    set[s.kind] = s.f;
    if (s.flip) set.flip = true;
    by.set(s.name, set);
  }
  const sets = [];
  for (const s of by.values()) if (s.base) sets.push(s); else ignored.push(...Object.entries(s).flatMap(([k, v]) => (k !== 'name' && typeof v === 'string' ? [v] : [])));
  return { sets, ignored };
}

const LABEL = /** @type {Record<string, string>} */ ({ base: 'colour', normal: 'bumps', rough: 'roughness', metal: 'metal', ao: 'shadows', orm: 'roughness, metal and shadows', opacity: 'transparency', glow: 'glow' });
/** What the form says about the picked files. @param {string[]} files */
function explain(files) {
  const { sets, ignored } = sort(files), has = (/** @type {any} */ s) => Object.keys(LABEL).filter(k => s[k]).map(k => LABEL[k]).join(', ');
  const found = sets.map(s => (sets.length > 1 ? `${s.name || 'model'}: ${has(s)}` : has(s))).join(' · ');
  return { found, ignored, message: !files.length ? '' : !sets.length ? 'No colour picture was recognised, so Studio paints the model in the character’s colours. Its file name should end in “basecolor”.' : `Recognised: ${found}.${ignored.length ? ` Not used: ${ignored.join(', ')}.` : ''}` };
}

module.exports = { sort, explain };
