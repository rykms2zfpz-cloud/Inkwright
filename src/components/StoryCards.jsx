// Story cards (ADR 112): plan the broad strokes by picking cards. One question at a time, a hand of six cards that fit the
// genres, new hands as often as the author likes, cards of their own, and more from the AI. Works without any AI.
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import { notMine } from '../keys.js';
import { Pane } from '../pane.js';
import { useJobDone } from '../useJobDone.js';
import { usual } from '../suggest.js';
import FeelBars from './FeelBars.jsx';
import PowerPrice from './PowerPrice.jsx';
import { HAND, cardsComing, cardsMade, dealStory, fits, hand, isKept, keptOf, progress, random, sentence, shuffled, toggleCard } from '../storyCards.js';

const SIGN = /** @type {Record<string, string>} */ ({ promise: '✦', hero: '☉', world: '◈', against: '⚔\uFE0E', road: '➳', voice: '♪' });

/**
 * One question: the hand, and everything the author can do with it. Used by the setup and by the plan's own fields.
 * @param {{ ctx: any, bp: any, deck: any, act: any, tags: string[], onChange: (bp: any) => void, onNext?: () => void, nextLabel?: string, onBack?: () => void }} props
 */
export function StoryDeck({ ctx, bp, deck, act, tags, onChange, onNext, nextLabel = 'Next question', onBack }) {
  const here = useContext(Pane);
  const { job, notify } = ctx;
  const [round, setRound] = useState(0);
  const [all, setAll] = useState(false);
  const [more, setMore] = useState(() => cardsMade(job, deck.id, ctx.novel?.root));   // from the AI, also when it finished while another question was open
  const [own, setOwn] = useState(/** @type {{ title: string, text: string } | null} */ (null));
  const naming = deck.to[0].startsWith('name:');
  const [direction, setDirection] = useState('');
  const kept = keptOf(bp, deck.id);
  // chance, but the same order until the page is closed: going back to a question shows the hand again
  const order = useMemo(() => [...more, ...shuffled(deck, tags, random(`${bp.libraryHash}${deck.id}`))], [deck, tags, more]);   // eslint-disable-line react-hooks/exhaustive-deps
  const shown = all ? order : hand(order, round);
  // kept cards that are not on the table are listed above it; the others show it themselves, so nothing jumps
  const coming = cardsComing(job, deck.id, ctx.novel?.root);
  const away = kept.filter(k => ![...shown, ...coming].some(c => c.id === k.id));
  const thinking = job?.kind === 'cards' && job.status === 'running', busy = job?.status === 'running';

  useJobDone(job, 'cards', done => {
    if (done.status === 'error') notify(done.error, 'error');
    const made = cardsMade(done, deck.id, ctx.novel?.root);
    if (made.length) { setMore(m => [...made.filter(c => !m.some(x => x.id === c.id)), ...m]); setRound(0); }
  }, { where: ctx.novel?.root });

  const toggle = (/** @type {any} */ c) => onChange(toggleCard(bp, deck, c));
  const deal = () => { setAll(false); setRound(r => r + 1); };
  const surprise = () => { const open = order.filter(c => !isKept(bp, deck.id, c) && fits(c, tags)); if (open.length) onChange(toggleCard(bp, deck, open[Math.floor(Math.random() * open.length)])); };
  const keepOwn = () => { if (own?.title.trim()) { toggle({ title: own.title.trim(), text: own.text.trim() }); setOwn(null); } };

  useEffect(() => {
    const onKey = (/** @type {KeyboardEvent} */ e) => {
      if (notMine(e, here)) return;
      if (/^[1-9]$/.test(e.key) && shown[Number(e.key) - 1]) { e.preventDefault(); toggle(shown[Number(e.key) - 1]); }
      else if (e.key.toLowerCase() === 'd' && order.length > HAND) { e.preventDefault(); deal(); }
      else if (e.key === 'Enter' && onNext && !/** @type {HTMLElement} */ (e.target)?.closest?.('button')) { e.preventDefault(); onNext(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const card = (/** @type {any} */ c, /** @type {number} */ i, /** @type {boolean} */ keys) => {
    const on = isKept(bp, deck.id, c);
    return (
      <button key={c.id} type="button" className={`story-card${on ? ' on' : ''}`} style={{ animationDelay: keys ? `${Math.min(i, 8) * 40}ms` : '0ms' }}
        role={deck.max === 1 ? 'radio' : 'checkbox'} aria-checked={on} onClick={() => toggle(c)}>
        <span className="card-top"><span aria-hidden="true">{on ? '✓' : SIGN[act.id]}</span>{c.id?.startsWith('ai.') && <span className="badge">New</span>}{keys && i < 9 && <kbd>{i + 1}</kbd>}</span>
        <b>{c.title}</b>
        <span className="card-text">{c.text}</span>
      </button>
    );
  };
  return (
    <div className={`story-deck act-${act.id}`}>
      <h2 className="deck-question" tabIndex={-1}>{deck.question}</h2>
      <p className="muted small deck-hint">{deck.max === 1 ? 'Keep one card' : `Keep as many as you like; ${usual(deck.max)} or ${usual(deck.max) + 1} are plenty for most stories`}{kept.length > 0 && deck.max > 1 ? ` · ${kept.length} kept` : ''}</p>
      {away.length > 0 && <ul className="deck-kept" aria-label="Kept cards">
        {away.map(c => <li key={c.id || c.title}><span><b>{c.title}</b>{c.text ? ` ${c.text}` : ''}</span><button className="icon" aria-label={`Take out “${c.title}”`} title="Take this card out" onClick={() => toggle(c)}>×</button></li>)}
      </ul>}
      <div className="deck-hand" key={`${round}${all}${more.length}`} role={deck.max === 1 ? 'radiogroup' : 'group'} aria-label={`${deck.question} Number keys pick a card.`}>
        {shown.map((c, i) => card(c, i, true))}
      </div>
      {coming.length > 0 && <div className="deck-hand coming" role={deck.max === 1 ? 'radiogroup' : 'group'} aria-label="New cards, more are coming">{coming.map((c, i) => card(c, i, false))}</div>}
      {thinking && <p className="small"><span className="spinner" /> {job.stage}{coming.length ? ` (${coming.length} so far)` : ''}… <button className="small" onClick={() => call('job.cancel')}>Stop</button></p>}
      {own && <div className="deck-own">
        <label>{deck.own || 'Your own card'}<input value={own.title} maxLength={200} autoFocus onChange={e => setOwn({ ...own, title: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); keepOwn(); } }} /></label>
        {!naming && <label>More about it (optional)<textarea rows={2} value={own.text} maxLength={2000} onChange={e => setOwn({ ...own, text: e.target.value })} /></label>}
        <div className="row"><button className="primary small" disabled={!own.title.trim()} onClick={keepOwn}>Keep it</button><button className="small" onClick={() => setOwn(null)}>Cancel</button></div>
      </div>}
      <div className="row wrap deck-tools">
        {order.length > HAND && !all && <button onClick={deal}>Deal new cards <kbd>D</kbd></button>}
        {order.length > HAND && <button onClick={() => setAll(!all)}>{all ? 'Show six at a time' : `Show all ${order.length}`}</button>}
        <button onClick={surprise}>Surprise me</button>
        {!own && <button onClick={() => setOwn({ title: '', text: '' })}>Write my own…</button>}
      </div>
      <div className="row deck-ai">
        <input value={direction} maxLength={600} placeholder="Optional: a direction, e.g. “darker”, “more about the sea”" aria-label="Direction for new cards" onChange={e => setDirection(e.target.value)} />
        <button disabled={busy} title="Your AI writes more cards that fit what you have kept so far" onClick={() => call('cards.ideas', bp, deck.id, { direction, seen: order.map(c => c.title) }).then(() => setDirection('')).catch(e => notify(e.message, 'error'))}>{naming ? 'More names from the AI' : 'New ideas from the AI'}</button>
      </div>
      {(onNext || onBack) && <div className="row deck-steps">{onBack && <button onClick={onBack}>Back</button>}<span className="grow" />{onNext && <button className="primary" onClick={onNext}>{kept.length ? nextLabel : 'Skip for now'}</button>}</div>}
    </div>
  );
}

/** The whole step: six acts, their questions, and the open one. @param {{ ctx: any, bp: any, acts: any[], tags: string[], onChange: (bp: any, remember?: boolean) => void, onPrice: (answer: string) => void, feel: any, onDone: () => void }} props */
export default function StoryCards({ ctx, bp, acts, tags, onChange, onPrice, feel, onDone }) {
  const decks = acts.flatMap(a => a.decks);
  const at = Math.max(0, decks.findIndex(d => d.id === bp.deck));
  const deck = decks[at], act = acts.find(a => a.id === deck.act);
  const box = useRef(/** @type {HTMLDivElement | null} */ (null));
  const go = (/** @type {number} */ i) => { onChange({ ...bp, deck: decks[i].id }, false); setTimeout(() => /** @type {HTMLElement | null} */ (box.current?.querySelector('.deck-question'))?.focus()); };
  return (
    <div className="story-cards" ref={box}>
      <nav className="act-tabs" aria-label="Parts of the story">
        {acts.map(a => { const p = progress(bp, a); return (
          <button key={a.id} className={`act-${a.id}${a.id === act.id ? ' on' : ''}`} aria-current={a.id === act.id ? 'step' : undefined} onClick={() => go(decks.indexOf(a.decks[0]))}>
            <span aria-hidden="true">{SIGN[a.id]}</span> {a.title} <span className="small">{p.done}/{p.of}</span>
          </button>); })}
      </nav>
      <p className="muted act-intro">{act.intro}</p>
      <div className={`deck-dots act-${act.id}`} role="group" aria-label={`Questions about: ${act.title}`}>
        {act.decks.map((/** @type {any} */ d) => <button key={d.id} className={`${keptOf(bp, d.id).length ? 'done' : ''}${d.id === deck.id ? ' on' : ''}`} aria-current={d.id === deck.id ? 'step' : undefined} aria-label={`${d.question}${keptOf(bp, d.id).length ? ' (answered)' : ''}`} title={d.question} onClick={() => go(decks.indexOf(d))} />)}
      </div>
      {['world-cost', 'world-limit'].includes(deck.id) && <PowerPrice value={bp.powerCost || ''} onChange={onPrice} />}
      <StoryDeck key={deck.id} ctx={ctx} bp={bp} deck={deck} act={act} tags={tags} onChange={onChange}
        onBack={at > 0 ? () => go(at - 1) : undefined} nextLabel={at === decks.length - 1 ? 'To the review' : 'Next question'} onNext={() => (at === decks.length - 1 ? onDone() : go(at + 1))} />
      {deck.id === 'feel' && <FeelBars bp={bp} cards={deck.cards} feel={feel} onChange={onChange} />}
    </div>
  );
}

/** "Your story so far": grows with every card. @param {{ bp: any, acts: any[], tags: string[], onChange: (bp: any) => void, onUndo?: () => void, onOpen?: (deck: string) => void }} props */
export function StorySoFar({ bp, acts, tags, onChange, onUndo, onOpen }) {
  const decks = acts.flatMap(a => a.decks), done = decks.filter(d => keptOf(bp, d.id).length).length;
  const hero = keptOf(bp, 'hero-name')[0]?.title;
  return (
    <section className="story-so-far" aria-label="Your story so far">
      <h3>{hero ? `${hero}’s story so far` : 'Your story so far'}</h3>
      <progress max={decks.length} value={done} aria-label="Questions answered" />
      <p className="muted small">{done} of {decks.length} questions answered. Everything here goes into your Story Bible when you start planning.</p>
      <div className="row wrap">
        <button className="small" disabled={done === decks.length} title="Answers every open question by chance, close to your genres. What you kept stays." onClick={() => onChange(dealStory(bp, acts, tags))}>Fill the rest for me</button>
        {onUndo && done > 0 && <button className="small" title="Ctrl+Z" onClick={onUndo}>Undo</button>}
      </div>
      {acts.filter(a => progress(bp, a).done).map(a => (
        <div key={a.id} className={`so-far act-${a.id}`}>
          <h4>{a.title}</h4>
          {a.decks.filter((/** @type {any} */ d) => keptOf(bp, d.id).length && !d.to[0].startsWith('name:')).map((/** @type {any} */ d) => (
            <p key={d.id}><button className="so-far-q" title="Change this" onClick={() => onOpen?.(d.id)}>{d.question}</button> {keptOf(bp, d.id).map(sentence).join(' ')}</p>
          ))}
        </div>
      ))}
    </section>
  );
}
