import { useCallback, useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { asButton } from '../keyboard.js';
import { call } from '../api.js';
import AISetup from '../components/AISetup.jsx';

export default function Home({ ctx, onOpen, onTour }) {
  const { settings, saveSettings, notify, ai, novel, refreshNovel } = ctx;
  const [list, setList] = useState([]);
  // The setup wizard's "Create a novel" opens the form right away.
  const [creating, setCreating] = useState(() => { const c = sessionStorage.getItem('home.create') === '1'; sessionStorage.removeItem('home.create'); return c; });
  const [title, setTitle] = useState('');
  const [spark, setSpark] = useState('');
  const [deep, setDeep] = useState(false);
  const [renaming, setRenaming] = useState(null);   // { root, title }

  const load = useCallback(() => call('library.list').then(setList).catch(e => notify(e.message, 'error')), [notify]);
  useEffect(() => { load(); }, [load, settings.novelsFolder]);

  const open = dir => call('library.open', dir).then(onOpen).catch(e => notify(e.message, 'error'));
  const openFolder = async () => { const d = await call('dialog.folder', 'Open a novel folder (Markdown chapters, or a Margin novel)'); if (d) open(d); };
  // setup: the new novel opens in the Planner with the Story Setup Wizard (ADR 057); the idea goes into its Blueprint
  const create = async (setup = false) => {
    try {
      const info = await call('library.create', { title: title.trim(), spark, deep, setup });
      if (setup) sessionStorage.setItem('plan.setup', '1');
      onOpen(info, setup ? 'plan' : undefined);
    } catch (e) { notify(e.message, 'error'); }
  };

  const rename = async () => {
    const r = renaming; if (!r) return;
    if (!r.title.trim()) { notify('Give the novel a title first.', 'error'); return; }
    try {
      const out = await call('library.rename', r.root, r.title.trim());
      setRenaming(null);
      notify(out.folderRenamed ? `Renamed to “${out.title}”. The folder is now “${out.root}”.` : `Renamed to “${out.title}”.`);
      if (out.info || (novel && novel.root === r.root)) refreshNovel();
      load();
    } catch (e) { notify(e.message, 'error'); }
  };

  const trash = async n => {
    if (!window.confirm(`Delete “${n.title}”?\n\nThe whole folder (${n.chapters} chapter${n.chapters === 1 ? '' : 's'}, plans and history) moves to the Recycle Bin. You can restore it from there.`)) return;
    try { await call('library.trash', n.root); notify(`“${n.title}” moved to the Recycle Bin.`); load(); } catch (e) { notify(e.message, 'error'); }
  };

  return (
    <div className="page home">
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

        {settings.tourHint !== false && !Object.keys(settings.tour || {}).length && !creating && onTour && (
          <section className="card tour-offer" aria-label="Tour">
            <b>New here? Take the tour.</b> A few minutes with a sample novel shows planning, writing and where everything is. Your own novels are not touched.
            <div className="row"><button className="primary" onClick={onTour}>Take the tour</button><button onClick={() => saveSettings({ tourHint: false })}>Not now</button></div>
          </section>
        )}

        {creating && (
          <section className="card">
            <h2>New novel</h2>
            <label>Working title (optional, you can change it later)<input placeholder="Untitled novel" autoFocus value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && create(true)} /></label>
            <label>Your idea, if you have one (a sentence or a page; or leave empty and get pitched premises)<textarea rows={5} value={spark} onChange={e => setSpark(e.target.value)} /></label>
            <label className="check"><input type="checkbox" checked={deep} onChange={e => setDeep(e.target.checked)} /> Plan the complete series before writing (for long serials: ending, all arcs, mysteries and power scale settled up front)</label>
            <p className="muted">Saved in {settings.novelsFolder} <a href="#" onClick={async e => { e.preventDefault(); const d = await call('dialog.folder', 'Where should new novels go?'); if (d) saveSettings({ novelsFolder: d }); }}>change</a></p>
            <div className="row wrap"><button className="primary" onClick={() => create(true)}>Create and set up my story</button><button onClick={() => create(false)}>Create and start planning</button><button onClick={() => setCreating(false)}>Cancel</button></div>
          </section>
        )}

        <div className="grid">
          {list.map(n => (
            // the tile and its buttons are siblings: a button inside a button can't be reached by screen readers (M11 axe)
            <div key={n.root} className="tile-wrap">
              {renaming?.root === n.root ? <div className="tile renaming">
                <label className="small">New title<input autoFocus value={renaming.title} maxLength={200} onChange={e => setRenaming({ ...renaming, title: e.target.value })}
                  onKeyDown={e => { if (e.key === 'Enter') rename(); else if (e.key === 'Escape') setRenaming(null); }} /></label>
                <p className="muted small">If the folder is named after the old title, it gets the new name too.</p>
                <div className="row"><button className="primary small" onClick={rename}>Rename</button><button className="small" onClick={() => setRenaming(null)}>Cancel</button></div>
              </div> : <div className="tile" {...asButton} onClick={() => open(n.root)}>
                <h3>{n.title}</h3>
                <p>{n.chapters} chapter{n.chapters === 1 ? '' : 's'}{n.planned ? ' · planned' : ''}</p>
                <p className="muted small" title={n.root}>{n.root}</p>
              </div>}
              {renaming?.root !== n.root && <div className="tile-actions">
                <button className="icon" title="Rename this novel" aria-label={`Rename “${n.title}”`} onClick={() => setRenaming({ root: n.root, title: n.title })}><Icon name="edit" /></button>
                {n.recent && <button className="icon" title="Remove from this list (keeps the files)" onClick={() => call('library.forget', n.root).then(load)}>×</button>}
                <button className="icon danger" title="Delete novel (moves the folder to the Recycle Bin)" onClick={() => trash(n)}><Icon name="trash" /></button>
              </div>}
            </div>
          ))}
        </div>
        {!list.length && !creating && (
          <section className="empty-library">
            <div className="empty-mark" aria-hidden="true">❦</div>
            <h2>Your shelf is empty</h2>
            <p className="muted">Start a new novel and plan it with Claude, or open a folder of Markdown chapters you already have (Margin and Webnovel Writer novels work too).</p>
            <div className="row"><button className="primary" onClick={() => setCreating(true)}>Start a new novel</button><button onClick={openFolder}>Open a folder…</button></div>
          </section>
        )}
    </div>
  );
}
