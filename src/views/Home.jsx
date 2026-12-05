import { useEffect, useState } from 'react';
import { asButton } from '../keyboard.js';
import { call } from '../api.js';
import AISetup from '../components/AISetup.jsx';

export default function Home({ ctx, onOpen }) {
  const { settings, saveSettings, notify, ai } = ctx;
  const [list, setList] = useState([]);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [spark, setSpark] = useState('');
  const [deep, setDeep] = useState(false);

  const load = () => call('library.list').then(setList).catch(e => notify(e.message, 'error'));
  useEffect(() => { load(); }, [settings.novelsFolder]);

  const open = dir => call('library.open', dir).then(onOpen).catch(e => notify(e.message, 'error'));
  const openFolder = async () => { const d = await call('dialog.folder', 'Open a novel folder (Markdown chapters, or a Margin novel)'); if (d) open(d); };
  const create = async () => {
    try { onOpen(await call('library.create', { title: title.trim(), spark, deep })); } catch (e) { notify(e.message, 'error'); }
  };

  const trash = async n => {
    if (!window.confirm(`Delete “${n.title}”?\n\nThe whole folder (${n.chapters} chapter${n.chapters === 1 ? '' : 's'}, plans and history) moves to the Recycle Bin. You can restore it from there.`)) return;
    try { await call('library.trash', n.root); notify(`“${n.title}” moved to the Recycle Bin.`); load(); } catch (e) { notify(e.message, 'error'); }
  };

  const firstRun =!settings.onboarded;
  return (
    <div className="page home">
      {firstRun && (
        <section className="card welcome">
          <h1>Welcome to Inkwright</h1>
          <p>Plan your novel with a brainstorming partner, write chapters with an AI that follows your story bible and style, keep a roadmap of every setup and payoff, and publish to Royal Road, Scribble Hub, Wattpad or AO3. Your novel is a plain folder of Markdown files that you own.</p>
          <h3>1. Choose your AI</h3>
          <AISetup ctx={ctx} />
          <button className="primary" onClick={() => saveSettings({ onboarded: true })}>Continue</button>
        </section>
      )}

      {!firstRun && <>
        <header className="page-head">
          <h1>Library</h1>
          <div className="row">
            <button className="primary" onClick={() => setCreating(true)}>New novel</button>
            <button onClick={openFolder}>Open folder…</button>
          </div>
        </header>

        {ai && settings.backend !== 'ollama' && ai.claude && !ai.claude.loggedIn && (
          <section className="card warn-card"><b>Claude isn’t signed in yet.</b> Planning and writing need it. <AISetup ctx={ctx} compact /></section>
        )}

        {creating && (
          <section className="card">
            <h2>New novel</h2>
            <label>Working title (optional, you can change it later)<input placeholder="Untitled novel" autoFocus value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && create()} /></label>
            <label>Your idea, if you have one (a sentence or a page; or leave empty and get pitched premises)<textarea rows={5} value={spark} onChange={e => setSpark(e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={deep} onChange={e => setDeep(e.target.checked)} /> Plan the complete series before writing (for long serials: ending, all arcs, mysteries and power scale settled up front)</label>
            <p className="muted">Saved in {settings.novelsFolder} <a href="#" onClick={async e => { e.preventDefault(); const d = await call('dialog.folder', 'Where should new novels go?'); if (d) saveSettings({ novelsFolder: d }); }}>change</a></p>
            <div className="row"><button className="primary" onClick={create}>Create and start planning</button><button onClick={() => setCreating(false)}>Cancel</button></div>
          </section>
        )}

        <div className="grid">
          {list.map(n => (
            <div key={n.root} className="tile" {...asButton} onClick={() => open(n.root)}>
              <h3>{n.title}</h3>
              <p>{n.chapters} chapter{n.chapters === 1 ? '' : 's'}{n.planned ? ' · planned' : ''}</p>
              <p className="muted small" title={n.root}>{n.root}</p>
              <div className="tile-actions" onClick={e => e.stopPropagation()}>
                {n.recent && <button className="icon" title="Remove from this list (keeps the files)" onClick={() => call('library.forget', n.root).then(load)}>×</button>}
                <button className="icon danger" title="Delete novel (moves the folder to the Recycle Bin)" onClick={() => trash(n)}>🗑</button>
              </div>
            </div>
          ))}
          {!list.length && <p className="muted">No novels yet. Create one, or open an existing folder of Markdown chapters (including novels from Margin on the Mac or the Webnovel Writer).</p>}
        </div>
      </>}
    </div>
  );
}
