// "Fill from a description" (ADR 072): puts the changes the author took into the sheet being edited.

/**
 * @typedef {{ id: string, title: string, now: string, next: string, set?: Record<string, any>, add?: Record<string, string[]> }} Change
 * `set` replaces fields (inside `body` and `look` field by field); `add` adds to a list what it does not have.
 * @param {any} sheet @param {Change[]} changes @returns {any} a new sheet
 */
export function applyChanges(sheet, changes) {
  const out = { ...sheet };
  for (const c of changes) {
    for (const [k, v] of Object.entries(c.set || {})) out[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...(out[k] || {}), ...v } : v;
    for (const [k, v] of Object.entries(c.add || {})) out[k] = [...new Set([...(out[k] || []), ...v])];
  }
  return out;
}
