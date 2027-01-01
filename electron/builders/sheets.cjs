// Character sheets (M12 PR 3, ADR 055). One file per character in `.margin/inkwright/cast/<id>.json`, keyed by id (not
// by a chapter path, so renaming or deleting chapters never touches them), read and written through the novel's
// own JSON store (atomic writes, rolling backups). Loose schema: keys a newer Inkwright wrote are kept.
//
// Bridges:
//   - codex (two-way): each sheet is linked to a character entry in the codex. The sheet fills the entry's `age` and
//     `appearance`; when the author changed one of them in the codex since the bridge last wrote it, the codex wins
//     and comes back into the sheet (a clash, when the sheet changed too, is reported). The entry's own text is the
//     author's and is only written when the bridge makes a new entry. Deleting a sheet leaves the entry.
//   - ledger: the numbers the story set (`ledger.json`, kept by the continuity pass) give the stats at a chapter.
//   - stat blocks: the resolved stats as a ```stat-status block (ADR 042).
const fs = require('fs');
const path = require('path');
const { CharacterSheet, Id, STAT_IDS } = require('./schemas.cjs');
const stats = require('./stats.cjs');

const DIR = 'inkwright/cast';
/** The codex file (electron/core/codex.cjs STORE; a test keeps the two equal). Not required from there, so this module stays strict-typed on its own. */
const CODEX = 'inkwright/codex.json';
const FIELDS = /** @type {const} */ (['age', 'appearance']);
/** Ledger stat names the stat ids answer to (the continuity pass writes what the chapter says). */
const NAMES = /** @type {Record<string, string>} */ ({ strength: 'STR', agility: 'AGI', vitality: 'VIT', intelligence: 'INT', wisdom: 'WIS', perception: 'PER', charisma: 'CHA', mana: 'MAN',
  ...Object.fromEntries(STAT_IDS.map(id => [id.toLowerCase(), id])) });

const err = (/** @type {string} */ m, code = 'CAST') => Object.assign(new Error(m), { code });

/** The file of a sheet; refuses anything that is not a plain id (no path tricks). @param {string} id */
function fileOf(id) {
  if (!Id.safeParse(id).success) throw err(`"${id}" is not a character id: ids are lower-case words joined by hyphens.`, 'CAST_ID');
  return `${DIR}/${id}.json`;
}

/** A sheet read back: checked when it can be, as stored when it can't (so the author can still fix it). @param {any} raw */
const tidy = raw => { const r = CharacterSheet.safeParse(raw); return r.success ? r.data : raw; };

/** One sheet, or null. @param {any} novel @param {string} id */
function get(novel, id) {
  const raw = novel.load(fileOf(id), null);
  return raw ? tidy(raw) : null;
}

/** The sheets there are, without reading them. @param {any} novel @returns {string[]} */
function ids(novel) {
  const dir = path.join(novel.dir, ...DIR.split('/'));
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(id => Id.safeParse(id).success);
}

/** Every sheet in the novel, by name. @param {any} novel @returns {any[]} */
function list(novel) {
  return ids(novel).map(id => get(novel, id)).filter(Boolean)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** Plain words for the first thing wrong with a sheet. @param {any} error */
function problem(error) {
  const i = error.issues?.[0];
  return i ? `${i.path?.length ? `${i.path.join('.')}: ` : ''}${i.message}` : String(error.message || error);
}

/** The races of a sheet as a short label: "High elf", "Human / High elf", or "Chimera". @param {any} sheet @param {any} lib */
function raceLabel(sheet, lib) {
  const names = sheet.ancestry.map((/** @type {any} */ a) => lib.races.get(a.race)?.name || a.race);
  return stats.isChimera(sheet.ancestry) ? `Chimera (${names.join(', ')})` : names.join(' / ');
}

/** The appearance text: the author's description, else race, sex and height. @param {any} sheet @param {any} lib */
function appearance(sheet, lib) {
  const own = typeof sheet.look?.description === 'string' ? sheet.look.description.trim() : '';
  if (own) return own;
  const base = lib.races.get([...sheet.ancestry].sort((a, b) => b.share - a.share)[0]?.race);
  const height = sheet.body?.heightCm || base?.presets?.[sheet.sex === 'male' ? 'male' : 'female']?.heightCm;
  return `${raceLabel(sheet, lib)} ${sheet.sex === 'female' ? 'woman' : sheet.sex === 'male' ? 'man' : 'person'}${height ? `, about ${Math.round(height)} cm tall` : ''}.`;
}

/**
 * Links the sheet to its codex entry and settles age and appearance both ways. Changes `sheet` (codexId, and the
 * codex's values where the author edited them there) and the stored codex.
 * @param {any} novel @param {any} sheet @param {any} lib @returns {{ field: string, sheet: any, codex: any }[]} the clashes
 */
function syncCodex(novel, sheet, lib) {
  const entries = /** @type {any[]} */ (novel.load(CODEX, []) || []);
  const lower = String(sheet.name).toLowerCase(), was = get(novel, sheet.id)?.name;
  // two people may share a name, and a valley may have the name of a man: an entry that belongs to another stays theirs
  const free = (/** @type {any} */ x) => !x.sheetId || x.sheetId === sheet.id || !get(novel, x.sheetId);
  let e = entries.find(x => sheet.codexId && x.id === sheet.codexId && free(x)) || entries.find(x => x.sheetId === sheet.id)
    || entries.find(x => String(x.name).toLowerCase() === lower && (x.kind || 'character') === 'character' && !x.worldId && free(x));
  if (was && was !== sheet.name) {   // a new name: the entry follows, and the old name still finds the person in the chapters and the ledger
    if (e && e.name === was) e.name = sheet.name;
    if (!(sheet.aliases || []).some((/** @type {string} */ a) => a.toLowerCase() === was.toLowerCase()) && was.toLowerCase() !== lower) sheet.aliases = [...(sheet.aliases || []), was];
  }
  const mine = { age: sheet.age, appearance: appearance(sheet, lib) };
  if (!e) {
    // the same shape and id rule as codex.seed: a new entry the author can edit in the codex like any other
    let id = String(sheet.name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'entry';
    while (entries.some(x => x.id === id)) id += '-2';
    e = { id, name: sheet.name, kind: 'character', aliases: [...(sheet.aliases || [])], activation: 'mention', priority: 5, tokenBudget: 300,
      text: [sheet.role, mine.appearance].filter(Boolean).join('. '), progressions: [], seeded: false };
    entries.push(e);
  }
  const entry = /** @type {any} */ (e);
  const base = entry.fromSheet || {};
  /** @type {{ field: string, sheet: any, codex: any }[]} */
  const clashes = [];
  /** @type {Record<string, any>} */
  const final = {};
  for (const f of FIELDS) {
    const s = mine[f], c = entry[f], b = base[f];
    if (c === undefined || c === b) final[f] = s;              // the codex hasn't been changed by hand: the sheet's value
    else {                                                      // the author changed it in the codex: it wins
      final[f] = c;
      if (s !== b && s !== c && b !== undefined) clashes.push({ field: f, sheet: s, codex: c });
    }
  }
  if (final.age !== undefined) { entry.age = final.age; sheet.age = final.age; }
  entry.appearance = final.appearance;
  if (final.appearance !== mine.appearance) sheet.look = { ...(sheet.look || {}), description: final.appearance };
  entry.fromSheet = { ...(final.age !== undefined ? { age: final.age } : {}), appearance: final.appearance };
  entry.sheetId = sheet.id;
  // Cast psychology (ADR 059, B5): a generated profile section and the writer's portrayal card; never the author's text
  const psych = require('./psych.cjs');
  const portrayal = psych.card(sheet, lib), profile = psych.profileMarkdown(sheet, lib);
  if (portrayal) { entry.portrayal = portrayal; entry.psychology = profile; } else { delete entry.portrayal; delete entry.psychology; }
  entry.aliases = [...new Set([...(entry.aliases || []), ...(sheet.aliases || [])])];
  sheet.codexId = entry.id;
  novel.store(CODEX, entries);
  return clashes;
}

/** A sheet that can be stored, or a plain sentence why not. @param {any} input @param {any} lib */
function checked(input, lib) {
  const r = CharacterSheet.safeParse({ schemaVersion: 1, ...input });
  if (!r.success) throw err(`This character can't be saved: ${problem(r.error)}.`, 'CAST_INVALID');
  const sheet = /** @type {any} */ (r.data);
  fileOf(sheet.id);
  stats.resolve(sheet, lib);   // throws a plain sentence for an unknown race or overlay
  return sheet;
}

/** Stores an imported sheet the author has not checked yet. The codex is left alone until they save it (ADR 073). @param {any} novel @param {any} input @param {any} lib */
function saveDraft(novel, input, lib) {
  const sheet = checked({ ...input, draft: true }, lib);
  sheet.updatedAt = new Date().toISOString();
  novel.store(fileOf(sheet.id), sheet);
  return sheet;
}

/**
 * Checks and saves a sheet, then settles it with the codex. Unknown races or overlays are refused.
 * @param {any} novel @param {any} input @param {any} lib the template library (`templates.loadAll()`)
 * @returns {{ sheet: any, conflicts: { field: string, sheet: any, codex: any }[] }}
 */
function save(novel, input, lib) {
  const sheet = checked(input, lib);
  delete sheet.draft;                 // the author saved it: an imported draft becomes a normal sheet (ADR 073)
  const conflicts = syncCodex(novel, sheet, lib);
  sheet.updatedAt = new Date().toISOString();
  novel.store(fileOf(sheet.id), sheet);
  return { sheet, conflicts };
}

/** Deletes a sheet. A copy goes to the novel's backups; the codex entry stays, unlinked. @param {any} novel @param {string} id */
function remove(novel, id) {
  const rel = fileOf(id);
  const abs = path.join(novel.dir, ...rel.split('/'));
  if (!fs.existsSync(abs)) throw err(`There is no character with the id "${id}".`, 'CAST_NONE');
  fs.mkdirSync(novel.backupDir, { recursive: true });
  fs.copyFileSync(abs, path.join(novel.backupDir, `cast-${id}-deleted-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
  fs.unlinkSync(abs);
  const entries = /** @type {any[]} */ (novel.load(CODEX, []) || []);
  if (entries.some(x => x.sheetId === id)) {
    novel.store(CODEX, entries.map(x => {
      if (x.sheetId !== id) return x;
      const { sheetId: _s, fromSheet: _f, ...rest } = x;
      return rest;
    }));
  }
  return true;
}

/** A ledger value as a number (percentages for integration as 0…1), or null. @param {any} v @param {boolean} share */
function num(v, share) {
  const n = Number(String(v ?? '').replace(/[%\s]|,(?=\d{3})/g, ''));
  if (!Number.isFinite(n) || String(v ?? '').trim() === '') return null;
  return share && (String(v).includes('%') || n > 1) ? n / 100 : n;
}

/**
 * The numbers the story set for this character by the end of chapter `chapter` (all of them when null): from the
 * ledger's current values, walked back through the per-chapter changes after that chapter. A value only set later
 * is unknown at that chapter and left out.
 * @param {any} novel @param {any} sheet @param {number | null} chapter
 * @returns {{ ledger: Record<string, number>, integration?: number }}
 */
function ledgerAt(novel, sheet, chapter) {
  const led = novel.load('ledger.json', null);
  /** @type {Record<string, number>} */
  const out = {};
  /** @type {number | undefined} */
  let integration;
  if (!led) return { ledger: out };
  const names = [sheet.name, ...(sheet.aliases || [])].map(n => String(n).toLowerCase()).sort((a, b) => b.length - a.length);
  const keyOf = (/** @type {string} */ stat) => (/^integration$/i.test(stat) ? 'integration' : NAMES[stat.toLowerCase()] || null);
  /** @type {Map<string, any>} */
  const current = new Map();
  for (const [who, vals] of Object.entries(led.current || {})) {
    if (!names.includes(who.toLowerCase())) continue;
    for (const [stat, v] of Object.entries(/** @type {any} */ (vals) || {})) { const k = keyOf(stat); if (k) current.set(k, v); }
  }
  /** @type {{ chapter: number, key: string, set?: any, delta?: number }[]} */
  const events = [];
  for (const row of led.perChapter || []) {
    const ch = Number(String(row.chapter || '').match(/\d+/)?.[0]);
    if (!Number.isFinite(ch)) continue;
    for (const part of String(row.changes || '').split(/;\s*/)) {
      const lowerPart = part.toLowerCase();
      const who = names.find(n => lowerPart.startsWith(`${n} `));
      if (!who) continue;
      const rest = part.slice(who.length + 1);
      const m = rest.match(/^(.+?) ([+-]\d+(?:\.\d+)?)$/) || rest.match(/^(.+?) → (.+)$/);
      const [, statName = '', value = ''] = m || [];
      const k = m && keyOf(statName.trim());
      if (!k) continue;
      events.push(rest.includes(' → ') ? { chapter: ch, key: k, set: value } : { chapter: ch, key: k, delta: Number(value) });
    }
  }
  for (const k of new Set([...current.keys(), ...events.map(e => e.key)])) {
    const share = k === 'integration';
    let v = null;
    if (chapter == null) v = num(current.get(k), share);
    else {
      const upTo = events.filter(e => e.key === k && e.chapter <= chapter);
      const after = events.filter(e => e.key === k && e.chapter > chapter);
      const lastSet = upTo.map((e, i) => (e.set !== undefined ? i : -1)).filter(i => i >= 0).at(-1);
      if (lastSet !== undefined) {
        v = num(upTo[lastSet]?.set, share);
        if (v != null) for (const e of upTo.slice(lastSet + 1)) v += e.delta || 0;
      } else if (!after.some(e => e.set !== undefined)) {
        const cur = num(current.get(k), share);
        if (cur != null) v = cur - after.reduce((n, e) => n + (e.delta || 0), 0);
      }
    }
    if (v == null) continue;
    if (share) integration = Math.min(1, Math.max(0, v));
    else out[k] = Math.round(v * 10) / 10;
  }
  return { ledger: out, ...(integration !== undefined ? { integration } : {}) };
}

/** The rank's name in the novel's power system (the sheet keeps its id); null when the system has no such rank any more. @param {any} novel @param {any} sheet */
const rankName = (novel, sheet) => {
  if (!sheet.rank) return null;
  const system = require('./powers.cjs').get(novel).system;
  return system ? system.ranks.find((/** @type {any} */ r) => r.id === sheet.rank)?.name || null : sheet.rank;
};

/** The resolved stats as a stat-status block (ADR 042), fenced. @param {any} sheet @param {Record<string, number>} values @param {any} lib */
function statusBlock(sheet, values, lib, rank = sheet.rank) {
  const extra = [`Race: ${raceLabel(sheet, lib)}`, ...(rank ? [`Rank: ${rank}`] : [])];
  return `\`\`\`stat-status\n${stats.statBlock(sheet.name, values, extra)}\n\`\`\``;
}

/**
 * A character's stats at a chapter (null: now), with the breakdown and the stat block.
 * @param {any} novel @param {string} id @param {number | null} chapter @param {any} lib
 */
function resolve(novel, id, chapter, lib) {
  const sheet = get(novel, id);
  if (!sheet) throw err(`There is no character with the id "${id}".`, 'CAST_NONE');
  const at = ledgerAt(novel, sheet, chapter);
  const r = stats.resolve(sheet, lib, at);
  return { ...r, chapter, block: statusBlock(sheet, r.stats, lib, rankName(novel, sheet)) };
}

/**
 * The stats of a sheet that is not saved yet (the Cast view while the author edits it). Nothing is written.
 * @param {any} novel @param {any} input @param {number | null} chapter @param {any} lib
 */
function preview(novel, input, chapter, lib) {
  const r = CharacterSheet.safeParse({ schemaVersion: 1, ...input });
  if (!r.success) throw err(`This character can't be shown yet: ${problem(r.error)}.`, 'CAST_INVALID');
  const sheet = /** @type {any} */ (r.data);
  const out = stats.resolve(sheet, lib, ledgerAt(novel, sheet, chapter));
  return { ...out, chapter, block: statusBlock(sheet, out.stats, lib, rankName(novel, sheet)) };
}

/** An id for a new character, from its name, that no other sheet has, nor a deleted one that somebody is still tied to. @param {any} novel @param {string} name */
function newId(novel, name) {
  const base = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/æ/gi, 'ae').replace(/ø/gi, 'o').replace(/ß/g, 'ss')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'character';
  const all = list(novel), gone = fs.existsSync(novel.backupDir) ? fs.readdirSync(novel.backupDir).map(f => f.match(/^cast-(.+)-deleted-/)?.[1]) : [];
  const members = (novel.load('inkwright/factions.json', null)?.factions || []).flatMap((/** @type {any} */ f) => (f.members || []).map((/** @type {any} */ m) => m.who));
  const taken = new Set([...all.map(x => x.id), ...all.flatMap(x => (x.relations || []).map((/** @type {any} */ r) => r.to)), ...members, ...gone]);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

module.exports = { DIR, CODEX, ids, list, get, save, saveDraft, remove, ledgerAt, resolve, preview, newId, statusBlock, appearance, syncCodex, raceLabel, rankName };
