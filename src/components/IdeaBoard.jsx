// A page of the guided setup made of questions (ADR 122). The suggestions are there when it opens; the bar above says so and
// can deal new ones, take them all, or clear the page.
import { Fragment } from 'react';
import IdeaSlot from './IdeaSlot.jsx';
import FeelBars from './FeelBars.jsx';
import { clearStep, hasAuto, keepAll, setIdeas } from '../suggest.js';
import { keptOf } from '../storyCards.js';

/** @param {{ bp: any, step: any, onAgain: () => void, onChange: (bp: any) => void }} props */
export function SuggestBar({ bp, step, onAgain, onChange }) {
  const auto = hasAuto(bp, step);
  return (
    <div className="suggest-bar row wrap">
      <span className="grow small">{auto ? 'Dashed ideas are suggestions that fit what you chose so far. Keep, swap, change or remove any of them.' : 'Everything here is yours. “Suggest” only fills what is empty.'}</span>
      <button className="small" onClick={onAgain} title="New suggestions for everything you have not kept or changed">{auto ? 'Suggest again' : 'Suggest'}</button>
      {auto && <button className="small" onClick={() => onChange(keepAll(bp, step))}>Keep all</button>}
      <button className="small" onClick={() => onChange(clearStep(bp, step))}>Clear this page</button>
    </div>
  );
}

/** @param {{ ctx: any, bp: any, decks: any[], tags: string[], feel: any, onChange: (bp: any) => void }} props */
export default function IdeaBoard({ ctx, bp, decks, tags, feel, onChange }) {
  return (
    <div className="idea-board">
      {decks.map(d => <Fragment key={d.id}><IdeaSlot ctx={ctx} bp={bp} id={d.id} deck={d.id} label={d.question} items={keptOf(bp, d.id)} pool={d.cards} tags={tags} one={d.max === 1} own={d.own}
        onChange={items => onChange(setIdeas(bp, d.id, items))} />{d.id === 'feel' && <FeelBars bp={bp} cards={d.cards} feel={feel} onChange={onChange} />}</Fragment>)}
    </div>
  );
}
