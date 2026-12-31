// Five simple bars under the feel (F6, ADR 174). They follow the feels until the author moves one.
import { moodOf, setMood } from '../feel.js';

/** @param {{ bp: any, cards: any[], feel: { bars: any[], first: any[] }, onChange: (bp: any) => void }} props */
export default function FeelBars({ bp, cards, feel, onChange }) {
  const m = moodOf(bp, cards), said = [feel.first.find(f => f.id === m.first)?.says, ...feel.bars.map(b => b.says[String(m[b.id])])].filter(Boolean).join(' ');
  return (
    <section className="feel-bars" role="group" aria-label="Fine-tune the feel">
      <h3>Fine-tune the feel</h3>
      <p className="small muted">{bp.mood ? 'You moved these yourself.' : 'These follow the feels above until you move one.'}</p>
      {feel.bars.map(b => <label key={b.id} className="row small"><span>{b.low}</span>
        <input type="range" min={-2} max={2} step={1} value={m[b.id]} aria-label={`${b.low} to ${b.high}`} aria-valuetext={b.says[String(m[b.id])] || 'In the middle'} onChange={e => onChange(setMood(bp, { [b.id]: Number(e.target.value) }))} /><span>{b.high}</span></label>)}
      <div className="row wrap" role="group" aria-label="What comes first?"><span className="small">What comes first?</span>
        {feel.first.map(f => <button key={f.id} className={`small${m.first === f.id ? ' on' : ''}`} aria-pressed={m.first === f.id} onClick={() => onChange(setMood(bp, { first: f.id }))}>{f.title}</button>)}
      </div>
      <p className="small" aria-live="polite">{said ? `The AI hears: ${said}` : 'In the middle everywhere: the AI hears nothing about it.'}</p>
      {bp.mood && <button className="link small" onClick={() => onChange(setMood(bp, null))}>Follow the feels again</button>}
    </section>
  );
}
