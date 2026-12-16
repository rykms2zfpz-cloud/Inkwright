// Story setup (ADR 058, PR A16): save what the author made of a System, power ladder or universe as their own
// template. Templates are shared by all novels (they live in the app's user-data folder); what this novel decided
// stays in its Blueprint. A template of the author's own can be deleted here; Blueprints keep what they copied.
import { useState } from 'react';
import { call } from '../api.js';
import { templateFrom, pick } from '../storySetup.js';

/**
 * @param {{ bp: any, kind: string, step: string, item: any, byId: Map<string, any>, notify: (m: string, k?: string) => void,
 *   onChange: (bp: any) => void, onLibrary: () => Promise<Map<string, any>> }} props
 */
export default function SetupTemplate({ bp, kind, step, item, byId, notify, onChange, onLibrary }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const mine = item.source === 'user';
  const save = async () => {
    const t = templateFrom(bp, kind, step, byId, name || (mine ? item.name : ''));
    if (!t) return;
    setBusy(true);
    try {
      const saved = await call('blueprint.saveTemplate', t);
      const ids = await onLibrary();
      onChange(pick(bp, step, ids.get(saved.id) || saved));
      setName('');
      notify(`Saved “${saved.name}” as your template. Every novel's setup offers it now.`);
    } catch (e) { notify(/** @type {Error} */ (e).message, 'error'); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!window.confirm(`Delete your template “${item.name}”?\n\nNovels that used it keep what they copied from it.`)) return;
    try { await call('blueprint.deleteTemplate', item.id); await onLibrary(); notify(`Deleted your template “${item.name}”.`); } catch (e) { notify(/** @type {Error} */ (e).message, 'error'); }
  };
  return (
    <div className="setup-template row wrap">
      <label className="small">Template name<input value={name} maxLength={60} placeholder={mine ? item.name : `My ${item.name}`} onChange={e => setName(e.target.value)} /></label>
      <button className="small" disabled={busy} onClick={save}>{mine && (!name || name === item.name) ? 'Update my template' : 'Save as my template'}</button>
      {mine && <button className="small" onClick={remove}>Delete this template</button>}
      <span className="small muted">Templates are shared by all your novels; this novel's choices stay in this novel.</span>
    </div>
  );
}
