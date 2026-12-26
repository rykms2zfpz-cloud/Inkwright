// "Import cast" (Builders M13 item 7, ADR 073): characters the novel already knows (the codex, the plan, the Story Bible
// file, the roadmap) become draft sheets. No AI: names, ages and looks are copied, and a race is only guessed when the
// text names one. A draft is a sheet the author has not saved yet: it does not touch the codex, so a guess never reaches
// a prompt; saving it in the Cast view makes it a normal sheet, and there the codex's own age and look win (ADR 055).
const sheets = require('./sheets.cjs');
const { parseAge } = require('../ai/minorGate.cjs');

const key = (/** @type {any} */ t) => String(t ?? '').normalize('NFKC').trim().toLowerCase();
const one = (/** @type {any} */ t) => String(t ?? '').replace(/\s+/g, ' ').trim();

const PART = /^(?:(?:physical|early|personal|character)\s+)?(?:appearance|looks?|description|backstory|background|history|biography|life|personality|character|goals?|motivations?|wants?|needs?|fears?|skills?|abilities|powers?|magic|stats|role|notes?|voice|speech|psychology|relationships?|relations|arc|traits?|strengths?|weaknesses|flaws|equipment|gear|quotes?|secrets?|timeline|trivia|aussehen|hintergrund|geschichte|persönlichkeit|fähigkeiten|beziehungen|notizen)\b/i;

/**
 * Characters written by hand in a Story Bible: under a heading about characters or the cast, one per "- **Name** (19): …"
 * line, or one per sub-heading. Headings below a character ("Appearance") belong to them; a heading that only groups others
 * ("Main characters") is nobody. @param {string} md @returns {{ name: string, age: string, text: string }[]}
 */
function fromMarkdown(md) {
  /** @type {{ name: string, age: string, text: string }[]} */
  const out = [];
  let level = 0;                       // of the characters heading we are under
  /** @type {{ name: string, age: string, text: string } | null} */
  let open = null;                     // the sub-heading's character
  let at = 0, parts = false, reads = true;   // the depth of its heading, whether it has headings of its own, whether this one is read
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (h) {
      const depth = (h[1] || '').length, title = (h[2] || '').replace(/[*_]/g, '').trim();
      if (open && depth > at) {
        if (open.text.trim() || parts || PART.test(title)) { parts = true; reads = !/\brelation/i.test(title); if (reads) open.text += `${title}:\n`; continue; }
        out.pop();                     // nothing but other headings under it: a group
      }
      open = null; parts = false; reads = true; at = depth;
      if (level && depth > level) {
        const m = title.match(/^(.+?)(?:\s*\((\d{1,4})\))?$/);
        if (m && title.length <= 60 && !/\b(characters?|cast|relationships?)\b/i.test(title)) { open = { name: one(m[1]), age: m[2] || '', text: '' }; out.push(open); }
      } else level = /\b(characters?|cast)\b/i.test(title) ? depth : 0;
      continue;
    }
    if (!level) continue;
    const b = line.match(/^\s*[-*+]\s+\*\*(.+?)\*\*\s*(?:\((\d{1,4})\))?\s*[:–—-]?\s*(.*)$/);
    if (open) {
      const age = !open.age && line.match(parts ? /^\W*age\W{1,6}(\d{1,4})\b/i : /\bage\W{1,6}(\d{1,4})\b/i);   // not "at age 12" in a backstory
      if (age) open.age = age[1] || '';
      if (reads) open.text += `${line}\n`;
    } else if (b) out.push({ name: one(b[1]).replace(/:$/, ''), age: b[2] || '', text: one(b[3]) });
  }
  return out;
}

/** Race names that are also everyday words: they count only as "race: shade" or "a shade" at the end of a phrase. */
const EVERYDAY = new Set(['shade', 'giant', 'slime', 'fiend', 'siren', 'celestial', 'fairy']);
const quoted = (/** @type {string} */ t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[-\s]+/g, '[-\\s]?');

/** The race a text names, as an ancestry, and the word it was read from ('' when none is named). @param {string} text @param {any} lib */
function guessRace(text, lib) {
  const human = lib.races.has('human') ? 'human' : [...lib.races.keys()][0];
  const single = (/** @type {string} */ id) => [{ race: id, share: 1, regions: [] }];
  /** @type {{ at: number, len: number, word: string, ancestry: any[] }[]} */
  const hits = [];
  const look = (/** @type {string} */ term, /** @type {any[]} */ ancestry) => {
    const re = EVERYDAY.has(term) ? `(?:race\\s*:\\s*|\\ban?\\s+)(${quoted(term)})(?=\\s*(?:[,.;)\\n]|$))` : `(?<![\\p{L}-])(${quoted(term)})(?![\\p{L}-])`;
    const m = new RegExp(re, 'iu').exec(text);
    if (m) hits.push({ at: m.index, len: term.length, word: String(m[1]), ancestry });
  };
  const elf = lib.races.has('high-elf') ? 'high-elf' : null;
  for (const r of lib.races.values()) {
    const kin = r.name.match(/^Beast-kin \((.+)\)$/);
    for (const term of kin ? [`${kin[1]}-kin`, `${kin[1]}folk`, `${kin[1]} beast-kin`] : [r.name.toLowerCase()]) {
      look(term, single(r.id));
      if (!kin && human && r.id !== human) look(`half-${term}`, [{ race: human, share: 0.5, regions: [] }, { race: r.id, share: 0.5, regions: [] }]);
    }
  }
  if (elf) { look('elf', single(elf)); if (human) look('half-elf', [{ race: human, share: 0.5, regions: [] }, { race: elf, share: 0.5, regions: [] }]); }
  hits.sort((a, b) => a.at - b.at || b.len - a.len);   // the first one named; of two at the same place the longer
  return hits[0] ? { ancestry: hits[0].ancestry, word: hits[0].word } : { ancestry: single(human), word: '' };
}

/** "woman" or "man" when the look says exactly one of them. Never read from a name. @param {string} text */
function sexOf(text) {
  const f = /\b(woman|female|girl)\b/i.test(text), m = /\b(man|male|boy)\b/i.test(text);
  return f === m ? 'other' : f ? 'female' : 'male';
}

/**
 * Every character the novel knows and that has no sheet yet. For age and look the codex wins, then the plan, the Story
 * Bible file and the roadmap. `suggested` is false for the plan's "Opposition by arc", which are often groups.
 * @param {any} novel @param {any} lib
 * @returns {{ name: string, aliases: string[], age?: number, ageText: string, look: string, role: string, sex: string, ancestry: any[], raceWord: string, bible: string, from: string[], suggested: boolean, codexId?: string }[]}
 */
function known(novel, lib) {
  /** @type {Map<string, { name: string, aliases: string[], age: string, look: string, role: string, text: string, from: string[], suggested: boolean, codexId?: string }>} */
  const all = new Map();
  const add = (/** @type {string} */ from, /** @type {any} */ x, suggested = true) => {
    const name = one(x.name);
    if (!name) return;
    const aliases = (Array.isArray(x.aliases) ? x.aliases : []).map(one).filter(Boolean);
    const e = all.get(key(name)) || [...all.values()].find(y => y.aliases.some(a => key(a) === key(name)));
    if (!e) { all.set(key(name), { name, aliases, age: one(x.age), look: one(x.look), role: one(x.role), text: one(x.text), from: [from], suggested, ...(x.codexId ? { codexId: x.codexId } : {}) }); return; }
    e.aliases = [...new Set([...e.aliases, ...aliases])];
    e.age ||= one(x.age); e.look ||= one(x.look); e.role ||= one(x.role);
    e.text = `${e.text}\n${one(x.text)}`.trim();
    e.suggested ||= suggested;
    if (!e.from.includes(from)) e.from.push(from);
  };
  for (const c of novel.load(sheets.CODEX, []) || []) if (c?.kind === 'character') add('Codex', { name: c.name, aliases: c.aliases, age: c.age, look: c.appearance, text: c.text, codexId: c.id });
  const setup = novel.load('setup.json', null) || {};
  for (const list of ['characters', 'cast', 'antagonists'])
    for (const e of setup.lists?.[list] || []) add('Plan', { name: e?.name, age: e?.fields?.age, look: e?.fields?.look, role: e?.fields?.role, text: [e?.fields?.personality, e?.fields?.power].filter(Boolean).join('\n') }, list !== 'antagonists');
  // Sheets end up in prompts: no secrets, nobody who rests (ADR 171). An age counts wherever it stands, for the age check.
  const whole = novel.exists('Story Bible.md') ? novel.read('Story Bible.md') : '', people = fromMarkdown(require('../core/canon.cjs').known(whole));
  const ages = new Map(fromMarkdown(whole).map(c => [key(c.name), c.age]));
  for (const c of people) add('Story Bible', { name: c.name, age: c.age || ages.get(key(c.name)), text: c.text });
  /** @type {Map<string, string>} what the Story Bible file says, for the notes */
  const written = new Map();
  for (const c of people) written.set(key(c.name), c.text.trim());
  for (const n of (novel.load('roadmap.json', null) || {}).nodes || []) if (n?.kind === 'character' && !n.proposed) add('Roadmap', { name: n.title, aliases: n.aliases, age: n.age, look: n.appearance || n.look, text: n.summary });

  const taken = new Set(), linked = new Set();
  for (const s of sheets.list(novel)) { for (const n of [s.name, ...(s.aliases || [])]) taken.add(key(n)); if (s.codexId) linked.add(s.codexId); }
  return [...all.values()].filter(e => !taken.has(key(e.name)) && !(e.codexId && linked.has(e.codexId))).map(e => {
    const race = guessRace([e.look, e.role, e.text].join('\n'), lib);
    const age = parseAge(e.age);
    return { name: e.name, aliases: e.aliases, ...(age != null ? { age } : {}), ageText: e.age, look: e.look, role: e.role, sex: sexOf(e.look), ancestry: race.ancestry, raceWord: race.word,
      bible: written.get(key(e.name)) || '', from: e.from, suggested: e.suggested, ...(e.codexId ? { codexId: e.codexId } : {}) };
  });
}

/**
 * Makes a draft sheet for each picked character. The facts are read from the novel again, never taken from the window;
 * only the race may be chosen there. @param {any} novel @param {{ name: string, race?: string }[]} picks @param {any} lib
 */
function make(novel, picks, lib) {
  const all = known(novel, lib);
  const made = [];
  for (const p of picks) {
    const c = all.find(x => x.name === p.name);
    if (!c) continue;
    const race = p.race && lib.races.has(p.race) ? [{ race: p.race, share: 1, regions: [] }] : c.ancestry;
    made.push(sheets.saveDraft(novel, { id: sheets.newId(novel, c.name), name: c.name, aliases: c.aliases, sex: c.sex, role: c.role.slice(0, 200), ancestry: race,
      ...(c.age != null ? { age: c.age } : {}), look: c.look ? { description: c.look } : {}, ...(c.codexId ? { codexId: c.codexId } : {}),
      notes: [c.ageText && c.age == null ? `Age, as written so far: ${c.ageText}` : '', c.bible ? `From the Story Bible: ${c.bible.slice(0, 2000)}` : ''].filter(Boolean).join('\n') }, lib));
  }
  return made;
}

module.exports = { known, make, fromMarkdown, guessRace };
