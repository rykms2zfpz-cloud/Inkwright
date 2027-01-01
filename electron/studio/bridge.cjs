// Inkwright Studio bridge (M15 PR 13, ADR 050): finds Unreal Engine and the Studio project, starts and stops Studio,
// and calls the allowed InkwrightBridge functions over Unreal's Remote Control API (PUT /remote/object/call on
// 127.0.0.1:30010). Studio writes the bridge's real object path to <project>/Saved/inkwright-bridge.json when it
// starts; the spike found it is not the documented /Engine/PythonTypes path. Every failure becomes one plain sentence.
// Studio never writes novel files: Inkwright reads what it returns and saves through CharacterSheet itself.
const fs = require('fs');
const path = require('path');
const { appError } = require('../storage/atomic.cjs');

const HOST = 'http://127.0.0.1:30010';
/** The functions Studio's Remote Control allow-list (studio/Config/DefaultRemoteControl.ini) lets through. */
const FUNCTIONS = ['ping', 'apply_sheet', 'poll_changes', 'export', 'render_turntable', 'poll_choices', 'show_stats', 'universe'];

/**
 * Unreal Editor on this PC: the configured one first, then UE 5.x folders in the usual Epic install places,
 * newest version first. @param {{ configured?: string, roots?: string[], exists?: (p: string) => boolean,
 * list?: (dir: string) => string[] }} [o] @returns {{ exe: string, version: string } | null}
 */
function findEngine({ configured = '', roots = defaultRoots(), exists = fs.existsSync, list = safeList } = {}) {
  const exe = (/** @type {string} */ dir) => path.join(dir, 'Engine', 'Binaries', 'Win64', 'UnrealEditor.exe');
  if (configured) {
    const c = /UnrealEditor\.exe$/i.test(configured) ? configured : exe(configured);
    if (exists(c)) return { exe: c, version: versionOf(c) };
  }
  /** @type {{ exe: string, version: string }[]} */ const found = [];
  for (const root of roots)
    for (const name of list(root)) {
      if (!/^UE_5\.\d+$/.test(name)) continue;
      const e = exe(path.join(root, name));
      if (exists(e)) found.push({ exe: e, version: name.slice(3) });
    }
  found.sort((a, b) => Number(b.version.split('.')[1]) - Number(a.version.split('.')[1]));
  return found[0] || null;
}

/** "5.9" from …\UE_5.9\Engine\…, or "" when the folder is named differently. @param {string} exe */
function versionOf(exe) { return /UE_(5\.\d+)/i.exec(exe)?.[1] || ''; }

function defaultRoots() {
  if (process.platform !== 'win32') return [];
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  return [path.join(pf, 'Epic Games'), ...'CDEFG'.split('').map(d => `${d}:\\Epic Games`)];
}

/** @param {string} dir @returns {string[]} */
function safeList(dir) { try { return fs.readdirSync(dir); } catch { return []; } }

/** The .uproject in a Studio folder (the folder itself or the file). @param {string} dirOrFile */
function findProject(dirOrFile, list = safeList) {
  if (!dirOrFile) return null;
  if (/\.uproject$/i.test(dirOrFile)) return fs.existsSync(dirOrFile) ? dirOrFile : null;
  const f = list(dirOrFile).find(n => /\.uproject$/i.test(n));
  return f ? path.join(dirOrFile, f) : null;
}

/**
 * What Studio wrote at start-up, or null before its first start. @param {string} projectDir
 * @returns {{ objectPath: string, engine?: string } | null}
 */
function bridgeInfo(projectDir, read = (/** @type {string} */ p) => fs.readFileSync(p, 'utf8')) {
  try {
    const j = JSON.parse(read(path.join(projectDir, 'Saved', 'inkwright-bridge.json')));
    return typeof j.objectPath === 'string' && j.objectPath ? j : null;
  } catch { return null; }
}

/**
 * The sentence the author sees for a failed call. @param {{ status?: number, body?: string, cause?: any }} f
 */
function plainError({ status, body = '', cause }) {
  const code = cause?.cause?.code || cause?.code;
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || /fetch failed/i.test(String(cause?.message || '')))
    return 'Inkwright Studio is not running, or it is still starting. Open it from the Cast view and wait until the editor window is up.';
  if (cause?.name === 'TimeoutError' || cause?.name === 'AbortError') return 'Inkwright Studio did not answer in time. It may be busy (building a character takes a few minutes); try again then.';
  if (status && /not allowed|remote control settings/i.test(body))
    return 'Inkwright Studio refused the call: its Remote Control allow-list (Config/DefaultRemoteControl.ini) does not include it. Update the Studio project.';
  if (status && /object|not find|does not exist/i.test(body))
    return 'Inkwright Studio is running but its bridge is not loaded. Restart Studio; its Output Log should say "Studio bridge ready".';
  if (status) return `Inkwright Studio answered with an error (HTTP ${status}).`;
  return `Could not reach Inkwright Studio (${cause?.message || 'unknown error'}).`;
}

/**
 * A client for one Studio project. @param {{ projectDir: string, host?: string | undefined, fetch?: typeof globalThis.fetch,
 * info?: () => { objectPath: string } | null }} o
 */
function createClient({ projectDir, host = HOST, fetch = globalThis.fetch, info = () => bridgeInfo(projectDir) }) {
  /**
   * Calls one bridge function with one JSON payload; resolves to the bridge's answer without `ok`.
   * @param {string} fn @param {unknown} [payload] @param {{ timeoutMs?: number }} [o] @returns {Promise<any>}
   */
  async function call(fn, payload = {}, { timeoutMs = 30000 } = {}) {
    if (!FUNCTIONS.includes(fn)) throw appError('STUDIO_CALL', `Inkwright Studio has no function called ${fn}.`);
    const i = info();
    if (!i) throw appError('STUDIO_NOT_STARTED', 'Inkwright Studio has not started yet on this PC: open it once from the Cast view, so it can tell Inkwright where its bridge is.');
    /** @type {Response} */ let res;
    try {
      res = await fetch(`${host}/remote/object/call`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({ objectPath: i.objectPath, functionName: fn, parameters: { payload: JSON.stringify(payload) } }),
      });
    } catch (e) { throw appError('STUDIO_DOWN', plainError({ cause: e })); }
    const text = await res.text();
    if (!res.ok) throw appError('STUDIO_HTTP', plainError({ status: res.status, body: text }));
    /** @type {any} */ let out;
    try { out = JSON.parse(JSON.parse(text).ReturnValue); } catch { throw appError('STUDIO_REPLY', 'Inkwright Studio sent an answer Inkwright cannot read. Update the Studio project.'); }
    if (!out?.ok) throw appError('STUDIO_FAILED', String(out?.error || 'Inkwright Studio could not do that.'));
    const { ok: _ok, ...rest } = out;
    return rest;
  }
  return { call, ping: () => call('ping', {}, { timeoutMs: 5000 }) };
}

/**
 * The request for apply_sheet: the sheet, its base race's template, where Studio keeps the character, and the
 * MetaHuman values Inkwright worked out (electron/studio/metahuman.cjs), which Studio sets as they are, and the parts Studio can attach (step 15).
 * Registered models (step 15a, ADR 061; `assets.forStudio`) go along when they are for one of the character's parts
 * or its race, with the reference rigs they take their idle from; a part with a registered model is built even when
 * Studio has no model of its own for it.
 * @param {any} sheet @param {{ races: Map<string, any>, parts?: Map<string, any>, overlays?: Map<string, any> }} lib
 * @param {ReturnType<typeof import('./assets.cjs').forStudio>} [registered]
 * @param {Record<string, boolean>} [show] what to show inside the character
 */
function applyPayload(sheet, lib, registered = [], show = {}) {
  const M = require('./metahuman.cjs');
  const main = M.baseRace(sheet);
  const race = main ? lib.races.get(main) ?? null : null;
  const id = String(sheet.id || 'character').replace(/[^A-Za-z0-9_]/g, '_');
  const metahuman = M.toMetaHuman(sheet, lib);
  const parts = M.partsOf(sheet, lib);
  const all = [...parts.studio, ...parts.later];
  const assets = registered.filter(a => (a.kind === 'part' && a.for.part && all.includes(a.for.part)) || (a.kind !== 'part' && a.for.race && a.for.race === main));
  for (const a of [...assets]) {
    const rig = a.idleFrom && registered.find(r => r.id === a.idleFrom);
    if (rig && !assets.includes(rig)) assets.push(rig);
  }
  const has = new Set(assets.map(a => a.for.part).filter(Boolean));
  const later = parts.later.filter(p => !has.has(p));
  if (later.length) {
    const names = later.map(p => lib.parts?.get(p)?.name.toLowerCase() ?? p);
    metahuman.notes.push(`Studio cannot build ${names.join(', ')} yet (a later step).`);
  }
  const { inside, notes } = require('./inside.cjs').insideFor(sheet, race, lib, all, show);
  metahuman.notes.push(...notes);
  const { mood, note } = require('./moods.cjs').moodFor(sheet, show);
  if (note) metahuman.notes.push(note);
  return { adult: require('./pictures.cjs').adult(sheet), ...(inside ? { inside } : {}), ...(mood ? { mood } : {}), sheet, race, asset: `/Game/Inkwright/Characters/${id}`, metahuman, parts: [...parts.studio, ...parts.later.filter(p => has.has(p))],
    tones: M.tonesOf(sheet, race, lib), hair: require('./hair.cjs').hairFor(sheet, race, all), face: require('./face.cjs').faceFor(sheet, lib), assets };
}

/**
 * Starts Studio (Unreal Editor with the project) as its own window; Inkwright keeps the process so it can stop
 * only what it started. @param {{ exe: string, uproject: string, spawn?: typeof import('child_process').spawn }} o
 */
function launch({ exe, uproject, spawn = require('child_process').spawn }) {
  const child = spawn(exe, [uproject], { detached: false, stdio: 'ignore', windowsHide: false });
  child.on('error', () => undefined);   // reported by status(); a crash must not take Inkwright down
  return child;
}

/**
 * What Studio could not do while putting the character together, as sentences for the author. Studio goes on without
 * the piece, so without these nobody would know why it is not there.
 * @param {any} parts the parts report @param {any} [report] the whole report @returns {string[]}
 */
function partProblems(parts, report) {
  /** @type {string[]} */ const out = ['models_error', 'body_error', 'ear_error', 'head_error', 'layer_error', 'aura_error', 'hair_error', 'tint_error', 'inside_error', 'mood_error'].map(k => parts?.[k]).filter(x => typeof x === 'string' && x);
  if (typeof report?.face_error === 'string') out.push(report.face_error);
  if (report?.face === 'kept') out.push('The face was shaped by hand in Unreal, so Inkwright left it as it is.');
  for (const [id, why] of Object.entries(parts?.groom_error || {})) out.push(`Hair or fur ${id}: ${why}`);
  return out;
}

module.exports = { partProblems, HOST, FUNCTIONS, findEngine, findProject, bridgeInfo, plainError, createClient, applyPayload, launch, versionOf };
