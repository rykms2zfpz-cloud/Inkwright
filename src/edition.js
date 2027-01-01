// What this Inkwright shows (ADR 173). The Claude edition (the Mac app) leaves out what needs a program or a model on this
// computer; electron/edition.cjs refuses the calls behind it.

/** @type {{ edition?: string, platform?: string }} */
const bridge = (typeof window !== 'undefined' && /** @type {any} */ (window).inkwright) || {};
export const CLAUDE_ONLY = bridge.edition === 'claude';
export const MAC = bridge.platform === 'darwin';

const LOCAL_PAGES = ['images'];   // painted by ComfyUI
/** @param {string} page @param {boolean} [claudeOnly] */
export const hasPage = (page, claudeOnly = CLAUDE_ONLY) => !claudeOnly || !LOCAL_PAGES.includes(page);

/** The page of the reference books: without a local writer it holds only the shelf for story bibles. @param {boolean} [claudeOnly] */
export const refsTitle = (claudeOnly = CLAUDE_ONLY) => (claudeOnly ? 'Story bibles' : 'Reference books');

/** The key that goes with a letter for a command: ⌘ on a Mac, Ctrl elsewhere. @param {{ ctrlKey: boolean, metaKey: boolean }} e @param {boolean} [mac] */
export const command = (e, mac = MAC) => (mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey);

/** @type {[RegExp, string][]} */
const WORDS = [[/\bCtrl\+Shift\+/g, '⇧⌘'], [/\bCtrl\+Alt\+/g, '⌥⌘'], [/\bCtrl ?\+ ?/g, '⌘'], [/\bCtrl (?=−)/g, '⌘'], [/\bHold Ctrl\b/g, 'Hold ⌘'], [/\bAlt\+←/g, '⌘['], [/\bAlt\+→/g, '⌘]'], [/⌘Y\b/g, '⇧⌘Z'],
  [/\b(this|This|your|Your) PC\b/g, '$1 Mac'], [/\bRecycle Bin\b/g, 'Trash'], [/\bthe Explorer\b/g, 'Finder'], [/\bWindows Explorer\b/g, 'Finder'], [/\bfollows Windows\b/g, 'follows macOS'], [/\bReference books › /g, '']];
/** Text with the keys and names of this computer. @param {string} text @param {boolean} [mac] */
export const local = (text, mac = MAC) => (mac && typeof text === 'string' ? WORDS.reduce((t, [from, to]) => t.replace(from, to), text) : text);
