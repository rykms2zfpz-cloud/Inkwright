// The "3D models" form in the Cast view (M15 15a, ADR 061): what the author filled in → the entry the asset registry
// (electron/studio/assets.cjs) takes. The registry checks the entry again; the checks here only cover what it can't
// know from an entry (an unfinished choice) or what Studio would silently ignore.

export const KINDS = [['part', 'A body part (ears, horns, tail, …)'], ['body', 'A whole body for a race'], ['creature', 'A creature not built like a person'], ['rig', 'Only an animation that other models borrow']];
export const SOURCES = [['blender', 'Made in Blender'], ['cc5', 'Character Creator 5'], ['image-to-3d', 'Made from a picture by an AI model'], ['inkwright-script', 'Inkwright’s own script (make_parts.py)'], ['other', 'Somewhere else']];
export const SKELETONS = [['none', 'No bones: it doesn’t move by itself'], ['metahuman-body', 'MetaHuman’s body skeleton: moves with the body, like clothing'], ['own', 'Its own bones (a tail, wings, a horse body)']];
export const MOTIONS = [['none', 'No animation'], ['inside', 'In the model file itself'], ['file', 'In a separate file'], ['rig', 'Borrowed from another model']];

/** @typedef {{ name: string, kind: string, part: string, race: string, source: string, licence: string, skeleton: string,
 *   skeletonName: string, motion: string, model: string, idleFile: string, rig: string, textures: string[] }} ModelForm */

/** @returns {ModelForm} */
export const emptyForm = () => ({ name: '', kind: 'part', part: '', race: '', source: 'blender', licence: '', skeleton: 'none', skeletonName: '', motion: 'none', model: '', idleFile: '', rig: '', textures: [] });

/** @param {string} p */
export const fileName = p => p.split(/[\\/]/).pop() || '';

/** The registry's id for a name: "Mara's Elf Ears" → "mara-s-elf-ears". @param {string} name */
export const idOf = name => name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 64).replace(/-+$/, '');

/** The form after a change: choices that no longer fit together are put right. @param {ModelForm} f @param {Partial<ModelForm>} patch @returns {ModelForm} */
export function change(f, patch) {
  const n = { ...f, ...patch };
  if (n.kind === 'rig') { n.skeleton = 'own'; if (n.motion === 'none' || n.motion === 'rig') n.motion = 'inside'; }
  if (n.kind === 'creature') n.skeleton = 'own';
  return n;
}

/**
 * The first thing still missing, as one plain sentence, or ''.
 * @param {ModelForm} f @param {{ id: string, name: string, wornOnly?: boolean }[]} parts
 */
export function formProblem(f, parts) {
  if (!f.model) return 'Pick the model file.';
  if (!idOf(f.name)) return 'Give the model a name with at least one letter (a–z) or digit.';
  const part = f.kind === 'part' && parts.find(p => p.id === f.part);
  if (part && part.wornOnly && f.skeleton !== 'metahuman-body') return `${part.name} covers the body, so Studio only takes a model on MetaHuman’s body skeleton for it.`;
  if (f.skeleton === 'own' && f.motion === 'file' && !f.idleFile) return 'Pick the animation file.';
  if (f.skeleton === 'own' && f.motion === 'rig' && !f.rig) return 'Pick the model to borrow the animation from.';
  return '';
}

/** @param {ModelForm} f */
export function toEntry(f) {
  const own = f.skeleton === 'own';
  const separate = own && f.motion === 'file' && f.idleFile;
  return {
    id: idOf(f.name), kind: f.kind,
    for: f.kind === 'part' ? (f.part ? { part: f.part } : {}) : f.kind === 'rig' ? {} : (f.race ? { race: f.race } : {}),
    source: f.source, licence: f.licence.trim(), skeleton: f.skeleton,
    ...(own && f.skeletonName.trim() ? { skeletonName: f.skeletonName.trim() } : {}),
    ...(own && f.motion === 'inside' ? { idle: fileName(f.model) } : separate ? { idle: fileName(f.idleFile) } : {}),
    ...(own && f.motion === 'rig' && f.rig ? { idleFrom: f.rig } : {}),
    files: [f.model, ...(separate && f.idleFile !== f.model ? [f.idleFile] : []), ...(f.kind === 'rig' ? [] : f.textures)],
  };
}
