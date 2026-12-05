// Notes desk (from Margin) and Muse (a chat that knows the novel).
// Notes desk: general notes about the novel ("feels too long-winded"); the model answers and proposes concrete changes
// as cards (edit a planning file, add a standing lesson, a note on a chapter passage). Inkwright applies them itself.
const llm = require('../ai/llm.cjs');
const guard = require('../ai/guard.cjs');
const { uuid } = require('./novel.cjs');

const SCHEMA = { type: 'object', properties: {
  answer: { type: 'string' },
  proposals: { type: 'array', maxItems: 6, items: { type: 'object', properties: {
    kind: { type: 'string', enum: ['edit', 'lesson', 'chapterNote'] }, file: { type: 'string' }, section: { type: 'string' }, find: { type: 'string' },
    text: { type: 'string' }, why: { type: 'string' }, question: { type: 'string' } }, required: ['kind', 'file', 'text', 'why'] } } },
required: ['answer', 'proposals'] };

const SYSTEM = `You are the story editor inside Inkwright, a novel-writing app.
The author sends general notes about the novel. Reply like a chat:
- "answer": a direct, short answer to each note (number them like the author did). Say what you'd change and why, in plain words.
- "proposals": concrete changes so the note is honoured from now on. Inkwright shows each as a card the author applies or skips.
  kind "edit": change a planning file (Story Bible.md, Style Guide.md, Series Planning.md, .margin/brief.md, or another reference .md).
    "find" = the exact existing text to replace, copied verbatim (short but unique), or "" to add new text;
    "section" = the heading to add under when adding. "text" = the new text (Markdown).
  kind "lesson": a standing rule for every future chapter, one line, file ".margin/lessons.md".
  kind "chapterNote": a revision note on a passage; "file" = the chapter path, "find" = an exact quote from it, "text" = the note.
Rules:
- Keep canon: use only names that exist in the files. If a note contradicts canon or you are unsure, say so in the answer and put the question in that proposal's "question". Never guess silently.
- A note that is only a question gets an answer and no proposals. At most 6 proposals per turn.`;

function desk(novel) { return { notes: [], turns: [], proposals: [], sessionID: null, ...novel.load('notes-desk.json', {}) }; }
function saveDesk(novel, d) { novel.store('notes-desk.json', d); }

function context(novel, { chapters = 2 } = {}) {
  const parts = [];
  const brief = novel.readData('brief.md');
  if (brief) parts.push(`===== .margin/brief.md =====\n${brief.slice(0, 30000)}`);
  for (const f of ['Story Bible.md', 'Style Guide.md', 'Series Planning.md']) {
    const t = novel.read(f);
    if (t) parts.push(`===== ${f} =====\n${t.slice(0, brief ? 6000 : 25000)}`);
  }
  const lessons = novel.readData('lessons.md');
  if (lessons) parts.push(`===== .margin/lessons.md =====\n${lessons}`);
  const ch = novel.chapters();
  parts.push('Chapters: ' + ch.map(c => c.path).join(', '));
  // Chapters marked explicit never go into a Claude prompt (claudeGuard); the local model may see them.
  const hidden = llm.backend() === 'claude' ? guard.load(novel).files : {};
  for (const c of ch.filter(x => hidden[x.path] !== 'sexual').slice(-chapters)) parts.push(`===== ${c.path} =====\n${novel.read(c.path).slice(0, 30000)}`);
  return parts.join('\n\n');
}

async function send(novel, text, /** @type {{ signal?: AbortSignal, onToken?: (t: string) => void, onProgress?: (p: any) => void }} */ { signal } = {}) {
  const d = desk(novel);
  const notes = text.trim();
  if (!notes) throw new Error('Write a note first.');
  d.notes.push({ id: uuid(), text: notes, created: new Date().toISOString(), sent: true });
  d.turns.push({ id: uuid(), fromAuthor: true, text: notes });
  const claude = llm.backend() === 'claude';
  const prompt = claude && d.sessionID
    ? `New notes:\n${notes}`
    : `${claude ? 'You are in the novel\'s folder; use Grep/Glob/Read to look up only what you need.\n\nKey files, for orientation:\n' + context(novel, { chapters: 0 }).slice(0, 20000) : 'The novel:\n' + context(novel)}\n\nNotes from the author:\n${notes}`;
  const history = claude ? undefined : d.turns.slice(-8, -1).map(t => ({ role: t.fromAuthor ? 'user' : 'assistant', content: t.text }));
  let r;
  const ask = session => llm.complete({ guard: { purpose: 'notes.desk' }, system: SYSTEM, prompt, history, schema: SCHEMA, kind: 'chat', signal, cwd: novel.root, readTools: claude, session });
  if (claude) {
    try { r = await ask(d.sessionID ? { id: d.sessionID, resume: true } : { id: (d.sessionID = require('crypto').randomUUID()), resume: false }); }
    catch (e) { if (e.cancelled) throw e; d.sessionID = require('crypto').randomUUID(); r = await ask({ id: d.sessionID, resume: false }); }
  } else r = await ask();
  const v = r.value;
  d.turns.push({ id: uuid(), fromAuthor: false, text: v.answer || '' });
  for (const p of (v.proposals || []).slice(0, 6)) d.proposals.push({ id: uuid(), status: 'open', ...p });
  saveDesk(novel, d);
  return d;
}

function applyProposal(novel, id, edited) {
  const d = desk(novel);
  const p = d.proposals.find(x => x.id === id);
  if (!p) throw new Error('No such card.');
  const q = { ...p, ...(edited || {}) };
  if (q.kind === 'lesson') {
    const cur = novel.readData('lessons.md');
    novel.writeData('lessons.md', (cur.trim() ? cur.trimEnd() + '\n' : '# Standing lessons\n\n') + `- ${q.text.replace(/^-\s*/, '')}\n`);
  } else if (q.kind === 'chapterNote') {
    const text = novel.read(q.file);
    if (!text) throw new Error(`Chapter not found: ${q.file}`);
    const i = q.find ? text.indexOf(q.find) : -1;
    const notes = novel.load('annotations.json', []);
    notes.push({ id: uuid(), path: q.file, kind: 'note', anchor: { quote: i >= 0 ? q.find : '', prefix: i >= 0 ? text.slice(Math.max(0, i - 32), i) : '', suffix: i >= 0 ? text.slice(i + q.find.length, i + q.find.length + 32) : '', hint: Math.max(0, i) },
      note: q.text, created: new Date().toISOString(), resolved: false, exported: false });
    novel.store('annotations.json', notes);
  } else {
    const isData = q.file.startsWith('.margin/');
    const cur = isData ? novel.readData(q.file.slice(8)) : novel.read(q.file);
    let next;
    if (q.find) {
      if (!cur.includes(q.find)) throw new Error(`The text to replace wasn't found in ${q.file} any more. Edit the card or skip it.`);
      next = cur.replace(q.find, q.text);
    } else if (q.section) {
      const re = new RegExp(`^#+\\s*${q.section.replace(/^#+\s*/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'mi');
      const m = cur.match(re);
      if (m) {
        const after = cur.slice(m.index + m[0].length);
        const nextHead = after.search(/\n#{1,6} /);
        const at = m.index + m[0].length + (nextHead >= 0 ? nextHead : after.length);
        next = cur.slice(0, at).trimEnd() + '\n\n' + q.text.trim() + '\n' + cur.slice(at);
      } else next = cur.trimEnd() + `\n\n## ${q.section.replace(/^#+\s*/, '')}\n\n${q.text.trim()}\n`;
    } else next = cur.trimEnd() + '\n\n' + q.text.trim() + '\n';
    if (isData) novel.writeData(q.file.slice(8), next); else novel.write(q.file, next, 'claude', `Notes desk: ${q.why.slice(0, 80)}`);
  }
  p.status = 'applied';
  saveDesk(novel, d);
  return d;
}

function skipProposal(novel, id) { const d = desk(novel); const p = d.proposals.find(x => x.id === id); if (p) p.status = 'skipped'; saveDesk(novel, d); return d; }
function clearDesk(novel) { const d = { notes: [], turns: [], proposals: [], sessionID: null }; saveDesk(novel, d); return d; }

// ---------- Muse: free chat about the novel (brainstorm, "what if", names, scenes) ----------
const MUSE = `You are the author's muse and sounding board for their novel. You know the plan and the latest chapters (below, or by reading the novel's files). Brainstorm freely but stay inside canon unless asked to break it; say when an idea would contradict canon. Be concrete and brief. Offer 2–4 options when asked for ideas, each one line plus why it would work. Never write whole chapters here. Avoid the AI-default names and words listed in the style sheet.`;

function muse(novel) { return { turns: [], sessionID: null, ...novel.load('muse.json', {}) }; }

async function museSend(novel, text, /** @type {{ signal?: AbortSignal, onToken?: (t: string) => void, selection?: string }} */ { signal, onToken, selection } = {}) {
  const m = muse(novel);
  const claude = llm.backend() === 'claude';
  const sel = selection ? `\n\n(The author has this passage selected:\n"""\n${selection.slice(0, 6000)}\n""")` : '';
  m.turns.push({ fromAuthor: true, text: text + (selection ? ' [with selection]' : ''), at: new Date().toISOString() });
  const prompt = claude && m.sessionID ? text + sel : `${claude ? 'Key files, for orientation (read more with Grep/Read when needed):\n' + context(novel, { chapters: 1 }).slice(0, 40000) : context(novel)}\n\n---\n${text}${sel}`;
  const history = claude ? undefined : m.turns.slice(-12, -1).map(t => ({ role: t.fromAuthor ? 'user' : 'assistant', content: t.text }));
  let r;
  const ask = session => llm.complete({ guard: { purpose: 'muse' }, system: MUSE, prompt, history, kind: 'chat', signal, onToken, cwd: novel.root, readTools: claude, session });
  if (claude) {
    try { r = await ask(m.sessionID ? { id: m.sessionID, resume: true } : { id: (m.sessionID = require('crypto').randomUUID()), resume: false }); }
    catch (e) { if (e.cancelled) throw e; m.sessionID = require('crypto').randomUUID(); r = await ask({ id: m.sessionID, resume: false }); }
  } else r = await ask();
  m.turns.push({ fromAuthor: false, text: String(r.value).trim(), at: new Date().toISOString() });
  novel.store('muse.json', m);
  return m;
}
function museClear(novel) { const m = { turns: [], sessionID: null }; novel.store('muse.json', m); return m; }

module.exports = { desk, send, applyProposal, skipProposal, clearDesk, muse, museSend, museClear, context };
