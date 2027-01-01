// Publishing v2 (M10, ADR 021): Patreon tiers and buffer health, the stats import, the Stub Planner for KDP Select
// (Kindle+) and the compliance helper. Nothing here posts anything; it plans and explains.
import { useEffect, useState } from 'react';
import { call, fmt } from '../api.js';

const day = d => (d ? new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '–');

/** @param {{ notify: (m: string, k?: string) => void, onSaved?: () => void }} p */
export function ReleasePlan({ notify, onSaved }) {
  const [s, setS] = useState(null);
  const [tiers, setTiers] = useState([]);
  const [stats, setStats] = useState(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount
  useEffect(() => { call('release.state').then(r => { setS(r); setTiers(r.tierSettings); }).catch(e => notify(e.message, 'error')); }, []);
  if (!s) return <><section className="card health" data-tour="release-health"><h2>Buffer health</h2><p className="muted">Loading…</p></section><section className="card" data-tour="release-tiers"><h2>Patreon tiers</h2></section></>;   // the tour finds the cards at once
  const save = t => { setTiers(t); call('release.tiers', t).then(r => { setS(r); onSaved(); }).catch(e => notify(e.message, 'error')); };
  const importCsv = async () => {
    const [f] = await call('dialog.files', 'Stats export (CSV)', ['csv', 'txt']);
    if (f) call('release.stats', f).then(setStats).catch(e => notify(e.message, 'error'));
  };
  const h = s.health;
  return (
    <>
      <section className={`card health ${h.level}`} data-tour="release-health">
        <h2>Buffer health</h2>
        <p className={h.level === 'ok' ? '' : 'warn'} role={h.level === 'ok' ? undefined : 'alert'}><b>{h.level === 'ok' ? 'Healthy.' : h.level === 'low' ? 'Running low.' : 'Promise broken.'}</b> {h.message}</p>
      </section>
      <section className="card" data-tour="release-tiers">
        <h2>Patreon tiers</h2>
        <p className="muted small">Patrons read ahead of the public release. A tier that is 5 chapters ahead gets chapter 15 on the day chapter 10 goes public.</p>
        {tiers.map((t, i) => <div key={i} className="row">
          <input aria-label={`Tier ${i + 1} name`} style={{ width: 220, flex: "none" }} value={t.name} onChange={e => setTiers(tiers.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} onBlur={() => save(tiers)} />
          <label className="row">chapters ahead<input type="number" min={1} max={50} aria-label={`Tier ${i + 1} chapters ahead`} value={t.ahead} onChange={e => save(tiers.map((x, k) => (k === i ? { ...x, ahead: Number(e.target.value) || 1 } : x)))} style={{ width: 60 }} /></label>
          <button className="link" onClick={() => save(tiers.filter((_, k) => k !== i))}>Remove</button>
        </div>)}
        <button onClick={() => save([...tiers, { name: `Tier ${tiers.length + 1}`, ahead: (tiers[tiers.length - 1]?.ahead || 0) + 5 }])}>Add a tier</button>
        {s.tiers.map(t => <div key={t.name} className="tier">
          <h3>{t.name} · {t.ahead} ahead</h3>
          {t.dueNow.length > 0 && <p className="small">Should be on Patreon now: {t.dueNow.map(c => c.name).join(', ')}</p>}
          <table className="chapters-table"><thead><tr><th>Date</th><th>Post to {t.name}</th></tr></thead><tbody>
            {t.schedule.slice(0, 8).map(r => <tr key={r.path}><td>{day(r.date)}</td><td>{r.name}</td></tr>)}
          </tbody></table>
          {!t.schedule.length && <p className="muted small">No written chapter is that far ahead yet.</p>}
        </div>)}
        {s.notices.readers && <div className="notices" role="group" aria-label="Texts to paste">
          <h3>Texts to paste</h3>
          {[{ who: 'For your public readers, under a chapter', text: s.notices.readers }, ...s.notices.patrons.map(n => ({ who: `For ${n.name}, ${day(n.date)}`, text: n.text }))].map((n, i) => <div key={i}>
            <div className="row"><span className="small">{n.who}</span><span className="grow" /><button className="small" aria-label={`Copy: ${n.who}`} onClick={() => navigator.clipboard.writeText(n.text).then(() => notify('Copied.'), e => notify(e.message, 'error'))}>Copy</button></div>
            <blockquote className="notice">{n.text}</blockquote></div>)}
        </div>}
      </section>
      <section className="card">
        <div className="row"><h2>Reader numbers</h2><span className="grow" /><button onClick={importCsv}>Import stats (CSV)…</button></div>
        <p className="muted small">Export your stats from Royal Road, Patreon or any site as CSV (one row per day). Inkwright compares the days you posted with the other days. The file stays on this PC.</p>
        {stats && <div className="stats-result"><p><b>{stats.file}:</b> {stats.message}</p>
          <div className="bars" aria-hidden="true">{stats.days.slice(-60).map(d => <span key={d.day} title={`${d.day}: ${fmt(d.value)}`} className={d.release ? 'release' : ''} style={{ height: `${Math.max(2, (d.value / Math.max(...stats.days.map(x => x.value), 1)) * 100)}%` }} />)}</div></div>}
      </section>
    </>
  );
}

/** @param {{ notify: (m: string, k?: string) => void }} p */
export function StubPlanner({ notify }) {
  const [s, setS] = useState(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount
  useEffect(() => { call('release.state').then(setS).catch(e => notify(e.message, 'error')); }, []);
  if (!s) return <section className="card stub" data-tour="stub-planner"><h2>Stub Planner: going exclusive with Kindle</h2><p className="muted">Loading…</p></section>;
  const st = s.stub, p = s.stubPlan;
  const set = patch => call('release.stub', patch).then(setS).catch(e => notify(e.message, 'error'));
  const copyNotice = async () => { await navigator.clipboard.writeText(p.notice); notify('Stub notice copied. Paste it into the first chapter you take down.'); };
  return (
    <section className="card stub" data-tour="stub-planner">
      <h2>Stub Planner: going exclusive with Kindle</h2>
      <p className="muted small">To put a book into KDP Select (Kindle+), its eBook must be exclusive to Kindle. If the book’s chapters are on Royal Road or elsewhere, they come down (“stubbing”). This plans it; you do the unpublishing yourself.</p>
      <p className="warn small" role="note">{p.warning}</p>
      <div className="row wrap">
        <label className="row">Book: chapters<input type="number" min={1} aria-label="First chapter of the book" value={st.from} onChange={e => set({ from: Number(e.target.value) || 1 })} style={{ width: 60 }} /></label>
        <label className="row">to<input type="number" min={1} aria-label="Last chapter of the book" value={st.to} onChange={e => set({ to: Number(e.target.value) || 1 })} style={{ width: 60 }} /></label>
        <label className="row">Keep up as a sample (% of words)<input type="number" min={0} max={50} aria-label="Sample share" value={st.samplePct} onChange={e => set({ samplePct: Number(e.target.value) || 0 })} style={{ width: 60 }} /></label>
        <label className="row">Enrolled on<input type="date" aria-label="KDP Select enrollment date" value={st.enrolled || ''} onChange={e => set({ enrolled: e.target.value })} /></label>
      </div>
      <label>Amazon link for the notice<input value={st.link} placeholder="https://www.amazon.com/dp/…" onChange={e => setS({ ...s, stub: { ...st, link: e.target.value } })} onBlur={e => set({ link: e.target.value })} /></label>
      <div className="stat-row">
        <div className="stat"><b>{p.keep.length}</b><span>chapters stay up ({p.keptPct}% of {fmt(p.totalWords)} words)</span></div>
        <div className="stat"><b>{p.unpublish.length}</b><span>chapters to take down</span></div>
      </div>
      {p.unpublish.length > 0 && <p className="small"><b>Take down:</b> {p.unpublish[0].name} to {p.unpublish[p.unpublish.length - 1].name}</p>}
      <h3>Stub notice</h3>
      <blockquote className="notice">{p.notice}</blockquote>
      <button onClick={copyNotice}>Copy notice</button>
      {p.terms.length > 0 && <><h3>KDP Select terms</h3>
        <p className="muted small">Each term is 90 days and renews by itself. To leave, turn off automatic renewal in KDP before the term ends (Bookshelf › … › Manage KDP Select).</p>
        <table className="chapters-table"><thead><tr><th>Term</th><th>Ends</th><th>Decide by</th></tr></thead><tbody>
          {p.terms.map((t, i) => <tr key={t.start}><td>{i + 1}: {day(t.start)}</td><td>{day(t.end)}</td><td>{day(t.remind)}</td></tr>)}
        </tbody></table></>}
    </section>
  );
}

export function Compliance() {
  const [s, setS] = useState(null);
  useEffect(() => { call('release.state').then(setS).catch(() => setS(null)); }, []);
  if (!s) return <section className="card compliance" data-tour="compliance"><h2>Platform rules</h2><p className="muted">Loading…</p></section>;
  const c = s.compliance;
  return (
    <section className="card compliance" data-tour="compliance">
      <h2>Platform rules</h2>
      <div className="stat-row">
        <div className="stat"><b>{c.explicitChapters}</b><span>explicit chapters</span></div>
        <div className="stat"><b>{Math.round(c.explicitWordShare * 100)}%</b><span>of the words are in explicit chapters</span></div>
      </div>
      {c.notes.map((n, i) => <p key={i} className={n.level === 'warn' ? 'warn' : ''}><b>{n.platform}:</b> {n.text}</p>)}
      <details><summary>What Inkwright assumes about each platform (checked {s.rules.checked})</summary>
        <p className="muted small">{s.rules.note}</p>
        {Object.values(s.rules.platforms).map((/** @type {any} */ p) => <div key={p.name}><h3>{p.name} <button className="link" onClick={() => call('shell.open', p.verify)}>Check on the site</button></h3>
          <ul>{p.rules.map((/** @type {string} */ r, i) => <li key={i}>{r}</li>)}</ul></div>)}
      </details>
    </section>
  );
}
