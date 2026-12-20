// The link between one character sheet and Inkwright Studio's Choices panel (M15 14b, ADR 056). While a character
// is linked, Inkwright asks Studio about once a second whether the author changed a choice (poll_choices; Studio
// keeps only the latest snapshot). Each change is applied to the sheet, checked and saved with the Cast view's rules,
// and the stats go back to the panel (show_stats). When the body changes (sex, races, parts painted), Studio reshapes
// the character (apply_sheet). Inkwright asks Studio, never the other way round: Studio opens no port and writes no
// novel file. A refused change (an invalid sheet) leaves the saved sheet as it was and shows the reason in the panel.
const C = require('./choices.cjs');

/**
 * @param {{ call: (fn: string, payload?: unknown, o?: { timeoutMs?: number }) => Promise<any>,
 *   load: (id: string) => any, save: (sheet: any) => { sheet: any }, preview: (sheet: any) => any,
 *   payload: (sheet: any) => any, onSaved?: (id: string) => void, onStop?: (reason: string) => void,
 *   every?: number, timers?: { set: typeof setInterval, clear: typeof clearInterval } }} deps
 */
function createLink(deps) {
  const { call, load, save, preview, payload, onSaved = () => {}, onStop = () => {}, every = 1000 } = deps;
  const timers = deps.timers || { set: setInterval, clear: clearInterval };
  /** @type {{ id: string, sheet: any } | null} */ let cur = null;
  /** @type {ReturnType<typeof setInterval> | null} */ let timer = null;
  let busy = false, misses = 0;

  /** Shapes the character in Studio and fills the panel with the sheet's choices and stats. @param {any} sheet */
  async function show(sheet, { open = false } = {}) {
    const p = preview(sheet);
    return call('apply_sheet', { ...payload(sheet), panel: { open, choices: C.fromSheet(sheet), stats: C.statsText(p) } }, { timeoutMs: 180000 });
  }

  /** One change from the panel. @param {import('./choices.cjs').Choices} ch */
  async function handle(ch) {
    if (!cur) return null;
    const { id, sheet: before } = cur;
    let saved;
    try { saved = save(C.applyChoices(before, ch)).sheet; }
    catch (e) {
      await call('show_stats', { id, error: `Not saved: ${/** @type {Error} */ (e).message}`, choices: C.fromSheet(before) });
      return { saved: false, error: /** @type {Error} */ (e).message };
    }
    if (cur?.id !== id) return null;   // unlinked meanwhile
    cur = { id, sheet: saved };
    onSaved(id);
    if (C.reshapes(before, saved)) await show(saved);
    else await call('show_stats', { id, stats: C.statsText(preview(saved)), choices: C.fromSheet(saved) });
    return { saved: true, sheet: saved };
  }

  async function tick() {
    if (busy || !cur) return;
    busy = true;
    try {
      const r = await call('poll_choices', { id: cur.id }, { timeoutMs: 5000 });
      misses = 0;
      if (r?.choices) await handle(r.choices);
    } catch {
      if (++misses >= 10) stop('Inkwright Studio stopped answering, so the character is no longer linked.');   // closed or crashed
    } finally { busy = false; }
  }

  /** Links a saved character: Studio shows it and opens its Choices panel; resolves to Studio's answer. @param {string} id */
  async function start(id) {
    stop('');
    const sheet = load(id);
    const shown = await show(sheet, { open: true });
    cur = { id, sheet };
    misses = 0;
    timer = timers.set(() => { void tick(); }, every);
    return { ...shown, choices: C.fromSheet(sheet) };
  }

  /** @param {string} reason shown to the author ('' = quiet) */
  function stop(reason) {
    if (timer) timers.clear(timer);
    const was = cur;
    timer = null; cur = null;
    if (was && reason) onStop(reason);
  }

  return { start, stop, tick, handle, get linked() { return cur?.id ?? null; } };
}

module.exports = { createLink };
