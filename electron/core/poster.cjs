'use strict';
// A poster of a character for readers (M18 item 28, ADR 120): the app sets the words from the sheet, no model draws them. Everything is worked out for one chapter, so a
// poster never shows what readers don't know yet; what is on it is the author's choice. All text is escaped.
const { esc, fontFaces, artUrl } = require('./coverLayout.cjs');

const SIZE = Object.freeze({ width: 1600, height: 2400 });
const PARTS = Object.freeze({ role: 'Role', race: 'Race', age: 'Age', rank: 'Rank', stats: 'Stats', traits: 'Traits', handicaps: 'Handicaps', skills: 'Skills' });
const STATS = Object.freeze({ STR: 'Strength', AGI: 'Agility', VIT: 'Vitality', INT: 'Intelligence', WIS: 'Wisdom', PER: 'Perception', CHA: 'Charisma', MAN: 'Mana' });
const LOOKS = /** @type {Record<string, { title: string, paper: string, ink: string, soft: string, accent: string, line: string, bar: string, css: string }>} */ ({
  night: { title: 'Night', paper: '#12131a', ink: '#f3ead8', soft: '#b9b0a0', accent: '#d9a441', line: 'rgba(217,164,65,.45)', bar: 'rgba(255,255,255,.12)', css: '' },
  parchment: { title: 'Parchment', paper: '#efe3c8', ink: '#33261a', soft: '#6b563f', accent: '#8c2f1b', line: 'rgba(90,60,30,.45)', bar: 'rgba(60,40,20,.16)', css: '' },
  system: { title: 'System window', paper: '#071521', ink: '#dff6ff', soft: '#8fc3d8', accent: '#48d6ff', line: 'rgba(72,214,255,.6)', bar: 'rgba(72,214,255,.14)',
    css: '.panel { border: 3px solid rgba(72,214,255,.7); box-shadow: 0 0 40px rgba(72,214,255,.35), inset 0 0 60px rgba(72,214,255,.12); background: rgba(6,24,38,.86); padding: 44px 40px; margin-right: -34px; }' },
});
/** How many of each fit; the rest is counted. */
const MOST = Object.freeze({ traits: 8, handicaps: 5, skills: 10 });

/** Skills known at a chapter (null: now). @param {any} k @param {number | null} chapter */
const knows = (k, chapter) => (chapter == null ? k.status === 'known'
  : ['known', 'lost'].includes(k.status) && (k.fromChapter ?? 0) <= chapter && (k.untilChapter == null ? k.status === 'known' : k.untilChapter >= chapter));

/** @param {string[]} names @param {number} most */
const short = (names, most) => (names.length > most ? [...names.slice(0, most - 1), `… and ${names.length - most + 1} more`] : names);

/**
 * What stands on the poster. @param {any} sheet @param {{ show: string[], chapter: number | null, line?: string, stats: Record<string, number>, race: string, rank?: string, traits: Map<string, any>, skills: Map<string, any> }} o
 */
function content(sheet, { show, chapter, line = '', stats, race, rank = '', traits, skills }) {
  const has = (/** @type {string} */ k) => show.includes(k);
  const named = (/** @type {string[]} */ ids) => ids.map(id => traits.get(id)?.name || id);
  const values = Object.entries(STATS).map(([id, label]) => ({ label, value: Number(stats[id]) || 0 }));
  const top = Math.max(20, ...values.map(v => v.value));
  return {
    name: String(sheet.name || ''), line: String(line).trim().slice(0, 300), chapter,
    facts: [has('role') && sheet.role, has('race') && race, has('age') && sheet.age != null && `${sheet.age} years old`].filter(Boolean).map(String),
    rank: has('rank') ? String(rank || '') : '',
    stats: has('stats') ? values.map(v => ({ ...v, part: Math.round(100 * v.value / top) })) : [],
    traits: has('traits') ? short(named(sheet.traits || []), MOST.traits) : [],
    handicaps: has('handicaps') ? short(named(sheet.handicaps || []), MOST.handicaps) : [],
    skills: has('skills') ? short((sheet.skills || []).filter((/** @type {any} */ k) => knows(k, chapter)).map((/** @type {any} */ k) => skills.get(k.skill)?.name || k.skill), MOST.skills) : [],
  };
}

/** The poster as a page of 1600 × 2400 px. @param {ReturnType<typeof content>} c @param {{ look?: string, art?: string, fontDir: string }} o */
function html(c, { look = 'night', art = '', fontDir }) {
  const l = LOOKS[look];
  if (!l) throw new Error('Pick one of the looks.');
  const list = (/** @type {string} */ title, /** @type {string[]} */ names, kind = '') => (names.length ? `<section class="${kind}"><h2>${title}</h2><ul>${names.map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>` : '');
  const side = Boolean(art);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${fontFaces({ fontDir })}
* { box-sizing: border-box; margin: 0; padding: 0; } html, body { width: ${SIZE.width}px; height: ${SIZE.height}px; overflow: hidden; }
body { background: ${l.paper}; color: ${l.ink}; font: 500 40px/1.25 'EB Garamond', serif; position: relative; }
.art { position: absolute; left: 0; top: 250px; bottom: 0; width: 1060px; background: url('${artUrl(art)}') center / cover no-repeat; -webkit-mask-image: linear-gradient(90deg, #000 72%, transparent), linear-gradient(180deg, transparent, #000 9%); -webkit-mask-composite: source-in; }
.frame { position: absolute; inset: 28px; border: 3px solid ${l.line}; }
header { position: absolute; left: 90px; right: 90px; top: 84px; text-align: center; }
h1 { font: 700 150px/1.02 'Cinzel', serif; overflow-wrap: anywhere; } .facts { font: 600 38px 'Cinzel', serif; letter-spacing: .08em; color: ${l.accent}; margin-top: 16px; }
/* the words stand in the middle of what is left beside the picture */
.side { position: absolute; ${side ? 'left: 960px; right: 84px' : 'left: 200px; right: 200px'}; top: 420px; bottom: 100px; display: flex; flex-direction: column; justify-content: center; }
.panel { font-size: calc(40px * var(--k, 1)); }
.panel section { margin-top: 1em; } .panel section:first-child { margin-top: 0; }
h2 { font: 600 1em 'Cinzel', serif; letter-spacing: .12em; text-transform: uppercase; color: ${l.accent}; border-bottom: 2px solid ${l.line}; padding-bottom: .2em; margin-bottom: .4em; }
.rank { font: 700 1.5em/1.1 'Cinzel', serif; } .line { font-style: italic; font-size: 1.1em; }
.stat { display: grid; grid-template-columns: 1fr auto; margin-bottom: .38em; } .stat i { grid-column: 1 / 3; height: .26em; margin-top: .14em; background: ${l.bar}; } .stat i b { display: block; height: 100%; background: ${l.accent}; }
ul { list-style: none; } li { overflow-wrap: anywhere; } ${side ? '' : 'ul { columns: 2; } '} .minus li { color: ${l.soft}; }
footer { position: absolute; left: 0; right: 0; bottom: 44px; text-align: center; font: 500 28px 'EB Garamond', serif; color: ${l.soft}; }
${l.css}</style></head><body>${side ? '<div class="art"></div>' : ''}<div class="frame"></div>
<header><h1>${esc(c.name)}</h1>${c.facts.length ? `<div class="facts">${c.facts.map(esc).join(' · ')}</div>` : ''}</header>
<div class="side"><main class="panel">${c.line ? `<section class="line">${esc(c.line)}</section>` : ''}${c.rank ? `<section><h2>Rank</h2><div class="rank">${esc(c.rank)}</div></section>` : ''}
${c.stats.length ? `<section><h2>Stats</h2>${c.stats.map(s => `<div class="stat"><span>${s.label}</span><span>${s.value}</span><i><b style="width:${s.part}%"></b></i></div>`).join('')}</section>` : ''}
${list('Traits', c.traits)}${list('Handicaps', c.handicaps, 'minus')}${list('Skills', c.skills)}</main></div>
${c.chapter == null ? '' : `<footer>As of chapter ${Number(c.chapter)}</footer>`}</body></html>`;
}

/** Runs in the page: makes a long name and a full panel smaller until they fit. true when they do. */
const FIT = `(() => { const h = document.querySelector('h1'), p = document.querySelector('.panel'), side = document.querySelector('.side'), head = document.querySelector('header');
  for (let s = 150; s > 60 && h.offsetHeight > 170; s -= 6) h.style.fontSize = s + 'px';
  side.style.top = Math.max(420, head.getBoundingClientRect().bottom + 50) + 'px';
  const room = () => side.clientHeight - p.offsetHeight;
  let k = 1.25; p.style.setProperty('--k', k); while (room() < 0 && k > 0.45) { k -= 0.04; p.style.setProperty('--k', k); }
  return room() >= 0; })()`;

module.exports = { SIZE, PARTS, LOOKS, MOST, content, html, FIT };
