// Cards for one field or list of a running plan (ADR 112): the same table as in the story setup, then straight into the plan.
import { useEffect, useMemo, useState } from 'react';
import { call } from '../api.js';
import { keptOf, sentence, setKept } from '../storyCards.js';
import { StoryDeck } from './StoryCards.jsx';

/** @param {{ ctx: any, target: { key: string, title: string, value?: string, list?: boolean }, onPlan: (plan: any) => void, onClose: () => void }} props */
export default function PlanCards({ ctx, target, onPlan, onClose }) {
  const { notify } = ctx;
  const [bp, setBp] = useState(/** @type {any} */ (null));
  const [found, setFound] = useState(/** @type {{ act: any, deck: any, tags: string[] } | null} */ (null));
  useEffect(() => {
    Promise.all([call('blueprint.library'), call('blueprint.get')]).then(async ([lib, got]) => {
      const act = lib.acts.find((/** @type {any} */ a) => a.decks.some((/** @type {any} */ d) => d.to.includes(target.key)));
      const deck = act.decks.find((/** @type {any} */ d) => d.to.includes(target.key)), now = got.blueprint || got.fresh;
      const tags = /** @type {string[]} */ ((await call('blueprint.check', now, [])).facts?.tags || []);
      setBp(setKept(now, deck.id, []));   // an empty table: what the plan says already stays where it is
      setFound({ act, deck, tags });
    }).catch(e => { notify(e.message, 'error'); onClose(); });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const kept = useMemo(() => (bp && found ? keptOf(bp, found.deck.id) : []), [bp, found]);
  const use = (/** @type {boolean} */ add) => call('cards.use', target.key, kept.map(({ title, text = '' }) => ({ title, text })), add).then(p => { onPlan(p); onClose(); }).catch(e => notify(e.message, 'error'));
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal-body plan-cards" role="dialog" aria-label={`Cards for ${target.title}`} onClick={e => e.stopPropagation()}>
        <header><h2>{target.title}</h2><button className="icon" aria-label="Close" onClick={onClose}>×</button></header>
        {!found ? <p className="muted">Dealing…</p> : <>
          <StoryDeck ctx={ctx} bp={bp} act={found.act} deck={found.deck} tags={found.tags} onChange={setBp} />
          <footer className="row wrap">
            {kept.length > 0 && !target.list && target.value && <p className="small muted grow">Now: {target.value.slice(0, 160)}{target.value.length > 160 ? '…' : ''}<br />New: {kept.map(sentence).join(' ').slice(0, 160)}</p>}
            {!target.list && target.value && <button disabled={!kept.length} onClick={() => use(true)}>Add to what is there</button>}
            <button className="primary" disabled={!kept.length} onClick={() => use(false)}>{target.list ? `Add ${kept.length || ''} to the plan` : target.value ? 'Replace it' : 'Put into the plan'}</button>
          </footer>
        </>}
      </div>
    </div>
  );
}
