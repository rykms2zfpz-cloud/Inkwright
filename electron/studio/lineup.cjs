'use strict';
// The cast side by side in Studio (M15 item 16, ADR 109): each character is sent like "Show in Studio" does, but takes the
// place next to the one before. Nobody is linked to the Choices panel; a character that fails doesn't stop the others.

const MAX = 6;   // each one stays open in Unreal and needs video memory

/** The characters to line up: known texts, each once, in the order asked. Throws a sentence. @param {any} ids @returns {string[]} */
function pick(ids) {
  const out = [...new Set((Array.isArray(ids) ? ids : []).filter(x => typeof x === 'string' && x))];
  if (out.length < 2) throw new Error('Pick at least two characters for a line-up.');
  if (out.length > MAX) throw new Error(`Studio can show ${MAX} characters side by side. Pick fewer.`);
  return out;
}

/**
 * @param {any} ids
 * @param {{ load: (id: string) => any, payload: (sheet: any) => any, problems: (parts: any, report: any) => string[],
 *   call: (fn: string, p: any, o: any) => Promise<any>, onStep?: (s: { at: number, of: number, name: string }) => void }} deps
 * @returns {Promise<{ shown: string[], ids: string[], problems: string[] }>}
 */
async function run(ids, { load, payload, problems, call, onStep = () => {} }) {
  const sheets = pick(ids).map(load);
  /** @type {string[]} */ const shown = [];
  /** @type {string[]} */ const sent = [];
  /** @type {string[]} */ const said = [];
  for (const [i, sheet] of sheets.entries()) {
    onStep({ at: i + 1, of: sheets.length, name: sheet.name });
    const p = payload(sheet);
    try {
      const r = await call('apply_sheet', { ...p, lineup: { first: shown.length === 0, name: sheet.name } }, { timeoutMs: 180000 });
      shown.push(sheet.name);
      sent.push(sheet.id);
      said.push(...[...problems(r?.report?.parts, r?.report), ...(p.metahuman?.notes || [])].map(x => `${sheet.name}: ${x}`));
    } catch (e) { said.push(`${sheet.name} is not in the line-up. ${/** @type {Error} */ (e).message}`); }
  }
  if (!shown.length) throw new Error(said[0]);
  return { shown, ids: sent, problems: said };
}

module.exports = { MAX, pick, run };
