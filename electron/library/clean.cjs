// Takes the notices of copy sites and donation links out of a book's text (ADR 063). In 90 of the author's EPUBs, about
// a fifth of the passages had one ("Find the original chapter at …"), often behind the last sentence of a paragraph and
// with the address disguised. Only the notice goes: the story around it stays.

/** Letters that look like Latin ones, used to hide an address from filters. One for one, so positions stay the same. */
const LOOKALIKE = new Map(Object.entries({ а: 'a', с: 'c', е: 'e', о: 'o', р: 'p', х: 'x', у: 'y', і: 'i', ѕ: 's', ο: 'o', ν: 'v', ι: 'i' }));
const INVISIBLE = /[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g;

const ADDRESS = '(?:https?://\\S+|\\bwww\\.\\S+|[A-Za-z0-9-]{3,} ?(?:\\.|\\(\\.\\)|\\[\\.\\]|\\bdot\\b) ?(?:com|net|org|io|gg)\\b)';
const SITE = `(?:${ADDRESS}|[Nn]ovel ?(?:[Pp]ing|[Bb]in|[Ff]ire|[Ff]ull)\\b)`;
const NOTICE = new RegExp(`(?:Enjoying the story\\? )?\\b(?:Find|Read|Follow|Visit|Get|New|This|The source|You are|Remember|Support)\\b[^.!?\\n]{0,70}?${SITE}[^.!?\\n]{0,60}[.!?]?`, 'g');
const ALONE = new RegExp(ADDRESS);
const SHORT = 120;   // a line this short with an address in it is nothing but the notice

/** @param {string} text */
function clean(text) {
  const seen = text.replace(INVISIBLE, '');
  const plain = seen.replace(/[а-яіѕονι]/g, c => LOOKALIKE.get(c) ?? c);
  let out = '', at = 0;
  for (const m of plain.matchAll(NOTICE)) { out += seen.slice(at, m.index); at = m.index + m[0].length; }
  out += seen.slice(at);
  const lines = out.split('\n');
  const kept = lines.filter(l => l.length > SHORT || !ALONE.test(l));
  return kept.length === lines.length && out === text ? text : kept.map(l => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

module.exports = { clean };
