// promptBuilder: the app, not Claude, assembles the local writer's prompt (HANDOFF Part 0.3, Part 4 P0 item 3).
//
// Budget (num_ctx 16384 for Nemo-class writers): the generation budget is reserved first, then the parts are filled
// in priority order, each up to its own limit: style rules 600, scene card (with the next beat) 800, codex 1,500,
// recent summary 400, two author exemplars 1,500, recent prose 2,500, reference passages 2,500 (ADR 063; only whole ones). When space runs out, the later parts shrink
// or drop. The prompt is laid out stable-first (rules, exemplars, codex, summary, card) and volatile-last (recent
// prose), so Ollama's prompt cache hits across beats. The last paragraph is pre-filled in the assistant turn, so the
// model continues the prose in raw mode instead of starting a reply. Banned phrases are never put in the prompt.

/** Rough token count (the same estimate the old pipeline uses). @param {string} t */
const estTokens = t => Math.ceil(String(t || '').length / 3.6);
const CHARS = 3.6;
const OVERHEAD = 140;   // template tags and section headings

const LIMITS = /** @type {const} */ ({ rules: 600, card: 800, codex: 1500, summary: 400, exemplars: 1500, recent: 2500, references: 2500 });
const ORDER = /** @type {(keyof typeof LIMITS)[]} */ (['rules', 'card', 'codex', 'summary', 'exemplars', 'recent', 'references']);

/** The first `tokens` of a text, cut at a word boundary. @param {string} t @param {number} tokens */
function head(t, tokens) {
  const s = String(t || '').trim();
  if (estTokens(s) <= tokens) return s;
  const cut = s.slice(0, Math.max(0, Math.floor(tokens * CHARS)));
  return cut.replace(/\s+\S*$/, '').trim();
}

/** The last `tokens` of prose: whole paragraphs from the end; a too-long last paragraph loses its front. @param {string} t @param {number} tokens */
function tail(t, tokens) {
  const paras = String(t || '').split(/\n\s*\n/);
  /** @type {string[]} */
  const out = [];
  let used = 0;
  for (let i = paras.length - 1; i >= 0; i--) {
    const n = estTokens(paras[i]) + 1;
    if (used + n <= tokens) { out.unshift(paras[i]); used += n; continue; }
    if (!out.length || (out.length === 1 && out[0] === '')) {
      const keep = Math.floor((tokens - used) * CHARS);
      out.unshift(paras[i].slice(paras[i].length - keep).replace(/^\S*\s+/, ''));
    }
    break;
  }
  return out.join('\n\n');
}

/** Chat template per model: Mistral/Nemo family use [INST], everything else ChatML; an author override wins. @param {string} model @param {Record<string, string>} [overrides] */
function templateFor(model, overrides = {}) {
  if (overrides[model]) return overrides[model];
  return /mistral|nemo|mixtral|magnum|rocinante|unslop/i.test(model || '') ? 'mistral' : 'chatml';
}

/** @param {string} template @param {string} system @param {string} user @param {string} prefill */
function wrap(template, system, user, prefill) {
  if (template === 'mistral') return `<s>[INST] ${system}\n\n${user} [/INST]${prefill}`;
  return `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${user}<|im_end|>\n<|im_start|>assistant\n${prefill}`;
}

/**
 * Builds one beat's prompt.
 * @param {{ rules?: string, card?: string, nextBeat?: string, codex?: { name: string, text: string }[], summary?: string,
 *   exemplars?: string[], references?: string[], recent?: string, template?: string, numCtx?: number, generate?: number }} o
 * @returns {{ prompt: string, tokens: number, prefill: string, lead: string, sections: Record<string, number>, dropped: string[], shown: number[] }} shown: the references that fitted, by position
 */
function build(o) {
  const numCtx = o.numCtx || 16384;
  const generate = o.generate || 2048;
  let left = numCtx - generate - OVERHEAD;
  /** @type {Record<string, string>} */
  const parts = {};
  /** @type {string[]} */
  const dropped = [];
  /** @type {number[]} */
  const shown = [];
  for (const k of ORDER) {
    const cap = Math.min(LIMITS[k], Math.max(0, left));
    let text = '';
    if (k === 'rules') text = head(o.rules || '', cap);
    if (k === 'card') text = head([o.card || '', o.nextBeat ? `Where this leads next: ${o.nextBeat}` : ''].filter(Boolean).join('\n\n'), cap);
    if (k === 'summary') text = head(o.summary || '', cap);
    if (k === 'codex') {
      /** @type {string[]} */
      const kept = [];
      let room = cap;
      for (const c of o.codex || []) {
        if (room < 12) break;   // no room for even a name and a line
        const t = head(`### ${c.name}\n${c.text}`, room);
        kept.push(t); room -= estTokens(t) + 1;
      }
      text = kept.join('\n\n');
    }
    if (k === 'exemplars') {
      const each = Math.floor((cap - 4) / 2);   // 4 tokens for the separator
      text = (o.exemplars || []).slice(0, 2).map(e => head(e, Math.min(748, each))).filter(e => e.trim()).join('\n\n---\n\n');
    }
    if (k === 'references') {
      /** @type {string[]} */
      const kept = [];
      for (const [i, r] of (o.references || []).entries()) if (estTokens([...kept, r].join('\n\n---\n\n')) <= cap) { kept.push(r); shown.push(i); }
      text = kept.join('\n\n---\n\n');
    }
    if (k === 'recent') text = tail(o.recent || '', cap);
    const wanted = k === 'recent' ? o.recent : k === 'exemplars' ? (o.exemplars || []).join('') : k === 'references' ? (o.references || []).length : k === 'codex' ? (o.codex || []).length : (/** @type {any} */ (o))[k];
    if (wanted && !String(text).trim()) dropped.push(k);
    parts[k] = text;
    left -= estTokens(text);
  }

  // The last paragraph of the recent prose is pre-filled; an empty one (a new scene) leaves the turn open.
  const paras = parts.recent.split(/\n\s*\n/);
  const last = (o.recent && /\n\s*\n\s*$/.test(o.recent)) ? '' : (paras.pop() || '');
  // A finished paragraph gets a paragraph break after it: pre-filled as it is, local models take the finished
  // sentence as the end of their turn and stop at once (an empty beat; live check 2026-12-14). `lead` is that break,
  // which the caller puts in front of the model's text.
  const lead = last.trim() && /[.!?…]["'’”)\]*]*\s*$/.test(last) ? '\n\n' : '';
  const prefill = last.replace(/\s+$/, lead ? '' : last.match(/\s+$/)?.[0] || '') + lead;
  const before = (o.recent && /\n\s*\n\s*$/.test(o.recent)) ? parts.recent : paras.join('\n\n');
  const sec = (/** @type {string} */ title, /** @type {string} */ body) => body.trim() ? `## ${title}\n${body.trim()}\n\n` : '';
  const user = sec("The author's own writing (match this voice and rhythm, not the content)", parts.exemplars)
    + sec('Scenes of this kind by other authors (learn how they move: pacing, detail, dialogue; never use their names, events or sentences)', parts.references)
    + sec('Canon you may need', parts.codex)
    + sec('The story so far', parts.summary)
    + sec('This scene', parts.card)
    + sec('The text so far (continue it seamlessly)', before)
    + 'Continue the story from exactly where the text stops. Write only prose.';
  const prompt = wrap(o.template || 'chatml', parts.rules, user, prefill);
  /** @type {Record<string, number>} */
  const sections = {};
  for (const k of ORDER) sections[k] = estTokens(parts[k]);
  return { prompt, tokens: estTokens(prompt), prefill, lead, sections, dropped, shown };
}

const clamp = (/** @type {number} */ n, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, n));

/**
 * A scene's beats: 2–4, each 400–700 words (Part 0.3). Extra beats merge into the fourth.
 * @param {{ words?: number, beats?: { goal?: string, words?: number }[] }} scene
 * @returns {{ goal: string, words: number }[]}
 */
function beats(scene) {
  const given = (scene.beats || []).filter(b => b && (b.goal || b.words));
  if (given.length >= 2) {
    const out = given.slice(0, 4).map(b => ({ goal: String(b.goal || ''), words: clamp(Number(b.words) || 550, 400, 700) }));
    for (const extra of given.slice(4)) out[3].goal = `${out[3].goal} ${extra.goal || ''}`.trim();
    return out;
  }
  const total = Number(scene.words) || 1200;
  const n = clamp(Math.ceil(total / 700), 2, 4);
  const each = clamp(Math.round(total / n), 400, 700);
  return Array.from({ length: n }, (_, i) => ({ goal: given[i]?.goal ? String(given[i].goal) : `Part ${i + 1} of ${n} of the scene`, words: each }));
}

module.exports = { build, beats, templateFor, estTokens, head, tail, LIMITS };
