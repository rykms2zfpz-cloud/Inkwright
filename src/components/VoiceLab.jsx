// Voice Lab (ADR 060, C3): import an author's EPUBs, label their scenes with the local helper, and see how your own
// chapters differ from the books. Lazy-loaded from Style & voice. Books stay on this PC (<userData>/voice-lab).
import { useEffect, useState } from 'react';
import { call, fmt } from '../api.js';
import VoiceReview from './VoiceReview.jsx';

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
  const [setup, setSetup] = useState(null);
  const [checking, setChecking] = useState(false);
  const [datasets, setDatasets] = useState([]);
  const [standIns, setStandIns] = useState(false);
  const [runs, setRuns] = useState([]);
  const [rank, setRank] = useState(16);
  const [epochs, setEpochs] = useState(2);
  const [evals, setEvals] = useState({});
  const [reviewing, setReviewing] = useState(null);
  const [presets, setPresets] = useState([]);
  const [presetName, setPresetName] = useState('');
  const loadPresets = () => call('voiceLab.presets').then(setPresets).catch(() => {});
  const err = e => notify(e.message, 'error');
  const loadScenes = list => Promise.all(list.map(b => call('voiceLab.scenes', b.sha256).then(s => [b.sha256, s]))).then(x => setScenes(Object.fromEntries(x)));
  const refresh = () => call('voiceLab.books').then(l => { setBooks(l); loadScenes(l); }).catch(err);
  useEffect(() => { refresh(); call('voiceLab.sceneTypes').then(setTypes).catch(() => {}); call('voiceLab.datasets').then(setDatasets).catch(() => {}); call('voiceLab.runs').then(l => { setRuns(l); loadEvals(l); }).catch(() => {}); loadPresets(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (job?.kind === 'voice-lab' && job.status !== 'running') { if (job.status === 'error') notify(job.error, 'error'); refresh(); loadPresets(); call('voiceLab.runs').then(l => { setRuns(l); loadEvals(l); }).catch(() => {}); call('voiceLab.datasets').then(setDatasets).catch(() => {}); } }, [job?.status, job?.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  // training: the runs list follows the job (its stage changes every step)
  useEffect(() => {
    if (job?.kind !== 'voice-training') return;
    call('voiceLab.runs').then(l => { setRuns(l); loadEvals(l); }).catch(() => {});
    if (job.status === 'error') notify(job.error, 'error');
  }, [job?.kind, job?.status, job?.stage]);   // eslint-disable-line react-hooks/exhaustive-deps
  const training = job?.kind === 'voice-training' && job.status === 'running';
  function loadEvals(list) {
    Promise.all(list.filter(r => r.status === 'done').map(r => call('voiceLab.evaluation', r.id).then(x => [r.id, x]).catch(() => [r.id, null])))
      .then(x => setEvals(Object.fromEntries(x)));
  }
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
  const checkSetup = () => { setChecking(true); call('voiceLab.setupCheck').then(setSetup).catch(err).finally(() => setChecking(false)); };
  const chooseRoot = () => call('voiceLab.chooseRoot').then(() => checkSetup()).catch(err);
  const unlabelled = (books || []).filter(b => chosen.includes(b.sha256) && !scenes[b.sha256]);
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

      {books?.length > 0 && <div className="vl-train" aria-label="Training">
        <h3>Training data</h3>
        <p className="small muted">Inkwright picks up to 20 scenes of each kind (at least 3 needed), spread across the books, and keeps about 1 in 10 aside to test the voice later. Your helper model writes the plan each scene was written from; the training pair is plan → the author’s scene.</p>
        <label className="check"><input type="checkbox" checked={standIns} onChange={e => setStandIns(e.target.checked)} /> Swap character names for stand-in names (learns the voice, not the plot)</label>
        <div className="row">
          <button disabled={busy || !chosen.length || unlabelled.length > 0} onClick={() => call('voiceLab.dataset', chosen, { standIns }).catch(err)}>Build training data from the chosen books</button>
          {unlabelled.length > 0 && <span className="small muted">Label the scenes of {unlabelled.map(b => `“${b.title}”`).join(', ')} first.</span>}
        </div>
        {datasets.map(d => (
          <details key={d.id} className="small"><summary>{new Date(d.createdAt).toLocaleString()}: {d.train} training pairs, {d.eval} kept aside · {Object.keys(d.kinds).length} kinds of scene{d.standIns ? ' · stand-in names' : ''}</summary>
            <ul className="vl-tally">{Object.entries(d.kinds).map(([k, v]) => <li key={k}>{typeName(k)}: {v.train} + {v.eval}</li>)}</ul>
            {d.tooFew.length > 0 && <p className="muted">Too few scenes to count: {d.tooFew.map(t => `${typeName(t.type)} (${t.scenes})`).join(', ')}.</p>}
            {d.skipped.length > 0 && <p className="muted">{d.skipped.length} scenes left out (too long, or the helper could not plan them).</p>}
            <p className="muted">Saved in {d.dir}</p>
            <div className="row">
              <label>Strength (rank) <select value={rank} onChange={e => setRank(Number(e.target.value))} aria-label="Rank">{[8, 16, 32, 64].map(r => <option key={r} value={r}>{r}</option>)}</select></label>
              <label>Passes over the data <select value={epochs} onChange={e => setEpochs(Number(e.target.value))} aria-label="Epochs">{[1, 2, 3].map(r => <option key={r} value={r}>{r}</option>)}</select></label>
              <button disabled={busy} onClick={() => call('voiceLab.train', d.id, { rank, epochs }).catch(err)}>Train a voice from this</button>
            </div>
          </details>
        ))}

        {runs.length > 0 && <div className="vl-runs" aria-label="Training runs">
          <h3>Training runs</h3>
          {runs.map(r => {
            const live = training && r.status === 'running';
            const loss = r.loss.at(-1)?.[1];
            const label = { new: 'not started', running: live ? 'training' : 'interrupted', paused: 'paused', stopped: 'stopped', done: 'finished', failed: 'failed', oom: 'out of memory' }[r.status] || r.status;
            return (
              <div key={r.id} className="vl-run small">
                <div className="row">
                  <b>{r.base.name}</b><span className="muted">rank {r.settings.rank} · {r.settings.epochs} passes · {r.dataset.train} pairs · {label}</span>
                  <span className="grow" />
                  {live && <button onClick={() => call('voiceLab.pause', r.id).catch(err)}>Pause</button>}
                  {!live && ['paused', 'stopped', 'failed', 'running', 'new'].includes(r.status) && <button disabled={busy} onClick={() => call('voiceLab.resume', r.id).catch(err)}>Resume</button>}
                  {!live && <button className="icon" aria-label={`Remove run ${r.id}`} onClick={() => confirm('Remove this training run and its checkpoints?') && call('voiceLab.removeRun', r.id).then(setRuns).catch(err)}>×</button>}
                </div>
                {r.total > 0 && <progress max={r.total} value={r.step} aria-label={`Step ${r.step} of ${r.total}`} />}
                {r.total > 0 && <span className="muted"> step {r.step} of {r.total}{loss != null ? ` · loss ${loss}` : ''}{r.evalLoss.length ? ` · test loss ${r.evalLoss.at(-1)[1]}` : ''}</span>}
                {(r.notes || []).map(n => <p key={n} className="muted">{n}</p>)}
                {r.error && r.status === 'failed' && <p className="warn">{r.error}</p>}
                {r.adapter && <p className="muted">Adapter saved in {r.adapter}</p>}
                {r.status === 'done' && (() => {
                  const e = evals[r.id]?.evaluation;
                  const rv = evals[r.id]?.review;
                  return <div className="vl-eval" aria-label={`Test of run ${r.id}`}>
                    <div className="row">
                      <button disabled={busy} onClick={() => call('voiceLab.evaluate', r.id).catch(err)}>{e ? 'Test again' : 'Test the voice against the book'}</button>
                      {e && <button onClick={() => setReviewing(reviewing === r.id ? null : r.id)}>Review side by side</button>}
                      {rv?.accepted === true && <b>Accepted</b>}{rv?.accepted === false && <b>Rejected</b>}
                    </div>
                    {rv?.accepted === true && !presets.some(p => p.runId === r.id) && <div className="row">
                      <input value={presetName} onChange={e => setPresetName(e.target.value)} placeholder="Name (default: book title — model)" aria-label="Preset voice name" />
                      <button className="primary" disabled={busy} onClick={() => call('voiceLab.savePreset', r.id, { name: presetName }).then(() => setPresetName('')).catch(err)}>Save as preset voice</button>
                    </div>}
                    {e && <>
                      <p>{e.verdict.summary}</p>
                      <ul className="vl-setup">{e.verdict.checks.map(c => <li key={c.id} className={c.ok ? 'ok' : 'missing'}><b>{c.ok ? '✓' : '✗'}</b> {c.text}</li>)}</ul>
                      {e.suggestions.length > 0 && <div className="small">Try another setting (the best run is kept):
                        {e.suggestions.map(x => <button key={x.why} disabled={busy} onClick={() => call('voiceLab.train', r.dataset.id, x).catch(err)}>{x.why} (rank {x.rank}, {x.epochs} passes, rate {x.lr})</button>)}</div>}
                      {!e.verdict.success && e.suggestions.length === 0 && <p className="small muted">Three settings were tried and none reached the bar; the run closest to the book is still yours to use or reject.</p>}
                    </>}
                    {reviewing === r.id && <VoiceReview runId={r.id} typeName={typeName} notify={notify} onClose={() => { setReviewing(null); loadEvals(runs); }} />}
                  </div>;
                })()}
              </div>
            );
          })}
          {training && <p className="muted small"><span className="spinner" /> {job.stage} <button onClick={() => call('job.cancel')}>Stop</button> (Stop keeps the last checkpoint.)</p>}
        </div>}

        {presets.length > 0 && <div className="vl-presets" aria-label="Preset voices">
          <h3>Preset voices</h3>
          {presets.map(p => (
            <div key={p.id} className="vl-run small">
              <div className="row"><b>{p.name}</b><span className="grow" />
                <button className="icon" aria-label={`Remove preset ${p.name}`} onClick={() => confirm(`Remove the preset voice “${p.name}”? Its Ollama model is removed too.`) && call('voiceLab.removePreset', p.id).then(setPresets).catch(err)}>×</button></div>
              <span className="muted">{p.books.map(b => b.title).join(', ')} · {p.baseModel} · rank {p.adapter.rank}</span>
              <ul className="vl-setup">
                <li className={p.ollamaModel ? 'ok' : 'missing'}><b>{p.ollamaModel ? '✓' : '✗'} Ollama:</b> {p.ollamaModel ? `${p.ollamaModel}${p.ollamaQuant ? ` (${p.ollamaQuant})` : ''}` : 'not saved there'}
                  {!p.ollamaModel && p.matches && <> <button className="link" disabled={busy} onClick={() => call('voiceLab.ollamaVoice', p.id).catch(err)}>Make an Ollama version</button>
                    <span className="muted"> — folds the voice into the writer model and compresses it like your writer (Q5_K_M). Takes several minutes and needs about twice the model’s size free on disk while it works.</span></>}</li>
                <li className={p.koboldModel ? 'ok' : 'missing'}><b>{p.koboldModel ? '✓' : '✗'} KoboldCpp:</b> {p.koboldModel ? 'loads it with --lora' : 'its model is a different one'}</li>
                {!p.ready && <li className="missing"><b>✗</b> The adapter file is missing on this PC.</li>}
                {!p.matches && <li className="missing"><b>✗</b> Needs retraining: your writer now uses a different model.</li>}
              </ul>
              {p.metrics?.final && p.metrics?.baseline && <span className="muted">Word-habit distance {p.metrics.baseline.delta} → {p.metrics.final.delta}{p.metrics.final.judge != null ? ` · judge ${Math.round(p.metrics.final.judge * 100)} %` : ''}</span>}
            </div>
          ))}
          <p className="small muted">Pick a preset voice for a novel in Plan › Voice.</p>
        </div>}

        <h3>Training tools</h3>
        <div className="row">
          <button disabled={checking} onClick={checkSetup}>{checking ? 'Checking…' : 'Check training tools'}</button>
          <button onClick={chooseRoot}>Choose tools folder…</button>
        </div>
        {setup && <ul className="vl-setup" aria-label="Training tools check">
          {setup.steps.map(st => <li key={st.id} className={st.ok ? 'ok' : 'missing'}><b>{st.ok ? '✓' : '✗'} {st.label}:</b> {st.detail}{st.fix && <span className="muted"> {st.fix}</span>}</li>)}
          {(setup.notes || []).map(n => <li key={n} className="muted">{n}</li>)}
          <li><b>{setup.ready ? 'Ready to train.' : 'Not ready to train yet.'}</b> Inkwright never installs anything on its own.</li>
        </ul>}
      </div>}
    </section>
  );
}
