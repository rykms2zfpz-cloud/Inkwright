// The Cast view's Psychology tab (ADR 059, B4): types picked from the library, sliders for the dimensions, the
// profile in the author's words, and live realism checks (on by default, author's answer to E-B2, 17 Dec 2026). The
// checks are advice: any can be dismissed, and a supernatural cause turns warnings into notes.
import { useEffect, useMemo, useState } from 'react';
import { call } from '../api.js';
import { PSYCH_GROUPS, PSYCH_TEXT, applyPreset, completeness, dimReading, dismiss, findItems, restoreDismissed, setCause, setDim, setText, toggleItem } from '../psych.js';

const BADGE = { clinical: 'clinical · rough description, not a diagnosis', 'research-trait': 'research', folk: 'folk idea', fiction: 'fiction type' };

/** @param {{ d: any, edit: (patch: any) => void, lib: { items: any[], presets: any[] } }} props */
export default function CastPsych({ d, edit, lib }) {
  const p = d.psych || {};
  const byId = useMemo(() => new Map(lib.items.map(it => [it.id, it])), [lib]);
  const kindOf = (/** @type {string} */ id) => byId.get(id)?.kind;
  const set = (/** @type {any} */ next) => edit({ psych: next });
  const [group, setGroup] = useState('fiction');
  const [q, setQ] = useState('');
  const [checks, setChecks] = useState(/** @type {any[] | null} */ (null));
  const [failed, setFailed] = useState('');

  // live checks: a short pause after each change, like the stat preview
  useEffect(() => {
    const t = setTimeout(() => call('cast.checkPsych', d).then(r => { setChecks(r.checks); setFailed(''); }).catch(e => setFailed(e.message)), 150);
    return () => clearTimeout(t);
  }, [d]);

  const ids = p.ids || [];
  const chosen = ids.map(id => byId.get(id)).filter(Boolean);
  const done = completeness(p, kindOf);
  const dims = lib.items.filter(it => it.kind === 'dimension');
  const shown = findItems(lib.items, group, q, ids);
  const supernatural = p.cause?.kind === 'supernatural';

  return (
    <div className="cast-form cast-psych">
      <section className="psych-meter" aria-label="Profile completeness">
        <div className="row"><b>{done.filled} of {done.total} parts filled</b>
          <meter min={0} max={done.total} value={done.filled} aria-label={`${done.filled} of ${done.total} profile parts filled`} className="grow" /></div>
        {done.filled < done.total && <p className="muted small">Still empty: {done.parts.filter(x => !x.filled).map(x => x.label).join(', ')}.</p>}
      </section>

      <section className="psych-checks" aria-label="Realism check" aria-live="polite">
        <h4>Realism check</h4>
        {failed && <p className="warn small">{failed}</p>}
        {checks && !checks.length && <p className="muted small">Nothing unusual in this combination.</p>}
        {checks?.map(c => <div key={c.id} className={`psych-check ${c.severity}`} data-check={c.id}>
          <div className="row"><span className={`tag ${c.severity}`}>{c.severity === 'warn' ? 'Unlikely in reality' : 'Note'}</span>
            <b className="grow">{c.message}</b>
            <button className="small" onClick={() => set(dismiss(p, c.id))} aria-label={`Dismiss: ${c.message}`}>Keep it anyway</button></div>
          {c.message !== c.why && <p className="small">{c.why}</p>}
          {c.explainedBy && <p className="small muted">Explained by: {c.explainedBy}.</p>}
          {c.suggest?.length > 0 && <ul className="small">{c.suggest.map((/** @type {string} */ s) => <li key={s}>{s}</li>)}</ul>}
        </div>)}
        {(p.dismissed || []).length > 0 && <button className="link small" onClick={() => set(restoreDismissed(p))}>Show {p.dismissed.length} kept combination{p.dismissed.length === 1 ? '' : 's'} again</button>}
        <p className="muted small">Advice only: an unusual mix can be the point of the story.</p>
      </section>

      <div className="row">
        <label className="grow">Start from a story type
          <select value="" onChange={e => { const pr = lib.presets.find(x => x.id === e.target.value); if (pr) set(applyPreset(p, pr, kindOf)); }}>
            <option value="">Pick a hero or villain type…</option>
            {['protagonist', 'antagonist'].map(k => <optgroup key={k} label={k === 'protagonist' ? 'Heroes' : 'Opposition'}>
              {lib.presets.filter(x => x.kind === k).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
          </select></label>
      </div>
      <p className="muted small">Adds that type's usual psychology. Nothing you already set is overwritten.</p>

      <section aria-label="Chosen types">
        <h4>Chosen</h4>
        {!chosen.length && <p className="muted small">Nothing yet. Pick types below.</p>}
        <ul className="psych-chosen">{chosen.map(it => <li key={it.id}>
          <b>{it.name}</b> <span className={`tag${it.realism === 'clinical' ? ' clinical' : ''}`}>{BADGE[/** @type {keyof typeof BADGE} */ (it.realism)] || it.realism}</span>
          <button className="icon small" aria-label={`Remove ${it.name}`} onClick={() => set(toggleItem(p, it.id, it.kind, kindOf))}>×</button>
          <div className="small">{it.summary}</div>
          {it.portrayalNotes && <div className="small muted">{it.portrayalNotes}</div>}
          {it.realAnalogues?.length > 0 && <div className="small muted">In reality: {it.realAnalogues.map((/** @type {string} */ a) => byId.get(a)?.name || a).join(', ')}.</div>}
        </li>)}</ul>
      </section>

      <section aria-label="Pick types">
        <div className="tabs psych-groups" role="tablist" aria-label="Kinds of type">
          {PSYCH_GROUPS.map(g => <button key={g.kind} role="tab" aria-selected={group === g.kind} className={group === g.kind ? 'on' : ''} onClick={() => setGroup(g.kind)}>{g.label}</button>)}
        </div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or description" aria-label="Search psychology types" />
        {group === 'condition' && <p className="small warn">Rough descriptions for fiction, not a diagnosis.</p>}
        <div className="cast-chips">
          {shown.map(it => <button key={it.id} className={`chip${ids.includes(it.id) ? ' on' : ''}`} aria-pressed={ids.includes(it.id)} title={it.summary} onClick={() => set(toggleItem(p, it.id, it.kind, kindOf))}>{it.name}</button>)}
          {!shown.length && <span className="muted small">Nothing matches.</span>}
        </div>
      </section>

      <section aria-label="Dimensions">
        <h4>Dimensions</h4>
        {dims.map(dim => {
          const v = p.dims?.[dim.id];
          return <div key={dim.id} className="psych-dim" data-dim={dim.id}>
            <div className="row">
              <label className="grow">{dim.name}
                <input type="range" min={0} max={100} value={v ?? 50} className={v === undefined ? 'unset' : ''} onChange={e => set(setDim(p, dim.id, Number(e.target.value)))} aria-valuetext={v === undefined ? 'not set' : String(v)} /></label>
              <b style={{ minWidth: 34 }}>{v ?? '–'}</b>
              <button className="small" disabled={v === undefined} onClick={() => set(setDim(p, dim.id, undefined))} aria-label={`Clear ${dim.name}`}>Clear</button>
            </div>
            <span className="muted small">{dimReading(dim, v)}</span>
          </div>;
        })}
      </section>

      <section aria-label="Cause">
        <h4>Cause</h4>
        <label className="check"><input type="checkbox" checked={supernatural} onChange={e => set(setCause(p, e.target.checked ? 'supernatural' : 'natural'))} /> A supernatural cause explains an unusual mix (a curse, a soul overlay, a System effect)</label>
        {supernatural && <label>What causes it<input value={p.cause?.note || ''} onChange={e => set(setCause(p, 'supernatural', e.target.value))} placeholder="e.g. a demon soul fused with a human body" /></label>}
      </section>

      <section aria-label="Profile in your words">
        <h4>Profile</h4>
        {PSYCH_TEXT.map(t => <label key={t.key}>{t.label}
          <textarea rows={3} value={p.text?.[t.key] || ''} onChange={e => set(setText(p, t.key, e.target.value))} placeholder={t.hint} /></label>)}
      </section>
    </div>
  );
}
