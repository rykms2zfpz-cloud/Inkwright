// The link between one character sheet and Inkwright Studio's Choices panel (M15 14b, ADR 056). While a character
// is linked, Inkwright asks Studio about once a second whether the author changed a choice (poll_choices; Studio
// keeps only the latest snapshot). Each change is applied to the sheet, checked and saved with the Cast view's rules,
// and the stats go back to the panel (show_stats). When the body changes (sex, races, parts painted), Studio reshapes
// the character (apply_sheet). Inkwright asks Studio, never the other way round: Studio opens no port and writes no
// novel file. Body sliders moved in MetaHuman Creator come back the same way (poll_changes; step 5.4, ADR 095), once
// they have stopped moving. A refused change (an invalid sheet) leaves the saved sheet as it was and shows the reason in the panel.
const C = require('./choices.cjs');

/**
 * @param {{ call: (fn: string, payload?: unknown, o?: { timeoutMs?: number }) => Promise<any>,
 *   load: (id: string) => any, save: (sheet: any) => { sheet: any }, preview: (sheet: any) => any,
 *   payload: (sheet: any) => any, race?: (sheet: any) => any, onSaved?: (id: string) => void, onStop?: (reason: string) => void,
 *   every?: number, timers?: { set: typeof setInterval, clear: typeof clearInterval } }} deps
 */
function createLink(deps) {
  const { call, load, save, preview, payload, race = () => null, onSaved = () => {}, onStop = () => {}, every = 1000 } = deps;
  const timers = deps.timers || { set: setInterval, clear: clearInterval };
  /** @type {{ id: string } | null} */ let cur = null;
  /** @type {ReturnType<typeof setInterval> | null} */ let timer = null;
  /** @type {{ changes: Record<string, number>, values?: Record<string, number> } | null} */ let moved = null;   // sliders that may still be moving
  let busy = false, misses = 0, deaf = 0;

  /** Shapes the character in Studio and fills the panel with the sheet's choices and stats. @param {any} sheet */
  async function show(sheet, { open = false } = {}) {
    const p = preview(sheet);
    return call('apply_sheet', { ...payload(sheet), panel: { open, choices: C.fromSheet(sheet), stats: C.statsText(p) } }, { timeoutMs: 180000 });
  }

  /** One change from the panel. @param {import('./choices.cjs').Choices} ch */
  const handle = ch => store(before => C.applyChoices(before, ch));

  /** Asks for moved body sliders; saves them once a second ask finds them still, or at once with `now`. */
  async function sliders({ now = false } = {}) {
    if (!cur || deaf >= 3) return;
    let r;
    try { r = await call('poll_changes', { id: cur.id }, { timeoutMs: 5000 }); deaf = 0; }
    catch { deaf++; return; }   // the Choices panel alone decides whether Studio is gone
    const more = Object.keys(r?.changes || {}).length > 0;
    if (more) moved = { changes: { ...moved?.changes, ...r.changes }, values: r.values };
    if (!moved || (more && !now)) return;
    const m = moved;
    moved = null;
    await store(before => require('./sliders.cjs').applySliders(before, race(before), m.changes, m.values));
  }

  /**
   * Changes the sheet as it is saved now (the Cast view may have saved it since), checks and saves it, and tells Studio.
   * @param {(before: any) => any} change
   */
  async function store(change) {
    if (!cur) return null;
    const { id } = cur;
    const before = load(id);
    let saved;
    try { saved = save(change(before)).sheet; }
    catch (e) {
      await call('show_stats', { id, error: `Not saved: ${/** @type {Error} */ (e).message}`, choices: C.fromSheet(before) });
      return { saved: false, error: /** @type {Error} */ (e).message };
    }
    if (cur?.id !== id) return null;   // unlinked meanwhile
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
      await sliders({ now: !!r?.choices });   // first: a choice can reshape the body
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
    cur = { id };
    misses = 0; deaf = 0; moved = null;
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
