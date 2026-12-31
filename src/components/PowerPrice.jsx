// "Does power cost something here?" (F5, ADR 174): one answer for the whole story, asked where power is decided. Open is fine:
// then nothing suggests, asks for or warns about a price.
const ANSWERS = /** @type {[string, string, string][]} */ ([
  ['no', 'No, power is simply good', 'Nobody pays for using it, or for winning.'],
  ['effort', 'Only effort and time', 'Training and patience on the way up; using it is free.'],
  ['sometimes', 'Sometimes, for big things', 'Small things are free. The big ones take something.'],
  ['always', 'Yes, always', 'Every use takes something, and the reader sees what.'],
]);

/** @param {{ value: string, onChange: (answer: string) => void }} props */
export default function PowerPrice({ value, onChange }) {
  return (
    <section className="power-price" role="group" aria-label="Does power cost something here?">
      <h3>Does power cost something here?</h3>
      <p className="small muted">{value ? 'Click your answer again to leave the question open.' : 'You can leave this open. Then nothing suggests a price, and nothing misses one.'} What power can never do is another question; it stands below.</p>
      <div className="setup-begin">
        {ANSWERS.map(([id, title, text]) => <button key={id} className={value === id ? 'on' : ''} aria-pressed={value === id} onClick={() => onChange(value === id ? '' : id)}><b>{title}</b><span className="small">{text}</span></button>)}
      </div>
    </section>
  );
}
