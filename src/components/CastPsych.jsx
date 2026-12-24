// The Cast view's Psychology tab (ADR 059, B4): types picked from the library, sliders for the dimensions, the
// profile in the author's words, and live realism checks (on by default, author's answer to E-B2, 17 Dec 2026). The
// checks are advice: any can be dismissed, and a supernatural cause turns warnings into notes.
import { useEffect, useMemo, useState } from 'react';
import { call } from '../api.js';
import Brainstorm from './Brainstorm.jsx';
import Sections, { Section } from './Sections.jsx';
import { PSYCH_GROUPS, PSYCH_TEXT, applyPreset, completeness, dimReading, dismiss, findItems, restoreDismissed, setCause, setDim, setText, toggleItem } from '../psych.js';

const BADGE = { clinical: 'clinical · rough description, not a diagnosis', 'research-trait': 'research', folk: 'folk idea', fiction: 'fiction type' };

const PARTS = [{ id: 'checks', title: 'Realism check' }, { id: 'types', title: 'Types' }, { id: 'dims', title: 'Dimensions' }, { id: 'cause', title: 'Cause' }, { id: 'profile', title: 'Profile' }, { id: 'writer', title: 'What the writer gets' }];

/** @param {{ d: any, edit: (patch: any) => void, lib: { items: any[], presets: any[] }, ctx: any, saved: boolean }} props */
export default function CastPsych({ d, edit, lib, ctx, saved }) {
  const p = d.psych || {};
  const byId = useMemo(() => new Map(lib.items.map(it => [it.id, it])), [lib]);
  const kindOf = (/** @type {string} */ id) => byId.get(id)?.kind;
  const set = (/** @type {any} */ next) => edit({ psych: next });
  const [group, setGroup] = useState('fiction');
  const [q, setQ] = useState('');
  const [checks, setChecks] = useState(/** @type {any[] | null} */ (null));
  const [failed, setFailed] = useState('');
  const [portrayal, setPortrayal] = useState('');
  const [bs, setBs] = useState(/** @type {{ part: string, card: any } | null} */ (null));

  // live checks: a short pause after each change, like the stat preview
  useEffect(() => {
    const t = setTimeout(() => {
      call('cast.checkPsych', d).then(r => { setChecks(r.checks); setFailed(''); }).catch(e => setFailed(e.message));
      call('cast.portrayal', d).then(setPortrayal).catch(() => setPortrayal(''));
    }, 150);
    return () => clearTimeout(t);
  }, [d]);

  const ids = p.ids || [];
  const chosen = ids.map(id => byId.get(id)).filter(Boolean);
  const done = completeness(p, kindOf);
  const dims = lib.items.filter(it => it.kind === 'dimension');
  const shown = findItems(lib.items, group, q, ids);
  const supernatural = p.cause?.kind === 'supernatural';

  return (
    <div className="cast-psych">
      <section className="psych-meter" aria-label="Profile completeness">
        <div className="row"><b>{done.filled} of {done.total} parts filled</b>
          <meter min={0} max={done.total} value={done.filled} aria-label={`${done.filled} of ${done.total} profile parts filled`} className="grow" /></div>
        {done.filled < done.total && <p className="muted small">Still empty: {done.parts.filter(x => !x.filled).map(x => x.label).join(', ')}.</p>}
      </section>

      <Sections page="cast.psychology" label="Parts of the psychology" parts={PARTS} level="h4">
      <Section id="checks" note={checks?.length ? `${checks.length} to look at` : ''}><div className="psych-checks" aria-live="polite">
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
      </div></Section>

      <Section id="types" className="cast-form" note={chosen.length ? `${chosen.length} chosen` : ''}>
      <div className="row">
        <label className="grow">Start from a story type
          <select value="" onChange={e => { const pr = lib.presets.find(x => x.id === e.target.value); if (pr) set(applyPreset(p, pr, kindOf)); }}>
            <option value="">Pick a hero or villain type…</option>
            {['protagonist', 'antagonist'].map(k => <optgroup key={k} label={k === 'protagonist' ? 'Heroes' : 'Opposition'}>
              {lib.presets.filter(x => x.kind === k).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>)}
          </select></label>
      </div>
      <p className="muted small">Adds that type's usual psychology. Nothing you already set is overwritten.</p>

      <div role="group" aria-label="Chosen types">
        <h5>Chosen</h5>
        {!chosen.length && <p className="muted small">Nothing yet. Pick types below.</p>}
        <ul className="psych-chosen">{chosen.map(it => <li key={it.id}>
          <b>{it.name}</b> <span className={`tag${it.realism === 'clinical' ? ' clinical' : ''}`}>{BADGE[/** @type {keyof typeof BADGE} */ (it.realism)] || it.realism}</span>
          <button className="icon small" aria-label={`Remove ${it.name}`} onClick={() => set(toggleItem(p, it.id, it.kind, kindOf))}>×</button>
          <div className="small">{it.summary}</div>
          {it.portrayalNotes && <div className="small muted">{it.portrayalNotes}</div>}
          {it.realAnalogues?.length > 0 && <div className="small muted">In reality: {it.realAnalogues.map((/** @type {string} */ a) => byId.get(a)?.name || a).join(', ')}.</div>}
        </li>)}</ul>
      </div>

      <div role="group" aria-label="Pick types">
        <div className="tabs psych-groups" role="tablist" aria-label="Kinds of type">
          {PSYCH_GROUPS.map(g => <button key={g.kind} role="tab" aria-selected={group === g.kind} className={group === g.kind ? 'on' : ''} onClick={() => setGroup(g.kind)}>{g.label}</button>)}
        </div>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name or description" aria-label="Search psychology types" />
        {group === 'condition' && <p className="small warn">Rough descriptions for fiction, not a diagnosis.</p>}
        <div className="cast-chips">
          {shown.map(it => <button key={it.id} className={`chip${ids.includes(it.id) ? ' on' : ''}`} aria-pressed={ids.includes(it.id)} title={it.summary} onClick={() => set(toggleItem(p, it.id, it.kind, kindOf))}>{it.name}</button>)}
          {!shown.length && <span className="muted small">Nothing matches.</span>}
        </div>
      </div>
      </Section>

      <Section id="dims" className="cast-form" note={`${dims.filter(x => p.dims?.[x.id] !== undefined).length} of ${dims.length} set`}>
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
      </Section>

      <Section id="cause" className="cast-form">
        <label className="check"><input type="checkbox" checked={supernatural} onChange={e => set(setCause(p, e.target.checked ? 'supernatural' : 'natural'))} /> A supernatural cause explains an unusual mix (a curse, a soul overlay, a System effect)</label>
        {supernatural && <label>What causes it<input value={p.cause?.note || ''} onChange={e => set(setCause(p, 'supernatural', e.target.value))} placeholder="e.g. a demon soul fused with a human body" /></label>}
      </Section>

      <Section id="profile" className="cast-form" note="in your words">
        {PSYCH_TEXT.map(t => <div key={t.key} className="psych-part">
          <label>{t.label}
            <textarea rows={3} value={p.text?.[t.key] || ''} onChange={e => set(setText(p, t.key, e.target.value))} placeholder={t.hint} /></label>
          {!p.text?.[t.key]?.trim() && bs?.part !== t.key && <button className="link small" onClick={() => call('cast.brainstormCard', d, t.key).then(card => setBs({ part: t.key, card })).catch(e => ctx.notify(e.message, 'error'))}>Brainstorm this</button>}
          {bs?.part === t.key && <div className="psych-brainstorm">
            <Brainstorm ctx={ctx} card={bs.card} onActive={() => {}} onApply={v => { set(setText(p, t.key, v)); setBs(null); }} />
            <button className="link small" onClick={() => setBs(null)}>Close the brainstorm</button>
          </div>}
        </div>)}
      </Section>

      <Section id="writer" className="cast-form">
        {portrayal ? <pre className="cast-block psych-card">{portrayal}</pre> : <p className="muted small">Nothing yet: pick types or write the profile.</p>}
        <p className="muted small">This card goes into the scene prompt whenever {d.name} is in the scene (up to 250 tokens). Saving the sheet also puts the full profile into {d.name}&apos;s codex entry.</p>
        <div className="row">
          <button className="small" disabled={!saved || !portrayal} title={saved ? '' : 'Save the sheet first'} onClick={() => call('cast.seedBible', d.id).then(f => ctx.notify(f.length ? `Filled in the Story Bible: ${f.join(', ')}.` : 'Nothing to fill: those Story Bible fields already have text.', f.length ? 'ok' : undefined)).catch(e => ctx.notify(e.message, 'error'))}>Fill empty Story Bible fields</button>
          <span className="muted small">Personality, voice, want, need, wound, never and arc, only where they are empty. Write “Want: …” lines in Core to fill want, need, wound and never.</span>
        </div>
      </Section>
      </Sections>
    </div>
  );
}
