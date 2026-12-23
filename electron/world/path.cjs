// The main character's path (Builders M17 item 25, ADR 084): stops with a place, chapters and a goal, in the order of the
// story. One file, `.margin/inkwright/path.json`; how far and how long is worked out each time (travel.cjs) and never stored.
const { StoryPath, SCHEMA_VERSION } = require('../builders/schemas.cjs');

const FILE = 'inkwright/path.json';

/** @param {any} novel @returns {{ who: string, stops: any[], problem: boolean }} a file that can't be read is left alone */
function read(novel) {
  const raw = novel.load(FILE, null);
  if (raw == null) return { who: '', stops: [], problem: false };
  const r = StoryPath.safeParse(raw);
  return r.success ? { who: r.data.who, stops: r.data.stops, problem: false } : { who: '', stops: [], problem: true };
}

/** @param {any} novel @param {{ who?: string, stops: any[] }} input */
function save(novel, { who, stops }) {
  if (read(novel).problem) throw new Error('The file with the path can’t be read, so nothing was changed. Is it from a newer version of Inkwright?');
  const r = StoryPath.safeParse({ ...(novel.load(FILE, null) || {}), schemaVersion: SCHEMA_VERSION, who: String(who || ''), stops });
  if (!r.success) { const i = r.error.issues[0]; throw new Error(`The path can't be saved: ${i?.path.join('.') || 'it'}: ${i?.message}.`); }
  novel.store(FILE, r.data);
}

module.exports = { FILE, read, save };
