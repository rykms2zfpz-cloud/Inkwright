// Publishing (from Margin's store features): copy a chapter formatted for Royal Road, Scribble Hub, Wattpad or AO3,
// keep a release schedule with a buffer, mark chapters posted, author's notes, daily word goal and streak.
const md = require('./md.cjs');
const { words } = require('./novel.cjs');
const { localDay, pace, timeFor, health, TIMES } = require('./release.cjs');

/** @type {Record<string, any>} */
const PLATFORMS = {
  royalroad: { name: 'Royal Road', url: 'https://www.royalroad.com/account/login', sceneBreak: '<p style="text-align:center">* * *</p>', box: 'table',
    tip: 'Paste into the chapter editor (rich text). System windows become a bordered table, which Royal Road keeps.' },
  scribblehub: { name: 'Scribble Hub', url: 'https://www.scribblehub.com/', sceneBreak: '<p style="text-align:center">* * *</p>', box: 'table',
    tip: 'Paste into the chapter editor. Scribble Hub keeps tables, bold and italics.' },
  wattpad: { name: 'Wattpad', url: 'https://www.wattpad.com/', sceneBreak: '<p style="text-align:center">* * *</p>', box: 'plain',
    tip: 'Wattpad drops tables and fonts: System windows are pasted as bold lines. Paste into the part editor.' },
  patreon: { name: 'Patreon', url: 'https://www.patreon.com/', sceneBreak: '<p style="text-align:center">* * *</p>', box: 'plain',
    tip: 'Paste into a new Patreon post. Patreon drops tables: stat blocks are pasted as bold lines.' },
  ao3: { name: 'AO3', url: 'https://archiveofourown.org/', sceneBreak: '<hr />', box: 'pre', html: true,
    tip: 'Use the HTML tab of AO3\'s chapter form and paste there (the clipboard holds HTML source as plain text too).' },
};

function boxAs(/** @type {string} */ html, /** @type {any} */ mode) {
  return html.replace(/<pre class="system">([\s\S]*?)<\/pre>/g, (/** @type {any} */ _, /** @type {any} */ body) => {
    const rows = body.split('\n').map((/** @type {any} */ l) => l.replace(/^[\s┌└├╔╚╠╭╰┏┗┣━═─┐┘┤╗╝╣╮╯┓┛┫]+|[\s┐┘┤╗╝╣╮╯┓┛┫━═─]+$/g, '').replace(/^[│║┃]\s?|\s?[│║┃]$/g, '').trim()).filter((/** @type {any} */ r) => r && !/^[\u2500-\u257f\s]*$/.test(r));   // a row of nothing but lines is the frame
    if (mode === 'table') return `<table style="border:1px solid #888;border-collapse:collapse;margin:1em auto"><tbody>${rows.map((/** @type {any} */ r) => `<tr><td style="padding:2px 10px">${r}</td></tr>`).join('')}</tbody></table>`;
    if (mode === 'plain') return rows.map((/** @type {any} */ r) => `<p><strong>${r}</strong></p>`).join('\n');
    return `<pre>${body}</pre>`;
  });
}

function authorNotes(/** @type {any} */ novel) { return novel.load('author-notes.json', { defaultBefore: '', defaultAfter: '', chapters: {} }); }
function saveAuthorNotes(/** @type {any} */ novel, /** @type {any} */ n) { novel.store('author-notes.json', n); }

/** {html, text, title, words, tip} for the clipboard. */
function format(/** @type {any} */ novel, /** @type {string} */ rel, platform = 'royalroad', { includeNotes = true, includeTitle = false } = {}) {
  const p = PLATFORMS[platform] || PLATFORMS.royalroad;
  const src = novel.read(rel);
  const title = md.titleOf(src, (rel.split('/').pop() || '').replace(/\.md$/i, ''));
  let html = md.toHTML(src, { sceneBreak: p.sceneBreak, dropFirstHeading: !includeTitle, statBlocks: p.box });
  html = boxAs(html, p.box);
  const notes = authorNotes(novel);
  const n = notes.chapters[rel] || {};
  const before = includeNotes ? (n.before ?? notes.defaultBefore ?? '') : '';
  const after = includeNotes ? (n.after ?? notes.defaultAfter ?? '') : '';
  const text = md.toText(src, { dropFirstHeading: true });
  const left = md.pictures(src), tip = left ? `${p.tip} ${left === 1 ? 'A picture in the text was' : `${left} pictures in the text were`} left out: add ${left === 1 ? 'it' : 'them'} on the site.` : p.tip;
  if (p.html) return { html: null, text: html, title, words: words(text), tip, before, after };
  return { html, text, title, words: words(text), tip, before, after };
}

/** An author's note as HTML. It is typed as plain text: an empty line starts a paragraph, and < or & are shown as typed. @param {string} note */
const noteHTML = note => note.trim().split(/\n\s*\n/).map(p => `<p>${md.escHTML(p).replace(/\n/g, '<br />')}</p>`).join('\n');
/** What goes on the clipboard: the chapter between the author's notes. AO3 takes HTML source as plain text. @param {ReturnType<typeof format>} f */
function withNotes(f) {
  const around = (/** @type {string} */ chapter, /** @type {(note: string) => string} */ note, /** @type {string} */ line) => [f.before.trim() && note(f.before), chapter, f.after.trim() && note(f.after)].filter(Boolean).join(line);
  const html = (/** @type {string} */ chapter) => around(chapter, noteHTML, '\n<hr />\n');
  return f.html === null ? { html: undefined, text: html(f.text) } : { html: html(f.html), text: around(f.text, t => t.trim(), '\n\n---\n\n') };
}

// ---------- schedule ----------
const DAY = 86400000;

/** Planned release dates for unposted chapters, the buffer, and posted history. */
function plan(/** @type {any} */ novel) {
  const s = novel.schedule();
  const chapters = novel.chapters();
  const posted = s.posted || {};
  const unposted = chapters.filter((/** @type {any} */ c) => !posted[c.path]);
  const days = (s.days || []).length ? s.days : [2, 4, 6];
  const per = Math.max(1, Number(s.perDay) || 1);
  // Slots from today on (today counts if nothing was posted today yet).
  const today = new Date(); today.setHours(12, 0, 0, 0);
  const postedToday = Object.values(posted).filter(d => d && localDay(d) === localDay(today)).length;
  /** @type {any[]} */
  const slots = [];
  const times = { ...TIMES, ...s.times };
  for (let i = 0; slots.length < unposted.length && i < 3660; i++) {
    const d = new Date(today.getTime() + i * DAY);
    if (!days.includes(d.getDay() + 1)) continue;
    const free = i === 0 ? Math.max(0, per - postedToday) : per;
    for (let k = 0; k < free && slots.length < unposted.length; k++) slots.push({ date: localDay(d), time: timeFor(localDay(d), per - free + k, per, times) });
  }
  const planned = unposted.map((/** @type {any} */ c, /** @type {number} */ i) => ({ path: c.path, name: c.name, date: slots[i]?.date, time: slots[i]?.time || '', words: novel.facts(c.path).allWords }));
  const lastDate = planned.length ? planned[planned.length - 1].date : null;
  const bufferDays = lastDate ? Math.round((new Date(lastDate + 'T12:00').getTime() - today.getTime()) / DAY) : 0;
  const perWeek = days.length * per;
  return {
    schedule: { ...s, days, perDay: per, times },
    planned,
    posted: chapters.filter((/** @type {any} */ c) => posted[c.path]).map((/** @type {any} */ c) => ({ path: c.path, name: c.name, date: posted[c.path] })),
    buffer: unposted.length, bufferDays, lastDate, bufferWeeks: perWeek ? +(unposted.length / perWeek).toFixed(1) : 0, perWeek,
    nextRelease: planned[0] || null, pace: pace(per),
    wordsToday: novel.wordsToday(), dailyGoal: s.dailyGoal || 1500, streak: novel.streak(),
  };
}

/**
 * The buffer for the status bar: nothing until the author publishes (a chapter is marked as posted, or a tier is promised).
 * @param {any} novel
 */
function buffer(novel) {
  const s = novel.schedule();
  if (!Object.keys(s.posted || {}).length && !(s.tiers || []).some((/** @type {any} */ t) => t?.ahead > 0)) return null;
  const p = plan(novel), h = health(p, s.tiers || []);
  return { chapters: p.buffer, level: h.level, message: h.message, next: p.nextRelease?.date || null };
}

function markPosted(/** @type {any} */ novel, /** @type {string} */ rel, on = true) {
  const s = novel.schedule();
  s.posted = s.posted || {};
  if (on) s.posted[rel] = new Date().toISOString(); else delete s.posted[rel];
  novel.saveSchedule(s);
  return plan(novel);
}

function setSchedule(/** @type {any} */ novel, /** @type {Record<string, any>} */ patch) { novel.saveSchedule({ ...novel.schedule(), ...patch }); return plan(novel); }

module.exports = { PLATFORMS, format, withNotes, plan, buffer, markPosted, setSchedule, authorNotes, saveAuthorNotes, boxAs };
