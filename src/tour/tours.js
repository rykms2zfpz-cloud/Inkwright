// Tours are data (HANDOFF Part 16.2). Each step points at a `data-tour="…"` attribute in the UI. `view` switches to
// that view first. `waitFor` names an event the author has to do (the tour teaches by doing); otherwise "Next".
// Texts live here, never in components, so they can be translated later (Part 14 #11).

/** @typedef {{ id: string, target: string, title: string, body: string, view?: string, waitFor?: string }} Step */
/** @typedef {{ id: string, title: string, steps: Step[] }} Chapter */

/** @type {Chapter[]} */
export const TOURS = [
  {
    id: 'basics',
    title: 'Find your way around',
    steps: [
      { id: 'menu', target: 'nav', title: 'The main menu', body: 'Everything starts here: Plan, Write, Roadmap, Style & voice, Notes, Publish and Book. In a narrow window it shrinks to icons; hover one to see its name.' },
      { id: 'chapters', view: 'write', target: 'binder', title: 'Your chapters', body: 'This sample novel has three short chapters. Click one to open it. Ctrl+Shift+B hides this list when you want more room.' },
      { id: 'page', view: 'write', target: 'page', title: 'The page', body: 'Write here. Everything saves by itself, and every saved step is kept in History, so nothing you write is ever lost. Try typing a sentence: this is a copy, you can’t break anything.' },
      { id: 'side', view: 'write', target: 'inspector', title: 'The side panel', body: 'Write next, Style checks, Notes, History, Muse and the Agent live here. Drag its edge to make it wider. Ctrl+Alt+B hides it.' },
      { id: 'search', target: 'search', waitFor: 'palette-tried', title: 'Find anything', body: 'Press Ctrl+K (or click Search) to jump to any chapter, note or setting. Try it now, then close it with Esc.' },
      { id: 'layout', target: 'layout', title: 'Layout', body: 'On a wide 21:9 monitor Inkwright switches to Ultrawide mode by itself: four columns while you write. You can force it on or off here.' },
      { id: 'theme', target: 'theme', title: 'Light or dark', body: 'Switch between light and dark here. Settings › Look has more: Sepia, System, and a UI size for bigger text.' },
      { id: 'focus', view: 'write', target: 'page', title: 'Focus mode', body: 'Press F11 to hide everything except the page (Esc brings it back). Ctrl+. does the same without going full screen.' },
      { id: 'help', target: 'help', title: 'Help', body: 'Press F1 for the help page of the view you are in. You can restart this tour from Help at any time. That’s it: open your own novel from the Library when you’re ready.' },
    ],
  },
];

/**
 * Checks every step's target. A missing target is an error, never a silent skip (Part 16.2).
 * @param {{ id: string, target: string }[]} steps @param {(target: string) => boolean} has
 */
export function walk(steps, has) {
  const missing = steps.filter(s => !has(s.target)).map(s => s.id);
  return { ok: missing.length === 0, missing };
}

/** @param {string} id */
export function chapter(id) { return TOURS.find(c => c.id === id) || null; }
