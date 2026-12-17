// Story setup, "Characters and tropes" (ADR 057, PR A15): the kind of hero and villain, themes, and tropes the author
// wants or wants to avoid. Long lists show what fits the genres first; "Show all" opens the rest.
import { useState } from 'react';
import SetupCards from './SetupCards.jsx';
import { PEOPLE_MAX, peopleOf, togglePerson, tropesOf, setTrope, shortList } from '../storySetup.js';

/**
 * @param {{ bp: any, byId: Map<string, any>, kind: (k: string) => any[], scores: Record<string, any[]>, onChange: (bp: any) => void, onFocusItem: (it: any) => void, psychPresets?: Record<string, string[]> }} props
 */
export default function SetupPeople({ bp, byId, kind, scores, onChange, onFocusItem, psychPresets = {} }) {
  const [all, setAll] = useState(/** @type {Record<string, boolean>} */ ({}));
  /** @param {string} key @param {string} title @param {any[]} items @param {any[] | undefined} sc @param {string[]} selected @param {number} max @param {(it: any) => void} onToggle */
  const group = (key, title, items, sc, selected, max, onToggle) => {
    const short = shortList(items, sc, selected);
    const shown = all[key] ? items : short;
    return (
      <section key={key} className="setup-people-group">
        <h3>{title}{max < 99 ? <span className="muted small"> (up to {max})</span> : null}</h3>
        <SetupCards label={title} items={shown} scores={sc} selected={selected} multi max={max} onToggle={onToggle} onFocusItem={onFocusItem} />
        {short.length < items.length && <button className="link small" aria-expanded={!!all[key]} onClick={() => setAll({ ...all, [key]: !all[key] })}>
          {all[key] ? 'Show only what fits your genres' : `Show all ${items.length}`}
        </button>}
      </section>
    );
  };
  const person = (/** @type {any} */ it) => onChange(togglePerson(bp, it, byId));
  const want = tropesOf(bp, 'want'), avoid = tropesOf(bp, 'avoid');
  // Cast psychology (ADR 059, B4): what each chosen hero or villain type usually brings, as a starting point
  const typical = [...peopleOf(bp, 'protagonist', byId), ...peopleOf(bp, 'antagonist', byId)].filter(id => psychPresets[id]?.length);
  return (
    <>
      {group('protagonist', 'Your hero', kind('protagonist'), scores.protagonist, peopleOf(bp, 'protagonist', byId), PEOPLE_MAX.protagonist, person)}
      {group('antagonist', 'The opposition', kind('antagonist'), scores.antagonist, peopleOf(bp, 'antagonist', byId), PEOPLE_MAX.antagonist, person)}
      {typical.length > 0 && <section className="setup-psych-hint small" aria-label="Typical psychology">
        <b>Typical psychology</b>
        <ul>{typical.map(id => <li key={id}>{byId.get(id)?.name}: {psychPresets[id].join(', ')}</li>)}</ul>
        <span className="muted">A starting point: in Cast → Psychology, “Start from a story type” adds it to a character, and you can change everything.</span>
      </section>}
      {group('theme', 'Themes', kind('theme'), scores.theme, peopleOf(bp, 'theme', byId), PEOPLE_MAX.theme, person)}
      {group('want', 'Tropes you want', kind('trope'), scores.trope, want, 99, it => onChange(setTrope(bp, it, 'want')))}
      {group('avoid', 'Tropes to avoid', kind('trope'), scores.trope, avoid, 99, it => onChange(setTrope(bp, it, 'avoid')))}
      <p className="small muted">Picking a trope in one list takes it out of the other. Avoided tropes are told to the AI as "does not want".</p>
    </>
  );
}
