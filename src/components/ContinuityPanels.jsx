import { useCallback, useEffect, useState } from 'react';
import { call } from '../api.js';
import { ChapterDoor, Door, Named } from './Door.jsx';
import ContextCall from './ContextCall.jsx';
import SectionState, { SectionProblems } from './SectionState.jsx';
import { useJobDone } from '../useJobDone.js';

const KIND_LABEL = { arithmetic: 'Numbers', rule: 'Rule', window: 'Status window', name: 'Spelling', timeline: 'Timeline', dead: 'Dead character', absent: 'Absent character', evidence: 'Quote', skill: 'Skill' };
const show = v => v === null || v === undefined || v === '' ? '—' : String(v);

/**
 * Continuity (M7, ADR 013): the changes the continuity pass found, waiting for approval, and the deterministic
 * checks of the open chapter. Lives in Write next.
 * @param {{ ctx: any, rel: string | null }} props
 */
export function ContinuityBox({ ctx, rel }) {
  const { notify, novel, job } = ctx;
  const [sec, setSec] = useState(/** @type {import('./SectionState.jsx').View | null} */ (null)), [at, setAt] = useState(/** @type {number | null} */ (null));   // the sections for the genre (ADR 171)
  const [s, setS] = useState(null);
  const [fix, setFix] = useState({});
  const [check, setCheck] = useState(null);
  const [flashback, setFlashback] = useState(false);
  const load = () => call('continuity.state').then(setS).catch(() => setS(null));
  useEffect(() => { load(); }, [novel.chapters.length, rel]);
  const loadSec = useCallback(() => call('sections.state', at ?? undefined).then(setSec).catch(() => setSec(null)), [at]);
  useEffect(() => { loadSec(); }, [novel.chapters.length, rel, loadSec]);
  useJobDone(job, ['summary', 'sections', 'write', 'loop', 'overnight'], done => { load(); loadSec(); if (done.kind === 'sections' && done.status === 'done') notify(done.stage); }, { where: novel.root });
  // the check was about the chapter as it was: another one, or one more, and it goes
  const about = `${novel.chapters.length} ${rel}`, [checked, setChecked] = useState(about);
  if (checked !== about) { setChecked(about); setCheck(null); }
  const run = p => p.then(() => Promise.all([load(), loadSec()])).catch(e => notify(e.message, 'error'));
  if (!s) return null;
  const ents = Object.values(s.entities || {});
  const inSec = d => sec?.pending.find(p => p.id === d.id), problems = sec?.problems || [], open = s.pending.length + problems.length;
  const name = d => s.entities[d.entityId]?.name || `${d.newEntity} (new)`;
  const decide = (d, how) => run(call('continuity.decide', d.id, how, fix[d.id] !== undefined && fix[d.id] !== '' ? (Number.isFinite(Number(fix[d.id])) ? Number(fix[d.id]) : fix[d.id]) : undefined));
  return (
    <details className="continuity" data-tour="continuity" open={open > 0}>
      <summary>Continuity {open > 0 && <span className="tag">{open} to check</span>}</summary>
      {s.pending.length > 0 && <div className="cont-diffs">
        <p className="small">The continuity pass found these changes. Nothing is final until you approve it.</p>
        {s.pending.map(d => (
          <div key={d.id} className="cont-diff">
            <div>{d.fieldId ? <><Named>{inSec(d)?.label || d.field}</Named>{d.secret && <span className="tag">secret</span>}</> : <><b><Door name={name(d)} /></b> · {d.field}</>}: {show(d.from)} → <b>{show(d.to)}</b> <span className="muted small"><ChapterDoor number={d.chapter}>ch {d.chapter}</ChapterDoor></span></div>
            {d.evidenceQuote && <div className={`small ${d.evidenceFound ? 'muted' : 'warn'}`}>“{d.evidenceQuote}”{!d.evidenceFound && ' (not found in the chapter)'}</div>}
            <div className="row small">
              {inSec(d)?.options ? <select aria-label={`Correct value for ${inSec(d).label}`} value={fix[d.id] ?? d.to} onChange={e => setFix({ ...fix, [d.id]: e.target.value })}>{inSec(d).options.map(o => <option key={o}>{o}</option>)}</select>
                : <input aria-label={`Correct value for ${d.fieldId ? inSec(d)?.label || d.field : `${name(d)} ${d.field}`}`} placeholder="correct value" value={fix[d.id] ?? ''} onChange={e => setFix({ ...fix, [d.id]: e.target.value })} size={8} />}
              <button className="primary small" onClick={() => decide(d, 'approve')}>Approve</button>
              <button className="small" onClick={() => decide(d, 'reject')}>Reject</button>
            </div>
          </div>
        ))}
      </div>}
      <SectionProblems problems={problems} run={run} />
      {rel && <div className="row small wrap">
        <button className="small" onClick={() => call('continuity.check', rel, flashback).then(r => { setCheck(r); load(); }).catch(e => notify(e.message, 'error'))}>Check the open chapter</button>
        <label className="check small" title="A flashback may go back in time and show characters who are dead or away now"><input type="checkbox" checked={flashback} onChange={e => setFlashback(e.target.checked)} /> Flashback</label>
        {sec?.on && <button className="small" disabled={job?.status === 'running'} title="The AI reads this chapter against your genre sections" onClick={() => call('sections.read', rel).catch(e => notify(e.message, 'error'))}>Check it against your genre sections</button>}
      </div>}
      {check && (check.issues.length ? <ul className="cont-issues">{check.issues.map((i, k) => <li key={k} className={i.severity === 'error' ? 'bad' : 'warn'}><b>{KIND_LABEL[i.kind] || i.kind}:</b> <Named>{i.message}</Named>{i.quote && <div className="muted small">“{i.quote}”</div>}</li>)}</ul>
        : <p className="ok small">✓ No continuity problems found in chapter {check.number}.</p>)}
      {sec && <SectionState view={sec} chapters={novel.chapters.length} at={at} setAt={setAt} run={run} />}
      {ents.length > 0 && <details className="small">
        <summary>Characters and things ({ents.length})</summary>
        <table className="ledger"><tbody>{ents.map(e => (
          <tr key={e.id}>
            <th><Door name={e.name} />{s.main === e.id && <span className="tag">main</span>}</th>
            <td>{e.kind === 'character' ? <select aria-label={`Status of ${e.name}`} value={e.status} onChange={ev => run(call('continuity.entity', e.id, { status: ev.target.value, since: novel.chapters.length }))}>
              <option value="alive">alive</option><option value="absent">away</option><option value="dead">dead</option>
            </select> : e.kind}{e.since && e.status !== 'alive' ? <span className="muted"> since ch {e.since}</span> : ''}</td>
            <td className="muted">{Object.entries(e.fields || {}).map(([k, v]) => `${k} ${v}`).join(' · ')}</td>
            <td>{e.kind === 'character' && s.main !== e.id && <button className="link small" onClick={() => run(call('continuity.main', e.id))}>Main</button>}</td>
          </tr>))}</tbody></table>
        <p className="muted small">The status window numbers are checked against the main character. Dead or away characters who act get flagged (memories are fine).</p>
      </details>}
    </details>
  );
}

const ACT = [['mention', 'when mentioned'], ['always', 'always'], ['manual', 'only when I pick it']];

/**
 * The codex (M7, ADR 014): what the writer is told about each character, place, item or rule, when, and how much.
 * @param {{ ctx: any }} props
 */
export function CodexPanel({ ctx }) {
  const { notify, novel } = ctx;
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  useEffect(() => { call('codex.list').then(setList).catch(() => setList([])); }, [novel.root]);
  const save = () => {
    const e = { ...edit, aliases: edit.aliasText.split(',').map(a => a.trim()).filter(Boolean),
      progressions: edit.progText.split('\n').map(l => l.match(/^\s*(\d+)\s*[:.-]\s*(.+)$/)).filter(Boolean).map(m => ({ fromChapter: Number(m[1]), text: m[2].trim() })) };
    delete e.aliasText; delete e.progText;
    call('codex.save', e).then(l => { setList(l); setEdit(null); notify(`Saved “${e.name}”.`, 'ok'); }).catch(err => notify(err.message, 'error'));
  };
  if (!list) return <div className="panel"><p className="muted">Loading…</p></div>;
  return (
    <div className="panel" data-tour="codex">
      <div className="row"><h3>Codex</h3><span className="grow" /><button className="small" onClick={() => setEdit({ id: '', name: '', kind: 'lore', aliasText: '', activation: 'mention', priority: 5, tokenBudget: 300, text: '', progText: '' })}>New entry</button></div>
      <p className="muted small">What the writer is told about each name. Entries come from your plan and roadmap; your edits always win.</p>
      {edit && <div className="codex-edit">
        <label>Name<input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></label>
        <label>Other names (comma-separated)<input value={edit.aliasText} onChange={e => setEdit({ ...edit, aliasText: e.target.value })} placeholder="the keeper, Uncle M" /></label>
        <div className="row wrap">
          <label>Use it<select value={edit.activation} onChange={e => setEdit({ ...edit, activation: e.target.value })}>{ACT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label title="Higher goes first when space is short">Priority<input type="number" min={0} max={10} value={edit.priority} onChange={e => setEdit({ ...edit, priority: Number(e.target.value) })} /></label>
          <label title="The most tokens this entry may take in a prompt">Size<input type="number" min={20} max={2000} step={10} value={edit.tokenBudget} onChange={e => setEdit({ ...edit, tokenBudget: Number(e.target.value) })} /></label>
        </div>
        <label>What the writer should know<textarea rows={4} value={edit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} /></label>
        {edit.psychology && <details className="codex-psych"><summary>Psychology (from the Cast sheet)</summary>
          <pre className="cast-block">{edit.psychology}</pre>
          <p className="muted small">Made from the character&apos;s Psychology tab each time the sheet is saved; edit it there. The writer gets the short portrayal card.</p></details>}
        <label>Changes over the story (one per line: <code>12: lost his left hand</code>)<textarea rows={3} value={edit.progText} onChange={e => setEdit({ ...edit, progText: e.target.value })} /></label>
        <div className="row"><button className="primary" disabled={!edit.name.trim()} onClick={save}>Save</button><button onClick={() => setEdit(null)}>Cancel</button></div>
      </div>}
      {list.length === 0 && !edit && <p className="muted">No entries yet. Plan the novel, or add one.</p>}
      {list.filter(e => e.enabled !== false).map(e => (
        <div key={e.id} className="codex-row" role="button" tabIndex={0} onClick={() => setEdit({ ...e, aliasText: (e.aliases || []).join(', '), progText: (e.progressions || []).map(p => `${p.fromChapter}: ${p.text}`).join('\n') })} onKeyDown={ev => { if (ev.key === 'Enter') ev.currentTarget.click(); }}>
          <b>{e.name}</b> <span className="muted small">{e.kind} · {ACT.find(([k]) => k === e.activation)?.[1]} · priority {e.priority}{(e.progressions || []).length ? ` · ${e.progressions.length} change(s)` : ''}</span>
          {e.aliases?.length > 0 && <div className="small muted">also: {e.aliases.join(', ')}</div>}
        </div>
      ))}
    </div>
  );
}

/**
 * Context Inspector (M7, ADR 014): for every call to the local writer, each block of the prompt, its tokens and why
 * it was included; plus a preview of what the codex would add for the open chapter.
 * @param {{ ctx: any, getText: () => string }} props
 */
export function ContextPanel({ ctx, getText }) {
  const { job, novel } = ctx;
  const [log, setLog] = useState([]);
  const [i, setI] = useState(-1);
  const [preview, setPreview] = useState(null);
  useEffect(() => { call('context.log').then(l => { setLog(l); setI(l.length - 1); }).catch(() => setLog([])); }, [job?.status, novel.root]);
  const c = log[i];
  return (
    <div className="panel" data-tour="context-inspector">
      <h3>Context Inspector</h3>
      <p className="muted small">What the local writer was given for each part of a draft: every block, how many tokens it took, and why codex entries are in or out. The prose itself is not stored.</p>
      {!log.length ? <p className="muted">No draft calls yet. Draft with the local writer, then look here.</p> : <>
        <label className="row">Call<select value={i} onChange={e => setI(Number(e.target.value))}>{log.map((x, k) => <option key={k} value={k}>{x.call} · {new Date(x.at).toLocaleString()}</option>)}</select></label>
        {c && <ContextCall c={c} />}
      </>}
      <details>
        <summary>Preview: the codex for the open chapter</summary>
        <button className="small" onClick={() => call('codex.preview', getText()).then(setPreview)}>Show what would be included</button>
        {preview && <ul className="ctx-list">{preview.rows.filter(r => r.included || r.reason !== 'not mentioned').map(r => <li key={r.id} className={r.included ? '' : 'muted'}>{r.included ? '✓' : '·'} <b>{r.name}</b> <span className="small">{r.reason}</span></li>)}</ul>}
      </details>
    </div>
  );
}
