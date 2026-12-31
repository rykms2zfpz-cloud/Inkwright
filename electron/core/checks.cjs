// Offline checks that run before Claude is asked anything: during planning after every turn (their findings go to
// Claude with the next message and must be dealt with before planning can end), and while writing on every chapter.
const catalog = require('./catalog.cjs');
const price = require('./cost.cjs');

/** setup.json is untyped JSON from disk: the checks read it defensively. @typedef {any} Setup */
/** @typedef {{ id: string, severity: 'error' | 'warning', text: string, about: string }} Issue */
/** @typedef {(id: string, severity: 'error' | 'warning', text: string, about: string) => void} Add */
/** @typedef {{ name: string, about: string }} Known */

/** @type {Set<string> | null} */
let dict = null;
/** @param {unknown} w */
function isDictionaryWord(w) {
  if (!dict) dict = new Set(/** @type {string[]} */ (require('an-array-of-english-words')));
  const l = String(w).toLowerCase().replace(/['’]s$/, '');
  return dict.has(l);
}

/** @param {string} as @param {string} bs */
function distance(as, bs) {
  const a = [...as.toLowerCase()], b = [...bs.toLowerCase()];
  if (!a.length) return b.length; if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Two different names a reader (or a model) could mix up: Mira / Myra, Kael / Kaela. */
/** @param {unknown} a @param {unknown} b */
function confusable(a, b) {
  const x = String(a).toLowerCase(), y = String(b).toLowerCase();
  if (x === y || Math.min(x.length, y.length) < 3) return false;
  const d = distance(x, y);
  return d === 1 || (d === 2 && Math.min(x.length, y.length) >= 7);
}

const commonCaps = new Set(['The', 'And', 'But', 'She', 'He', 'They', 'Her', 'His', 'Their', 'God', 'Gods', 'Lord', 'Lady', 'Mr', 'Mrs', 'Ms',
  'Arc', 'Ch', 'Chapter', 'Day', 'Night', 'Act', 'Book', 'Part', 'System', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December', 'English', 'British',
  'American', 'POV', 'Royal', 'Road', 'Patreon', 'Wattpad', 'Volume', 'Tier', 'Level', 'Prologue', 'Epilogue', 'Interlude', 'Sir', 'Madam', 'King', 'Queen',
  'Prince', 'Princess', 'Emperor', 'Empress', 'Duke', 'Duchess', 'Captain', 'Master', 'Elder', 'Sect', 'Clan', 'Status', 'Skill', 'Skills', 'Class', 'XP', 'HP', 'MP']);

/** Capitalised words that aren't sentence starts — candidate names. Returns [{word, index}]. Joins "Ada Vell". */
/** @param {string} text */
function capitalised(text) {
  /** @type {{ word: string, index: number }[]} */
  const out = [];
  const re = /(?<=[\p{Ll},;:)]\s|[\p{Ll},;:)]\s["“‘]?)(\p{Lu}[\p{L}'’-]{2,}(?:\s\p{Lu}[\p{L}'’-]{2,})?)/gu;
  let m;
  while ((m = re.exec(text))) { const w = m[1] ?? ''; out.push({ word: w, index: m.index + m[0].length - w.length }); }
  return out;
}

/** @type {(s: Setup, k: string) => string} */
const value = (s, k) => String(s.values?.[k] || '').trim();
/** @type {(s: Setup, l: string) => any[]} */
const entries = (s, l) => s.lists?.[l] || [];

/** @param {Setup} s */
function names(s) {
  /** @type {Known[]} */
  const out = [];
  for (const l of ['characters', 'cast', 'places', 'factions', 'terms', 'antagonists']) {
    for (const e of entries(s, l)) {
      const parts = e.name.split(' ').filter((/** @type {string} */ p) => p.length >= 3 && /^\p{Lu}/u.test(p));
      for (const n of [e.name, ...(parts.length > 1 ? parts : [])]) out.push({ name: n, about: `${l}:${e.name}` });
    }
  }
  return out;
}

/** @param {unknown} s */
function words5(s) { return new Set(String(s).toLowerCase().split(/[^\p{L}]+/u).filter(w => w.length >= 5)); }
/** @type {(a: Set<string>, b: Set<string>) => boolean} */
const disjoint = (a, b) => { for (const x of a) if (b.has(x)) return false; return true; };
/** @param {unknown} s */
function arcNumbers(s) {
  /** @type {number[]} */
  const out = [];
  for (const m of String(s).matchAll(/arcs?\s*(\d+)(?:\s*[–-]\s*(\d+))?/gi)) { out.push(Number(m[1])); if (m[2]) out.push(+m[2]); }
  return out;
}
/** @param {unknown} s */
const number = s => { const m = String(s).match(/\d+/); return m ? +m[0] : null; };

/** Planning checks. `s` = setup.json. Returns [{id, severity: 'error'|'warning', text, about}]. @param {Setup} s @returns {Issue[]} */
function planIssues(s) {
  const accepted = new Set(s.accepted || []);
  /** @type {Issue[]} */
  const out = [];
  /** @type {Add} */
  const add = (id, severity, text, about) => { if (!(severity === 'warning' && accepted.has(id))) out.push({ id, severity, text, about }); };
  const known = names(s);
  const knownSet = new Set(known.map(k => k.name.toLowerCase()));

  // 1. The same entry twice, or two names that are easy to mix up.
  /** @type {[string, string][]} */
  const full = ['characters', 'cast', 'places', 'factions', 'terms'].flatMap(l => entries(s, l).map(e => /** @type {[string, string]} */ ([e.name, l])));
  for (let i = 0; i < full.length; i++) for (let j = i + 1; j < full.length; j++) {
    const [a, la] = full[i] ?? ['', ''], [b, lb] = full[j] ?? ['', ''];
    if (a.toLowerCase() === b.toLowerCase()) add(`dup-${a}-${la}-${lb}`, 'error', `“${a}” is listed twice (${la} and ${lb}). Keep one.`, `${lb}:${b}`);
    else if (confusable(a, b) || confusable(a.split(' ')[0], b.split(' ')[0])) add(`confuse-${a}-${b}`, 'warning', `“${a}” and “${b}” look alike — readers (and Claude) will mix them up. Rename one, or keep both knowingly.`, `${lb}:${b}`);
  }
  // 2. Chapter POV must be someone in the cast.
  for (const c of entries(s, 'chapters')) {
    const pov = c.fields?.pov; if (!pov) continue;
    if (!known.some(k => pov.toLowerCase().includes(k.name.toLowerCase()))) add(`pov-${c.name}`, 'error', `Chapter “${c.name}”: POV “${pov}” isn't in the cast. Add them or change the POV.`, `chapters:${c.name}`);
  }
  // 3. Names the plan uses but never introduces.
  /** @type {[string, string][]} */
  const planText = [];
  for (const k of ['plan.start', 'plan.end', 'plan.turns', 'plan.escalation', 'core.logline', 'core.ending']) if (value(s, k)) planText.push([value(s, k), k]);
  for (const l of ['arcs', 'chapters', 'threads']) for (const e of entries(s, l)) planText.push([Object.values(e.fields || {}).join('. '), `${l}:${e.name}`]);
  const reported = new Set();
  for (const [text, about] of planText) {
    for (const { word: n } of capitalised(text)) {
      const first = n.split(' ')[0] ?? n;
      if (reported.has(n.toLowerCase()) || commonCaps.has(first) || knownSet.has(n.toLowerCase()) || knownSet.has(first.toLowerCase())) continue;
      if (known.some(k => n.toLowerCase().includes(k.name.toLowerCase()) || k.name.toLowerCase().includes(n.toLowerCase()))) continue;
      reported.add(n.toLowerCase());
      const near = known.find(k => confusable(k.name, first));
      if (!n.includes(' ') && isDictionaryWord(n) && !near) continue;
      const where = about.replace(':', ' ');
      if (near) add(`typo-${n}`, 'error', `“${n}” in ${where} — did you mean “${near.name}”?`, about);
      else add(`unknown-${n}`, 'warning', `“${n}” is mentioned in ${where} but isn't in the cast, places or glossary.`, about);
    }
  }
  // 4. Every setup needs a planned payoff that exists, and should be planted somewhere in the plan.
  const arcCount = entries(s, 'arcs').length;
  const planWords = words5([...entries(s, 'arcs'), ...entries(s, 'chapters')].flatMap(e => Object.values(e.fields || {})).join(' ') + ' ' + value(s, 'plan.turns'));
  for (const t of entries(s, 'threads')) {
    const payoff = t.fields?.payoff || '';
    const m = payoff.match(/arc\s*(\d+)/i);
    if (m && arcCount > 0 && +(m[1] ?? 0) > arcCount) add(`payoff-arc-${t.name}`, 'error', `Setup “${t.name}” pays off in Arc ${m[1]}, but only ${arcCount} arc${arcCount === 1 ? ' is' : 's are'} planned. Sketch that arc or move the payoff.`, `threads:${t.name}`);
    const own = words5(t.name + ' ' + (t.fields?.seed || ''));
    if (own.size && disjoint(own, planWords) && !t.fields?.planted) add(`unplanted-${t.name}`, 'warning', `Setup “${t.name}” isn't planted in any planned chapter or arc yet — when does the reader first see it?`, `threads:${t.name}`);
  }
  // 5. Main characters must have a job in the plan; somebody has to push back.
  const everything = planText.map(x => x[0]).join(' ').toLowerCase();
  for (const c of entries(s, 'characters')) {
    const first = c.name.split(' ')[0].toLowerCase();
    if (entries(s, 'arcs').length && !everything.includes(first)) add(`idle-${c.name}`, 'warning', `Main character “${c.name}” doesn't appear in any arc, chapter card or turning point.`, `characters:${c.name}`);
  }
  const roles = entries(s, 'characters').map((/** @type {any} */ c) => (c.fields?.role || '').toLowerCase()).join(' ');
  if (entries(s, 'characters').length >= 2 && !['antagon', 'villain', 'rival', 'enemy', 'opposition', 'nemesis'].some(r => roles.includes(r))) {
    add('no-antagonist', 'warning', 'No main character is marked as antagonist or rival. Who opposes the protagonist?', 'characters');
  }
  // 6. Targets must be numbers Inkwright can measure.
  for (const [k, lo, hi] of /** @type {[string, number, number][]} */ ([['targets.sentence', 3, 40], ['targets.oneliners', 0, 100], ['targets.chapter', 300, 20000], ['targets.dialogue', 0, 100]])) {
    if (!value(s, k)) continue;
    const n = (value(s, k).replace(/,/g, '').match(/\d+(\.\d+)?/g) || []).map(Number);
    if (!n.length || n.some(x => x < lo || x > hi) || (n.length > 1 && (n[0] ?? 0) > (n[1] ?? 0))) add(`target-${k}`, 'error', `${catalog.field(k)?.title || k} “${value(s, k)}” isn't a usable range (${lo}–${hi}).`, k);
  }
  // 7. The author says that power costs something: then the plan has to say what (F5, ADR 174). Nobody asks otherwise.
  const power = Object.values(price.SAYS).reduce((t, x) => t.replace(x, ''), value(s, 'world.power')).trim().toLowerCase(), said = !!value(s, 'world.power');
  if (price.pays(s.powerCost) && said && !power.includes('none') && !entries(s, 'rules').some((/** @type {any} */ r) => r.fields?.cost) && !['cost', 'limit', 'price', "can't", 'cannot', 'never', 'only'].some(w => power.includes(w))) add('power-limit', 'warning', 'Power costs something in this story, but the plan does not say what yet.', 'world.power');
  // 8. Complete series plan: everything in arc order, inside the arcs that exist.
  if (s.deep) deepChecks(s, known, add);
  // 9. Claude's own flags and the final check's findings block until settled.
  for (const fl of s.flags || []) out.push({ id: fl.id, severity: 'error', text: `Claude: ${fl.note}`, about: fl.about });
  return out.sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1));
}

/** @param {Setup} s @param {Known[]} known @param {Add} add */
function deepChecks(s, known, add) {
  const arcs = entries(s, 'arcs').length;
  const planned = number(value(s, 'plan.arcCount')) || arcs;
  /** @param {unknown} text */
  const beyond = text => arcNumbers(text).find(n => n > Math.max(arcs, planned) || n < 1);
  /** @param {string} n */
  const knows = n => { const first = n.split(' ')[0] ?? n; return known.some(k => k.name.toLowerCase() === n.toLowerCase() || k.name.toLowerCase().includes(first.toLowerCase())); };
  for (const m of entries(s, 'mysteries')) {
    const F = m.fields || {};
    const reveal = arcNumbers(F.reveal)[0];
    const b = beyond(F.reveal || '');
    if (reveal && b) add(`my-beyond-${m.name}`, 'error', `Mystery “${m.name}” is revealed in Arc ${b}, outside the ${Math.max(arcs, planned)} planned arcs.`, `mysteries:${m.name}`);
    if (reveal) {
      const late = arcNumbers(F.clues).filter(n => n >= reveal);
      if (late.length) add(`my-late-${m.name}`, 'error', `Mystery “${m.name}”: a clue in Arc ${late[0]} comes at or after the reveal in Arc ${reveal}.`, `mysteries:${m.name}`);
      if (!arcNumbers(F.clues).length && F.clues) add(`my-noarc-${m.name}`, 'warning', `Mystery “${m.name}”: say in which arcs the clues are planted (e.g. “Arc 1, Arc 3”) so the order can be checked.`, `mysteries:${m.name}`);
    } else if (F.reveal) add(`my-noreveal-${m.name}`, 'warning', `Mystery “${m.name}”: give the reveal as an arc number.`, `mysteries:${m.name}`);
  }
  for (const f of entries(s, 'fates')) {
    const F = f.fields || {};
    const who = F.who || f.name;
    if (!knows(who)) add(`fate-who-${f.name}`, 'error', `Fate “${f.name}”: “${who}” isn't in the cast.`, `fates:${f.name}`);
    const b = beyond(F.arc || ''); if (b) add(`fate-arc-${f.name}`, 'error', `Fate “${f.name}” happens in Arc ${b}, which isn't planned.`, `fates:${f.name}`);
    const a = arcNumbers(F.arc)[0];
    if (a && ['dies', 'death', 'killed', 'dead', 'sacrific', 'executed'].some(w => (F.what || '').toLowerCase().includes(w))) {
      const first = who.split(' ')[0].toLowerCase();
      entries(s, 'arcs').forEach((/** @type {any} */ arc, /** @type {number} */ i) => {
        if (i + 1 <= a) return;
        const t = Object.values(arc.fields || {}).join(' ').toLowerCase();
        if (t.includes(first) && !['ghost', 'memory', 'flashback', 'vision', 'legacy', 'grave', 'mourn'].some(w => t.includes(w))) {
          add(`fate-after-${f.name}-${i + 1}`, 'warning', `${who} dies in Arc ${a} but appears in Arc ${i + 1} (“${arc.name}”). Flashback, ghost — or a mistake?`, `arcs:${arc.name}`);
        }
      });
    }
  }
  let last = 0;
  for (const t of entries(s, 'tiers')) {
    const a = arcNumbers(t.fields?.arcs)[0]; if (!a) continue;
    if (a < last) add(`tier-order-${t.name}`, 'error', `Power tier “${t.name}” is reached in Arc ${a}, before the tier below it (Arc ${last}).`, `tiers:${t.name}`);
    const b = beyond(t.fields.arcs); if (b) add(`tier-beyond-${t.name}`, 'error', `Power tier “${t.name}” is reached in Arc ${b}, outside the plan.`, `tiers:${t.name}`);
    last = Math.max(last, a);
  }
  /** @type {Set<number>} */
  const covered = new Set();
  for (const o of entries(s, 'antagonists')) {
    arcNumbers(o.fields?.arc).forEach(n => covered.add(n));
    const b = beyond(o.fields?.arc || ''); if (b) add(`opp-arc-${o.name}`, 'error', `Antagonist “${o.name}” is set in Arc ${b}, which isn't planned.`, `antagonists:${o.name}`);
  }
  if (arcs > 0 && entries(s, 'antagonists').length) {
    const missing = Array.from({ length: arcs }, (_, i) => i + 1).filter(n => !covered.has(n));
    if (missing.length) add('opp-missing', 'warning', `No antagonist planned for Arc ${missing.join(', ')}.`, 'antagonists');
  }
  for (const i of entries(s, 'interludes')) if (i.fields?.pov && !knows(i.fields.pov)) add(`int-pov-${i.name}`, 'error', `Interlude “${i.name}”: POV “${i.fields.pov}” isn't in the cast.`, `interludes:${i.name}`);
  for (const r of entries(s, 'relationships')) for (const p of (/[&+/]/.test(r.name) ? r.name.split(/[&+/,]/) : []).map((/** @type {string} */ x) => x.trim()).filter(Boolean)) if (!knows(/** @type {string} */ (p))) add(`rel-${r.name}-${p}`, 'warning', `Relationship “${r.name}”: “${p}” isn't in the cast.`, `relationships:${r.name}`);
  if (planned > 0 && arcs > planned) add('arc-count', 'warning', `${arcs} arcs are planned but the scale says ${planned}. Update one of them.`, 'plan.arcCount');
  for (const t of entries(s, 'threads')) { const b = beyond(t.fields?.payoff || ''); if (b) add(`payoff-beyond-${t.name}`, 'error', `Setup “${t.name}” pays off in Arc ${b}, outside the plan.`, `threads:${t.name}`); }
}

// ---------- while writing: canon checks on a chapter ----------

/** @param {unknown} pov */
function isThirdPerson(pov) {
  const t = String(pov || '').toLowerCase();
  const third = t.indexOf('third');
  if (third < 0) return false;
  const first = Math.max(t.indexOf('first person'), t.indexOf('first-person'));
  return first < 0 || third < first;
}

/** @typedef {{ names: string[], caps: Record<string, string>, banned: string[], thirdPerson: boolean, flagNewNames: boolean }} Canon */
/** Canon from the plan and the accepted roadmap. @param {Setup} setup @param {any} roadmap @returns {Canon} */
function canonFrom(setup, roadmap) {
  /** @type {Canon} */
  const c = { names: [], caps: {}, banned: [], thirdPerson: false, flagNewNames: false };
  if (setup) {
    for (const l of ['characters', 'cast', 'places', 'factions', 'terms']) c.names.push(...entries(setup, l).map(e => e.name));
    for (const t of entries(setup, 'terms')) { const sp = t.fields?.caps; if (sp && sp.toLowerCase() === t.name.toLowerCase()) c.caps[sp.toLowerCase()] = sp; }
    c.banned = entries(setup, 'banned').map(e => e.name).filter((/** @type {string} */ n) => !n.includes(' ') || n.length < 30);
    c.thirdPerson = isThirdPerson(value(setup, 'style.pov'));
    c.flagNewNames = !!setup.done;
  }
  for (const n of roadmap?.nodes || []) if (['character', 'place', 'item', 'lore'].includes(n.kind) && !n.proposed) c.names.push(n.title, ...(n.aliases || []));
  c.names = [...new Set(c.names.filter(n => n && n.length >= 2))].sort();
  return c;
}

/** [{index, length, message, severity}] for one chapter. `established(name)` = appears in another chapter. */
/** @param {string} text @param {Canon} c @param {(name: string) => boolean} [established] */
function canonHits(text, c, established = () => false) {
  /** @type {{ index: number, length: number, severity: 'error' | 'warning', message: string }[]} */
  const out = [];
  if (!c.names.length && !c.banned.length) return out;
  const lower = new Set(c.names.map(n => n.toLowerCase()));
  const firsts = new Set(c.names.map(n => (n.split(' ')[0] ?? n).toLowerCase()));
  const seen = new Set();
  for (const { word, index } of capitalised(text)) {
    const w = word.replace(/['’]s$/, '');
    const first = w.split(' ')[0] ?? w;
    if (commonCaps.has(first) || lower.has(w.toLowerCase()) || firsts.has(first.toLowerCase())) continue;
    const near = c.names.find(n => confusable(n.split(' ')[0] ?? n, first));
    if (near) out.push({ index, length: word.length, severity: 'error', message: `“${w}” is not a name in your Story Bible. Did you mean “${near}”?` });
    else if (c.flagNewNames && !seen.has(w.toLowerCase()) && !isDictionaryWord(first) && !established(w)) {
      seen.add(w.toLowerCase());
      out.push({ index, length: word.length, severity: 'warning', message: `New name “${w}” — not in the bible or roadmap. Add it to the cast/glossary if it's meant to stay.` });
    }
  }
  /** @param {string} s */
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const [key, spelling] of Object.entries(c.caps)) {
    for (const m of text.matchAll(new RegExp(`\\b${esc(key)}\\b`, 'gi'))) if (m[0] !== spelling) out.push({ index: m.index ?? 0, length: m[0].length, severity: 'error', message: `Style sheet: spelled “${spelling}”.` });
  }
  for (const b of c.banned) {
    if (b.length < 3) continue;
    for (const m of text.matchAll(new RegExp(`\\b${esc(b)}\\b`, 'gi'))) out.push({ index: m.index ?? 0, length: m[0].length, severity: 'error', message: `Banned in the Style Guide: “${m[0]}”.` });
  }
  if (c.thirdPerson) {
    let inQuote = false, n = 0;
    const mask = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"' || ch === '“' || ch === '”') inQuote = ch === '“' ? true : ch === '”' ? false : !inQuote;
      mask[i] = inQuote ? 1 : 0;
    }
    for (const m of text.matchAll(/\b(I|me|my|mine|myself)\b/g)) {
      const at = m.index ?? 0;
      if (n >= 5 || mask[at]) continue;
      const lineStart = text.lastIndexOf('\n', at) + 1;
      if (text[lineStart] === '>' || text[at - 1] === '*') continue;
      out.push({ index: at, length: m[0].length, severity: 'warning', message: `POV: the Style Guide says third person — “${m[0]}” in narration.` });
      n++;
    }
  }
  return out;
}

module.exports = { planIssues, canonFrom, canonHits, confusable, distance, capitalised, isDictionaryWord, arcNumbers, isThirdPerson, commonCaps };
