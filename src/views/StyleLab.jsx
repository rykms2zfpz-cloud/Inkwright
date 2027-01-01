import { lazy, Suspense, useEffect, useState } from 'react';
import { call, streamCall, fmt } from '../api.js';
import { CLAUDE_ONLY } from '../edition.js';

const VoiceLab = lazy(() => import('../components/VoiceLab.jsx'));

function Checks({ ctx }) {
  const [checks, setChecks] = useState([]);
  const [rule, setRule] = useState(null);
  const [muted, setMuted] = useState(/** @type {{ check: string, text: string, message: string }[]} */ ([]));
  useEffect(() => { call('style.checks').then(setChecks); call('style.muted').then(setMuted); }, []);
  const flagAgain = m => call('style.unmute', m.check, m.text).then(setMuted).then(() => call('style.checks')).then(setChecks).catch(e => ctx.notify(e.message, 'error'));
  const cats = {};
  for (const c of checks) (cats[c.category] = cats[c.category] || []).push(c);
  const saveRule = () => {
    const r = { ...rule };
    if (r.kind !== 'regex') r[r.kind] = r.list.split('\n').map(x => x.trim()).filter(Boolean);
    delete r.list;
    call('style.saveRule', r).then(x => { setChecks(x); setRule(null); }).catch(e => ctx.notify(e.message, 'error'));
  };
  return (
    <section className="card">
      <div className="row" data-tour="style-checks"><h2>Style checks</h2><span className="grow" /><button onClick={() => setRule({ kind: 'words', category: 'My rules', message: '', list: '', pattern: '', weight: 0.6 })}>+ Your own rule</button><button onClick={() => confirm(`Forget everything the checker learned from your fixes and ignores?${muted.length ? ' The list “Never flag again” is emptied too.' : ''}`) && call('style.reset').then(setChecks).then(() => setMuted([]))}>Reset learning</button></div>
      <p className="muted">Each check’s confidence learns from what you fix and what you ignore in this novel. Below 15% it goes quiet on its own; switch any check off here. The names in your codex and your skills are never flagged, only your own rules look at them.</p>
      {muted.length > 0 && <details className="muted-list">
        <summary>Never flag again <span className="muted">({muted.length})</span></summary>
        {muted.map(m => <div key={`${m.check}|${m.text}`} className="check-row">
          <div className="grow"><div>“{m.text.length > 120 ? `${m.text.slice(0, 120)}…` : m.text}”</div><div className="small muted">{m.message || 'This check is no longer there.'}</div></div>
          <button onClick={() => flagAgain(m)} aria-label={`Flag “${m.text.slice(0, 60)}” again`}>Flag again</button>
        </div>)}
      </details>}
      {rule && <div className="card inset">
        <label>Kind<select value={rule.kind} onChange={e => setRule({ ...rule, kind: e.target.value })}><option value="words">Words</option><option value="phrases">Phrases</option><option value="regex">Pattern (regular expression)</option></select></label>
        {rule.kind === 'regex' ? <label>Pattern<input className="mono" value={rule.pattern} onChange={e => setRule({ ...rule, pattern: e.target.value })} placeholder="\bsuddenly\b" /></label>
          : <label>{rule.kind === 'words' ? 'Words' : 'Phrases'} (one per line)<textarea rows={5} value={rule.list} onChange={e => setRule({ ...rule, list: e.target.value })} /></label>}
        {rule.kind === 'regex' && <label>Replace with (optional, $1 for groups)<input value={rule.replace || ''} onChange={e => setRule({ ...rule, replace: e.target.value || undefined })} /></label>}
        <label>Message shown on the flag<input value={rule.message} onChange={e => setRule({ ...rule, message: e.target.value })} /></label>
        <div className="row"><button className="primary" disabled={!rule.message || (rule.kind === 'regex' ? !rule.pattern : !rule.list.trim())} onClick={saveRule}>Save rule</button><button onClick={() => setRule(null)}>Cancel</button></div>
      </div>}
      {Object.entries(cats).map(([cat, cs]) => (
        <details key={cat}>
          <summary>{cat} <span className="muted">({cs.filter(c => c.active).length}/{cs.length} active)</span></summary>
          {cs.map(c => (
            <div key={c.id} className={`check-row ${c.active ? '' : 'off'}`}>
              <input type="checkbox" checked={c.active} onChange={e => call('style.toggle', c.id, e.target.checked).then(setChecks)} />
              <div className="grow"><div>{c.message}</div><div className="small muted">{c.id}{c.source ? ` · ${c.source}` : ''} · fixed {c.fixed}, ignored {c.ignored}</div></div>
              <div className="weight" title="Learned confidence"><i style={{ width: `${Math.round(c.learnedWeight * 100)}%` }} /><span>{Math.round(c.learnedWeight * 100)}%</span></div>
              {c.id.startsWith('custom-') && <button className="icon" onClick={() => call('style.removeRule', c.id).then(setChecks)}>×</button>}
            </div>
          ))}
        </details>
      ))}
    </section>
  );
}

function Voice({ ctx }) {
  const { novel, notify } = ctx;
  const [v, setV] = useState(/** @type {{ active?: string | null, profiles: any[] }} */ ({ profiles: [] }));
  const [name, setName] = useState('My voice');
  const [paste, setPaste] = useState('');
  const [compareWith, setCompareWith] = useState(novel.chapters[novel.chapters.length - 1]?.path || '');
  const [result, setResult] = useState(null);
  const [describing, setDescribing] = useState(null);
  useEffect(() => { call('voice.summary').then(setV); }, []);
  const active = v.profiles.find(p => p.id === v.active);
  const err = e => notify(e.message, 'error');

  const compare = async () => { if (!active || !compareWith) return; setResult(await call('voice.compare', active.id, await call('novel.read', compareWith)).catch(err)); };
  const describe = async id => {
    setDescribing({ id, text: '' });
    const s = streamCall('voice.describe', [id, '$sid'], t => setDescribing(d => d && { ...d, text: d.text + t }));
    try { setV(await s.promise); } catch (e) { if (!e.cancelled) err(e); }
    setDescribing(null);
  };

  return (
    <section className="card">
      <h2>Voice lab</h2>
      <p className="muted">Build a voice profile from your own chapters or from books whose voice you want (EPUB, TXT, Markdown, HTML), score any chapter 0–100 against it, and let the AI put the voice into words. The active profile’s description goes to the writer with every chapter.</p>
      <div className="voice-grid">
        <div>
          <h3>New profile</h3>
          <label>Name<input value={name} onChange={e => setName(e.target.value)} /></label>
          <div className="row wrap">
            <button disabled={!novel.chapters.length} onClick={() => call('voice.createFromChapters', name, novel.chapters.slice(0, 30).map(c => c.path)).then(setV).catch(err)}>From my chapters</button>
            <button onClick={async () => { const files = await call('dialog.files', 'Sample texts', ['epub', 'txt', 'md', 'markdown', 'html', 'htm']); if (files.length) call('voice.createFromFiles', name, files).then(setV).catch(err); }}>From files…</button>
          </div>
          <details><summary>From pasted text</summary><textarea rows={6} value={paste} onChange={e => setPaste(e.target.value)} placeholder="Paste at least 1,500 words" /><button disabled={!paste.trim()} onClick={() => call('voice.createFromText', name, paste).then(x => { setV(x); setPaste(''); }).catch(err)}>Create</button></details>
        </div>
        <div>
          <h3>Profiles</h3>
          {!v.profiles.length && <p className="muted small">None yet.</p>}
          {v.profiles.map(p => (
            <div key={p.id} className={`profile ${p.id === v.active ? 'on' : ''}`}>
              <div className="row"><label className="check"><input type="radio" checked={p.id === v.active} onChange={() => call('voice.setActive', p.id).then(setV)} /> <b>{p.name}</b></label><span className="grow" /><span className="small muted">{fmt(p.sources.reduce((a, s) => a + s.words, 0))} words</span><button className="icon" onClick={() => confirm(`Delete ${p.name}?`) && call('voice.remove', p.id).then(setV)}>×</button></div>
              <div className="small muted">⌀ sentence {p.features.sentenceAvg.toFixed(1)} · dialogue {Math.round(p.features.dialogue)}% · one-liners {Math.round(p.features.oneLiners)}%</div>
              {describing?.id === p.id ? <pre className="live small">{describing.text || '…'}</pre> : p.description ? <details><summary>Voice description</summary><pre className="desc">{p.description}</pre></details> : null}
              <button className="link small" disabled={!!describing} onClick={() => describe(p.id)}>{p.description ? 'Describe again' : 'Describe this voice with AI'}</button>
            </div>
          ))}
        </div>
      </div>
      {active && <>
        <h3>Match a chapter against “{active.name}”</h3>
        <div className="row"><select value={compareWith} onChange={e => setCompareWith(e.target.value)}>{novel.chapters.map(c => <option key={c.path} value={c.path}>{c.title}</option>)}</select><button className="primary" onClick={compare}>Compare</button></div>
        {result && <div className="voice-result">
          <div className="score" style={{ '--s': result.score }}><b>{result.score}</b><span>/ 100</span></div>
          <table><thead><tr><th>Trait</th><th>This chapter</th><th>Voice</th><th /></tr></thead><tbody>
            {result.traits.map(t => <tr key={t.key} className={t.score < 0.5 ? 'off' : ''}><td>{t.label}</td><td>{t.you}</td><td>{t.target}</td><td className="small muted">{t.score < 0.6 ? `use ${t.direction}` : '✓'}</td></tr>)}
            <tr><td>Function-word fingerprint</td><td colSpan={2}>{result.functionWords}% similar</td><td /></tr>
          </tbody></table>
        </div>}
      </>}
    </section>
  );
}

function Lessons({ ctx }) {
  const [t, setT] = useState('');
  const [saved, setSaved] = useState(true);
  useEffect(() => { call('novel.lessons').then(setT); }, []);
  return (
    <section className="card">
      <h2>Standing lessons</h2>
      <p className="muted">Rules the writer follows in every chapter (the Notes desk adds to this list too). One per line.</p>
      <textarea rows={8} value={t} onChange={e => { setT(e.target.value); setSaved(false); }} placeholder="- Never open a chapter with weather.&#10;- Mina swears; Livia never does." />
      <button className="primary" disabled={saved} onClick={() => call('novel.lessons', t).then(() => setSaved(true))}>Save</button>
    </section>
  );
}

function Targets({ ctx }) {
  const { novel, refreshNovel } = ctx;
  const [s, setS] = useState(novel.settings);
  const num = (k, label) => <label key={k}>{label}<input type="number" value={s[k] ?? ''} onChange={e => setS({ ...s, [k]: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>;
  return (
    <section className="card">
      <h2>Targets for this novel</h2>
      <div className="grid4">
        {num('chapterMin', 'Chapter min words')}{num('chapterMax', 'Chapter max words')}{num('sentenceMin', 'Avg sentence min')}{num('sentenceMax', 'Avg sentence max')}
        {num('oneLinerMin', 'One-liner paragraphs min %')}{num('oneLinerMax', 'One-liner max %')}{num('interludeEvery', 'Interlude every N chapters (0 = never)')}{num('interludeMin', 'Interlude min words')}
      </div>
      <label className="check"><input type="checkbox" checked={s.revise !== false} onChange={e => setS({ ...s, revise: e.target.checked })} /> Revise every scene after drafting (better prose, roughly twice the usage)</label>
      <button className="primary" onClick={() => call('novel.settings', s).then(refreshNovel)}>Save targets</button>
    </section>
  );
}

export default function StyleLab({ ctx }) {
  return <div className="page"><h1>Style & voice</h1><Voice ctx={ctx} />{!CLAUDE_ONLY && <Suspense fallback={null}><VoiceLab ctx={ctx} /></Suspense>}<Lessons ctx={ctx} /><Targets ctx={ctx} /><Checks ctx={ctx} /></div>;
}
