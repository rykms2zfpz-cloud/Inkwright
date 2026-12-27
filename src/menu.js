import { hasPage } from './edition.js';

// The main menu: its pages in groups, which groups are folded and which pages the author keeps at the top (ADR 150).

/** @typedef {{ id: string, label: string }} Page `id` is also the name of its icon */
/** @type {{ id: string, title: string, pages: Page[] }[]} */
const ALL = [
  { id: 'planning', title: 'Planning', pages: [{ id: 'plan', label: 'Plan' }, { id: 'outline', label: 'Story outline' }, { id: 'cast', label: 'Cast' }, { id: 'powers', label: 'Power system' }, { id: 'world', label: 'Universe' }, { id: 'roadmap', label: 'Roadmap' }, { id: 'graph', label: 'Story graph' }] },
  { id: 'writing', title: 'Writing', pages: [{ id: 'write', label: 'Write' }, { id: 'style', label: 'Style & voice' }, { id: 'notes', label: 'Notes desk' }, { id: 'revise', label: 'Revise' }] },
  { id: 'publishing', title: 'Publishing', pages: [{ id: 'images', label: 'Images' }, { id: 'book', label: 'Book' }, { id: 'publish', label: 'Publish' }] },
];
export const GROUPS = ALL.map(g => ({ ...g, pages: g.pages.filter(p => hasPage(p.id)) }));
/** Always first, in no group: the page a novel opens with (ADR 155). */
export const TODAY = { id: 'today', label: 'Today' };
const GROUPED = GROUPS.flatMap(g => g.pages);
export const PAGES = [TODAY, ...GROUPED];

/** @param {unknown} v */
const list = v => (Array.isArray(v) ? v.map(String) : []);
/** @param {string[]} all @param {string} id @param {boolean} on */
const put = (all, id, on) => (on ? [...all.filter(x => x !== id), id] : all.filter(x => x !== id));

/**
 * What the menu shows: the favourites in the order they were picked, and the groups without them. A folded group still shows the
 * open page, so the author always sees where they are.
 * @param {any} settings @param {string} view
 */
export function menuOf(settings, view) {
  const pinned = list(settings?.menuPinned).map(id => GROUPED.find(p => p.id === id)).filter(p => !!p), folded = list(settings?.menuFolded);
  const groups = GROUPS.map(g => { const pages = g.pages.filter(p => !pinned.includes(p)), shut = folded.includes(g.id); return { ...g, pages, folded: shut, here: shut ? pages.find(p => p.id === view) : undefined }; });
  return { pinned: /** @type {Page[]} */ (pinned), groups: groups.filter(g => g.pages.length) };
}
/** @param {any} settings @param {string} id @param {boolean} on */
export const pin = (settings, id, on) => ({ menuPinned: put(list(settings?.menuPinned), id, on) });
/** @param {any} settings @param {string} id @param {boolean} on */
export const fold = (settings, id, on) => ({ menuFolded: put(list(settings?.menuFolded), id, on) });
