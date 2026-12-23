// The recent novels in the menu of the taskbar button (ADR 090). Pure functions: main.cjs hands the result to Windows.
const path = require('path');

const MOST = 8;
const same = (/** @type {string} */ a, /** @type {string} */ b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

/** What a start from the menu asks for: `--novel=<folder>`. @param {string[]} argv */
function argOf(argv) {
  const a = (argv || []).find(x => typeof x === 'string' && x.startsWith('--novel='));
  return a ? a.slice('--novel='.length).replace(/^"|"$/g, '') : '';
}

/** The folder to open, only if Inkwright knows it already: a shortcut from elsewhere can't make it open any folder. @param {string} asked @param {string[]} recent */
function known(asked, recent) { return (asked && (recent || []).find(r => same(r, asked))) || ''; }

/**
 * @param {{ recent: string[], hidden?: string[], exe: string, exists: (dir: string) => boolean }} o hidden: novels the author took out of the menu
 * @returns {any[]} for `app.setJumpList`
 */
function categories({ recent, hidden = [], exe, exists }) {
  const items = recent.filter(r => !r.includes('"') && !hidden.some(h => same(h, r)) && exists(r)).slice(0, MOST).map(r => {
    const dir = path.resolve(r);
    return { type: 'task', title: path.basename(dir).slice(0, 250), description: dir.slice(0, 250), program: exe, args: `--novel="${dir}"`, iconPath: exe, iconIndex: 0 };
  });
  return items.length ? [{ type: 'custom', name: 'Recent novels', items }] : [];
}

/** The folders of the entries the author removed in Windows' own menu. @param {any[]} removed */
const removedFrom = removed => (removed || []).map(r => argOf([String(r?.args || '')])).filter(Boolean);

module.exports = { argOf, known, categories, removedFrom, same, MOST };
