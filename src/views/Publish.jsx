import { useEffect, useRef, useState } from 'react';
import { call, fmt } from '../api.js';
import { ReleasePlan, StubPlanner, Compliance } from './Release.jsx';
import { ChapterDoor } from '../components/Door.jsx';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FEEDBACK = [
  ['Royal Road', 'https://www.royalroad.com/my/fictions'], ['Scribble Hub', 'https://www.scribblehub.com/'], ['Wattpad', 'https://www.wattpad.com/'], ['AO3', 'https://archiveofourown.org/'], ['Reddit r/ProgressionFantasy', 'https://www.reddit.com/r/ProgressionFantasy/'],
];

function Feedback() {
  const [url, setUrl] = useState(FEEDBACK[0][1]);
  const [addr, setAddr] = useState(url);
  const wv = useRef(null);
  useEffect(() => {
    const w = wv.current; if (!w) return;
    const nav = e => setAddr(e.url);
    w.addEventListener('did-navigate', nav); w.addEventListener('did-navigate-in-page', nav);
    return () => { w.removeEventListener('did-navigate', nav); w.removeEventListener('did-navigate-in-page', nav); };
  }, []);
  const go = u => { const x = /^https?:\/\//.test(u) ? u : `https://${u}`; setUrl(x); setAddr(x); };
  return (
    <section className="card feedback">
      <div className="row wrap"><h2>Reader feedback</h2><span className="grow" />{FEEDBACK.map(([n, u]) => <button key={n} onClick={() => go(u)}>{n}</button>)}</div>
      <p className="muted small">Read comments and reviews without leaving Inkwright. You sign in to each site yourself; the sign-in stays in this browser only.</p>
      <div className="row"><button className="icon" onClick={() => wv.current?.goBack()}>←</button><button className="icon" onClick={() => wv.current?.reload()}>⟳</button><input className="grow" value={addr} onChange={e => setAddr(e.target.value)} onKeyDown={e => e.key === 'Enter' && go(addr)} /><button onClick={() => call('shell.open', addr)}>Open in browser</button></div>
      <webview ref={wv} src={url} partition="persist:feedback" style={{ width: '100%', height: '70vh', border: '1px solid var(--line)', borderRadius: 8 }} />
    </section>
  );
}

const pct = x => (x > 0 && x < 0.01 ? 'under 1%' : x > 0.99 && x < 1 ? 'over 99%' : `${Math.round(x * 100)}%`);
const chapterName = path => path.split('/').pop().replace(/\.md$/, '');

// Who wrote what (provenance, M4): the AI share per chapter and for the book, with the platform hints.
function AiDisclosure({ notify }) {
  const [s, setS] = useState(null);
  useEffect(() => { call('provenance.summary').then(setS).catch(() => setS({ chapters: [], book: { aiShare: 0, assisted: 0 }, hints: [] })); }, []);
  if (!s) return <p className="muted">Loading…</p>;
  return (
    <section className="card ai-disclosure" data-tour="ai-disclosure">
      <h2>AI disclosure</h2>
      <div className="stat-row">
        <div className="stat"><b>{pct(s.book.aiShare)}</b><span>of the book’s text came from AI</span></div>
        <div className="stat"><b>{pct(s.book.assisted)}</b><span>is your text edited by AI</span></div>
      </div>
      {s.hints.map((h, i) => <div key={i}><p className={h.level === 'warn' ? 'warn' : ''}><b>{h.platform}:</b> {h.text}</p>
        {h.note && <p className="small">Chapters with AI text: {h.chapters.map(chapterName).join(', ')}. <button className="small" onClick={() => navigator.clipboard.writeText(h.note).then(() => notify('Note copied. Paste it into the author’s note of each chapter.'))}>Copy the note</button></p>}</div>)}
      <table className="chapters-table"><thead><tr><th>Chapter</th><th>From AI</th><th>AI-edited</th><th>Models</th></tr></thead><tbody>
        {s.chapters.map(c => <tr key={c.path}><td><ChapterDoor path={c.path}>{chapterName(c.path)}</ChapterDoor>{c.uncertain && <span className="muted small" title="Changed outside Inkwright or written before Inkwright tracked it; the share is an estimate from History."> · estimate</span>}</td>
          <td>{pct(c.aiShare)}</td><td>{pct(c.assisted)}</td><td className="small">{c.models.join(', ')}</td></tr>)}
      </tbody></table>
      <p className="muted small">Counted per character: text the AI wrote (even after you edited it) counts as “from AI”, as KDP defines AI-generated; AI edits of your own words count as AI-edited (AI-assisted). Text you changed with another AI tool, such as Grammarly’s AI, is not in these numbers. This is information, not a ruling. Inkwright never posts anything for you.</p>
    </section>
  );
}

export default function Publish({ ctx }) {
  const { notify } = ctx;
  const [p, setP] = useState(null);
  const [platforms, setPlatforms] = useState({});
  const [platform, setPlatform] = useState(localStorage.getItem('platform') || 'royalroad');
  const [notes, setNotes] = useState(null);
  const [noteFor, setNoteFor] = useState(null);
  const [tab, setTab] = useState('schedule');
  const load = () => call('publish.plan').then(setP);
  const took = (/** @type {any} */ plan) => { setP(plan); ctx.refreshNovel(); };   // the status bar shows the buffer too
  // the tour opens the AI disclosure tab while it talks about it
  useEffect(() => {
    const onReveal = (/** @type {Event} */ e) => { const t = { 'ai-disclosure': 'ai', compliance: 'ai', 'release-health': 'release', 'release-tiers': 'release', 'stub-planner': 'kindle' }[/** @type {CustomEvent} */ (e).detail]; if (t) setTab(t); };
    window.addEventListener('tour:reveal', onReveal);
    return () => window.removeEventListener('tour:reveal', onReveal);
  }, []);
  useEffect(() => { load(); call('publish.platforms').then(setPlatforms); call('publish.notes').then(setNotes); }, []);
  if (!p) return <div className="page">Loading…</div>;
  const s = p.schedule;
  const copy = async rel => { try { const r = await call('publish.copy', rel, platform); notify(`Copied “${r.title}” (${fmt(r.words)} words) for ${platforms[platform]?.name}. ${r.tip}`); } catch (e) { notify(e.message, 'error'); } };
  const setDays = d => call('publish.schedule', { days: s.days.includes(d) ? s.days.filter(x => x !== d) : [...s.days, d].sort() }).then(took);
  const saveNotes = n => { setNotes(n); call('publish.notes', n); };

  return (
    <div className="page">
      <header className="page-head"><h1>Publish</h1>
        <div className="seg">{[['schedule', 'Schedule & copy'], ['release', 'Patreon & buffer'], ['kindle', 'Kindle exclusivity'], ['ai', 'AI disclosure & rules'], ['feedback', 'Reader feedback']].map(([t, l]) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{l}</button>)}</div>
      </header>
      {tab === 'feedback' ? <Feedback /> : tab === 'ai' ? <><AiDisclosure notify={notify} /><Compliance /></> : tab === 'release' ? <ReleasePlan notify={notify} onSaved={ctx.refreshNovel} /> : tab === 'kindle' ? <StubPlanner notify={notify} /> : <>
        <div className="stat-row">
          <div className="stat"><b>{p.buffer}</b><span>chapters in the buffer</span></div>
          <div className="stat"><b>{p.bufferWeeks}</b><span>weeks of buffer at {p.perWeek}/week{p.lastDate ? <><br />Lasts until {new Date(p.lastDate + 'T12:00').toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })}</> : ''}</span></div>
          <div className="stat"><b>{p.nextRelease ? new Date(p.nextRelease.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '–'}</b><span>next release</span></div>
          <div className="stat"><b>{fmt(Math.max(0, p.wordsToday.mine + p.wordsToday.outside))}</b><span>words today (goal {fmt(p.dailyGoal)})</span></div>
          <div className="stat"><b>{p.streak}</b><span>day streak</span></div>
        </div>
        <section className="card">
          <h2>Release schedule</h2>
          <div className="row wrap">{DAYS.map((d, i) => <label key={d} className={`day ${s.days.includes(i + 1) ? 'on' : ''}`}><input type="checkbox" checked={s.days.includes(i + 1)} onChange={() => setDays(i + 1)} />{d}</label>)}
            <label className="row">Chapters per release day<input type="number" min={1} max={5} value={s.perDay} onChange={e => call('publish.schedule', { perDay: Number(e.target.value) || 1 }).then(took)} style={{ width: 60 }} /></label>
            <label className="row">Daily word goal<input type="number" min={0} step={100} value={p.dailyGoal} onChange={e => call('publish.schedule', { dailyGoal: Number(e.target.value) || 0 }).then(took)} style={{ width: 90 }} /></label>
          </div>
          <div className="row wrap" style={{ marginTop: 10 }}><span>Suggested times between</span>{['from', 'to'].map(k => <input key={k} type="time" aria-label={k === 'from' ? 'Earliest time' : 'Latest time'} value={s.times[k] || ''} onChange={e => call('publish.schedule', { times: { ...s.times, [k]: e.target.value } }).then(took)} style={{ width: 140 }} />)}
            <span className="muted small">Another time each day, so that different readers see you among the new chapters. Leave one empty for no times. Inkwright posts nothing by itself.</span></div>
          {s.times.from && s.times.to && s.times.to < s.times.from && <p className="notice warn small" role="status">The latest time is before the earliest, so no times are suggested. They can’t go past midnight.</p>}
          {p.pace && <p className="notice warn small" role="status">{p.pace}</p>}
        </section>
        <section className="card">
          <div className="row"><h2>Chapters</h2><span className="grow" /><label className="row">Copy for<select value={platform} onChange={e => { setPlatform(e.target.value); localStorage.setItem('platform', e.target.value); }}>{Object.entries(platforms).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label>{platforms[platform] && <button onClick={() => call('shell.open', platforms[platform].url)}>Open {platforms[platform].name}</button>}</div>
          <table className="chapters-table"><thead><tr><th>Chapter</th><th>Words</th><th>Release</th><th /></tr></thead><tbody>
            {p.planned.map((c, i) => <tr key={c.path}><td><ChapterDoor path={c.path}>{c.name}</ChapterDoor></td><td>{fmt(c.words)}</td><td>{c.date ? new Date(c.date + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : ''}{c.time && <span className="muted" title="A suggestion. Pick any time you like."> {new Date(`2000-01-01T${c.time}`).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>}</td>
              <td className="row"><button className={i ? '' : 'primary'} onClick={() => copy(c.path)}>Copy</button><button onClick={() => call('publish.posted', c.path, true).then(took)}>Mark posted</button><button className="link" onClick={() => setNoteFor(c.path)}>Author’s note</button></td></tr>)}
            {p.posted.slice().reverse().map(c => <tr key={c.path} className="posted"><td><ChapterDoor path={c.path}>{c.name}</ChapterDoor></td><td /><td className="muted">posted {new Date(c.date).toLocaleDateString()}</td><td className="row"><button onClick={() => copy(c.path)}>Copy</button><button className="link" onClick={() => call('publish.posted', c.path, false).then(took)}>Unmark</button></td></tr>)}
          </tbody></table>
          {!p.planned.length && !p.posted.length && <p className="muted">No chapters yet.</p>}
        </section>
        {notes && <section className="card">
          <h2>Author’s notes</h2>
          <p className="muted small">Added above/below every chapter you copy (unless a chapter has its own).</p>
          <div className="grid2"><label>Before the chapter<textarea rows={3} value={notes.defaultBefore} onChange={e => saveNotes({ ...notes, defaultBefore: e.target.value })} /></label><label>After the chapter<textarea rows={3} value={notes.defaultAfter} onChange={e => saveNotes({ ...notes, defaultAfter: e.target.value })} placeholder="Thanks for reading! Patreon is 10 chapters ahead…" /></label></div>
        </section>}
        {noteFor && notes && <div className="modal" onClick={() => setNoteFor(null)}><div className="modal-body" onClick={e => e.stopPropagation()}>
          <header><h2>Author’s note: {noteFor.split('/').pop().replace(/\.md$/, '')}</h2><button className="icon" aria-label="Close" onClick={() => setNoteFor(null)}>×</button></header>
          {['before', 'after'].map(k => <label key={k}>{k === 'before' ? 'Before' : 'After'} (empty = default)<textarea rows={4} value={notes.chapters[noteFor]?.[k] ?? ''} onChange={e => saveNotes({ ...notes, chapters: { ...notes.chapters, [noteFor]: { ...(notes.chapters[noteFor] || {}), [k]: e.target.value || undefined } } })} /></label>)}
        </div></div>}
      </>}
    </div>
  );
}
