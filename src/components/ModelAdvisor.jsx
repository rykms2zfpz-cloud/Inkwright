import { useEffect, useState } from 'react';
import { call } from '../api.js';

const FIT = { gpu: 'ok', offload: 'warn', no: 'bad' };

/**
 * "Recommend models for my PC" (HANDOFF 2.2b, ADR 011): what fits on the graphics card, one-click downloads for
 * open models, links for gated ones, and "Use as writer / helper" for models already on this PC.
 * @param {{ ctx: any }} props
 */
export default function ModelAdvisor({ ctx }) {
  const { ai, settings, saveSettings, notify, bgJob } = ctx;
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const load = () => call('models.recommend').then(setR).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const installed = new Set((ai?.ollama?.models || []).map(m => String(m.name || m).toLowerCase()));
  const has = m => installed.has(m.pullRef.toLowerCase()) || installed.has(`${m.pullRef.toLowerCase()}:latest`);
  const downloading = bgJob?.kind === 'download' && bgJob.status === 'running';
  const use = async (m, role) => { try { await saveSettings(await call('models.patch', m.id, role)); notify(`${m.name} is now your ${role}.`, 'ok'); } catch (e) { notify(e.message, 'error'); } };
  // a download is big: ask first, like the setup check does (ADR 032)
  const get = async (m, role) => { if (!window.confirm(`Download ${m.name} (${m.sizeGB} GB)?\n\nIt downloads in the background; you can keep planning and writing. When it is done it becomes your ${role}.`)) return; try { await call('ollama.pull', m.pullRef, await call('models.patch', m.id, role)); } catch (e) { notify(e.message, 'error'); } };
  const refresh = async () => {
    setBusy(true);
    try { const u = await call('models.updateCatalog'); notify(`Model list from ${u.updated} (${u.count} models).`, 'ok'); await load(); } catch (e) { notify(`${e.message} The list that came with Inkwright is used.`, 'error'); } finally { setBusy(false); }
  };

  if (!r) return <p className="muted small">Looking at this PC…</p>;
  const current = { writer: settings.ollamaModel, helper: settings.helperModel };
  const row = (m, role, pick) => (
    <div key={m.id} className={`model-row${pick ? ' pick' : ''}`}>
      <div className="grow">
        <b>{m.name}</b> <span className="muted small">{m.quant} · {m.sizeGB} GB</span>{pick && <span className="tag">recommended</span>}
        {current[role] === m.pullRef && <span className="tag">in use</span>}
        <div className={`small ${FIT[m.fit]}`}>{m.label}</div>
        <div className="small muted">{m.notes} {m.tags.length > 0 && <span>· {m.tags.join(' · ')}</span>} · <a href="#" onClick={e => { e.preventDefault(); call('shell.open', m.licenseUrl); }}>license: {m.license}</a></div>
      </div>
      <div className="row">
        {has(m) ? (current[role] !== m.pullRef && <button onClick={() => use(m, role)}>Use as {role}</button>)
          : m.oneClick ? <button disabled={downloading || m.fit === 'no'} title={m.fit === 'offload' ? 'Runs partly in system RAM: much slower' : ''} onClick={() => get(m, role)}>Download</button>
            : <button onClick={() => call('shell.open', m.repo)} title="This model needs you to accept its terms on the website">Open page</button>}
      </div>
    </div>
  );
  const list = (role, block) => {
    const opts = all ? block.options : block.options.filter(m => m.fit !== 'no');
    return <div className="model-list"><h4>{role === 'writer' ? 'Writer (prose)' : 'Helper (ideas, checks, summaries)'}</h4>
      {opts.length ? opts.map(m => row(m, role, block.pick?.id === m.id)) : <p className="muted small">Nothing fits.</p>}</div>;
  };
  return (
    <div className="model-advisor">
      <p className="small">{r.gpu ? <>Graphics card: <b>{r.gpu.name}</b>, {r.gpu.freeGB} of {r.gpu.totalGB} GB free</> : 'No NVIDIA graphics card found'} · {r.ramGB} GB RAM</p>
      {r.notes.map((n, i) => <p key={i} className="muted small">{n}</p>)}
      {list('writer', r.writer)}
      {list('helper', r.helper)}
      <div className="row wrap">
        <label className="check small"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Also show models that don’t fit</label>
        <label className="check small" title="Patreon, advance chapters and KDP count as earning money: non-commercial models are hidden then"><input type="checkbox" checked={settings.monetize !== false} onChange={e => saveSettings({ monetize: e.target.checked }).then(load)} /> I earn money with my books</label>
        <span className="grow" />
        <span className="muted small">List from {r.catalogDate}</span>
        <button className="link small" disabled={busy} onClick={refresh}>Check for a newer list</button>
      </div>
      <p className="muted small">Local models change every month. Read a sample of each before you settle: the bake-off compares them side by side.</p>
    </div>
  );
}
