import { CLAUDE_ONLY, MAC } from './edition.js';

// The parts of the Settings page and the words an author may type for them. The page draws its sections in this order;
// its search field and Ctrl+K look here. Pure.

/** @typedef {{ id: string, label: string, words: string }} Item one setting; `words`: other names for it */
/** @typedef {{ id: string, title: string, words: string, only?: 'claude' | 'ollama', items: Item[] }} Part `only`: shown while this AI is chosen */
/** @typedef {{ whole: Set<string>, items: Set<string> }} Found `whole`: sections that fit by their own name; `items`: "section.setting" */

/** @type {(id: string, label: string, words: string) => Item} */
const it = (id, label, words) => ({ id, label, words });

/** @type {Part[]} */
const ALL = [
  { id: 'programs', title: 'Programs', words: 'install installed missing setup requirements download ollama claude code comfyui graphics card gpu vram pc check', items: [] },
  { id: 'ai', title: 'AI', words: 'artificial intelligence', items: [
    it('choice', 'Claude or Ollama', 'backend provider model subscription free local private privacy offline api key'),
    it('account', 'Claude sign-in', 'signed login log account password plan'),
    it('recommend', 'Recommended models', 'recommend suggest best fits pc graphics card gpu vram memory'),
    it('bakeoff', 'Voice bake-off', 'compare models voice prose test reading'),
    it('compare', 'Blind comparison', 'compare test'),
    it('models', 'Writer and helper model', 'ollama local writer helper download pull running start graphics card gpu vram memory free'),
    it('mature', 'Sexual scenes', 'sex explicit mature adult nsfw spice romance fade to black privacy private'),
    it('kobold', 'KoboldCpp', 'graphics card gpu nvidia cuda amd vulkan address chat template context word choice sampler adaptive dry xtc repeat advanced exe gguf'),
  ] },
  { id: 'claude', title: 'Claude', words: 'anthropic', only: 'claude', items: [
    it('models', 'Claude models', 'opus sonnet haiku planning checks writing chapters muse notes quality usage limits'),
    it('effort', 'Effort', 'thinking low medium high usage limits'),
    it('path', 'Claude Code program', 'path folder exe find location'),
  ] },
  { id: 'ollama', title: 'Ollama', words: '', only: 'ollama', items: [
    it('address', 'Address', 'host port url server'),
    it('writing', 'Context size, temperature, min_p and repeat penalty', 'tokens window memory graphics card gpu vram creative random repetition sampler numbers'),
  ] },
  { id: 'images', title: 'Images', words: 'pictures paint painting portraits cover art comfyui stable diffusion graphics', items: [
    it('folder', 'ComfyUI folder', 'path location find'),
    it('address', 'Address', 'host port url server'),
  ] },
  { id: 'editor', title: 'Editor', words: 'writing page', items: [
    it('font', 'Font', 'typeface letters serif text georgia'),
    it('size', 'Size', 'font text letters bigger smaller larger zoom'),
    it('width', 'Line width', 'column length margins text narrow'),
    it('start', 'A novel opens with', 'first page start today write open begin'),
    it('quotes', 'Smart quotes', 'curly quotation marks apostrophe typing dashes'),
    it('typewriter', 'Typewriter', 'scroll middle centre center line'),
    it('pointOut', 'Only point out, never rewrite', 'ai rewriting revise own words tag royal road detector checks only'),
    it('dim', 'Focus mode', 'dim fade paragraphs distraction concentrate'),
  ] },
  { id: 'look', title: 'Look', words: 'appearance display design', items: [
    it('theme', 'Theme', 'dark light sepia mode night colour colours color colors black white background'),
    it('size', 'UI size', 'zoom scale bigger smaller larger text font letters percent interface'),
    it('layout', 'Layout', 'ultrawide wide monitor screen columns normal automatic'),
  ] },
  { id: 'files', title: 'Files', words: '', items: [
    it('folder', 'Folder for new novels', 'save saved where location path directory documents backup backups back up copy sync cloud onedrive dropbox markdown margin mac'),
    it('jump', 'Recent novels in the taskbar', 'windows right click jump list'),
  ] },
  { id: 'updates', title: 'Updates', words: 'version github newest upgrade', items: [
    it('auto', 'Look for a new version', 'automatic automatically startup download check'),
    it('now', 'Check now', 'restart install'),
  ] },
  { id: 'crash', title: 'Crash reports', words: 'errors bugs problems privacy private delete send telemetry logs', items: [] },
];
const LOCAL_PARTS = ['programs', 'ollama', 'images', 'updates'];
/** What the page has: the Claude edition leaves out what needs a program on this computer (ADR 172), a Mac has no taskbar menu. @param {boolean} claudeOnly @param {boolean} mac */
export const settingsOf = (claudeOnly, mac) => ALL.filter(p => !claudeOnly || !LOCAL_PARTS.includes(p.id))
  .map(p => ({ ...p, items: p.items.filter(i => !(claudeOnly && p.id === 'ai' && i.id !== 'account') && !(mac && i.id === 'jump')) }));
export const SETTINGS = settingsOf(CLAUDE_ONLY, MAC);

/** The sections the page has with this AI. @param {string} [backend] */
export const settingsParts = backend => SETTINGS.filter(p => !p.only || p.only === (backend === 'ollama' ? 'ollama' : 'claude'));

const SMALL = new Set('a an the my your to of in on off for and or is i it how do can change set turn make where what with mode setting settings option options'.split(' '));
/** @param {string} s */
const split = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
/** The words that count; when only small ones were typed, those. @param {string} q */
function wanted(q) { const all = split(q), big = all.filter(w => !SMALL.has(w)); return big.length ? big : all; }
/** Every typed word begins one of these, also when it was typed in the plural. @param {string[]} want @param {string} text */
function fits(want, text) {
  const have = split(text);
  return want.every(w => have.some(h => h.startsWith(w) || (w.length > 3 && w.endsWith('s') && h.startsWith(w.slice(0, -1)))));
}

/** What fits the words typed, or null while nothing is typed. @param {string} q @param {string} [backend] @returns {Found | null} */
export function findSettings(q, backend) {
  if (!q.trim()) return null;
  const want = wanted(q), parts = want.length ? settingsParts(backend) : [];
  return {
    whole: new Set(parts.filter(p => fits(want, `${p.title} ${p.words}`)).map(p => p.id)),
    items: new Set(parts.flatMap(p => p.items.filter(i => fits(want, `${i.label} ${i.words} ${p.title}`)).map(i => `${p.id}.${i.id}`))),
  };
}

/** @param {Found | null} found @param {string} part @param {string[]} items any of them; none: does the section have something to show? */
export function isShown(found, part, ...items) {
  if (!found || found.whole.has(part)) return true;
  return items.length ? items.some(i => found.items.has(`${part}.${i}`)) : [...found.items].some(x => x.startsWith(`${part}.`));
}

// What authors look for here although it is set on another page
const ELSEWHERE = [
  { words: 'voice voices read aloud speak speech speaker kokoro listen', say: 'The voice that reads aloud is chosen on the Write page, under Read aloud.' },
  { words: 'daily word words goal target', say: 'The daily word goal is on the Publish page.' },
];
/** One sentence for a setting that is not on the page right now, or ''. @param {string} q @param {string} [backend] */
export function settingsHint(q, backend) {
  const want = wanted(q);
  if (!want.length) return '';
  const away = ELSEWHERE.find(e => fits(want, e.words));
  if (away) return away.say;
  const other = backend === 'ollama' ? 'claude' : 'ollama', name = other === 'claude' ? 'Claude' : 'Ollama';
  const here = findSettings(q, backend), there = findSettings(q, other);
  return isShown(there, other) && !here?.whole.size && !here?.items.size ? `This belongs to ${name}. Choose ${name} under AI to see it.` : '';
}

/**
 * Settings for Ctrl+K: the closest ones, at most four. `first`: the author typed "settings" too, so they were meant.
 * @param {string} q @returns {{ items: { id: string, label: string, group: string, ask: { page: string, section: string, item: string } }[], first: boolean }}
 */
export function settingThings(q) {
  const words = split(q), first = words.some(w => w === 'setting' || w === 'settings'), want = wanted(q);
  if (want.join('').length < 3 || want.every(w => SMALL.has(w))) return { items: [], first: false };
  const all = SETTINGS.flatMap(p => [{ p, i: /** @type {Item | null} */ (null), named: fits(want, p.title), ok: fits(want, `${p.title} ${p.words}`) },
    ...p.items.map(i => ({ p, i, named: fits(want, i.label), ok: fits(want, `${i.label} ${i.words} ${p.title}`) && !fits(want, p.title) }))]);
  const best = all.filter(x => x.ok).sort((a, b) => Number(b.named) - Number(a.named)).slice(0, 4);
  return { first, items: best.map(({ p, i }) => ({ id: `s:${p.id}.${i?.id || ''}`, group: 'Settings', label: i ? `${p.title}: ${i.label}` : p.title, ask: { page: 'settings', section: p.id, item: i?.id || '' } })) };
}
