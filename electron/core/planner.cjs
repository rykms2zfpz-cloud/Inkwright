// The planning session: a guided brainstorm with Claude, one decision card at a time, until the story bible,
// style guide and series plan are complete and coherent. State lives in `.margin/setup.json` (Margin's format);
// the documents, the writing brief, the anti-AI sheet and the roadmap are rendered from it locally.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const catalog = require('./catalog.cjs');
const checks = require('./checks.cjs');
const K = require('./knowledge.cjs');
const price = require('./cost.cjs');
const roadmap = require('./roadmap.cjs');
const llm = require('../ai/llm.cjs');
const accepted = require('./accepted.cjs');
const recall = require('./recall.cjs');
const settings = require('./settings.cjs');
const { estTokens } = require('../ai/fitWindow.cjs');

const TEMPLATES = path.join(__dirname, '..', '..', 'resources', 'templates');
const DOCS = { 'Story Bible': 'Story Bible — Template.md', 'Style Guide': 'Style Guide — Template.md', 'Series Planning': 'Series Planning — Template.md' };

const schema = {
  type: 'object',
  properties: {
    react: { type: 'string' },
    set: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, value: { type: 'string' } }, required: ['key', 'value'] } },
    add: { type: 'array', items: { type: 'object', properties: { list: { type: 'string' }, name: { type: 'string' }, rename: { type: 'string' },
      fields: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, value: { type: 'string' } }, required: ['key', 'value'] } } }, required: ['list', 'name', 'fields'] } },
    next: { type: 'object', properties: { topic: { type: 'string' }, same: { type: 'boolean' }, problem: { type: 'string' }, question: { type: 'string' }, multi: { type: 'boolean' },
      options: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' }, recommended: { type: 'boolean' } }, required: ['title', 'detail'] } } },
      required: ['topic', 'problem', 'question', 'options'] },
    flags: { type: 'array', items: { type: 'object', properties: { about: { type: 'string' }, note: { type: 'string' } }, required: ['about', 'note'] } },
    resolve: { type: 'array', items: { type: 'string' } },
  },
  required: ['react'],
};

/**
 * What a local model must answer. Small models leave out whatever the schema doesn't demand: the next question, the field an
 * answer belongs to, or they invent a field name. @param {any} s @param {string} msg
 */
function strict(s, msg) {
  /** @type {any} */
  const p = structuredClone(schema.properties);
  const topics = topicsOf(s);
  p.set.items.properties.key.enum = topics.flatMap(t => t.keys);
  p.add.items.properties.list.enum = topics.flatMap(t => t.lists);
  const answers = /^\[(ANSWER|YOU DECIDE|FILL)\]|THE AUTHOR'S IDEA/.test(msg);
  // a topic made of lists only (the cast, places) saves entries; any other saves fields
  const now = topics.find(t => t.id === (s.card?.topic || s.topic)), entry = answers && !!now && !now.keys.length;
  if (entry) p.add.minItems = 1; else if (answers) p.set.minItems = 1;
  p.next.properties.topic.enum = topics.map(t => t.id);
  p.next.properties.options.minItems = 3; p.next.properties.options.maxItems = 4;
  return { ...schema, properties: p, required: isComplete(s) ? ['react'] : ['react', entry ? 'add' : 'set', 'next'] };
}

const adoptedMode = `planning a novel that is already partly written. The written chapters are canon unless the author says otherwise, and the author's own documents are the starting point: fill what they settle, ask the author to confirm what you inferred or had to guess, and fill the gaps together. Never contradict a written chapter without flagging it. App message [ADOPT] hands you the documents and chapters once; later turns build on it.`;

const completeMode = `COMPLETE SERIES PLAN: the author wants most of the novel planned before writing — a long serial that must not drift over millions of words. Work like a showrunner: fix the scale (length, arcs, budget) first; settle the ending and the load-bearing beats before the middle and plan backwards from them; decide the truth of every mystery before its clues and put each clue in an arc before the reveal; give the antagonist a hidden plan that runs offscreen on its own timeline; fix the whole power scale and its ceiling now (controlled escalation — each arc one step bigger, climaxes about different things); plan deaths, exits and betrayals so they can be foreshadowed; give every arc its own antagonist, question, new world element and consequence. Name what may flex. Ask in arc numbers ("Arc 3") so the order can be checked.`;

/** @param {any} s @param {string} [extra] the STORY BLUEPRINT section (Story Setup Wizard, ADR 057), if any */
function system(s, extra = '') {
  return `You are the author's brainstorming partner inside Inkwright, ${s.adopted ? adoptedMode : 'planning a new novel before any chapter is written.'} Talk like a sharp, warm co-writer sitting next to them: react to what they said, notice consequences and connections, push back honestly when an idea is weak or contradicts something, get excited only when it's earned. Then pose the next decision. The app turns your JSON into cards and fills the documents itself, so be brief.

Reply ONLY with JSON matching the schema:
- react: your reaction to the author's last answer, ≤60 words, no preamble, no recap, no flattery. If you re-ask, say why.
- set: fields this answer decided, as {key, value}. Write down what the author said or picked, in their own words, usually 1–3 short sentences, items separated by "; ". Merge the picked option(s) with the author's comment faithfully — the comment wins over the option. One answer may settle several fields. Add NOTHING of your own to it: no new name, number, cause, backstory, motive or consequence. If you think something follows from the answer, say it in react or make it an option on a card; if you do send it in set or add, put it in a sentence of its own. The app shows the author every sentence they didn't say and saves it only after their yes.
- add: list entries {list, name, fields:[{key,value}]}, under the same rule as set. Same name updates that entry (only the fields you send change); "rename" renames it.
- next: the next decision card —
  topic: the topic id it belongs to;
  problem: what has to be decided and why it matters for THIS story, tied to what's already decided (≤45 words);
  question: one clear question (≤25 words);
  options: 2–4 genuinely different, concrete directions that grow from the author's own idea and everything decided — never four variations of one idea, never generic placeholders ("an ancient evil", "a mysterious power"), at least one bold or unexpected; title ≤8 words, detail 1–2 sentences on what it is and what it gives the story. Put the one you would pick first with recommended:true, and say why in react in one sentence. For a question that needs the author's own words (their idea, a name they have in mind) give options [].
  multi: true when options can be combined;
  same: true when you ask the same question again because the comment changed the picture, was unclear, or conflicts with canon — rebuild the options around the comment.

How to work: one decision per card. Follow the app's [OPEN] list: finish the current topic's open items, then move to the next topic in order. Settle each topic with as few cards as possible (combine small related fields, offer a sensible genre default the author can accept with one click). Develop each main character on its own cards. Never contradict decided facts. Keep it the author's story: offer, don't impose. Write in the author's language.
Names: build them from each culture's sound rules; mix plain names, nicknames, bynames, patronymics. Never use ${K.bannedNames.join(', ')}; no apostrophe names. Plain words in bible text, never: ${K.bannedWords.join(', ')}.

App messages: [START] (title + the author's idea, or a request to pitch premises), [ANSWER] (picked options and/or comment), [MORE] (same question, fresh different options, same:true), [YOU DECIDE] (choose the best option yourself, set it, explain in react; the author still has to say yes to it), [FILL] (draft ALL open items of the current topic from what's decided, set/add them, tell the author in react to check them, then the next card), [EDITED] (the author changed or accepted these values — they are canon), [WAITING] (your proposals without a yes yet: not decided, don't build on them), [REJECTED] (the author said no: these are false in this story, never use them again), [JUMP] (continue with that topic), [REVIEW] (everything required is decided: do a full coherence review — see below), [FINE-TUNE] (findings of the final check against the Writer's Reference). A STORY BLUEPRINT block (in [START] and at the end of these instructions) holds what the author already chose in the setup wizard: build on it, refine the fields it filled, and don't ask those questions again unless the author reopens them.

Coherence is the point of this session: the plan must become a system with firm rules and objectives that can't drift while writing.
- [ISSUES] lists problems the app's checks found (⛔ blocking, ⚠ warning). Deal with the FIRST one on your next card before anything else: explain it in problem, offer concrete fixes as options (for a ⚠ warning, one option may be to keep it knowingly). Fix it via set/add once the author answers.
- flags: whenever you notice a contradiction, a payoff without setup, a rule a planned event would break, a motivation that doesn't fit an arc, a timeline impossibility — or whenever you had to GUESS — add a flag {about: field key or "list:name", note}. Never guess silently. Flags block the end of planning until settled.
- resolve: ids of flags (from [ISSUES], the ones starting "cf-" or "rf-") that the author's answer or your fix settled.
- On [REVIEW]: check the WHOLE plan against itself (rules vs. planned events, setups vs. payoffs, character wants/needs vs. arcs, ending vs. spine, timeline, power progression vs. escalation, voice vs. genre). Report every problem as a flag and start a card on the first. If and only if there is nothing left, return no flags and a card asking whether they want to change anything before writing.
- On [FINE-TUNE]: in this reply, propose a fix for every finding marked minor or that has an obvious answer from what is decided (set/add the fix, resolve its id, list them in react; the author accepts or rejects each). Then ask about the most important remaining finding with fix options (first the smallest change that keeps what the author wanted, then bolder ones).

${s.deep ? completeMode + '\n\n' : ''}Genre modules (add the fields of every module that applies to this story's genre into the fitting fields and lists):
${price.say(K.genreModules(), price.marks(s))}

Topics in order, with field keys and lists:
${catalog.compact(!!s.deep, price.pays(s.powerCost))}${extra ? `

STORY BLUEPRINT (the author chose this in the setup wizard; treat it as decided unless the author changes it):
${extra}` : ''}`;
}

// ---------- state ----------
const value = (/** @type {any} */ s, /** @type {any} */ k) => String(s.values?.[k] || '').trim();
const entries = (/** @type {any} */ s, /** @type {any} */ l) => s.lists?.[l] || [];
const number = (/** @type {any} */ t) => { const m = String(t).match(/\d+/); return m ? +m[0] : null; };

function minimum(/** @type {any} */ s, /** @type {any} */ l) {
  if (!s.deep) return l.min;
  /** @type {Record<string, number>} */
  const least = { arcs: Math.max(3, number(value(s, 'plan.arcCount')) || 3), chapters: 10, characters: 3, cast: 5, threads: 6 };
  return least[l.id] ?? l.min;
}

function openIn(/** @type {any} */ s, /** @type {any} */ t) {
  const out = [];
  for (const k of t.keys) if (!value(s, k)) out.push(k);
  for (const id of t.lists) {
    const l = catalog.list(id); if (!l) continue;
    const es = entries(s, id);
    if (es.length < minimum(s, l)) out.push(`${id}: ${es.length}/${minimum(s, l)}`);
    for (const e of es) {
      const missing = catalog.required(l, price.pays(s.powerCost)).filter(k => !String(e.fields?.[k] || '').trim());
      if (missing.length) out.push(`${id} “${e.name}” missing ${missing.join(', ')}`);
    }
  }
  return out;
}

function progress(/** @type {any} */ s, /** @type {any} */ t) {
  let total = 0, have = 0;
  for (const k of t.keys) { total++; if (value(s, k)) have++; }
  for (const id of t.lists) {
    const l = catalog.list(id); if (!l) continue;
    const es = entries(s, id);
    const need = Math.max(minimum(s, l), es.length);
    if (!need) continue;
    total += need;
    const must = catalog.required(l, price.pays(s.powerCost));
    for (const e of es.slice(0, need)) have += must.length ? must.filter(k => e.fields?.[k]).length / must.length : 1;
  }
  return total ? have / total : 1;
}

const stillOpen = openIn;
const topicsOf = (/** @type {any} */ s) => catalog.topicsFor(!!s.deep);
const isComplete = (/** @type {any} */ s) => topicsOf(s).every(t => !openIn(s, t).length);

/** Everything still open has a proposal that waits for the author. @param {any} s @param {any[]} waiting */
const onlyWaiting = (s, waiting) => waiting.length > 0 && topicsOf(s).every(t => openIn(s, t).every(x => accepted.covers(waiting, x)));

function summary(/** @type {any} */ s) {
  const issues = checks.planIssues(s);
  return {
    topics: topicsOf(s).map(t => ({ ...t, progress: progress(s, t), open: openIn(s, t) })),
    issues,
    complete: isComplete(s),
    canFinish: isComplete(s) && !issues.length && !!s.reviewed,
  };
}

function fresh(/** @type {string} */ title, { spark = '', deep = false, adopted = false, chapterOffset = 0 } = {}) {
  return {
    title, spark, done: false, started: false, sessionID: null, topic: 'spark', values: {}, lists: {},
    card: { topic: 'spark', problem: 'Everything else grows from this. A sentence or a whole page, rough is fine.', question: 'What story do you have in mind?',
      options: [{ title: 'No idea yet: pitch me some', detail: 'Claude offers four very different premises to start from.' }], multi: false, first: true },
    react: adopted ? 'This novel already has chapters. I’ll read them and your documents first, fill in what they settle, and only ask you about the rest.' : 'Hi! Let’s plan your novel together. I’ll ask one thing at a time, offer a few ideas each step, and write everything into the story bible as we go.',
    history: [], edited: [], changed: [], flags: [], accepted: [], reviewed: false, refChecked: false, deep, adopted, paused: false, chapterOffset, turns: [],
  };
}

function set(/** @type {any} */ s, /** @type {string} */ key, /** @type {any} */ v) {
  v = String(v || '').trim();
  if (!catalog.field(key) || !v) return;
  s.values[key] = v;
  s.changed.push(key);
}

function upsert(/** @type {any} */ s, /** @type {any} */ list, /** @type {string} */ name, /** @type {string | undefined} */ rename, /** @type {any} */ fields) {
  const l = catalog.list(list); if (!l) return;
  name = String(name || '').trim(); if (!name) return;
  const allowed = new Set(l.fields.map(x => x.key));
  const es = s.lists[list] || [];
  const i = es.findIndex((/** @type {any} */ e) => e.name.toLowerCase() === name.toLowerCase());
  const e = i >= 0 ? es[i] : { name, fields: {} };
  for (const [k, v] of Object.entries(fields)) { const t = String(v || '').trim(); if (allowed.has(k) && t) e.fields[k] = t; }
  if (rename && rename.trim()) e.name = rename.trim();
  if (i >= 0) es[i] = e; else es.push(e);
  s.lists[list] = es;
  s.changed.push(`${list}:${e.name}`);
}

function digest(/** @type {any} */ s) {
  let out = `Title: ${s.title}\nSpark: ${s.spark}\n`;
  for (const f of catalog.fields) if (value(s, f.key)) out += `${f.key}: ${value(s, f.key)}\n`;
  for (const l of catalog.lists) for (const e of entries(s, l.id)) out += `${l.id} “${e.name}”: ` + l.fields.filter(k => e.fields[k.key]).map(k => `${k.key}=${e.fields[k.key]}`).join('; ') + '\n';
  return out;
}

// ---------- one turn ----------
/** What the author did, plus the open items so Claude knows where it stands. `waiting`: proposals without a yes, `more`: what the AI must know about them. */
function message(/** @type {any} */ s, /** @type {any} */ action, /** @type {any[]} */ waiting = [], more = '') {
  let m = action + more;
  const openIn = (/** @type {any} */ s, /** @type {any} */ t) => stillOpen(s, t).filter((/** @type {string} */ x) => !accepted.covers(waiting, x));
  if (s.edited.length) {
    const lines = s.edited.map((/** @type {any} */ k) => {
      if (catalog.field(k)) return `${k}: ${value(s, k)}`;
      if (k.startsWith('accepted:')) return `the author keeps ${k.slice(9)} as it is`;
      const [l, n] = k.split(/:(.*)/s);
      const e = entries(s, l).find((/** @type {any} */ x) => x.name === n);
      return e ? `${l} “${e.name}”: ` + Object.entries(e.fields).map(([a, b]) => `${a}=${b}`).join('; ') : `${l} “${n}” removed`;
    });
    m += '\n[EDITED] ' + lines.join('\n');
    s.edited = [];
  }
  const issues = checks.planIssues(s);
  if (issues.length) m += '\n[ISSUES] ' + issues.slice(0, 8).map(i => `${i.severity === 'error' ? '⛔' : '⚠'} ${i.id}: ${i.text}`).join('\n');
  const ts = topicsOf(s);
  const cur = ts.find(t => t.id === s.topic);
  if (cur && openIn(s, cur).length) {
    const next = ts.slice(ts.indexOf(cur) + 1).find(t => openIn(s, t).length);
    m += `\n[OPEN] topic ${cur.id}: ${openIn(s, cur).join('; ')}${next ? `. Then: ${next.id}` : ''}`;
  } else {
    const t = ts.find(x => openIn(s, x).length);
    if (t) m += `\n[OPEN] topic ${s.topic} is complete. Move on to topic ${t.id}: ${openIn(s, t).join('; ')}`;
    else if (waiting.length) m += '\n[OPEN] Everything else is decided; the rest waits for the author. Leave out next.';
    else if (!issues.length) m += '\n[REVIEW] Everything required is decided.';
    else m += '\n[OPEN] Everything required is decided — settle the issues above first.';
  }
  return m;
}

function apply(/** @type {any} */ s, /** @type {any} */ r, /** @type {any} */ sentMessage) {
  s.changed = [];
  if (r.react) s.react = r.react;
  for (const kv of r.set || []) set(s, kv.key, kv.value);
  for (const a of r.add || []) upsert(s, a.list, a.name, a.rename, Object.fromEntries((a.fields || []).map((/** @type {any} */ x) => [x.key, x.value])));
  if (r.resolve?.length) s.flags = (s.flags || []).filter((/** @type {any} */ f) => !r.resolve.includes(f.id));
  const known = new Set((s.flags || []).map((/** @type {any} */ f) => f.about + '|' + f.note));
  for (const f of r.flags || []) {
    if (known.has(f.about + '|' + f.note)) continue;
    s.flags.push({ id: 'cf-' + crypto.randomUUID().slice(0, 6), about: f.about, note: f.note, date: new Date().toISOString() });
  }
  if (r.next) {
    s.card = { topic: r.next.topic, problem: r.next.problem, question: r.next.question, options: (r.next.options || []).slice(0, 5), multi: !!r.next.multi, same: !!r.next.same };
    if (catalog.topic(r.next.topic)) s.topic = r.next.topic;
  } else s.card = null;
  // A [REVIEW] that comes back without flags means the plan holds together.
  if (/\[REVIEW\]/.test(sentMessage)) s.reviewed = !(r.flags || []).length;
  else if (s.changed.length) s.reviewed = false;
}

/** What only the planning session itself writes; everything else in the plan can be changed by the author while it thinks. */
const SESSION = new Set(['values', 'lists', 'flags', 'edited', 'accepted', 'history', 'turns', 'card', 'topic', 'react', 'changed', 'pendingAnswer', 'pendingQuestion', 'lastMessage', 'reviewed', 'sessionID', 'started']);
/**
 * Puts what the author changed while the AI was thinking on top of its answer: the author wins.
 * @param {any} s the plan with the answer @param {any} before the plan as the AI got it @param {any} now the plan on disk
 */
function keepMeanwhile(s, before, now) {
  const same = (/** @type {any} */ a, /** @type {any} */ b) => JSON.stringify(a) === JSON.stringify(b), keys = (/** @type {any} */ a, /** @type {any} */ b) => new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  if (!now || same(before, now)) return;
  for (const k of keys(before.values, now.values)) if (before.values?.[k] !== now.values?.[k]) { if (now.values?.[k] === undefined) delete s.values[k]; else s.values[k] = now.values[k]; }
  for (const l of keys(before.lists, now.lists)) {
    const was = before.lists?.[l] || [], is = now.lists?.[l] || [], find = (/** @type {any[]} */ list, /** @type {string} */ name) => list.findIndex(e => e.name.toLowerCase() === name.toLowerCase());
    if (same(was, is)) continue;
    const list = s.lists[l] = [...(s.lists[l] || [])];
    for (const e of was) if (find(is, e.name) < 0 && find(list, e.name) >= 0) list.splice(find(list, e.name), 1);
    for (const e of is) if (!same(e, was[find(was, e.name)])) { const i = find(list, e.name); if (i < 0) list.push(e); else list[i] = e; }
  }
  const gone = new Set((before.flags || []).map((/** @type {any} */ f) => f.id).filter((/** @type {string} */ id) => !(now.flags || []).some((/** @type {any} */ f) => f.id === id)));
  s.flags = (s.flags || []).filter((/** @type {any} */ f) => !gone.has(f.id));
  for (const k of ['edited', 'accepted']) if (now[k]) s[k] = [...new Set([...(s[k] || []), ...now[k]])];
  for (const k of keys(before, now)) if (!SESSION.has(k) && !same(before[k], now[k])) s[k] = now[k];
  s.reviewed = false;
}

const ANSWER = 3000, RETELL = 8;
/** The last messages of the conversation that fit into `max` tokens, starting with one of the author's. @param {any[]} turns @param {number} max */
function recentTurns(turns, max) {
  const out = [];
  let used = 0;
  for (let i = turns.length - 2; i >= 0; i -= 2) {
    used += estTokens(turns[i].content) + estTokens(turns[i + 1]?.content);
    if (used > max) break;
    out.unshift(turns[i], turns[i + 1]);
  }
  return out;
}

/** `skip`: fields the caller saves word for word itself (a merged brainstorm entry). */
async function turn(/** @type {any} */ novel, /** @type {any} */ action, /** @type {{ signal?: AbortSignal | undefined, onToken?: ((t: string) => void) | undefined, onProgress?: ((p: any) => void) | undefined, skip?: string[] | undefined }} */ { signal, onProgress, skip = [] } = {}) {
  const s = novel.load('setup.json', null);
  if (!s) throw new Error('No planning session in this novel.');
  const msg = action.startsWith('[RAW]') ? action.slice(5) : message(s, action, accepted.list(novel), accepted.forPrompt(novel));
  s.lastMessage = msg;
  const backend = llm.backend();
  const fresh = !s.sessionID;
  if (backend === 'claude' && fresh) s.sessionID = crypto.randomUUID();
  s.started = true;
  novel.store('setup.json', s);
  const before = structuredClone(s);
  const sys = system(s, require('./blueprint.cjs').section(novel, backend === 'claude' ? 'claude' : 'local'));
  const ask = async (/** @type {any} */ session) => {
    // Claude remembers the conversation, but a long one is compressed: the plan as it stands now is told again now and then
    const again = !fresh && s.history.length > 0 && s.history.length % RETELL === 0 ? `THE PLAN AS IT STANDS NOW (only this is decided; it wins over anything said earlier):\n${digest(s)}\n\n` : '';
    if (backend === 'claude') return llm.complete({ guard: { purpose: 'plan.turn' }, system: sys, prompt: again + msg, schema, kind: 'plan', session, signal, cwd: novel.dir });
    // A model on this PC only knows what is in the prompt: the whole plan every time, or what matters for this question when it is too long (ADR 130).
    // Of the conversation only the last steps are needed: whatever was decided stands in the plan.
    const history = recentTurns(s.turns || [], 1500);
    const topic = catalog.topic(s.card?.topic || s.topic);
    const free = (Number(settings.get().numCtx) || 16384) - ANSWER - estTokens(sys) - estTokens(msg) - history.reduce((n, h) => n + estTokens(h.content), 0) - 200;
    const plan = recall.fit(digest(s), { room: Math.max(2000, Math.floor(free * 3.5)), focus: `${s.card?.question || ''}\n${s.card?.problem || ''}\n${msg}`, kinds: [...(topic?.keys || []), ...(topic?.lists || [])] }).text;
    return llm.complete({ guard: { purpose: 'plan.turn' }, system: sys, prompt: `THE PLAN SO FAR (the only facts of this story; never contradict them, never ask about them again):\n${plan}\n\nNOW:\n${msg}`, history, schema: strict(s, action), kind: 'plan', signal, temperature: 0.8, maxTokens: ANSWER, think: false });
  };
  let res;
  try {
    res = await ask(backend === 'claude' ? { id: s.sessionID, resume: !fresh } : null);
  } catch (e) {
    if (/** @type {any} */ (e).cancelled || backend !== 'claude' || fresh) throw e;
    // A session that can't be resumed (cleared, other computer): start a new one with the whole plan, once.
    s.sessionID = crypto.randomUUID();
    novel.store('setup.json', { ...novel.load('setup.json', s), sessionID: s.sessionID });
    const seeded = `[START] Continuing an existing plan (the earlier conversation isn't available to you).\n${digest(s)}\n\n${msg}`;
    res = await llm.complete({ guard: { purpose: 'plan.turn' }, system: sys, prompt: seeded, schema, kind: 'plan', session: { id: s.sessionID, resume: false }, signal, cwd: novel.dir });
  }
  // Only the author's own words go into the plan; whatever the AI added waits for their yes (ADR 128)
  const { r, waiting } = accepted.split(s, res.value || {}, action.startsWith('[RAW]') ? '' : action, { skip });
  apply(s, waiting.length ? { ...r, resolve: [] } : r, msg);
  if (waiting.length) { accepted.add(novel, waiting, r.resolve || []); s.reviewed = false; }
  // the idea the author typed is the premise until something better is written
  if (msg.includes("THE AUTHOR'S IDEA") && s.spark.trim() && !value(s, 'core.premise')) set(s, 'core.premise', s.spark.trim());
  const answer = (s.pendingAnswer || '').trim();
  if (answer) s.history.push({ question: s.pendingQuestion || '', answer, date: new Date().toISOString() });
  s.pendingAnswer = ''; s.pendingQuestion = '';
  if (backend === 'ollama') s.turns = [...(s.turns || []), { role: 'user', content: msg }, { role: 'assistant', content: JSON.stringify(r) }].slice(-16);
  keepMeanwhile(s, before, novel.load('setup.json', null));
  novel.store('setup.json', s);
  syncRoadmap(novel, s);
  // Weaker (local) models sometimes forget the next card: ask once more, briefly.
  if (!s.card && !s.done && !isComplete(s) && !action.startsWith('[RAW]') && !onlyWaiting(s, accepted.list(novel))) {
    onProgress?.('Asking for the next question…');
    return turn(novel, `[RAW]${message(s, '[CONTINUE] Your last reply had no "next" card. Keep what you set, and pose the next decision card now (the "next" field), following [OPEN].', accepted.list(novel))}`, { signal, onProgress, skip });
  }
  // The plan holds together: test it against the Writer's Reference once, then fine-tune.
  if (s.reviewed && !s.refChecked && isComplete(s)) {
    onProgress?.('Final check against the Writer’s Reference…');
    await referenceCheck(novel, { signal });
    return turn(novel, '[FINE-TUNE] The final check against the Writer’s Reference is back; its findings are the rf- items in [ISSUES].', { signal, onProgress });
  }
  return s;
}

/** The author picked options on the card and/or wrote something. */
/** @param {any} s @param {number[]} picked @param {string} comment @param {string} [extra] the Blueprint block for [START] */
function answerAction(s, picked, comment, extra = '') {
  const c = s.card || {};
  const chosen = (picked || []).map(i => c.options?.[i]).filter(Boolean);
  const t = String(comment || '').trim();
  if (c.first) {
    if (!chosen.length || t) s.spark = t;
    s.pendingQuestion = c.question; s.pendingAnswer = chosen.length ? chosen.map(o => o.title).join(', ') + (t ? '\n' + t : '') : t;
    return s.spark
      ? `[START] Title: ${s.title}\nTHE AUTHOR'S IDEA (the starting point; keep everything they said and build on it): ${s.spark}${extra ? `\n\n${extra}` : ''}`
      : `[START] Title: ${s.title}\nThe author has no idea yet. Pitch four very different, concrete premises for a web novel (each a distinct genre and reader payout), recommended first.${extra ? ` They must fit the blueprint below.\n\n${extra}` : ''}`;
  }
  s.pendingQuestion = c.question;
  s.pendingAnswer = [chosen.map(o => o.title).join(' + '), t].filter(Boolean).join('\n');
  let m = `[ANSWER] to “${c.question}”:`;
  if (chosen.length) m += ' picked ' + chosen.map(o => `“${o.title}” (${o.detail})`).join(' + ') + '.';
  if (t) m += chosen.length ? ` Their comment: ${t}` : ` In their own words: ${t}`;
  return m;
}

// ---------- final check against the Writer's Reference (Lorewright) ----------
const checkSchema = {
  type: 'object',
  properties: {
    works: { type: 'string' },
    findings: { type: 'array', items: { type: 'object', properties: {
      severity: { type: 'string', enum: ['blocker', 'major', 'minor'] }, path: { type: 'string' }, title: { type: 'string' }, problem: { type: 'string' }, fix: { type: 'string' } },
      required: ['severity', 'title', 'problem', 'fix'] } },
  },
  required: ['works', 'findings'],
};
const checkSystem = `You audit the plan of a web novel against a craft reference, so the author can fix it before drafting. Report only real problems that would hurt the book or block writing it: gaps, contradictions, rules readers can't follow, [[cost:power without cost, ]]unpaid promises, flat antagonists, implausible systems. Respect the author's intent: an unusual choice that works is not a problem. Every finding is concrete and tied to THIS plan (quote or name what you mean), with a concrete fix that keeps what the author wanted. At most 5 findings, the most important first; leave out nitpicks. Write in the plan's language. path = the field key or "list:Name" the fix belongs in, or "" when it spans several.`;

async function referenceCheck(/** @type {any} */ novel, /** @type {{ signal?: AbortSignal | undefined, onToken?: ((t: string) => void) | undefined, onProgress?: ((p: any) => void) | undefined }} */ { signal } = {}) {
  const s = novel.load('setup.json');
  const plan = digest(s);
  const results = await Promise.allSettled(K.areas(price.marks(s)).map(a => llm.complete({
    guard: { purpose: 'plan.referenceCheck' }, system: price.say(checkSystem, price.marks(s)), schema: checkSchema, kind: 'plan', signal, temperature: 0.3,
    prompt: `AREA TO CHECK: ${a.title}. ${a.focus}\nOnly report findings for this area. "works" = one sentence on what is strongest in this area.\n\nTHE PLAN\n${plan}\n\nTHE REFERENCE (The Fantasy Writer's Reference, the relevant parts)\n${a.reference}`,
  }).then(r => ({ a, r: r.value }))));
  const s2 = novel.load('setup.json');
  const works = [];
  let n = 1;
  for (const x of results) {
    if (x.status !== 'fulfilled') continue;
    const { a, r } = x.value;
    if (r.works) works.push(`${a.title}: ${r.works}`);
    for (const f of r.findings || []) s2.flags.push({ id: `rf-${n++}`, about: f.path || a.id, note: `[${f.severity}] ${f.title}. ${f.problem} → ${f.fix}`, date: new Date().toISOString() });
  }
  s2.refChecked = true;
  s2.refWorks = works;
  s2.reviewed = false;
  novel.store('setup.json', s2);
  return s2;
}

// ---------- documents ----------
function template(/** @type {any} */ doc) { try { return fs.readFileSync(path.join(TEMPLATES, /** @type {Record<string, string>} */ (DOCS)[doc] || ''), 'utf8'); } catch { return `# ${doc} — <Title>\n`; } }

function fillLabels(/** @type {string} */ text, /** @type {any} */ doc, /** @type {any} */ s) {
  /** @type {Map<string | undefined, string>} */
  const byLabel = new Map();
  for (const f of catalog.fields) for (const [d, label] of f.targets) if (d === doc && value(s, f.key)) byLabel.set(label, value(s, f.key));
  return text.split('\n').map((/** @type {string} */ line) => {
    const m = line.match(/^- \*\*(.+?)\*\*/);
    const text = m && byLabel.get(m[1]);
    return text ? `- **${m[1]}**: ${text.replace(/\n/g, '\n  ')}` : line;
  }).join('\n');
}

function sectionRange(/** @type {any} */ lines, /** @type {any} */ n) {
  const h = lines.findIndex((/** @type {any} */ l) => l.startsWith(`## ${n}. `));
  if (h < 0) return null;
  let end = lines.findIndex((/** @type {any} */ l, /** @type {number} */ i) => i > h && l.startsWith('## '));
  if (end < 0) end = lines.length;
  return [h + 1, end];
}

function inject(/** @type {string} */ text, /** @type {any} */ n, /** @type {any} */ content, /** @type {{ placeholder?: string, table?: boolean }} */ { placeholder, table } = {}) {
  if (!content.length) return text;
  const lines = text.split('\n');
  const r = sectionRange(lines, n);
  if (!r) return text;
  const [a, b] = r;
  const local = lines.slice(a, b);
  if (placeholder) {
    const p = local.findIndex((/** @type {any} */ l) => l.startsWith(placeholder));
    if (p >= 0) { lines.splice(a + p, b - (a + p), ...content, ''); return lines.join('\n'); }
  }
  if (table) {
    let sep = -1; local.forEach((/** @type {any} */ l, /** @type {number} */ i) => { if (l.startsWith('|--') || l.startsWith('|---')) sep = i; });
    if (sep >= 0) { lines.splice(a + sep + 1, 0, ...content); return lines.join('\n'); }
  }
  let at = b; while (at > a && !(lines[at - 1] ?? '').trim()) at--;
  // a list item after a list item joins that list (a blank line would split it, and editors show the gap)
  const item = (/** @type {string | undefined} */ l) => /^\s*([-*]|\d+[.)])\s/.test(l || '');
  if (item(lines[at - 1]) && item(content[0])) lines.splice(at, 0, ...content);
  else lines.splice(at, 0, '', ...content);
  return lines.join('\n');
}

const cell = (/** @type {any} */ x) => String(x || '').replace(/\|/g, '/').replace(/\n/g, ' ');
function block(/** @type {any} */ heading, /** @type {any} */ e, /** @type {any} */ l) { return [`### ${heading}`, ...l.fields.filter((/** @type {any} */ f) => e.fields[f.key]).map((/** @type {any} */ f) => `- **${f.label}:** ${e.fields[f.key].replace(/\n/g, '\n  ')}`), '']; }

function render(/** @type {any} */ doc, /** @type {any} */ s) {
  let t = template(doc).replace(/<Title>/g, s.title);
  t = fillLabels(t, doc, s);
  const L = (/** @type {string} */ id) => catalog.list(id);
  const today = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  if (doc === 'Story Bible') {
    t = t.replace('Last updated: <date> · Covers up to: <chapter>', `Last updated: ${today} · Covers up to: planning (no chapters yet)`);
    const open = checks.planIssues(s);
    if (open.length) t = t.replace('\n---\n', `\n> ⚠ **Open questions (${open.length})** — settle these in the planning session:\n${open.map(i => `> - ${i.severity === 'error' ? '⛔' : '⚠'} ${i.text}`).join('\n')}\n\n---\n`);
    t = inject(t, 2, entries(s, 'rules').map((/** @type {any} */ e) => `- **${e.name}** — ${e.fields.rule || ''}${e.fields.cost ? ` · **cost/limit:** ${e.fields.cost}` : ''} · **first shown:** — · **exceptions:** ${e.fields.exceptions || 'none'}`));
    for (const [k, label] of [['core.payout', 'Core reader payout'], ['core.edge', "Protagonist's edge"], ['core.question', 'Central question']]) if (value(s, k)) t = inject(t, 1, [`- **${label}**: ${value(s, k)}`]);
    for (const [k, label] of [['world.society', 'Power and society'], ['world.naming', 'Naming rules']]) if (value(s, k)) t = inject(t, 2, [`- **${label}**: ${value(s, k)}`]);
    t = inject(t, 3, entries(s, 'characters').flatMap((/** @type {any} */ e) => block(e.name, e, L('characters'))), { placeholder: '### <Name>' });
    t = inject(t, 4, entries(s, 'cast').map((/** @type {any} */ e) => `| ${cell(e.name)} | ${cell(e.fields.role)} | — | ${cell(e.fields.look)} | ${cell(e.fields.voice)} | ${cell(e.fields.status || 'alive')} |`), { table: true });
    t = inject(t, 6, entries(s, 'places').flatMap((/** @type {any} */ e) => block(e.name, e, L('places'))));
    t = inject(t, 7, entries(s, 'factions').flatMap((/** @type {any} */ e) => block(e.name, e, L('factions'))));
    t = inject(t, 10, entries(s, 'tracked').map((/** @type {any} */ e) => `- **${e.name}** (${e.fields.who || '—'}): starts at ${e.fields.start || '0'}. ${e.fields.meaning || ''}`));
    t = inject(t, 11, entries(s, 'threads').map((/** @type {any} */ e) => `| ${cell(e.name)}${e.fields.seed ? ': ' + cell(e.fields.seed) : ''} | ${cell(e.fields.planted || 'planned')} | | ${cell(e.fields.payoff)} | |`), { table: true });
    t = inject(t, 13, entries(s, 'terms').map((/** @type {any} */ e) => `| ${cell(e.name)} | ${cell(e.fields.caps || e.name)} | ${cell(e.fields.meaning)} | planning |`), { table: true });
    t = inject(t, 14, entries(s, 'rules').map((/** @type {any} */ e, /** @type {number} */ i) => `${i + 1}. ${e.name}: ${e.fields.rule || ''}`));
    t = inject(t, 15, entries(s, 'arcs').map((/** @type {any} */ e, /** @type {number} */ i) => `- **Arc ${i + 1} — ${e.name}:** ${e.fields.question || ''}${e.fields.climax ? ' Climax: ' + e.fields.climax : ''}`));
    t = inject(t, 16, (s.history || []).map((/** @type {any} */ h) => `- ${new Date(h.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} — ${h.question} → ${String(h.answer).replace(/\n/g, ' ')}`));
  } else if (doc === 'Style Guide') {
    const lines = t.split('\n');
    const target = (/** @type {string} */ prefix, /** @type {string} */ key, /** @type {(v: string) => string} */ fmt) => { const v = value(s, key); const i = lines.findIndex(l => l.startsWith(prefix)); if (v && i >= 0) lines[i] = fmt(v); };
    target('- Average sentence length:', 'targets.sentence', v => `- Average sentence length: **${v} words** (tense scenes shorter)`);
    target('- One-line paragraphs:', 'targets.oneliners', v => `- One-line paragraphs: **${v.replace('%', '')} %** of paragraphs`);
    target('- Chapter length:', 'targets.chapter', v => `- Chapter length: **${v.replace(' words', '')} words**`);
    target('- Dialogue share:', 'targets.dialogue', v => `- Dialogue share: **~${v.replace('%', '')} %** of paragraphs contain speech`);
    const fi = lines.findIndex(l => l.startsWith('- Chapter heading format'));
    if (value(s, 'style.format') && fi >= 0) lines[fi] = value(s, 'style.format');
    t = lines.join('\n');
    t = inject(t, 4, entries(s, 'banned').map((/** @type {any} */ e) => `| ${cell(e.name)} | ${cell(e.fields.rule)} | ${cell(e.fields.why)} | suggest |`), { table: true });
  } else {
    t = inject(t, 2, entries(s, 'arcs').flatMap((/** @type {any} */ e, /** @type {number} */ i) => block(`Arc ${i + 1} — ${e.name}`, e, L('arcs'))), { placeholder: '### Arc <N>' });
    t = inject(t, 3, entries(s, 'chapters').flatMap((/** @type {any} */ e, /** @type {number} */ i) => block(`Ch. ${i + 1 + (s.chapterOffset || 0)} — ${e.name}`, e, L('chapters'))), { placeholder: '### Ch. <N>' });
    if (s.deep) t += blueprint(s);
  }
  return t;
}

function blueprint(/** @type {any} */ s) {
  let md = '\n\n## 6. Complete series blueprint\n\nDecided before chapter 1. **Load-bearing beats never change**; everything else may flex as listed.\n';
  for (const t of catalog.topics.filter(x => x.deep)) {
    md += `\n### ${t.title}\n`;
    for (const k of t.keys) md += `- **${catalog.field(k)?.title}:** ${value(s, k) ? value(s, k).replace(/\n/g, '\n  ') : '—'}\n`;
    for (const id of t.lists) {
      const l = catalog.list(id); const es = entries(s, id);
      if (!l || !es.length) continue;
      md += `\n**${l.title}**\n\n` + es.map((/** @type {any} */ e) => `- **${e.name}** — ` + l.fields.filter(f => e.fields[f.key]).map(f => `${f.label}: ${e.fields[f.key]}`).join(' · ')).join('\n') + '\n';
    }
  }
  return md;
}

/** Everything a chapter needs, in as few tokens as possible (`.margin/brief.md`). */
function brief(/** @type {any} */ s) {
  const v = (/** @type {any} */ k) => value(s, k).replace(/\n/g, ' ');
  const line = (/** @type {any} */ label, /** @type {any} */ k) => (v(k) ? `- ${label}: ${v(k)}` : null);
  const join = (/** @type {any} */ xs) => xs.filter(Boolean).join('\n');
  let md = `# ${s.title} — writing brief\n\n_Generated by Inkwright from the planning session. Read this instead of the full Story Bible / Style Guide; open those only for a detail that is missing here._\n\n`;
  md += '## Core\n' + join([line('Logline', 'core.logline'), line('Premise', 'core.premise'), line('Genre', 'core.genre'), line('Reader payout', 'core.payout'), line('Readers', 'core.reader'),
    line("Protagonist's edge", 'core.edge'), line('Central question', 'core.question'), line('Themes', 'core.themes'), line('Tone & limits', 'core.tone'), line('Ending', 'core.ending'), line('Format', 'plan.platform')]) + '\n\n';
  md += '## Voice\n' + join([line('POV/tense/spelling', 'style.pov'), line('Voice', 'style.voice'), line('Narrator notices', 'style.notices'), line('Emotion', 'style.emotion'), line('Humour', 'style.humour'),
    v('targets.sentence') ? `- Targets: sentences ${v('targets.sentence')} words, one-liners ${v('targets.oneliners')} %, dialogue ~${v('targets.dialogue')} %, chapters ${v('targets.chapter')} words` : null]) + '\n';
  if (v('style.sample')) md += `\nSample of the voice:\n> ${value(s, 'style.sample').replace(/\n/g, '\n> ')}\n`;
  md += '\n## Craft\n' + join([line('Pacing', 'style.pacing'), line('Dialogue', 'style.dialogue'), line('Action', 'style.action'), line('Progression scenes', 'style.training'), line('Description', 'style.description'),
    line('Worldbuilding', 'style.worldbuilding'), line('Intimacy/violence', 'style.limits'), line('Format', 'style.format'), line('Numbers', 'sheet.numbers'), line('Caps', 'sheet.caps'), line('Punctuation', 'sheet.punct'), line('Italics', 'sheet.italics')]) + '\n';
  const banned = entries(s, 'banned');
  if (banned.length) md += '- Avoid: ' + banned.map((/** @type {any} */ b) => `${b.name}${b.fields.rule ? ` (${b.fields.rule})` : ''}`).join('; ') + '\n';
  md += '\n## World\n' + join([line('Power', 'world.power'), line('Progression', 'world.progression'), line('System text', 'world.system'), line('Society', 'world.society'), line('Cosmology', 'world.cosmology'), line('Everyday', 'world.everyday'), line('Naming', 'world.naming')]) + '\n';
  for (const r of entries(s, 'rules')) md += `- Rule — ${r.name}: ${r.fields.rule || ''}${r.fields.cost ? ` (cost: ${r.fields.cost})` : ''}\n`;
  const tracked = entries(s, 'tracked');
  if (tracked.length) md += '- Tracked numbers (the ledger holds current values): ' + tracked.map((/** @type {any} */ t) => `${t.name} (${t.fields.who || '—'})`).join('; ') + '\n';
  md += '\n## Cast\n';
  for (const c of entries(s, 'characters')) {
    const F = c.fields;
    md += `- **${c.name}** — ${F.role || ''}. Look: ${F.look || '—'}. Wants ${F.want || '—'}; needs ${F.need || '—'}. Lie: ${F.wound || '—'}. Voice: ${F.voice || '—'}. Never: ${F.never || '—'}.\n`;
  }
  for (const c of entries(s, 'cast')) md += `- ${c.name} — ${c.fields.role || ''}${c.fields.voice ? '; voice: ' + c.fields.voice : ''}\n`;
  if (entries(s, 'places').length || entries(s, 'factions').length) {
    md += '\n## Places & factions\n';
    for (const p of entries(s, 'places')) md += `- ${p.name}: ${p.fields.look || ''}\n`;
    for (const f of entries(s, 'factions')) md += `- ${f.name} (faction): ${f.fields.goal || ''}${f.fields.methods ? '; ' + f.fields.methods : ''}\n`;
  }
  md += '\n## Plan\n' + join([line('Starts', 'plan.start'), line('Ends', 'plan.end'), line('Turning points', 'plan.turns'), line('Escalation', 'plan.escalation')]) + '\n';
  entries(s, 'arcs').forEach((/** @type {any} */ a, /** @type {number} */ i) => { md += `- Arc ${i + 1} — ${a.name}${a.fields.span ? ` (${a.fields.span})` : ''}: ${a.fields.question || ''} Goal: ${a.fields.goal || '—'}. Climax: ${a.fields.climax || '—'}. Hook: ${a.fields.hook || '—'}.\n`; });
  const threads = entries(s, 'threads');
  if (threads.length) md += '\nOpen setups (pay these off):\n' + threads.map((/** @type {any} */ t) => `- ${t.name} → ${t.fields.payoff || '?'}`).join('\n') + '\n';
  const terms = entries(s, 'terms');
  if (terms.length) md += '\nSpellings: ' + terms.map((/** @type {any} */ t) => `${t.fields.caps || t.name} (${t.fields.meaning || ''})`).join('; ') + '\n';
  if (s.deep) {
    md += '\n## Series blueprint (author\'s eyes only — never reveal early)\n';
    for (const k of ['plan.length', 'plan.arcCount', 'plan.powerScale', 'plan.bigbad', 'plan.finale', 'plan.fixed', 'plan.flex']) if (v(k)) md += `- ${catalog.field(k)?.title}: ${v(k)}\n`;
    for (const t of entries(s, 'tiers')) md += `- Tier ${t.name}: ${t.fields.abilities || ''} (limit: ${t.fields.limit || '—'}; reached ${t.fields.arcs || '?'})\n`;
    for (const a of entries(s, 'antagonists')) md += `- Opposition ${a.fields.arc || ''}: ${a.name} — ${a.fields.goal || ''}; fate: ${a.fields.fate || '?'}\n`;
    for (const m of entries(s, 'mysteries')) md += `- Mystery “${m.fields.question || m.name}”: truth = ${m.fields.truth || '?'}; clues ${m.fields.clues || '?'}; reveal ${m.fields.reveal || '?'}\n`;
    for (const f of entries(s, 'fates')) md += `- Fate: ${f.fields.who || f.name}, ${f.fields.arc || '?'} — ${f.fields.what || ''} (foreshadow it)\n`;
    for (const r of entries(s, 'relationships')) md += `- ${r.name}: ${r.fields.start || ''} → ${r.fields.end || ''}\n`;
    for (const h of entries(s, 'history')) md += `- History ${h.fields.when || ''}: ${h.name} — ${h.fields.today || ''}\n`;
  }
  md += '\nChapter cards for the next chapters live in `.margin/roadmap.json` → `cards` (also in Series Planning.md §3).\n';
  return md;
}

/** Lorewright's negative prompt sheet: the anti-AI style sheet plus the author's own bans. */
function negativeSheet(/** @type {any} */ s) {
  const own = [...entries(s, 'banned').map((/** @type {any} */ b) => `${b.name}${b.fields.rule ? ` — ${b.fields.rule}` : ''}`)];
  return `# ${s.title} — negative prompt sheet\n\nPaste this into any AI writing tool, or let Inkwright use it (it always does). It keeps generated prose from sounding like AI.\n\n${K.antiAISheet()}\n${own.length ? `\nTHIS NOVEL'S OWN BANS:\n${own.map(x => '- ' + x).join('\n')}\n` : ''}`;
}

function planningID(/** @type {string} */ prefix, /** @type {string} */ name) { return `${prefix}-${String(name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 5).join('-') || 'x'}`; }

/** The plan's cast, places, rules, setups and chapter cards appear in the roadmap as proposals (left of chapter 1). */
function syncRoadmap(/** @type {any} */ novel, /** @type {any} */ s) {
  const map = roadmap.normalize(novel.load('roadmap.json', null));
  /** @type {any[]} */
  const wanted = [];
  /** @type {(kind: string, prefix: string, e: any, summaryText: any, status?: string) => void} */
  const node = (kind, prefix, e, summaryText, status) => wanted.push({ id: planningID(prefix, e.name), kind, title: e.name, summary: summaryText || '', origin: 'planning', proposed: true, comment: 'From the planning session.', status, created: new Date().toISOString() });
  const j = (/** @type {any[]} */ ...xs) => xs.filter(Boolean).join(' ');
  for (const e of entries(s, 'characters')) node('character', 'ch', e, j(e.fields.role, e.fields.want && `Wants ${e.fields.want}.`), 'alive');
  for (const e of entries(s, 'cast')) node('character', 'ch', e, e.fields.role, 'alive');
  for (const e of entries(s, 'places')) node('place', 'pl', e, e.fields.look);
  for (const e of entries(s, 'factions')) node('lore', 'fa', e, 'Faction. ' + (e.fields.goal || ''));
  for (const e of entries(s, 'rules')) node('lore', 'ru', e, j(e.fields.rule, e.fields.cost && `Cost: ${e.fields.cost}`));
  for (const e of entries(s, 'antagonists')) if (!entries(s, 'characters').some((/** @type {any} */ c) => c.name === e.name)) node('character', 'ch', e, j(e.fields.arc, e.fields.goal), 'alive');
  for (const e of entries(s, 'mysteries')) node('thread', 'my', e, j(e.fields.question, e.fields.reveal && `Reveal: ${e.fields.reveal}`), 'open');
  for (const e of entries(s, 'history')) node('lore', 'hi', e, j(e.fields.when, e.fields.what));
  for (const e of entries(s, 'tiers')) node('lore', 'ti', e, 'Power tier. ' + (e.fields.abilities || ''));
  for (const e of entries(s, 'threads')) node('thread', 'th', e, j(e.fields.seed, e.fields.payoff && `Payoff: ${e.fields.payoff}`), 'open');
  const known = new Set(map.nodes.filter(n => n.origin !== 'planning').map(n => `${n.kind}|${n.title.toLowerCase()}`));
  const want = wanted.filter(w => !known.has(`${w.kind}|${w.title.toLowerCase()}`));
  const ids = new Set(want.map(w => w.id));
  map.nodes = map.nodes.filter(n => !(n.origin === 'planning' && n.proposed && !ids.has(n.id)));
  for (const w of want) {
    const have = map.nodes.find(n => n.id === w.id);
    if (!have) map.nodes.push(w);
    else if (have.proposed) Object.assign(have, { title: w.title, summary: w.summary, status: w.status });
  }
  // a whole-book outline in use (ADR 038) is the chapter plan now: planning changes don't bring their cards back
  if (!s.done && !(map.cards || []).some(c => c.origin === 'outline')) {
    map.cards = (map.cards || []).filter(c => c.origin !== 'planning');
    map.cards.push(...planningCards(s));
  }
  roadmap.autoPlace(map, novel.chapterPaths());
  novel.store('roadmap.json', map);
}

/** The planning session's chapter cards, one per planned chapter, in order. @param {any} s */
function planningCards(s) {
  const j = (/** @type {any[]} */ ...xs) => xs.filter(Boolean).join(' ');
  return entries(s, 'chapters').map((/** @type {any} */ e, /** @type {number} */ i) => ({ id: 'card-' + planningID(`c${i + 1}`, e.name).slice(3), title: e.name, synopsis: j(e.fields.purpose, e.fields.beats && `— ${e.fields.beats}`), order: i + 1, origin: 'planning' }));
}

/** Puts the tracked numbers' starting values into the ledger where it has none. @param {any} s @param {any} ledger */
function seedLedger(s, ledger) {
  for (const t of entries(s, 'tracked')) for (const who of String(t.fields.who || 'Protagonist').split(/[,&]/).map((/** @type {string} */ x) => x.trim()).filter(Boolean)) {
    ledger.current[who] = ledger.current[who] || {};
    if (ledger.current[who][t.name] == null) ledger.current[who][t.name] = isNaN(+t.fields.start) ? (t.fields.start || 0) : +t.fields.start || 0;
  }
  return ledger;
}

/** Writes the documents, the brief and the anti-AI sheet; carries the targets into the novel's settings. */
function writeDocs(/** @type {any} */ novel, /** @type {any} */ s, { final = false, summary = 'Updated by the planning session' } = {}) {
  for (const doc of Object.keys(DOCS)) {
    const rel = `${doc}.md`;
    const text = render(doc, s);
    // An adopted novel's own documents stay untouched until planning finishes; then they move to Reference Material.
    if (s.adopted && !final && !s.done) { novel.writeData(`planning-preview/${rel}`, text); continue; }
    if (s.adopted && final && novel.exists(rel) && !novel.exists(`Reference Material/Before Inkwright/${rel}`)) novel.writeRaw(`Reference Material/Before Inkwright/${rel}`, novel.read(rel));
    novel.write(rel, keepAuthorEdits(novel, rel, text, s.adopted && final), 'planning', summary);
  }
  novel.writeData('brief.md', brief(s));
  novel.write('Negative Prompt Sheet.md', negativeSheet(s), 'planning', 'Updated by the planning session');
  const range = (/** @type {any} */ k) => { const n = (value(s, k).replace(/,/g, '').match(/\d+(\.\d+)?/g) || []).map(Number); return n.length ? [n[0], n[1] ?? n[0]] : null; };
  const patch = {};
  const ch = range('targets.chapter'); if (ch) Object.assign(patch, { chapterMin: ch[0], chapterMax: ch[1] });
  const se = range('targets.sentence'); if (se) Object.assign(patch, { sentenceMin: se[0], sentenceMax: se[1] });
  const ol = range('targets.oneliners'); if (ol) Object.assign(patch, { oneLinerMin: ol[0], oneLinerMax: ol[1] });
  if (Object.keys(patch).length) novel.saveSettings(patch);
}

/**
 * The author may edit Story Bible.md, Style Guide.md and Series Planning.md by hand (ADR 043). The planning session
 * then merges its update into their file: base = its own last rendering (`.margin/inkwright/planning-base/`, else its
 * newest 'planning' step in History), mine = the file now, theirs = the new rendering. Where both changed the same paragraph the author's text wins; the plan's
 * version is still recorded in History. Returns the text to write.
 * @param {any} novel @param {string} rel @param {string} text @param {boolean} adoptedFinal
 */
function keepAuthorEdits(novel, rel, text, adoptedFinal) {
  const saved = novel.readData(`planning-base/${rel}`);
  novel.writeData(`planning-base/${rel}`, text);   // the next update merges against this pure rendering
  if (adoptedFinal && rel === 'Story Bible.md') require('../builders/storyBible.cjs').forget(novel);   // its exported blocks are replaced with it
  if (adoptedFinal || !novel.exists(rel)) return text;
  const now = novel.read(rel);
  const last = saved ? null : [...novel.versions()].reverse().find((/** @type {any} */ v) => v.path === rel && v.kind === 'planning');
  const base = saved || (last ? novel.versionText(last) : null);
  if (base == null || base === now || now === text) return text;
  const m3 = require('./merge3.cjs');
  const r = m3.merge3(base, now, text, { lines: true });
  if (r.text != null) return r.text;
  novel.record(rel, text, 'planning', 'The planning session’s version (your edits to the same lines were kept)', [0, 0]);
  return m3.resolve(r.chunks, r.chunks.filter(c => c.kind === 'conflict').map(() => /** @type {'mine'} */ ('mine')), '\n');
}

/** What a document starts as when it is made outside the planning session (the builders' export, ADR 076). @param {any} novel @param {string} doc */
function blank(novel, doc) {
  const s = novel.load('setup.json', null);
  if (s) return render(doc, s);
  const today = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return template(doc).replace(/\r\n/g, '\n').replace(/<Title>/g, novel.title()).replace('Last updated: <date> · Covers up to: <chapter>', `Last updated: ${today} · Covers up to: planning (no chapters yet)`);
}

/** What the Planner shows for a document: the file as it is (with the author's edits), or the preview while an adopted novel is still being planned. @param {any} novel @param {string} doc */
function preview(novel, doc) {
  const s = novel.load('setup.json', null);
  const rel = `${doc}.md`;
  if (s?.adopted && !s.done) return novel.readData(`planning-preview/${rel}`) || render(doc, s);
  return novel.exists(rel) ? novel.read(rel) : render(doc, s);
}

function finish(/** @type {any} */ novel) {
  const s = novel.load('setup.json');
  const sum = summary(s);
  if (!sum.canFinish) throw new Error('Planning can finish once everything is decided, no issue is open and the final review came back clean.');
  s.done = true; s.card = null;
  novel.store('setup.json', s);
  writeDocs(novel, s, { final: true });
  syncRoadmap(novel, s);
  // Seed the continuity ledger with the tracked numbers.
  const ledger = novel.load('ledger.json', null) || { current: {}, perChapter: [], items: [] };
  seedLedger(s, ledger);
  novel.store('ledger.json', ledger);
  return s;
}

/**
 * [ADOPT]: hands the planner the existing documents and a sample of the chapters once. Every document goes in; when they are too long for the model, all are shortened and the names of what is left out stay (ADR 130).
 * @param {any} novel @param {{ room?: number }} [o] room: characters the model can take
 */
function adoptMessage(novel, { room = 200000 } = {}) {
  const known = require('./canon.cjs').known;
  const refs = novel.references().filter((/** @type {any} */ r) => !/^(Proofreading|Upload|Reference Material\/Deleted)/.test(r.path)).map((/** @type {any} */ r) => ({ path: r.path, text: known(novel.read(r.path), { secrets: true }) })).filter((/** @type {any} */ r) => r.text.trim());
  const ch = novel.chapters(), sample = [...ch.slice(0, 3), ...ch.slice(-3)].filter((x, i, a) => a.indexOf(x) === i);
  const main = (/** @type {string} */ p) => /(Story Bible|Series Planning|Style Guide)\.md$/.test(p);
  const m = require('./outline.cjs').fitPrompt([
    { text: '[ADOPT] The author\'s documents and chapters (read them; fill what they settle; flag guesses and contradictions). What is marked "Secret:" goes only into the fields for secrets, mysteries and fates:' },
    ...refs.map((/** @type {any} */ r) => ({ label: `===== ${r.path} =====`, text: r.text, keep: main(r.path) ? 5 : 2, cut: /** @type {const} */ ('notes'), floor: (main(r.path) ? 0.5 : 0.2) / Math.max(1, refs.filter((/** @type {any} */ x) => main(x.path) === main(r.path)).length) })),
    ...sample.map(c => ({ label: `===== Chapter ${c.path} (excerpt) =====`, text: novel.read(c.path).slice(0, 6000), keep: 1, cut: /** @type {const} */ ('end'), floor: 0.25 / sample.length })),
  ], room) + '\n\n';
  return m + `${ch.length} chapters exist in total.`;
}

module.exports = { strict, planningCards, seedLedger, preview, blank, keepAuthorEdits, system, schema, fresh, message, apply, turn, answerAction, referenceCheck, render, brief, negativeSheet, writeDocs, finish, syncRoadmap, summary, digest, adoptMessage, openIn, upsert, set };
