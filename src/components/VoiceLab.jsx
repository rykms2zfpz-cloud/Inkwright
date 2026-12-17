// Voice Lab (ADR 060, C3): import an author's EPUBs, label their scenes with the local helper, and see how your own
// chapters differ from the books. Lazy-loaded from Style & voice. Books stay on this PC (<userData>/voice-lab).
import { useEffect, useState } from 'react';
import { call, fmt } from '../api.js';

const pct = (/** @type {number} */ x) => `${Math.round(x * 100)} %`;
const SENT = ['≤5', '6–10', '11–15', '16–20', '21–25', '26–30', '31–40', '41+'];
const PARA = ['≤10', '11–25', '26–50', '51–75', '76–100', '101–150', '151+'];

/** Two histograms side by side as bars. */
function Bars({ label, buckets, book, you }) {
  return (
    <figure className="vl-bars" aria-label={label}>
      <figcaption className="small muted">{label}</figcaption>
      {buckets.map((b, i) => (
        <div key={b} className="vl-bar-row">
          <span className="small">{b}</span>
          <span className="vl-bar book" style={{ width: `${(book[i] || 0) * 100}%` }} title={`Book ${pct(book[i] || 0)}`} />
          <span className="vl-bar you" style={{ width: `${(you[i] || 0) * 100}%` }} title={`Yours ${pct(you[i] || 0)}`} />
        </div>
      ))}
    </figure>
  );
}

function Report({ r }) {
  const rows = [
    ['Average sentence', r.book.sentence.avg, r.you.sentence.avg, 'words'],
    ['Average paragraph', r.book.paragraph.avg, r.you.paragraph.avg, 'words'],
    ['Dialogue', r.book.dialogue, r.you.dialogue, '% of words'],
    ['-ly adverbs', r.book.adverbs, r.you.adverbs, 'per 1,000 words'],
    ['First-person narration', r.book.firstPerson, r.you.firstPerson, 'per 1,000 words'],
    ['Past tense', r.book.pastTense == null ? '–' : pct(r.book.pastTense), r.you.pastTense == null ? '–' : pct(r.you.pastTense), 'of narration'],
  ];
  return (
    <div className="vl-report" aria-label="Voice comparison">
      <p>{r.summary}</p>
      {r.overlap.fail && <p className="warn">Your text repeats the book word for word ({r.overlap.longestRun} words in a row: “{r.overlap.example}…”). Rewrite it in your own words.</p>}
      <table className="small"><thead><tr><th /><th>Book</th><th>Yours</th><th /></tr></thead>
        <tbody>{rows.map(([k, a, b, u]) => <tr key={k}><td>{k}</td><td>{a}</td><td>{b}</td><td className="muted">{u}</td></tr>)}</tbody></table>
      <div className="row wrap">
        <Bars label="Sentence lengths (words)" buckets={SENT} book={r.book.sentence.hist} you={r.you.sentence.hist} />
        <Bars label="Paragraph lengths (words)" buckets={PARA} book={r.book.paragraph.hist} you={r.you.paragraph.hist} />
      </div>
      <p className="small muted">Grey bars: the book. Coloured bars: yours. Delta measures the 150 most common words of the book; lower is closer.</p>
    </div>
  );
}

export default function VoiceLab({ ctx }) {
  const { job, notify, novel } = ctx;
  const [books, setBooks] = useState(null);
  const [types, setTypes] = useState([]);
  const [scenes, setScenes] = useState({});
  const [warnings, setWarnings] = useState([]);
  const [pick, setPick] = useState(null);
  const [source, setSource] = useState('chapters');
  const [paste, setPaste] = useState('');
  const [report, setReport] = useState(null);
  const err = e => notify(e.message, 'error');
  const loadScenes = list => Promise.all(list.map(b => call('voiceLab.scenes', b.sha256).then(s => [b.sha256, s]))).then(x => setScenes(Object.fromEntries(x)));
  const refresh = () => call('voiceLab.books').then(l => { setBooks(l); loadScenes(l); }).catch(err);
  useEffect(() => { refresh(); call('voiceLab.sceneTypes').then(setTypes).catch(() => {}); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (job?.kind === 'voice-lab' && job.status !== 'running') { if (job.status === 'error') notify(job.error, 'error'); refresh(); } }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const running = job?.kind === 'voice-lab' && job.status === 'running';
  const busy = job?.status === 'running';
  const chosen = pick ?? (books || []).map(b => b.sha256);
  const typeName = id => types.find(t => t.id === id)?.name || id;

  const add = async () => {
    const r = await call('voiceLab.import').catch(err);
    if (!r) return;
    setWarnings([...r.failed.map(f => `${f.file}: ${f.error}`), ...r.warnings]);
    if (r.added.length) notify(`Added ${r.added.map(b => `“${b.title}”`).join(', ')}.`);
    refresh();
  };
  const compare = () => {
    const what = source === 'chapters' ? { rels: (novel?.chapters || []).map(c => c.path) } : { text: paste };
    call('voiceLab.report', chosen, what).then(setReport).catch(err);
  };

  return (
    <section className="card voice-lab" aria-label="Learn a voice from books">
      <h2>Learn a voice from books</h2>
      <p className="small muted">Import EPUB books by one author to study their voice, and later train your local writer on it. Only use books you own; a voice learned from someone else’s books is for your private drafting. The books stay on this PC and are never sent to Claude.</p>
      <div className="row"><button onClick={add} disabled={busy}>Add EPUB books…</button></div>
      {warnings.length > 0 && <ul className="warn small">{warnings.map(w => <li key={w}>{w}</li>)}</ul>}
      {books && !books.length && <p className="muted">No books yet.</p>}
      {books?.map(b => {
        const s = scenes[b.sha256];
        const tally = s ? Object.entries(s.tally).sort((x, y) => y[1].scenes - x[1].scenes) : [];
        return (
          <div key={b.sha256} className="vl-book" aria-label={b.title}>
            <div className="row">
              <label className="check"><input type="checkbox" checked={chosen.includes(b.sha256)} onChange={e => setPick(e.target.checked ? [...chosen, b.sha256] : chosen.filter(x => x !== b.sha256))} /> <b>{b.title}</b></label>
              <span className="muted small">{b.author || 'author not named'} · {fmt(b.words)} words · {b.chapters} chapters{b.dropped ? ` · ${b.dropped} pages skipped (contents, notes…)` : ''}</span>
              <span className="grow" />
              <button disabled={busy} onClick={() => call('voiceLab.classify', b.sha256).catch(err)}>{s ? 'Label scenes again' : 'Label scenes'}</button>
              <button className="icon" aria-label={`Remove ${b.title}`} onClick={() => confirm(`Remove “${b.title}” from the Voice Lab?`) && call('voiceLab.remove', b.sha256).then(() => refresh()).catch(err)}>×</button>
            </div>
            {s && <details><summary className="small">{s.scenes.length} scenes labelled by {s.model}</summary>
              <ul className="vl-tally small">{tally.map(([k, v]) => <li key={k}>{typeName(k)}: {v.scenes} ({fmt(v.words)} words)</li>)}</ul>
              {s.scenes.some(x => x.excluded) && <p className="small muted">{s.scenes.filter(x => x.excluded).length} scenes left out: the adults-only check could not confirm every character is an adult.</p>}
            </details>}
          </div>
        );
      })}
      {running && <p className="muted small"><span className="spinner" /> {job.stage} <button onClick={() => call('job.cancel')}>Stop</button></p>}

      {books?.length > 0 && <div className="vl-compare">
        <h3>How does my writing differ from the books?</h3>
        <div className="row">
          <label className="check"><input type="radio" checked={source === 'chapters'} onChange={() => setSource('chapters')} disabled={!novel?.chapters?.length} /> My chapters{novel?.chapters?.length ? ` (${novel.chapters.length})` : ' (open a novel first)'}</label>
          <label className="check"><input type="radio" checked={source === 'paste'} onChange={() => setSource('paste')} /> Pasted text</label>
        </div>
        {source === 'paste' && <textarea rows={6} value={paste} onChange={e => setPaste(e.target.value)} placeholder="Paste at least 500 words" aria-label="Text to compare" />}
        <button className="primary" disabled={!chosen.length || (source === 'chapters' ? !novel?.chapters?.length : !paste.trim())} onClick={compare}>Compare</button>
        {report && <Report r={report} />}
      </div>}
    </section>
  );
}
