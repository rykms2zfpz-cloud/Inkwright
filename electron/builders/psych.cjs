// Cast psychology checks (ADR 059, B3). A character's `psych` block (chosen library items, slider values, an optional
// supernatural cause, the author's own profile text) becomes facts; each chosen item's own `conflicts` and the
// cross-item rules in psych-rules.json are run on them with the Story Setup evaluator (ADR 057).
// Everything here is advice: the author may dismiss any check, and a supernatural cause turns warnings into info
// ("explained by …"), because a fantasy reason may break reality on purpose.
const { PsychProfile } = require('./schemas.cjs');
const { evaluate } = require('../core/setupRules.cjs');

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

module.exports = { profile, facts, checkPsych, forCast, presetNames };
