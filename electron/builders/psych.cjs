// Cast psychology checks (ADR 059, B3). A character's `psych` block (chosen library items, slider values, an optional
// supernatural cause, the author's own profile text) becomes facts; each chosen item's own `conflicts` and the
// cross-item rules in psych-rules.json are run on them with the Story Setup evaluator (ADR 057).
// Everything here is advice: the author may dismiss any check, and a supernatural cause turns warnings into info
// ("explained by …"), because a fantasy reason may break reality on purpose.
const { PsychProfile } = require('./schemas.cjs');
const { evaluate } = require('../core/setupRules.cjs');
// The prompt builder's token estimate and cut, copied so this strict-typed module needs nothing from the loose ai/
// folder (test/psychProfile.test.mjs keeps the two equal).
const CHARS = 3.6;
const estTokens = (/** @type {string} */ t) => Math.ceil(String(t || '').length / CHARS);
/** @param {string} t @param {number} tokens */
const head = (t, tokens) => { const x = String(t || '').trim(); return estTokens(x) <= tokens ? x : x.slice(0, Math.floor(tokens * CHARS)).replace(/\s+\S*$/, '').trim(); };

/** Most tokens the writer's portrayal card may take per character (HANDOFF-BUILDERS B.5). */
const CARD_TOKENS = 250;
/** Story Bible `characters` fields the profile may fill, only where empty (B.1). */
const BIBLE_FIELDS = /** @type {const} */ (['personality', 'voice', 'want', 'need', 'wound', 'never', 'arc']);
/** Labelled lines the author may write in the Core part ("Want: …"), mapped to Story Bible fields. */
const CORE_LABELS = /** @type {Record<string, string>} */ ({ want: 'want', wants: 'want', need: 'need', needs: 'need', wound: 'wound', lie: 'wound', never: 'never', 'would never': 'never' });

/** The sheet's psych block with defaults filled in; a malformed block counts as empty. @param {any} sheet */
function profile(sheet) {
  const r = PsychProfile.safeParse(sheet?.psych ?? {});
  return r.success ? r.data : PsychProfile.parse({});
}

/**
 * Facts for the checks. Ids the library does not know are left out (and reported by checkPsych).
 * @param {any} sheet @param {any} lib the template library (`templates.loadAll()`) @returns {Record<string, unknown>}
 */
function facts(sheet, lib) {
  const p = profile(sheet);
  const text = Object.values(p.text).join('\n');
  const cues = [...(lib.psychRules?.cues?.values() || [])]
    .filter(c => c.patterns.some((/** @type {string} */ pat) => new RegExp(pat, 'i').test(text))).map(c => c.id);
  /** @type {Record<string, unknown>} */
  const f = {
    'psych.ids': p.ids.filter(id => lib.psychology.has(id)),
    'psych.cues': cues,
    cause: p.cause?.kind ?? 'natural',
  };
  if (typeof sheet?.age === 'number') f.age = sheet.age;
  for (const [dim, v] of Object.entries(p.dims)) if (lib.psychology.get(dim)?.kind === 'dimension') f[`psych.dims.${dim}`] = v;
  return f;
}

/**
 * Runs every check for one character. Warnings come first; dismissed checks are left out.
 * @param {any} sheet @param {any} lib
 * @returns {{ checks: { id: string, severity: 'info' | 'warn', item?: string, message: string, why: string, suggest: string[], explainedBy?: string }[], unknown: string[] }}
 */
function checkPsych(sheet, lib) {
  const p = profile(sheet);
  const f = facts(sheet, lib);
  const supernatural = p.cause?.kind === 'supernatural';
  const explainedBy = supernatural ? (p.cause?.note?.trim() || 'a supernatural cause') : undefined;
  /** @type {any[]} */
  const fired = [];
  for (const id of /** @type {string[]} */ (f['psych.ids'])) {
    const item = lib.psychology.get(id);
    item.conflicts.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
      if (evaluate(c.when, f)) fired.push({ id: `${id}#${i + 1}`, severity: c.severity, item: id, message: `${item.name}: ${c.why.split(/(?<=\.)\s/)[0]}`, why: c.why, suggest: [] });
    });
  }
  for (const r of lib.psychRules?.rules?.values() || []) {
    if (evaluate(r.when, f)) fired.push({ id: r.id, severity: r.severity, message: r.message, why: r.why, suggest: r.suggest });
  }
  const checks = fired
    .filter(c => !p.dismissed.includes(c.id))
    .map(c => (supernatural ? { ...c, severity: 'info', explainedBy } : c))
    .sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'warn' ? -1 : 1));
  return { checks, unknown: p.ids.filter(id => !lib.psychology.has(id)) };
}

/**
 * What the Cast view's Psychology tab needs (B4): every item with the fields the pickers and detail line show, and
 * the archetype presets named from the Story Setup library. @param {any} lib @param {Map<string, any>} [setupById]
 */
function forCast(lib, setupById) {
  const items = [...lib.psychology.values()].map(p => ({
    id: p.id, kind: p.kind, name: p.name, aka: p.aka, realism: p.realism, summary: p.summary, evidence: p.evidence,
    ...(p.kind === 'dimension' ? { low: p.low, high: p.high } : {}),
    portrayalNotes: p.portrayalNotes, misconceptions: p.misconceptions.slice(0, 2), realAnalogues: p.realAnalogues,
  }));
  const presets = [...(lib.psychPresets?.values() || [])].map(p => ({
    id: p.id, name: setupById?.get(p.id)?.name || p.id, kind: p.id.split('.')[0], ids: p.ids, dims: p.dims, note: p.note || '',
  }));
  return { items, presets };
}

/** For the wizard's People step: archetype id → the names of its preset's items. @param {any} lib @returns {Record<string, string[]>} */
function presetNames(lib) {
  return Object.fromEntries([...(lib.psychPresets?.values() || [])].map(p => [p.id, p.ids.map((/** @type {string} */ id) => lib.psychology.get(id)?.name || id)]));
}

/** The chosen items and the set sliders, resolved. @param {any} sheet @param {any} lib */
function resolved(sheet, lib) {
  const p = profile(sheet);
  const items = p.ids.map(id => lib.psychology.get(id)).filter(Boolean);
  const of = (/** @type {string[]} */ kinds) => items.filter(it => kinds.includes(it.kind));
  const dims = Object.entries(p.dims).map(([id, v]) => ({ dim: lib.psychology.get(id), v })).filter(x => x.dim?.kind === 'dimension');
  return { p, items, of, dims };
}

/** "high neuroticism, low trust baseline": only clear leanings (≤ 35 or ≥ 65), strongest first. @param {{ dim: any, v: number }[]} dims */
function leanings(dims) {
  return dims.filter(x => x.v <= 35 || x.v >= 65).sort((a, b) => Math.abs(b.v - 50) - Math.abs(a.v - 50))
    .map(x => `${x.v >= 65 ? 'high' : 'low'} ${x.dim.name.toLowerCase()}`);
}

/** Labelled lines of the Core part: "Want: to be free" → { want: 'to be free' }. @param {string} core */
function coreParts(core) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const line of String(core || '').split(/\n+/)) {
    const m = /^\s*[-*]?\s*([a-z ]+?)\s*[:–-]\s*(.+)$/i.exec(line);
    const key = m?.[1] ? CORE_LABELS[m[1].toLowerCase()] : undefined;
    if (m?.[2] && key && !out[key]) out[key] = m[2].trim();
  }
  return out;
}

/**
 * The writer's portrayal card (≤ 250 tokens): what to show on the page, ready for the scene prompt. Empty when the
 * character has no psychology yet. @param {any} sheet @param {any} lib @returns {string}
 */
function card(sheet, lib) {
  const { p, items, of, dims } = resolved(sheet, lib);
  if (!items.length && !dims.length && !Object.values(p.text).some(t => String(t).trim())) return '';
  const types = of(['fiction', 'trait', 'condition']);
  const att = of(['attachment'])[0];
  const stress = of(['stress', 'defence']);
  const core = coreParts(p.text.core || '');
  const speech = p.text.speech?.trim() || types.flatMap(it => it.speech).slice(0, 2).join('; ');
  const behave = types.flatMap(it => it.behaviour.slice(0, 1)).slice(0, 3).join('; ');
  const lines = [
    types.length ? `Type: ${types.map(it => it.name).join(', ')}.` : '',
    leanings(dims).length ? `Leans: ${leanings(dims).slice(0, 5).join(', ')}.` : '',
    behave ? `Shows it by: ${behave}.` : '',
    speech ? `Speech: ${speech}` : '',
    att || stress.length ? `${att ? `Attachment: ${att.name.toLowerCase()}. ` : ''}${stress.length ? `Under stress: ${stress.map(it => it.name.toLowerCase()).join(', ')}.` : ''}` : '',
    core.never ? `Never: ${core.never}` : '',
    p.text.arc?.trim() ? `Change: ${p.text.arc.trim()}` : '',
    types.some(it => it.kind === 'condition') ? `Avoid: ${types.filter(it => it.kind === 'condition').map(it => it.misconceptions[0]).filter(Boolean).slice(0, 2).join('; ')}.` : '',
  ].filter(Boolean);
  return head(`Portrayal: ${lines.join(' ')}`, CARD_TOKENS);
}

/**
 * The profile as a Markdown section for the character's codex entry (B.5's ten parts, the ones that have content).
 * @param {any} sheet @param {any} lib @returns {string}
 */
function profileMarkdown(sheet, lib) {
  const { p, items, of, dims } = resolved(sheet, lib);
  if (!items.length && !dims.length && !Object.values(p.text).some(t => String(t).trim())) return '';
  const t = (/** @type {string} */ k) => p.text[k]?.trim() || '';
  const badge = (/** @type {any} */ it) => (it.realism === 'clinical' ? ' (clinical, rough description, not a diagnosis)' : it.realism === 'fiction' ? ' (fiction type)' : '');
  const types = of(['fiction', 'trait', 'condition']);
  const { checks } = checkPsych(sheet, lib);
  /** @type {[string, string][]} */
  const parts = [
    ['Snapshot', [t('snapshot'), types.map(it => `- ${it.name}${badge(it)}: ${it.summary}`).join('\n')].filter(Boolean).join('\n\n')],
    ['Dimensions', dims.map(x => `- ${x.dim.name}: ${x.v}/100${x.v <= 35 ? ` (${x.dim.low})` : x.v >= 65 ? ` (${x.dim.high})` : ''}`).join('\n')],
    ['Core', t('core')],
    ['Behaviour', t('behaviour') || types.flatMap(it => it.behaviour.slice(0, 2)).map(b => `- ${b}`).join('\n')],
    ['Speech', t('speech') || types.flatMap(it => it.speech.slice(0, 2)).map(b => `- ${b}`).join('\n')],
    ['Under stress', [t('stress'), of(['stress', 'defence']).map(it => `- ${it.name}: ${it.summary}`).join('\n')].filter(Boolean).join('\n\n')],
    ['Relationships', [t('relationships'), of(['attachment']).map(it => `- ${it.name}: ${it.summary}`).join('\n')].filter(Boolean).join('\n\n')],
    ['Arc limits', t('arc') || types.flatMap(it => it.growth.slice(0, 1)).map(b => `- ${b}`).join('\n')],
    ['Portrayal notes', types.flatMap(it => [it.portrayalNotes, ...it.misconceptions.slice(0, 1)]).filter(Boolean).map(b => `- ${b}`).join('\n')],
    ['Warnings', checks.map(c => `- ${c.message}${c.explainedBy ? ` (explained by ${c.explainedBy})` : ''}`).join('\n')],
  ];
  return parts.filter(([, body]) => body).map(([h, body]) => `#### ${h}\n${body}`).join('\n\n');
}

/**
 * What the profile can put into the Story Bible's `characters` entry. Only fields with something to say.
 * @param {any} sheet @param {any} lib @returns {Partial<Record<typeof BIBLE_FIELDS[number], string>>}
 */
function bibleSeeds(sheet, lib) {
  const { p, of, dims } = resolved(sheet, lib);
  const core = coreParts(p.text.core || '');
  const types = of(['fiction', 'trait', 'condition']).map(it => it.name);
  const lean = leanings(dims);
  /** @type {Record<string, string>} */
  const out = {
    personality: [types.join(', '), lean.length ? `leans ${lean.slice(0, 4).join(', ')}` : ''].filter(Boolean).join('; '),
    voice: p.text.speech?.trim() || '',
    want: core.want || '', need: core.need || '', wound: core.wound || '', never: core.never || '',
    arc: p.text.arc?.trim() || '',
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

/**
 * Fills the empty fields of the character's Story Bible entry (by name or alias; a new entry when there is none).
 * Never overwrites. @param {any} setup setup.json @param {any} sheet @param {any} lib @param {{ upsert: Function }} planner
 * @returns {string[]} the labels of the fields filled
 */
function seedBible(setup, sheet, lib, planner) {
  const names = [sheet.name, ...(sheet.aliases || [])].map(n => String(n).toLowerCase());
  const entry = (setup.lists?.characters || []).find((/** @type {any} */ e) => names.includes(String(e.name).toLowerCase()));
  const seeds = bibleSeeds(sheet, lib);
  /** @type {Record<string, string>} */
  const fill = {};
  for (const [k, v] of Object.entries(seeds)) if (!String(entry?.fields?.[k] || '').trim()) fill[k] = /** @type {string} */ (v);
  if (!Object.keys(fill).length) return [];
  planner.upsert(setup, 'characters', entry?.name || sheet.name, undefined, fill);
  const LABEL = /** @type {Record<string, string>} */ ({ personality: 'Personality', voice: 'Voice', want: 'Want', need: 'Need', wound: 'Wound', never: 'Never', arc: 'Arc' });
  return Object.keys(fill).map(k => LABEL[k] || k);
}

/**
 * The question and context for "Brainstorm this" on one empty part of the profile.
 * @param {any} sheet @param {any} lib @param {string} part a PSYCH_TEXT key @returns {{ topic: string, question: string, problem: string }}
 */
function brainstormCard(sheet, lib, part) {
  const ASK = /** @type {Record<string, string>} */ ({
    snapshot: 'Who is NAME at a glance?', core: 'What does NAME want, need, fear, and never do? What wound and lie drive them?',
    behaviour: 'How does NAME behave: habits, body language, how they enter a room, what they do when cornered?',
    speech: 'How does NAME speak: words, rhythm, tics, what they never say, how they lie?',
    stress: 'How does NAME react under stress, step by step from calm to breaking point?',
    relationships: 'How does NAME love, fight and apologise (or not)?', arc: 'How far can NAME change over the story, how fast, and what setbacks come?',
  });
  const q = String(ASK[part] || ASK.snapshot).replace('NAME', sheet.name);
  const known = card(sheet, lib);
  return { topic: `psych-${sheet.id}`, question: q, problem: [sheet.role ? `${sheet.name} is the ${sheet.role}.` : '', known].filter(Boolean).join(' ').slice(0, 1200) };
}

module.exports = { CARD_TOKENS, BIBLE_FIELDS, profile, facts, checkPsych, forCast, presetNames, card, profileMarkdown, bibleSeeds, seedBible, coreParts, brainstormCard, estTokens, head };
