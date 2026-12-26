// What the files in .margin look like, as far as the pages need it: a list or an object, and which of its parts are lists
// or objects. A file that reads as JSON but has another shape (changed by hand, or by another program) counts as damaged:
// it is moved aside and the last good copy is taken, like one that was cut off (atomic.cjs, readJSON).
const L = Array.isArray;
const O = (/** @type {unknown} */ v) => !!v && typeof v === 'object' && !L(v);

/** `[]`: a list of objects. Otherwise the names of the parts: `+` a list of objects, `*` a list, `:` an object. @type {Record<string, string>} */
const SHAPES = {
  'annotations.json': '[]', 'chapter-log.json': '[]',
  'roadmap.json': '+nodes +links +cards *ignored :mapped :chapters :plan',
  'schedule.json': '*days :posted +tiers :times', 'author-notes.json': ':chapters', 'book.json': '*chapters +pictures', 'setup.json': ':lists :values', 'settings.json': '',
  'ledger.json': '+perChapter +items', 'style-learning.json': ':checks +custom *off :ignoredText', 'notes-desk.json': '+proposals', 'muse.json': '',
  'inkwright/outline.json': '+chapters +arcs', 'inkwright/provenance.json': ':chapters', 'inkwright/mature.json': ':files', 'inkwright/codex.json': '[]',
  'inkwright/continuity.json': ':entities :snapshots :days :issues +diffs', 'inkwright/memory.json': ':arcs', 'inkwright/revision.json': ':done +own', 'inkwright/whereabouts.json': ':chapters',
  'inkwright/overnight.json': '*done', 'inkwright/character-talk.json': ':talks', 'inkwright/rehearsal.json': '', 'inkwright/outline-chat.json': '', 'inkwright/agent-review.json': '+changes', 'inkwright/chapter-revisions.json': ':chapters',
  'inkwright/context-log.json': '[]', 'inkwright/story-order.json': ':events', 'inkwright/blueprint.json': '', 'inkwright/bible-modules.json': '+modules',
};

/** Does a file have the shape the pages expect? A part that is missing is fine (every reader has its own beginning), and so is a file that says `null`: it was cleared on purpose, and an older copy would bring back what the author removed. @param {string} name @param {unknown} value */
function fits(name, value) {
  if (value === null) return true;
  if (/^inkwright\/cast\/[^/]+\.json$/.test(name)) return O(value) && typeof /** @type {any} */ (value).id === 'string';
  const shape = Object.hasOwn(SHAPES, name) ? SHAPES[name] : undefined;
  if (shape === undefined) return true;
  if (shape === '[]') return L(value) && value.every(O);
  if (!O(value) || (name === 'setup.json' && !Object.keys(/** @type {object} */ (value)).length)) return false;   // a planning session is never empty
  const v = /** @type {Record<string, unknown>} */ (value);
  return shape.split(' ').filter(Boolean).every(p => { const x = v[p.slice(1)]; return x === undefined || x === null || (p[0] === ':' ? O(x) : L(x) && (p[0] === '*' || x.every(O))); });
}

/** The same value without the listed parts that are `null`, so that each reader's own beginning counts for them. @param {string} name @param {any} value */
function filled(name, value) {
  const parts = ((Object.hasOwn(SHAPES, name) && SHAPES[name]) || '').split(' ').map(p => p.slice(1)).filter(Boolean);
  if (!O(value) || !parts.some(p => value[p] === null)) return value;
  if (name === 'setup.json') return { ...value, values: value.values || {}, lists: value.lists || {} };   // its readers go straight into both
  return Object.fromEntries(Object.entries(value).filter(([k, v]) => v !== null || !parts.includes(k)));
}

module.exports = { fits, filled, SHAPES };
