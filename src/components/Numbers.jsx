// Levels and loot (ADR 115): the experience curve and the drop tables of the novel's power system, with their arithmetic.
import { useEffect, useState } from 'react';
import { call } from '../api.js';
import Sections, { Section } from './Sections.jsx';

/** 1,234 or 12.3 million: what fits a table. @param {number} n */
const big = n => (n < 1e7 ? n.toLocaleString('en-US') : n < 1e15 ? new Intl.NumberFormat('en-US', { notation: 'compact', compactDisplay: 'long', maximumFractionDigits: 1 }).format(n) : n.toExponential(1));
/** @param {number} p */
const pct = p => (p >= 0.1 ? `${Math.round(p * 100)}%` : p >= 0.001 ? `${+(p * 100).toPrecision(2)}%` : p > 0 ? `1 in ${Math.round(1 / p).toLocaleString('en-US')}` : '–');

/** A number that may be empty while typing. @param {{ label: string, value: number, onChange: (n: number) => void, min?: number, max?: number, step?: number | 'any', hint?: string }} props */
function Num({ label, value, onChange, min = 0, max, step = 'any', hint }) {
  return <label title={hint}>{label}<input type="number" min={min} max={max} step={step} defaultValue={value || ''} onChange={e => { const v = e.target.value === '' ? 0 : Number(e.target.value); if (Number.isFinite(v)) onChange(v); }} /></label>;
}

/** @param {{ sys: any, change: (s: any) => void, ctx: any }} props */
export default function Numbers({ sys, change, ctx }) {
  const tables = (sys.loot || []).length;
  return (
    <Sections page="powers.numbers" label="Levels and loot" level="h3" parts={[{ id: 'levels', title: 'Levels' }, { id: 'loot', title: 'Loot' }]}>
      <Section id="levels"><Levels sys={sys} change={change} ctx={ctx} /></Section>
      <Section id="loot" note={tables ? `${tables} ${tables === 1 ? 'table' : 'tables'}` : ''}><Loot sys={sys} change={change} ctx={ctx} /></Section>
    </Sections>
  );
}

/** @param {{ sys: any, change: (s: any) => void, ctx: any }} props */
function Levels({ sys, change, ctx }) {
  const [t, setT] = useState(/** @type {any} */ (null));
  const l = sys.leveling;
  useEffect(() => { let on = true; call('numbers.levels', l || null).then(r => { if (on) setT(r); }).catch(e => ctx.notify(e.message, 'error')); return () => { on = false; }; }, [l]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return <p className="muted">Loading…</p>;
  if (!l) return (
    <>
      <p>How much experience does a level cost? Set it once here. Then the writer gets the right number for the next level, and the check after a chapter says when a level and its experience don&apos;t fit.</p>
      <button className="primary" onClick={() => change({ ...sys, leveling: t.leveling })}>Set up levels</button></>
  );
  const kind = t.kinds.find((/** @type {any} */ k) => k.id === l.kind), set = (/** @type {any} */ patch) => change({ ...sys, leveling: { ...l, ...patch } });
  const rows = t.rows, top = Math.max(...rows.map((/** @type {any} */ r) => r.next || 0));
  return (
    <>
      <div className="row wrap" role="group" aria-label="How levels grow">
        {t.kinds.map((/** @type {any} */ k) => <button key={k.id} className={`chip${k.id === l.kind ? ' on' : ''}`} aria-pressed={k.id === l.kind} onClick={() => set({ kind: k.id, by: k.by })}>{k.label}</button>)}
      </div>
      <p className="muted small">{kind?.text}</p>
      <div className="levels-form" key={l.kind}>
        <Num label="Level 1 → 2 costs" value={l.first} min={1} onChange={first => set({ first: Math.max(1, first) })} />
        <Num label={l.kind === 'power' ? 'Power' : l.kind === 'growth' ? '% more each level' : 'More each level'} value={l.by} max={kind?.max} onChange={by => set({ by })} />
        <Num label="Highest level" value={l.cap} min={2} max={1000} step={1} onChange={cap => { if (cap >= 2) set({ cap: Math.min(1000, Math.round(cap)) }); }} />
        <Num label="XP in a usual chapter" value={l.perChapter} onChange={perChapter => set({ perChapter })} hint="Shows in which chapter each level is reached" />
        <Num label="XP in a usual fight" value={l.fight} onChange={fight => set({ fight })} hint="Shows how many fights each level takes" />
      </div>
      <label className="check"><input type="checkbox" checked={l.resets !== false} onChange={e => set({ resets: e.target.checked })} /> Experience starts again at 0 with every level</label>
      <label className="check"><input type="checkbox" checked={l.nice !== false} onChange={e => set({ nice: e.target.checked })} /> Round numbers that readers can remember</label>
      {t.hugeAt && <p className="warn small">From level {t.hugeAt} on, the total passes a billion. Readers stop feeling numbers of that size. A smaller percentage or power helps.</p>}
      <div className="stat-scroll" tabIndex={0} role="region" aria-label="Every level"><table className="chapters-table levels-table"><thead><tr><th>Level</th><th>To the next</th><th>In all</th>{t.leveling.perChapter > 0 && <th>Around chapter</th>}{t.leveling.fight > 0 && <th>Fights</th>}<th aria-hidden="true" /></tr></thead>
        <tbody>{rows.map((/** @type {any} */ r) => <tr key={r.level}><th>{r.level}</th><td>{r.next == null ? 'highest' : big(r.next)}</td><td>{big(r.total)}</td>{t.leveling.perChapter > 0 && <td>{big(r.chapter)}</td>}{t.leveling.fight > 0 && <td>{r.fights ? big(r.fights) : '–'}</td>}
          <td aria-hidden="true" className="level-bar"><i style={{ width: `${top ? (r.next || 0) / top * 100 : 0}%` }} /></td></tr>)}</tbody></table></div>
      <button className="link" onClick={() => { const { leveling: _gone, ...rest } = sys; change(rest); }}>Remove the level curve</button>
    </>
  );
}

let made = 0;
/** @param {{ sys: any, change: (s: any) => void, ctx: any }} props */
function Loot({ sys, change, ctx }) {
  const list = sys.loot || [], set = (/** @type {any[]} */ loot) => change({ ...sys, loot });
  return (
    <>
      <p className="muted small">What drops, and how often. The weight says how likely an entry is next to the others: 90 and 10 mean nine in ten and one in ten.</p>
      {list.map((/** @type {any} */ t, /** @type {number} */ i) => <LootTable key={t.id} t={t} ctx={ctx} onChange={x => set(list.map((/** @type {any} */ y, /** @type {number} */ j) => (j === i ? x : y)))} onRemove={() => set(list.filter((/** @type {any} */ _y, /** @type {number} */ j) => j !== i))} />)}
      <button className="small" onClick={() => set([...list, { id: `loot-${Date.now().toString(36)}${(made++).toString(36)}`, name: list.length ? '' : 'A common chest', entries: list.length ? [{ name: '', weight: 1 }] : [{ name: 'A handful of coins', weight: 70 }, { name: 'A healing potion', weight: 25 }, { name: 'A rare weapon', weight: 5 }] }])}>Add a loot table</button>
    </>
  );
}

/** @param {{ t: any, ctx: any, onChange: (t: any) => void, onRemove: () => void }} props */
function LootTable({ t, ctx, onChange, onRemove }) {
  const [tries, setTries] = useState(10);
  const [odds, setOdds] = useState(/** @type {any[]} */ ([]));
  const [got, setGot] = useState(/** @type {{ name: string, count: number }[] | null} */ (null));
  const { notify } = ctx, bad = (/** @type {any} */ e) => notify(e.message, 'error');
  useEffect(() => { let on = true; call('numbers.odds', t.entries, tries).then(o => { if (on) setOdds(o); }).catch(bad); return () => { on = false; }; }, [t.entries, tries]);   // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (/** @type {number} */ i, /** @type {any} */ patch) => onChange({ ...t, entries: t.entries.map((/** @type {any} */ e, /** @type {number} */ j) => (j === i ? { ...e, ...patch } : e)) });
  const words = (/** @type {{ name: string, count: number }} */ g) => `${g.name || 'Unnamed'}${g.count > 1 ? ` × ${g.count}` : ''}`;
  return (
    <div className="powers-entry loot">
      <div className="row"><input className="grow" value={t.name} placeholder="Name of the table, for example Goblin camp" aria-label="Name of the loot table" onChange={e => onChange({ ...t, name: e.target.value })} />
        <button className="icon small" aria-label={`Remove ${t.name || 'this table'}`} onClick={onRemove}>×</button></div>
      <table className="chapters-table"><thead><tr><th>Drop</th><th>Weight</th><th>Chance</th><th title="After this many tries it is as likely as not">Half have it after</th><th title="After this many tries nine in ten have it">Nine in ten after</th><th>Within {tries}</th><th /></tr></thead>
        <tbody>{t.entries.map((/** @type {any} */ e, /** @type {number} */ i) => <tr key={i}>
          <td><input value={e.name} aria-label={`Drop ${i + 1}`} onChange={x => edit(i, { name: x.target.value })} /></td>
          <td><input type="number" min={0} step="any" value={e.weight} aria-label={`Weight ${i + 1}`} style={{ width: 80 }} onChange={x => edit(i, { weight: Math.max(0, Number(x.target.value) || 0) })} /></td>
          <td>{odds[i] ? pct(odds[i].chance) : ''}</td><td>{odds[i]?.half ?? '–'}</td><td>{odds[i]?.most ?? '–'}</td><td>{odds[i] ? pct(odds[i].within) : ''}</td>
          <td><button className="icon small" aria-label={`Remove drop ${i + 1}`} onClick={() => onChange({ ...t, entries: t.entries.filter((/** @type {any} */ _x, /** @type {number} */ j) => j !== i) })}>×</button></td></tr>)}</tbody></table>
      <div className="row wrap">
        <button className="small" onClick={() => onChange({ ...t, entries: [...t.entries, { name: '', weight: 1 }] })}>Add a drop</button>
        <label>Tries<input type="number" min={1} max={1000} value={tries} onChange={e => setTries(Math.min(1000, Math.max(1, Math.round(Number(e.target.value)) || 1)))} style={{ width: 80 }} /></label>
        <button className="small" disabled={!t.entries.length} onClick={() => call('numbers.roll', t.entries, 1).then(setGot).catch(bad)}>Roll once</button>
        <button className="small" disabled={!t.entries.length} onClick={() => call('numbers.roll', t.entries, tries).then(setGot).catch(bad)}>Roll {tries} times</button>
      </div>
      {got && <p role="status">{got.length ? got.map(words).join(', ') : 'Nothing: every weight is 0.'} {got.length > 0 && <button className="link" onClick={() => call('clipboard.write', ['```stat-notice', `[${t.name || 'Loot'}]`, ...got.map(words), '```'].join('\n')).then(() => notify('Copied as a notice. Paste it into a chapter.')).catch(bad)}>Copy as a notice</button>}</p>}
    </div>
  );
}
