import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { call } from '../api.js';
import BibleExport from '../components/BibleExport.jsx';
import Numbers from '../components/Numbers.jsx';
import { onFlush } from '../flush.js';
import { addEntry, editEntry, moveEntry, PARTS, removeEntry, setOpposed } from '../powers.js';
import { checkSystem } from '../powersCheck.js';
import { useUndone } from '../undo.js';
const PowerGraph = lazy(() => import('../components/PowerGraph.jsx'));

const STATS = [['STR', 'Strength'], ['AGI', 'Agility'], ['VIT', 'Vitality'], ['INT', 'Intelligence'], ['WIS', 'Wisdom'], ['PER', 'Perception'], ['CHA', 'Charisma'], ['MAN', 'Mana']];
const TABS = [['overview', 'Overview'], ...PARTS.map(p => [p.id, p.title]), ['growth', 'Growth and costs'], ['numbers', 'Levels and loot'], ['graph', 'Picture'], ['check', 'Check']];

/**
 * The novel's power system (Builders M14 item 8, ADR 074): started from one or more templates, then edited in tabs. It
 * is saved while the author types, like a page.
 * @param {{ ctx: any }} props
 */
export default function Powers({ ctx }) {
  const { notify } = ctx;
  const [st, setSt] = useState(/** @type {any} */ (null));       // { problem, templates, suggested }
  const [sys, setSys] = useState(/** @type {any} */ (null));
  const [tab, setTab] = useState('overview');
  const [at, setAt] = useState(-1);   // the entry to open when a tab is reached from the picture or the check
  const [starting, setStarting] = useState(false);
  const [saved, setSaved] = useState(true);
  const [exporting, setExporting] = useState(false);
  const pending = useRef(/** @type {any} */ (null));
  const timer = useRef(/** @type {any} */ (null));

  useEffect(() => { call('powers.state').then(s => { setSt(s); setSys(s.system); }).catch(e => notify(e.message, 'error')); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useUndone(() => call('powers.state').then(s => { setSt(s); setSys(s.system); setAt(-1); }).catch(e => notify(e.message, 'error')));
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const s = pending.current;
    if (!s) return;
    pending.current = null;
    try { await call('powers.save', s); if (!pending.current) setSaved(true); } catch (e) { pending.current ||= s; notify(/** @type {Error} */ (e).message, 'error'); }
  }, [notify]);
  useEffect(() => { const off = onFlush(flush); return () => { off(); flush(); }; }, [flush]);
  const change = (/** @type {any} */ s) => { setSys(s); setSaved(false); pending.current = s; clearTimeout(timer.current); timer.current = setTimeout(flush, 600); };

  const findings = useMemo(() => (sys && st ? checkSystem(sys, st.templates) : []), [sys, st]);
  const open = useCallback((/** @type {string} */ part, /** @type {number} */ index = -1) => { setAt(index); setTab(part); }, []);

  const start = async (/** @type {string[]} */ ids, /** @type {string} */ ladder) => {
    if (sys && !window.confirm('Replace your power system with the templates you picked? A copy of yours goes to the novel\'s backups.')) return;
    await flush();
    call('powers.start', { ids, ladder, replace: !!sys }).then(s => { setSys(s); setSaved(true); setStarting(false); setTab('overview'); }).catch(e => notify(e.message, 'error'));
  };

  if (!st) return <div className="page powers" data-tour="powers"><h1>Power system</h1><p className="muted">Loading…</p></div>;
  const part = PARTS.find(p => p.id === tab);
  return (
    <div className="page powers" data-tour="powers">
      <header className="page-head"><h1>Power system</h1>
        {sys && <div className="row"><span className="muted small" role="status">{saved ? 'Saved' : 'Saving…'}</span>
          <button className="small" onClick={() => flush().then(() => setExporting(true))}>Export to Story Bible…</button>
          <button className="small" aria-expanded={starting} onClick={() => setStarting(!starting)}>{starting ? 'Back to my system' : 'Start again from templates…'}</button></div>}
      </header>
      {exporting && <BibleExport ctx={ctx} onClose={() => setExporting(false)} />}
      {st.problem && !sys && <p className="warn">{st.problem}</p>}
      {st.locked ? null
        : !sys || starting ? <Start st={st} onStart={start} /> : <div className="cast-sheet">
          <div className="tabs" role="tablist" aria-label="Parts of the power system">
            {TABS.map(([id, label]) => <button key={id} role="tab" id={`powers-tab-${id}`} aria-controls="powers-panel" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => open(id)}>{label}{Array.isArray(sys[id]) ? ` (${sys[id].length})` : id === 'check' && findings.length ? ` (${findings.length})` : ''}</button>)}
          </div>
          <div className="cast-panel" role="tabpanel" id="powers-panel" aria-labelledby={`powers-tab-${tab}`}>
            {part ? <Entries key={part.id} at={at} part={part} sys={sys} change={change} />
              : tab === 'graph' ? <Suspense fallback={<p className="muted">Loading…</p>}><PowerGraph sys={sys} findings={findings} onOpen={open} /></Suspense>
              : tab === 'check' ? <Check findings={findings} onOpen={open} />
              : tab === 'numbers' ? <Numbers sys={sys} change={change} ctx={ctx} />
              : tab === 'growth' ? <Growth sys={sys} change={change} /> : <Overview sys={sys} change={change} names={Object.fromEntries(st.templates.map((/** @type {any} */ t) => [t.id, t.name]))} />}
          </div>
        </div>}
    </div>
  );
}

/** Pick the templates to start from, and whose ranks to use. @param {{ st: any, onStart: (ids: string[], ladder: string) => void }} props */
function Start({ st, onStart }) {
  const [ids, setIds] = useState(/** @type {string[]} */ (st.suggested));
  const [ladder, setLadder] = useState('');
  const templates = [...st.templates].sort((a, b) => Number(st.suggested.includes(b.id)) - Number(st.suggested.includes(a.id)));
  const picked = ids.map(id => templates.find(t => t.id === id)).filter(Boolean);
  const own = picked.some(p => p.id === ladder) ? ladder : picked[0]?.id || '';
  const fits = new Set(picked.flatMap(p => p.combinesWellWith));
  return (
    <section aria-label="Start from templates">
      <p>How does power work in your world? Pick a template, or several to combine: for example a LitRPG System on top of cultivation. You get your own copy and can change everything.</p>
      <div className="powers-cards" role="group" aria-label="Templates">
        {templates.map(t => (
          <button key={t.id} className={`setup-card${ids.includes(t.id) ? ' on' : ''}`} aria-pressed={ids.includes(t.id)} onClick={() => setIds(ids.includes(t.id) ? ids.filter(x => x !== t.id) : [...ids, t.id])}>
            <b>{t.name}</b>{st.suggested.includes(t.id) ? <span className="tag">from your story setup</span> : fits.has(t.id) && !ids.includes(t.id) ? <span className="tag">goes well with your pick</span> : null}
            <span className="small">{t.summary}</span>
            <span className="muted small">{t.ranks.join(' → ')}</span>
          </button>
        ))}
      </div>
      {picked.length > 1 && <label>Whose ranks? A character climbs one ladder.
        <select value={own} onChange={e => setLadder(e.target.value)}>{picked.map(p => <option key={p.id} value={p.id}>{p.name}: {p.ranks.join(' → ')}</option>)}</select>
      </label>}
      <button className="primary" disabled={!picked.length} onClick={() => onStart(ids, own)}>{picked.length ? `Start with ${picked.map(p => p.name).join(' + ')}` : 'Pick a template'}</button>
    </section>
  );
}

/** One field of an entry. @param {{ kind: string, label: string, value: any, onChange: (v: any) => void }} props */
function Field({ kind, label, value, onChange }) {
  if (kind === 'rule') return <label>{label}<select value={value} onChange={e => onChange(e.target.value)}><option value="hard">Hard: never broken</option><option value="soft">Soft: can be broken at a price</option></select></label>;
  if (kind === 'stat') return <label>{label}<select value={value} onChange={e => onChange(e.target.value)}>{STATS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>;
  if (kind === 'number') return <label>{label}<input type="number" min={0.1} step="any" defaultValue={value ?? 1} onChange={e => { const v = Number(e.target.value); if (v > 0) onChange(v); }} style={{ width: 110 }} /></label>;
  if (kind === 'text') return <label>{label}<input value={value || ''} onChange={e => onChange(e.target.value)} /></label>;
  const lines = kind === 'lines';
  return <label>{label}<textarea rows={lines ? 4 : 2} value={lines ? (value || []).join('\n') : value || ''} onChange={e => onChange(lines ? e.target.value.split('\n') : e.target.value)} /></label>;
}

/** The entries of one part, each folded to its name. @param {{ part: any, at: number, sys: any, change: (s: any) => void }} props */
function Entries({ part, at, sys, change }) {
  const [open, setOpen] = useState(at);
  const list = sys[part.id];
  const nameOf = (/** @type {any} */ e) => (part.id === 'rules' ? e.text : part.id === 'statLinks' ? `${STATS.find(s => s[0] === e.stat)?.[1]}: ${e.effect}` : e.name) || `Unnamed ${part.one}`;
  const move = (/** @type {number} */ i, /** @type {number} */ by) => { change(moveEntry(sys, part.id, i, by)); if (open === i) setOpen(i + by); else if (open === i + by) setOpen(i); };
  return (
    <div className="powers-list">
      <p className="muted small">{part.hint}</p>
      {!list.length && <p className="muted">None yet.</p>}
      {list.map((/** @type {any} */ e, /** @type {number} */ i) => (
        <div key={e.id || i} className="powers-entry">
          <div className="row">
            {part.ordered && <>
              <button className="icon small" aria-label={`Move ${nameOf(e)} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button className="icon small" aria-label={`Move ${nameOf(e)} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)}>↓</button></>}
            <button className="link grow powers-name" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>{part.ordered ? `${i + 1}. ` : ''}{nameOf(e)}{part.id === 'rules' && e.kind === 'soft' ? <span className="tag">soft</span> : null}</button>
            <button className="icon small" aria-label={`Remove ${nameOf(e)}`} onClick={() => { change(removeEntry(sys, part.id, i)); setOpen(-1); }}>×</button>
          </div>
          {open === i && <div className="cast-form">
            {part.fields.map((/** @type {any[]} */ [k, label, kind]) => <Field key={k} kind={kind} label={label} value={e[k]} onChange={v => change(editEntry(sys, part.id, i, { [k]: v }))} />)}
            {part.id === 'affinities' && <Affinity sys={sys} i={i} change={change} />}
          </div>}
        </div>
      ))}
      <button className="small" onClick={() => { change(addEntry(sys, part.id)); setOpen(list.length); }}>Add {/^[aeiou]/.test(part.one) ? 'an' : 'a'} {part.one}</button>
    </div>
  );
}

/** What an affinity opposes and combines with. @param {{ sys: any, i: number, change: (s: any) => void }} props */
function Affinity({ sys, i, change }) {
  const a = sys.affinities[i];
  const others = sys.affinities.filter((/** @type {any} */ x) => x.id !== a.id);
  const set = (/** @type {any[]} */ combines) => change(editEntry(sys, 'affinities', i, { combines }));
  const opposed = (/** @type {any} */ x) => a.opposes.includes(x.id) || x.opposes.includes(a.id);
  if (!others.length) return null;
  return <>
    <fieldset className="powers-chips"><legend>Opposed to</legend>
      {others.map((/** @type {any} */ x) => <button key={x.id} className={`chip${opposed(x) ? ' on' : ''}`} aria-pressed={opposed(x)} onClick={() => change(setOpposed(sys, a.id, x.id, !opposed(x)))}>{x.name || 'Unnamed'}</button>)}
    </fieldset>
    <fieldset><legend>Together with another affinity</legend>
      {a.combines.map((/** @type {any} */ c, /** @type {number} */ j) => <div key={j} className="row">
        <select aria-label={`Combination ${j + 1}: with`} value={c.with} onChange={e => set(a.combines.map((/** @type {any} */ y, /** @type {number} */ k) => (k === j ? { ...y, with: e.target.value } : y)))}>{others.map((/** @type {any} */ x) => <option key={x.id} value={x.id}>{x.name || 'Unnamed'}</option>)}</select>
        <input className="grow" aria-label={`Combination ${j + 1}: gives`} placeholder="gives…" value={c.result} onChange={e => set(a.combines.map((/** @type {any} */ y, /** @type {number} */ k) => (k === j ? { ...y, result: e.target.value } : y)))} />
        <button className="icon small" aria-label={`Remove combination ${j + 1}`} onClick={() => set(a.combines.filter((/** @type {any} */ _y, /** @type {number} */ k) => k !== j))}>×</button>
      </div>)}
      <button className="small" onClick={() => set([...a.combines, { with: others[0].id, result: '' }])}>Add a combination</button>
    </fieldset>
  </>;
}

/** What the rule check found. @param {{ findings: import('../powersCheck.js').Finding[], onOpen: (part: string, index?: number) => void }} props */
function Check({ findings, onOpen }) {
  if (!findings.length) return <p className="ok">Nothing to settle: the ranks climb, the affinities fit together, and there are rules and a price.</p>;
  return <ul className="powers-check">
    {findings.map((f, i) => <li key={i} className="row"><span className={`tag${f.level === 'fix' ? ' warn' : ''}`}>{f.level === 'fix' ? 'Settle this' : 'Is this meant?'}</span><span className="grow">{f.text}</span>
      <button className="small" aria-label={`Open: ${f.text}`} onClick={() => onOpen(f.part, f.index)}>Open</button></li>)}
  </ul>;
}

/** @param {{ sys: any, change: (s: any) => void, names: Record<string, string> }} props */
function Overview({ sys, change, names }) {
  return (
    <div className="cast-form">
      <Field kind="text" label="Name" value={sys.name} onChange={name => change({ ...sys, name })} />
      <label>In short<textarea rows={6} value={sys.summary} onChange={e => change({ ...sys, summary: e.target.value })} /></label>
      <Field kind="lines" label="How it feels, one word per line" value={sys.feel} onChange={feel => change({ ...sys, feel })} />
      <Field kind="lines" label="Story ideas it gives, one per line" value={sys.storyHooks} onChange={storyHooks => change({ ...sys, storyHooks })} />
      <Field kind="lines" label="Traps to avoid, one per line" value={sys.pitfalls} onChange={pitfalls => change({ ...sys, pitfalls })} />
      {sys.from.length > 0 && <p className="muted small">Started from {sys.from.map((/** @type {string} */ id) => names[id] || id).join(' + ')}. This is your own copy.</p>}
      <p className="muted small">The AI doesn&apos;t read this page yet, except the level curve under Levels and loot. What it should know belongs in your plan or Story Bible for now.</p>
    </div>
  );
}

/** @param {{ sys: any, change: (s: any) => void }} props */
function Growth({ sys, change }) {
  const g = sys.growth;
  const set = (/** @type {any} */ patch) => change({ ...sys, growth: { ...g, ...patch } });
  return (
    <div className="cast-form">
      <Field kind="long" label="How someone gets stronger" value={g.method} onChange={method => set({ method })} />
      <Field kind="lines" label="What holds them back, one per line" value={g.bottlenecks} onChange={bottlenecks => set({ bottlenecks })} />
      <Field kind="lines" label="What speeds it up, one per line" value={g.accelerators} onChange={accelerators => set({ accelerators })} />
      <Field kind="lines" label="What using power costs, one per line" value={sys.costs} onChange={costs => change({ ...sys, costs })} />
    </div>
  );
}
