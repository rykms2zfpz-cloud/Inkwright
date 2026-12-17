// Cast psychology in the renderer (ADR 059, B4): small pure helpers for the Psychology tab. The checks themselves
// run in the main process (cast.checkPsych); these only edit the sheet's `psych` block and measure how complete it is.

/** Picker groups in the order the tab shows them; `single` kinds allow one choice. */
export const PSYCH_GROUPS = /** @type {const} */ ([
  { kind: 'fiction', label: 'Fiction types' },
  { kind: 'trait', label: 'Research traits' },
  { kind: 'condition', label: 'Clinical conditions' },
  { kind: 'attachment', label: 'Attachment', single: true },
  { kind: 'defence', label: 'Defences' },
  { kind: 'stress', label: 'Stress response' },
]);

/** The profile's free-text parts (B.5), in the author's words. */
export const PSYCH_TEXT = /** @type {const} */ ([
  { key: 'snapshot', label: 'Snapshot', hint: 'One paragraph: who they are at a glance.' },
  { key: 'core', label: 'Core', hint: 'Want, need, wound, the lie they believe, fears, what they would never do.' },
  { key: 'behaviour', label: 'Behaviour', hint: 'Daily habits, body language, how they enter a room, “when cornered they …”.' },
  { key: 'speech', label: 'Speech', hint: 'Vocabulary, sentence length, tics, what they avoid saying, how they lie.' },
  { key: 'stress', label: 'Under stress', hint: 'From calm to breaking point, step by step.' },
  { key: 'relationships', label: 'Relationships', hint: 'How they love, fight and apologise (or not).' },
  { key: 'arc', label: 'Arc limits', hint: 'What can change over the story, how fast, and what setbacks look like.' },
]);

/** The ten parts of a finished profile (B.5) and when each counts as filled. */
export const PSYCH_PARTS = [
  { id: 'snapshot', label: 'Snapshot', filled: (/** @type {any} */ p) => !!p.text?.snapshot?.trim() },
  { id: 'dimensions', label: 'Dimensions', filled: (/** @type {any} */ p) => Object.keys(p.dims || {}).length >= 3 },
  { id: 'core', label: 'Core', filled: (/** @type {any} */ p) => !!p.text?.core?.trim() },
  { id: 'behaviour', label: 'Behaviour', filled: (/** @type {any} */ p) => !!p.text?.behaviour?.trim() },
  { id: 'speech', label: 'Speech', filled: (/** @type {any} */ p) => !!p.text?.speech?.trim() },
  { id: 'stress', label: 'Under stress', filled: (/** @type {any} */ p, /** @type {(id: string) => string | undefined} */ kindOf) => !!p.text?.stress?.trim() || (p.ids || []).some((/** @type {string} */ id) => ['stress', 'defence'].includes(kindOf(id) || '')) },
  { id: 'relationships', label: 'Relationships', filled: (/** @type {any} */ p, /** @type {(id: string) => string | undefined} */ kindOf) => !!p.text?.relationships?.trim() || (p.ids || []).some((/** @type {string} */ id) => kindOf(id) === 'attachment') },
  { id: 'arc', label: 'Arc limits', filled: (/** @type {any} */ p) => !!p.text?.arc?.trim() },
  { id: 'types', label: 'Types and portrayal notes', filled: (/** @type {any} */ p, /** @type {(id: string) => string | undefined} */ kindOf) => (p.ids || []).some((/** @type {string} */ id) => ['fiction', 'trait', 'condition'].includes(kindOf(id) || '')) },
  { id: 'warnings', label: 'Realism check', filled: () => true },
];

/** @param {any} psych */
const base = psych => ({ ids: [], dims: {}, text: {}, dismissed: [], ...(psych || {}) });

/**
 * Adds or removes a library item. In a `single` group (attachment) picking one replaces the other.
 * @param {any} psych @param {string} id @param {string} kind @param {(id: string) => string | undefined} kindOf
 */
export function toggleItem(psych, id, kind, kindOf) {
  const p = base(psych);
  if (p.ids.includes(id)) return { ...p, ids: p.ids.filter((/** @type {string} */ x) => x !== id) };
  const single = PSYCH_GROUPS.find(g => g.kind === kind && 'single' in g);
  return { ...p, ids: [...(single ? p.ids.filter((/** @type {string} */ x) => kindOf(x) !== kind) : p.ids), id] };
}

/** Sets a slider (0–100) or clears it with undefined. @param {any} psych @param {string} dim @param {number | undefined} value */
export function setDim(psych, dim, value) {
  const p = base(psych);
  const dims = { ...p.dims };
  if (value === undefined || !Number.isFinite(value)) delete dims[dim];
  else dims[dim] = Math.max(0, Math.min(100, Math.round(value)));
  return { ...p, dims };
}

/** @param {any} psych @param {string} key @param {string} value */
export function setText(psych, key, value) {
  const p = base(psych);
  return { ...p, text: { ...p.text, [key]: value } };
}

/** @param {any} psych @param {'natural' | 'supernatural'} kind @param {string} [note] */
export function setCause(psych, kind, note) {
  const p = base(psych);
  return { ...p, cause: { kind, note: note ?? p.cause?.note ?? '' } };
}

/** @param {any} psych @param {string} checkId */
export function dismiss(psych, checkId) {
  const p = base(psych);
  return p.dismissed.includes(checkId) ? p : { ...p, dismissed: [...p.dismissed, checkId] };
}

/** @param {any} psych */
export function restoreDismissed(psych) { return { ...base(psych), dismissed: [] }; }

/**
 * Applies an archetype preset without overwriting the author: its items are added, its sliders only fill the ones
 * not set yet; an attachment style already chosen wins over the preset's.
 * @param {any} psych @param {{ ids: string[], dims: Record<string, number> }} preset @param {(id: string) => string | undefined} kindOf
 */
export function applyPreset(psych, preset, kindOf) {
  const p = base(psych);
  const hasAttachment = p.ids.some((/** @type {string} */ id) => kindOf(id) === 'attachment');
  const ids = [...p.ids];
  for (const id of preset.ids) if (!ids.includes(id) && !(hasAttachment && kindOf(id) === 'attachment')) ids.push(id);
  return { ...p, ids, dims: { ...preset.dims, ...p.dims } };
}

/** Which of the ten parts are filled. @param {any} psych @param {(id: string) => string | undefined} kindOf */
export function completeness(psych, kindOf) {
  const p = base(psych);
  const parts = PSYCH_PARTS.map(x => ({ id: x.id, label: x.label, filled: x.filled(p, kindOf) }));
  return { parts, filled: parts.filter(x => x.filled).length, total: parts.length };
}

/** Items of one kind matching the search (name, aka, summary), chosen ones always shown. @param {any[]} items @param {string} kind @param {string} q @param {string[]} chosen */
export function findItems(items, kind, q, chosen) {
  const s = q.trim().toLowerCase();
  return items.filter(it => it.kind === kind && (chosen.includes(it.id) || !s || `${it.name} ${(it.aka || []).join(' ')} ${it.summary}`.toLowerCase().includes(s)));
}

/** What a slider value looks like on the page. @param {any} dim the dimension item @param {number | undefined} v */
export function dimReading(dim, v) {
  if (v === undefined) return 'Not set';
  if (v <= 35) return dim.low;
  if (v >= 65) return dim.high;
  return 'In the middle: some of both, depending on the situation.';
}
