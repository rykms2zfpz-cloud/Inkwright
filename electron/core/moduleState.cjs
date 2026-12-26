// What changes in a Story Bible section over the story (ADR 171): a death flag, a realm, who knows the secret. Each change
// is a line in the continuity file's list, with the chapter it happened in; it counts once the author approved it. The value
// in a chapter is worked out from those lines, so nothing from a later chapter gets in, in whatever order they were approved.
const crypto = require('crypto');
const continuity = require('./continuity.cjs');

const FILE = 'Story Bible.md';
const norm = (/** @type {any} */ s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** What an entry of a list is called: "The ball: she is accused …" → "The ball"; without a colon its first words. @param {string} text */
function nameOf(text) {
  const [, name = ''] = text.match(/^([^:]{2,60}):\s/) || [];
  return name.trim() || text.split(/\s+/).slice(0, 8).join(' ').replace(/[.,;!?]+$/, '').slice(0, 60);
}

/** @typedef {import('./bibleModules.cjs').Field} Field */
/**
 * One thing that is followed. `about`: the entry of a list; `who`: a person; `written`: what the Story Bible says about it.
 * @typedef {{ key: string, field: Field, module: string, title: string, label: string, secret: boolean, who?: string, about?: string, written: string }} Followed
 */
/** @typedef {Followed & { value: string, since: number }} State `since`: the chapter of the last change, 0 when it is as it started */

/** @param {any} s the continuity state @param {string} name */
const personKey = (s, name) => continuity.resolve(s, name)?.id || norm(name);
/** @param {any} s @param {any} d a change of a module's line */
const keyOf = (s, d) => [d.fieldId, d.entityId || (d.newEntity ? personKey(s, d.newEntity) : ''), norm(d.about)].join('|');

/** Everything the switched-on modules follow in this novel now. @param {any} novel @param {any} [s] the continuity state @returns {Followed[]} */
function followed(novel, s = continuity.load(novel)) {
  const sections = require('../builders/bibleSections.cjs'), on = sections.on(novel);
  if (!on.some(({ module }) => module.person.some(f => f.tracked) || module.sections.some(x => x.item?.tracked || x.fields.some(f => f.tracked)))) return [];
  const { parts, peopleOf } = require('../builders/storyBible.cjs'), { blockOf, mainOf, valueOf } = parts, { RESTING } = require('./canon.cjs');
  const text = novel.exists(FILE) ? String(novel.read(FILE)).replace(/\r\n/g, '\n') : '', lines = text.split('\n');
  const block = (/** @type {number} */ n, /** @type {string} */ title) => { const at = blockOf(lines, n, [title]); return at && !RESTING.test(lines[at.from] || '') ? lines.slice(at.from + 1, mainOf(lines, at).to) : []; };
  const { people, hero } = peopleOf(novel, text);
  return on.flatMap(({ module, full }) => {
    const want = (/** @type {{ level: string }} */ x) => full || x.level === 'core', base = { module: module.id, title: module.title };
    return [
      ...module.sections.filter(want).flatMap(x => {
        const at = block(x.section, x.title), one = (/** @type {Field} */ field) => ({ ...base, title: x.title, field, secret: field.secret });
        const item = x.item;
        return [
          ...(item?.tracked ? at.flatMap(l => { const v = valueOf(l, item); if (!v) return []; const about = nameOf(v); return [{ ...one(item), key: [item.id, '', norm(about)].join('|'), label: `${item.label}: ${about}`, about, written: v }]; }) : []),
          ...x.fields.filter(f => f.tracked && want(f)).map(f => ({ ...one(f), key: [f.id, '', ''].join('|'), label: f.label, written: at.map(l => valueOf(l, f)).find(Boolean) || '' })),
        ];
      }),
      ...module.person.filter(f => f.tracked && want(f)).flatMap(field => people.filter(p => field.who === 'all' || (hero && (field.who === 'hero') === (p === hero))).map(p => {
        const who = p.name.replace(/\s*\(\d{1,4}\)\s*$/, '');
        return { ...base, field, secret: field.secret, key: [field.id, personKey(s, who), ''].join('|'), label: `${who}: ${field.label}`, who, written: block(3, p.name).map(l => valueOf(l, field)).find(Boolean) || '' };
      })),
    ];
  });
}

/**
 * How everything stands at the end of a chapter; without a number, now. @param {any} novel @param {number} [chapter] @param {any} [s] @returns {State[]}
 */
function stateAt(novel, chapter = Infinity, s = continuity.load(novel)) {
  /** @type {Map<string, any>} */
  const last = new Map();
  for (const d of s.diffs) if (d.fieldId && d.status === 'approved' && Number(d.chapter) <= chapter) { const k = keyOf(s, d), was = last.get(k); if (!was || Number(d.chapter) >= Number(was.chapter)) last.set(k, d); }
  return followed(novel, s).map(f => {
    const d = last.get(f.key);
    return { ...f, value: String(d ? d.to : f.field.type === 'select' ? f.field.start ?? '' : f.written || f.field.start || ''), since: d ? Number(d.chapter) : 0 };
  });
}

/** The author says how it stands from a chapter on; their word needs no approval. @param {any} novel @param {{ key: string, to: string, chapter: number }} o */
function setByHand(novel, { key, to, chapter }) {
  const s = continuity.load(novel), f = followed(novel, s).find(x => x.key === key), value = String(to ?? '').trim(), n = Math.floor(Number(chapter));
  if (!f) throw new Error('This line is not in your Story Bible any more.');
  if (!value) throw new Error('Say how it stands now.');
  if (!(n >= 1)) throw new Error('Give the chapter in which it changes.');
  if (f.field.type === 'select' && !f.field.options?.includes(value)) throw new Error(`“${value}” is not one of the choices.`);
  s.diffs = s.diffs.filter((/** @type {any} */ d) => !(d.fieldId && d.byHand && Number(d.chapter) === n && keyOf(s, d) === key));
  s.diffs.push({ ...change(s, f, n), to: value, byHand: true, status: 'approved' });
  continuity.save(novel, s);
}

/** A new line for the list. @param {any} s @param {Followed} f @param {number} chapter @returns {any} */
function change(s, f, chapter) {
  const e = f.who ? continuity.resolve(s, f.who) : null;
  return { id: crypto.randomUUID(), fieldId: f.field.id, field: f.field.label, entityId: e?.id || null, ...(f.who && !e ? { newEntity: f.who } : {}), ...(f.about ? { about: f.about } : {}), ...(f.secret ? { secret: true } : {}), from: null, to: null, change: null, chapter };
}

module.exports = { followed, stateAt, setByHand, change, keyOf, nameOf };
