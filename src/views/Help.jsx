import { useEffect, useState } from 'react';
import { marked } from 'marked';
import { call } from '../api.js';
import { CLAUDE_ONLY, local } from '../edition.js';
import { HELP_PAGES } from '../help.js';

/**
 * Help (HANDOFF 16.3): Markdown pages from resources/help, links between them stay inside the app,
 * plus the tour chapters with their progress.
 * @param {{ page: string, setPage: (p: string) => void, tours: { id: string, title: string, steps: any[] }[], progress: Record<string, any>, onTour: (id: string) => void, onWizard: () => void }} props
 */
export default function Help({ page, setPage, tours, progress, onTour, onWizard }) {
  const [html, setHtml] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    call('help.page', page).then(md => { if (live) { setHtml(/** @type {string} */ (marked.parse(page === 'mac' ? md : local(md), { async: false }))); setError(''); } })
      .catch(e => { if (live) { setHtml(''); setError(e.message); } });
    return () => { live = false; };
  }, [page]);

  const onClick = (/** @type {React.MouseEvent} */ e) => {
    const a = /** @type {HTMLElement} */ (e.target).closest('a');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    e.preventDefault();
    const m = href.match(/^([a-z][a-z-]*)\.md(?:#.*)?$/);
    if (m) setPage(HELP_PAGES.some(p => p.id === m[1]) ? m[1] : CLAUDE_ONLY ? 'mac' : 'index');
    else if (/^https?:/.test(href)) call('shell.open', href);
  };

  return (
    <div className="help-view">
      <nav className="help-nav" aria-label="Help pages">
        {HELP_PAGES.map(p => <button key={p.id} className={p.id === page ? 'on' : ''} onClick={() => setPage(p.id)}>{p.title.replace(/^Help: /, '')}</button>)}
      </nav>
      <article className="help-page page">
        {CLAUDE_ONLY && page !== 'mac' && <p className="muted small">Parts about local models, painted pictures, Studio and passages from reference books belong to Inkwright on Windows. <button className="link" onClick={() => setPage('mac')}>What is different here</button></p>}
        {error ? <p className="bad">{error}</p> : <div className="help-md" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />}
        {page === 'index' && <section className="card">
          <h2>Tours</h2>
          <p className="muted">Each tour opens a fresh copy of a small sample novel, so you can try everything. AI answers in the tour are recorded: it works offline and uses none of your Claude plan.</p>
          {tours.map(t => {
            const p = progress[t.id];
            return <div key={t.id} className="row tour-row">
              <span className="grow">{t.title} <span className="muted small">{p === 'done' ? '· done' : typeof p === 'number' ? `· stopped at step ${p + 1} of ${t.steps.length}` : `· ${t.steps.length} steps`}</span></span>
              <button className="primary" onClick={() => onTour(t.id)}>{p === 'done' ? 'Take it again' : 'Start'}</button>
            </div>;
          })}
          <div className="row" style={{ marginTop: 12 }}><button onClick={onWizard}>Run the setup again</button></div>
        </section>}
      </article>
    </div>
  );
}
