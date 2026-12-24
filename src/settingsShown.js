import { createContext, useContext } from 'react';
import { isShown } from './settingsFind.js';

/** What the search field of the Settings page found; null: nothing is typed, or this part is used on another page (the setup wizard). */
export const SettingsFound = createContext(/** @type {import('./settingsFind.js').Found | null} */ (null));

/**
 * `at`: props for the element of one setting: its name for a jump, and hidden while the search looks for something else.
 * Hidden, not taken out, so a comparison that runs inside goes on. `off`: hides what belongs to several settings.
 * @param {string} part
 */
export function useSettingsPart(part) {
  const found = useContext(SettingsFound);
  const off = (/** @type {string[]} */ ...items) => ({ hidden: !isShown(found, part, ...items) });
  return { off, at: (/** @type {string} */ item) => ({ 'data-setting': `${part}.${item}`, ...off(item) }) };
}
