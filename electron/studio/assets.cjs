// Studio asset registry (M15 item 15a, ADR 061). Models for races, parts and creatures that do not come from
// Inkwright's own make_parts.py (the author's Blender work, Character Creator 5 exports, cleaned-up image-to-3D
// meshes) are registered here before Studio imports them: `<userData>/studio/assets/registry.json` plus a copy of
// every file in `<userData>/studio/assets/files/<id>/`. Each entry says where the model came from, under which licence
// and which skeleton it uses; every file carries its SHA-256 so a changed or missing copy is noticed before Studio
// imports it. Nothing here goes into the repo or the novel folder.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { z } = require('zod');
const { storeJSON, readJSON, appError } = require('../storage/atomic.cjs');

const MODEL = /\.(fbx|glb)$/i;
const TEXTURE = /\.(png|jpe?g|tga)$/i;
const MAX_BYTES = 2 * 1024 ** 3;
/** Licences an asset may be shared under (exports, the public repo). Anything else stays on this PC. */
const OPEN = /\b(MIT|CC0|CC[- ]BY(?:[- ]SA)?|Apache[- ]2\.0)\b/i;

const Source = z.enum(['inkwright-script', 'blender', 'cc5', 'image-to-3d', 'other']);
const Skeleton = z.enum(['metahuman-body', 'own', 'none']);
const FileEntry = z.object({ name: z.string().min(1), sha256: z.string().regex(/^[0-9a-f]{64}$/), bytes: z.number().int().nonnegative() }).strict();
const Asset = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  for: z.object({ race: z.string().min(1).optional(), part: z.string().min(1).optional() }).strict(),
  kind: z.enum(['part', 'body', 'creature', 'rig']),
  source: Source,
  licence: z.string().trim().min(2),
  skeleton: Skeleton,
  skeletonName: z.string().min(1).optional(),
  idle: z.string().min(1).optional(),
  idleFrom: z.string().min(1).optional(),
  note: z.string().optional(),
  files: z.array(FileEntry).min(1),
  addedAt: z.string(),
}).strict();
const Registry = z.object({ schemaVersion: z.literal(1), assets: z.array(Asset) }).strict();

/** @typedef {z.infer<typeof Asset>} Asset */
/** @typedef {{ id: string, for: { race?: string, part?: string }, kind: Asset['kind'], source: Asset['source'],
 *   licence: string, skeleton: Asset['skeleton'], skeletonName?: string, idle?: string, idleFrom?: string,
 *   note?: string, files: string[] }} NewAsset */

/** @param {string} userData */
function dirOf(userData) { return path.join(userData, 'studio', 'assets'); }
/** @param {string} userData */
function fileOf(userData) { return path.join(dirOf(userData), 'registry.json'); }

/** @param {string} userData @returns {Asset[]} */
function read(userData) {
  const raw = readJSON(fileOf(userData), null);
  if (raw === null) return [];
  const r = Registry.safeParse(raw);
  if (!r.success) throw appError('ASSETS_DAMAGED', 'The Studio asset list could not be read. Its file is ' + fileOf(userData) + '.');
  return r.data.assets;
}

/** @param {string} userData @param {Asset[]} assets */
function write(userData, assets) {
  storeJSON(fileOf(userData), { schemaVersion: 1, assets }, path.join(dirOf(userData), 'backups'));
}

/** @param {string} p */
function sha256(p) { return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); }

/** True when the file starts the way a real FBX or glTF binary file does. @param {string} p */
function looksLikeModel(p) {
  const fd = fs.openSync(p, 'r');
  try {
    const b = Buffer.alloc(20);
    fs.readSync(fd, b, 0, 20, 0);
    if (/\.glb$/i.test(p)) return b.subarray(0, 4).toString('latin1') === 'glTF';
    const head = b.toString('latin1');
    return head.startsWith('Kaydara FBX Binary') || head.startsWith('; FBX');
  } finally { fs.closeSync(fd); }
}

/**
 * Checks a new entry; returns one plain sentence for the first problem, or '' when it is fine.
 * @param {NewAsset} a @param {{ races?: string[], parts?: string[], rigs?: string[] }} known ids from the template
 * library (races, parts) and the registry (reference rigs)
 */
function problemOf(a, known = {}) {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(a.id || '')) return 'Give the asset a short name of lower-case letters, digits and dashes.';
  if (!a.licence || !a.licence.trim()) return 'Say under which licence you may use this model (for example "MIT", "CC0", or "my own work").';
  if (a.kind === 'part' && !a.for.part) return 'Say which part this model is for.';
  if ((a.kind === 'body' || a.kind === 'creature') && !a.for.race) return 'Say which race this model is for.';
  if (a.kind === 'rig' && (a.skeleton !== 'own' || !a.idle)) return 'A reference rig needs its own skeleton and an idle animation to share.';
  if (a.for.part && known.parts && !known.parts.includes(a.for.part)) return `There is no part called "${a.for.part}".`;
  if (a.for.race && known.races && !known.races.includes(a.for.race)) return `There is no race called "${a.for.race}".`;
  if (a.skeleton === 'own' && !a.skeletonName) return 'A model with its own skeleton needs that skeleton\'s name.';
  if (a.kind === 'creature' && a.skeleton === 'metahuman-body') return 'A creature that is not built like a person needs its own skeleton.';
  if (!a.files.length || !a.files.some(f => MODEL.test(f))) return 'Pick at least one .fbx or .glb model file.';
  for (const f of a.files) {
    if (!MODEL.test(f) && !TEXTURE.test(f)) return `${path.basename(f)} is neither a model (.fbx, .glb) nor a texture (.png, .jpg, .tga).`;
    if (!fs.existsSync(f)) return `${path.basename(f)} was not found.`;
    if (fs.statSync(f).size > MAX_BYTES) return `${path.basename(f)} is larger than 2 GB.`;
    if (MODEL.test(f) && !looksLikeModel(f)) return `${path.basename(f)} does not look like a real ${path.extname(f).slice(1).toUpperCase()} file.`;
  }
  const names = a.files.map(f => path.basename(f).toLowerCase());
  if (new Set(names).size !== names.length) return 'Two of the files have the same name.';
  if (a.idle && !names.includes(a.idle.toLowerCase())) return `The idle animation file ${a.idle} is not among the files.`;
  if (a.idleFrom && (a.idle || a.skeleton !== 'own')) return 'Only a model with its own skeleton and no idle of its own can borrow another model\'s idle.';
  if (a.idleFrom && known.rigs && !known.rigs.includes(a.idleFrom)) return `There is no registered reference rig called "${a.idleFrom}".`;
  return '';
}

/** Parts Studio grows or stretches on the body itself: only a model worn on the body skeleton takes their place. */
const WORN_ONLY = new Set(['full-fur', 'feathers', 'arm-wings']);
/**
 * The parts a registered model can take the place of, by name. Parts Studio paints on the skin (scales, glowing eyes,
 * the aura) are left out: a model registered for one would never show.
 * @param {Map<string, { id: string, name: string, unreal: { method: string } }>} parts
 * @returns {{ id: string, name: string, wornOnly: boolean }[]}
 */
function partChoices(parts) {
  return [...parts.values()].filter(p => p.unreal.method !== 'material-layer' && p.id !== 'elemental-aura')
    .map(p => ({ id: p.id, name: p.name, wornOnly: WORN_ONLY.has(p.id) })).sort((x, y) => x.name.localeCompare(y.name));
}

/**
 * Registers a model: copies its files, hashes them and saves the entry (an entry with the same id is replaced).
 * @param {string} userData @param {NewAsset} a
 * @param {{ races?: string[], parts?: string[], now?: Date }} [o]
 * @returns {Asset}
 */
function add(userData, a, o = {}) {
  const assets = read(userData);
  const rigs = assets.filter(x => x.kind === 'rig' && x.id !== a.id).map(x => x.id);
  const problem = problemOf(a, { ...o, rigs });
  if (problem) throw appError('ASSET_INVALID', problem);
  const target = path.join(dirOf(userData), 'files', a.id);
  const staging = target + '.new';
  fs.rmSync(staging, { recursive: true, force: true });
  fs.mkdirSync(staging, { recursive: true });
  /** @type {z.infer<typeof FileEntry>[]} */ const files = [];
  for (const f of a.files) {
    const name = path.basename(f);
    fs.copyFileSync(f, path.join(staging, name));
    files.push({ name, sha256: sha256(path.join(staging, name)), bytes: fs.statSync(f).size });
  }
  fs.rmSync(target, { recursive: true, force: true });
  fs.renameSync(staging, target);
  /** @type {Asset} */ const entry = Asset.parse({
    id: a.id, for: a.for, kind: a.kind, source: a.source, licence: a.licence.trim(), skeleton: a.skeleton,
    ...(a.skeletonName ? { skeletonName: a.skeletonName } : {}),
    ...(a.idle ? { idle: path.basename(a.idle) } : {}),
    ...(a.idleFrom ? { idleFrom: a.idleFrom } : {}),
    ...(a.note ? { note: a.note } : {}),
    files, addedAt: (o.now || new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z'),
  });
  write(userData, [...assets.filter(x => x.id !== a.id), entry].sort((x, y) => x.id.localeCompare(y.id)));
  return entry;
}

/** Removes an entry and its copied files. @param {string} userData @param {string} id @returns {boolean} */
function remove(userData, id) {
  const assets = read(userData);
  if (!assets.some(x => x.id === id)) return false;
  const users = assets.filter(x => x.idleFrom === id).map(x => x.id);
  if (users.length) throw appError('ASSET_IN_USE', `${users.join(', ')} take${users.length === 1 ? 's' : ''} the idle from ${id}. Remove ${users.length === 1 ? 'it' : 'them'} first.`);
  write(userData, assets.filter(x => x.id !== id));
  fs.rmSync(path.join(dirOf(userData), 'files', id), { recursive: true, force: true });
  return true;
}

/** May this model leave the PC (exports, the public repo)? Inkwright's own models and open licences only. @param {Asset} a */
function shareable(a) { return a.source === 'inkwright-script' || (a.source !== 'cc5' && OPEN.test(a.licence)); }

/**
 * Every entry with its files checked: `problem` says when a copy is missing or changed since it was registered.
 * @param {string} userData
 * @returns {(Asset & { shareable: boolean, problem: string })[]}
 */
function list(userData) {
  return read(userData).map(a => {
    let problem = '';
    for (const f of a.files) {
      const p = path.join(dirOf(userData), 'files', a.id, f.name);
      if (!fs.existsSync(p)) { problem = `${f.name} is missing.`; break; }
      if (sha256(p) !== f.sha256) { problem = `${f.name} changed after it was registered. Register it again.`; break; }
    }
    return { ...a, shareable: shareable(a), problem };
  });
}

/** The model's texture sets with absolute paths (ADR 093). @param {Asset} a @param {(n: string) => string} at @returns {any[]} */
function textureSets(a, at) {
  return require('./textures.cjs').sort(a.files.filter(f => TEXTURE.test(f.name)).map(f => f.name)).sets
    .map(s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'name' || typeof v !== 'string' ? v : at(v)])));
}

/**
 * What Studio's import_assets.py needs: the sound entries with absolute file paths.
 * @param {string} userData
 */
function forStudio(userData) {
  // oldest first: Studio takes the newest of several models for the same part or race
  return list(userData).filter(a => !a.problem).sort((x, y) => x.addedAt.localeCompare(y.addedAt)).map(a => {
    const dir = path.join(dirOf(userData), 'files', a.id);
    const at = (/** @type {string} */ n) => path.join(dir, n);
    return {
      id: a.id, for: a.for, kind: a.kind, skeleton: a.skeleton, skeletonName: a.skeletonName || '',
      // an idle in the model's own file (one .fbx with mesh and motion) counts as both
      models: (a.files.some(f => MODEL.test(f.name) && f.name !== a.idle) ? a.files.filter(f => MODEL.test(f.name) && f.name !== a.idle)
        : a.files.filter(f => MODEL.test(f.name))).map(f => at(f.name)),
      textures: textureSets(a, at),
      idle: a.idle ? at(a.idle) : '', idleFrom: a.idleFrom || '',
      sha256: a.files.map(f => f.sha256).join(''),
    };
  });
}

module.exports = { dirOf, add, remove, list, forStudio, shareable, problemOf, partChoices, Asset, Registry };
