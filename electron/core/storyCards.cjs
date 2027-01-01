// Story cards (ADR 112): the interactive half of the story setup. Hand-written decks in resources/story-cards/, one file per
// act; every deck asks one question and names the place in the plan its answer belongs to. What the author picks is copied
// into the Blueprint (`cards`), so a later change of the decks never changes a story, and `seeds` turns it into Story Bible
// fields. No AI is needed; `ideas` asks one for more cards.
const fs = require('node:fs');
const path = require('node:path');
const catalog = require('./catalog.cjs');
const feel = require('./feel.cjs');

const DIR = path.join(__dirname, '..', '..', 'resources', 'story-cards');
/** Lists whose entries come from cards, and the field a card's text goes into. */
const LIST_FIELD = /** @type {Record<string, string>} */ ({ places: 'look', factions: 'goal', cast: 'role', history: 'what', rules: 'rule', fates: 'what', threads: 'payoff', relationships: 'start', mysteries: 'question', interludes: 'purpose', banned: 'why', tracked: 'meaning' });
const ROLE = /** @type {Record<string, string>} */ ({ hero: 'Protagonist.', foe: 'Antagonist.' });
const PEOPLE = /** @type {Record<string, string>} */ ({ hero: 'The hero', foe: 'The opponent' });

/** @typedef {{ id: string, title: string, text: string, tags: string[], lean?: string[] }} Card  `lean`: "~dark" in a file: the card fits any story, but best one with this mood, and not the opposite (F4, ADR 174) */
/** @typedef {{ id: string, act: string, question: string, to: string[], max: number, own: string, old?: boolean, cards: Card[] }} Deck  `old`: no longer asked; what a novel answered there stays */
/** @typedef {{ id: string, title: string, intro: string, more?: boolean, decks: Deck[] }} Act  `more`: only on the pages of the guided setup (ADR 122) */

const slug = (/** @type {string} */ t) => t.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Where a deck writes: a plan field, a list, `hero.<field>` / `foe.<field>` or `name:hero` / `name:foe`. @param {string} to */
function knows(to) {
  if (/^name:(hero|foe)$/.test(to)) return true;
  const who = to.match(/^(hero|foe)\.(\w+)$/);
  if (who) return !!catalog.list('characters')?.fields.some(f => f.key === who[2]);
  return LIST_FIELD[to] ? !!catalog.list(to)?.fields.some(f => f.key === LIST_FIELD[to]) : !!catalog.field(to);
}

/** @type {Act[] | null} */ let shipped = null;
/** The decks, act by act. One readable error lists every problem. @param {string} [dir] @returns {Act[]} */
function load(dir = DIR) {
  if (dir === DIR && shipped) return shipped;
  /** @type {string[]} */ const bad = [];
  const seen = new Set();
  const acts = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).map(f => {
    const a = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    return { id: a.id, title: a.title, intro: a.intro, ...(a.more ? { more: true } : {}), decks: a.decks.map((/** @type {any} */ d) => {
      if (seen.has(d.id)) bad.push(`${f}: the deck "${d.id}" is there twice`);
      seen.add(d.id);
      const to = String(d.to).split(',').map(x => x.trim());
      for (const t of to) if (!knows(t)) bad.push(`${f}: ${d.id}: the plan has no "${t}"`);
      const ids = new Set();
      const cards = d.cards.map((/** @type {string} */ line) => {
        const [title = '', text = '', tags = '', mood = ''] = line.split('|').map(x => x.trim()), odd = /** @type {string[]} */ ([]);
        const id = `${d.id}.${slug(title)}`;
        if (!title) bad.push(`${f}: ${d.id}: "${line}" needs a title`);
        if (ids.has(id)) bad.push(`${f}: ${d.id}: "${title}" is there twice`);
        ids.add(id);
        const all = tags.split(/\s+/).filter(Boolean), lean = all.filter(t => t.startsWith('~')).map(t => t.slice(1));
        const felt = mood ? feel.read(mood, odd) : null;
        if (odd.length) bad.push(`${f}: ${d.id}: "${title}": no bar can do "${odd.join(', ')}"`);
        return { id, title, text, tags: all.filter(t => !t.startsWith('~')), ...(lean.length ? { lean } : {}), ...(felt ? { mood: felt } : {}) };
      });
      return { id: d.id, act: a.id, question: d.question, to, max: d.max || 1, own: d.own || '', ...(d.old ? { old: true } : {}), cards };
    }) };
  });
  if (bad.length) throw new Error(`The story cards have ${bad.length} problem(s):\n- ${bad.join('\n- ')}`);
  if (dir === DIR) shipped = acts;
  return acts;
}

/** The cards of the feel question. @param {Act[]} [acts] */
const feelCards = (acts = load()) => allDecks(acts).find(d => d.id === 'feel')?.cards || [];
const allDecks = (/** @type {Act[]} */ acts) => acts.flatMap(a => a.decks);
/** "Title. Text" as Story Bible text. @param {{ title: string, text?: string }} c */
const line = c => (c.text ? `${c.title}${/[.?!…"]$/.test(c.title) ? '' : '.'} ${c.text}` : c.title);
const lower = (/** @type {string} */ t) => t.charAt(0).toLowerCase() + t.slice(1);

/** Decks whose cards say what power takes; every other rule says what is so (F5, ADR 174). */
const COSTS = ['world-cost'];

/** One list entry from a card. A relationship says how it begins, turns and ends; a secret is a question and its truth. @param {string} list @param {any} c */
function entry(list, c, deck = '') {
  const text = c.text || '';
  if (list === 'relationships') {
    const m = text.match(/^They (.+?), (turns?|are tested|is tested) (.+?),? and end (.+?)\.?$/);
    if (m) return { name: c.title, fields: { start: `They ${m[1]}.`, turns: `${m[2].startsWith('turn') ? 'Turns' : 'Tested'} ${m[3]}.`, end: `They end ${m[4]}.` } };
  }
  if (list === 'mysteries' && text.includes('? ')) { const at = text.indexOf('? ') + 1; return { name: c.title, fields: { question: text.slice(0, at), truth: text.slice(at).trim() } }; }
  if (list === 'rules' && text && COSTS.includes(deck)) return { name: c.title, fields: { rule: `${c.title}.`, cost: text } };
  return { name: c.title, fields: { [LIST_FIELD[list] || 'what']: list === 'rules' || !text ? line(c) : text } };
}

/**
 * What the picked cards say, as Story Bible fields and list entries, plus a premise put together from them.
 * @param {any} bp @param {Act[]} [acts]
 * @returns {{ values: Record<string, string>, lists: Record<string, { name: string, fields: Record<string, string> }[]> }}
 */
function seeds(bp, acts = load()) {
  const picked = new Map((bp?.cards || []).map((/** @type {any} */ p) => [p.deck, p.items || []]));
  /** @type {Record<string, string>} */ const values = {};
  /** @type {Record<string, { name: string, fields: Record<string, string> }[]>} */ const lists = {};
  /** @type {Record<string, { name: string, fields: Record<string, string> }>} */ const people = {};
  const person = (/** @type {string} */ who) => (people[who] ||= { name: PEOPLE[who] || who, fields: {} });
  const more = (/** @type {Record<string, string>} */ o, /** @type {string} */ k, /** @type {string} */ v) => { if (v) o[k] = o[k] ? `${o[k]} ${v}` : v; };
  for (const d of allDecks(acts)) {
    const items = picked.get(d.id) || [];
    if (!items.length) continue;
    for (const to of d.to) {
      const who = to.match(/^(hero|foe)\.(\w+)$/);
      if (to.startsWith('name:')) person(to.slice(5)).name = items[0].title;
      else if (who) more(person(String(who[1])).fields, String(who[2]), items.map(line).join(' '));
      else if (LIST_FIELD[to]) for (const c of items) { const e = entry(to, c, d.id); if (!(lists[to] ||= []).some(x => x.name === e.name)) lists[to].push(e); }
      else if (d.id === 'feel' && to === 'core.tone') more(values, to, items.filter((/** @type {any} */ c) => !c.id?.startsWith('feel.') || d.cards.some(x => x.id === c.id)).map((/** @type {any} */ c) => `${c.title}.`).join(' '));   // a feel from before F6 never spoke of the tone
      else more(values, to, items.map(line).join(' '));
    }
  }
  const mood = feel.sentence(bp, feelCards(acts));
  if (mood) more(values, 'core.tone', mood);
  const one = (/** @type {string} */ id) => picked.get(id)?.[0];
  const start = one('hero-start'), opening = one('opening'), want = one('hero-want'), foe = one('foe-who');
  if (start && (opening || want)) values['core.premise'] = [`${people.hero?.name || PEOPLE.hero}: ${lower(start.title)}.`, opening?.text, want?.text, foe && `${people.foe?.name || PEOPLE.foe}: ${lower(foe.title)}.`].filter(Boolean).join(' ');
  for (const who of ['hero', 'foe']) if (people[who]) (lists.characters ||= []).push({ name: people[who].name, fields: { ...people[who].fields, role: [ROLE[who], people[who].fields.role].filter(Boolean).join(' ') } });
  return { values, lists };
}

/** The plan fields and lists that have a deck. @param {Act[]} [acts] */
const keys = (acts = load()) => [...new Set(allDecks(acts).flatMap(d => d.to))].filter(t => !/[.:](hero|foe)$|^(hero|foe)\./.test(t));

/**
 * Puts cards into a running plan: as text of a field, or as entries of a list. An entry that is there already stays as it is.
 * @param {any} s the plan @param {string} key @param {{ title: string, text?: string }[]} items @param {boolean} add keep what the field says and add to it
 * @param {(s: any, list: string, name: string, rename: string | undefined, fields: Record<string, string>) => void} upsert
 */
function use(s, key, items, add, upsert) {
  if (!keys().includes(key)) throw new Error('There are no cards for that part of the plan.');
  const cards = (Array.isArray(items) ? items : []).filter(c => typeof c?.title === 'string' && c.title.trim()).slice(0, 60);
  if (!cards.length) return;
  if (LIST_FIELD[key]) {
    for (const c of cards) {
      const e = entry(key, c, allDecks(load()).find(d => COSTS.includes(d.id) && d.cards.some(x => x.title === c.title))?.id);
      if (!(s.lists[key] || []).some((/** @type {any} */ x) => x.name.toLowerCase() === e.name.toLowerCase())) { upsert(s, key, e.name, undefined, e.fields); s.edited = [...new Set([...(s.edited || []), `${key}:${e.name}`])]; }
    }
  } else {
    s.values[key] = [add && s.values[key], ...cards.map(line)].filter(Boolean).join(' ');
    s.edited = [...new Set([...(s.edited || []), key])];
  }
  s.reviewed = false;
}

/** The picked titles, one line per act, for the prompts. @param {any} bp @param {Act[]} [acts] @returns {{ act: string, text: string }[]} */
function lines(bp, acts = load()) {
  const picked = new Map((bp?.cards || []).map((/** @type {any} */ p) => [p.deck, p.items || []]));
  return acts.map(a => ({ act: a.id, text: a.decks.filter(d => picked.get(d.id)?.length).map(d => `${d.question} ${picked.get(d.id).map((/** @type {any} */ c) => c.title).join(' + ')}.`).join(' ') })).filter(x => x.text);
}

// ---------- more cards from an AI ----------
const SCHEMA = { type: 'object', properties: { cards: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' } }, required: ['title', 'text'] } } }, required: ['cards'] };
const COUNT = 6;

/**
 * Asks for six more cards that fit the story so far.
 * @param {any} bp @param {string | { id: string, question: string, examples?: { title: string, text?: string }[] }} deckId a question of the cards, or any other one with examples
 * @param {{ direction?: string, seen?: string[], context?: string }} o
 * @param {(q: { system: string, prompt: string, schema: any, onItem?: (c: any) => void }) => Promise<any>} ask @param {Act[]} [acts]
 * @param {(cards: Card[]) => void} [onCards] hears of every usable card as soon as it is there (ADR 177) @returns {Promise<Card[]>}
 */
async function ideas(bp, deckId, { direction = '', seen = [], context = '' }, ask, acts = load(), onCards) {
  const d = typeof deckId === 'string' ? allDecks(acts).find(x => x.id === deckId)
    : { id: String(deckId?.id || 'own'), question: String(deckId?.question || '').slice(0, 200), to: [], cards: (deckId?.examples || []).slice(0, 3).map(c => ({ title: String(c?.title || '').slice(0, 200), text: String(c?.text || '').slice(0, 400) })) };
  if (!d) throw new Error('That question does not exist.');
  const story = lines(bp, acts).map(l => l.text).join('\n');
  const naming = d.to[0]?.startsWith('name:');
  const system = naming
    ? `You suggest names for ${d.to[0] === 'name:foe' ? 'the main opponent' : 'the hero'} of a novel. The title of each card is only the name (one to three words: a person's name, or a title people use for them). The text says in one short, plain sentence how the name feels. The names come from different languages and sound different from each other. Never use a name from an existing work, and never use: ${require('./knowledge.cjs').bannedNames.join(', ')}.`
    : `You write idea cards for a novelist who is planning a story by picking cards. Each card has a title (2 to 7 words) and a text (one or two plain sentences, at most 30 words, in the present tense). Every card must be concrete, different from the others and fit the story so far. Use people, work, food, money, weather, animals and things with a use; no riddles, and no clocks, mirrors, locked doors, echoes, whispers or books that write themselves. No clichés, no names of existing works, no explanations.`;
  const prompt = [`Question: ${d.question}`, context && `Setup: ${context}`, story ? `The story so far:\n${story}` : '', direction && `The author asks for: ${direction}`,
    `Cards in this style:\n${d.cards.slice(0, 3).map(c => `- ${c.title}: ${c.text}`).join('\n')}`,
    seen.length ? `Do not repeat: ${seen.slice(0, 40).join('; ')}` : '', naming ? `Write ${COUNT} cards, each with a new name.` : `Write ${COUNT} new cards.`].filter(Boolean).join('\n\n');
  const known = new Set(seen.map(slug));
  const banned = new Set(require('./knowledge.cjs').bannedNames.map((/** @type {string} */ n) => n.toLowerCase()));
  /** @type {Card[]} */
  const out = [];
  const take = (/** @type {any} */ c) => {
    const title = String(c?.title || '').trim().replace(/[.:]$/, '').slice(0, 80), text = String(c?.text || '').trim().slice(0, 400);
    if (!title || known.has(slug(title)) || (naming && title.split(/\s+/).some(w => banned.has(w.toLowerCase())))) return;
    known.add(slug(title));
    out.push({ id: `ai.${d.id}.${slug(title)}`, title, text, tags: [] });
    onCards?.([...out]);
  };
  const v = await ask({ system, prompt, schema: SCHEMA, ...(onCards ? { onItem: take } : {}) });
  for (const c of Array.isArray(v?.cards) ? v.cards : []) take(c);   // the ones that came early are known by now
  if (!out.length) throw new Error('The AI sent no usable ideas. Try again, or give it a direction.');
  return out;
}

module.exports = { feelCards, DIR, load, seeds, lines, ideas, entry, keys, use, SCHEMA };
