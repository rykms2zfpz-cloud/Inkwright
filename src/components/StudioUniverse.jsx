import { useEffect, useState } from 'react';
import { call } from '../api.js';

const LAYERS = [['labels', 'Names'], ['orbits', 'Orbits'], ['realms', 'Realms'], ['clouds', 'Clouds'], ['magic', 'Magic'], ['states', 'States']];   // studio/Content/Python/universe.py's LAYERS
const START = { labels: true, orbits: true, realms: true, clouds: true, magic: false, states: false };

/**
 * The universe in Studio (M16a, ADR 062): sends every place to Unreal and flies to the one that is open here. The bar only
 * shows where Studio is set up. @param {{ node: any, title: string, flush: () => Promise<void>, notify: (m: string, kind?: string) => void }} props
 */
export default function StudioUniverse({ node, title, flush, notify }) {
  const [st, setSt] = useState(/** @type {any} */ (null));
  const [busy, setBusy] = useState('');
  const [shown, setShown] = useState(false);
  const [on, setOn] = useState(/** @type {Record<string, boolean>} */ (START));
  const look = () => call('studio.status').then(setSt).catch(() => setSt(null));
  useEffect(() => { look(); }, []);
  const waiting = !!st?.started && !st?.bridge;
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(look, 5000);
    return () => clearInterval(t);
  }, [waiting]);
  if (!st?.engine || !st.project) return null;

  const act = async (/** @type {string} */ label, /** @type {() => Promise<any>} */ work) => {
    setBusy(label);
    try { return await work(); } catch (e) { notify(/** @type {Error} */ (e).message, 'error'); return null; } finally { setBusy(''); }
  };
  const show = () => act('Making the pictures…', async () => {
    await flush();
    const { showUniverse } = await import('../studioWorldFile.js');
    const r = await showUniverse(title, node.id, (i, of) => setBusy(i < of ? `Place ${i} of ${of}…` : 'Studio is building it…'));
    setShown(true); setOn(START);
    notify(`Your universe is in Studio. Hold the right mouse button there and press W, A, S, D to fly.${r.skipped.length ? ` No map for: ${r.skipped.join(', ')}.` : ''}`);
  });
  const layer = (/** @type {string} */ id) => { const next = { ...on, [id]: !on[id] }; setOn(next); act('', () => call('studio.universeGo', { layers: next })); };
  return (
    <div className="row wrap studio-bar" role="group" aria-label="The universe in Studio">
      {!st.bridge ? <button className="small" disabled={waiting || !!busy} title="Opens Inkwright Studio (Unreal), to fly through your universe" onClick={() => act('Opening…', () => call('studio.open').then(setSt))}>{waiting ? 'Studio is starting…' : 'Open Studio'}</button>
        : <button className="small" disabled={!!busy} title="Every place in 3D: from the whole universe down to a town" onClick={show}>{shown ? 'Send again' : 'Show in Studio'}</button>}
      {st.bridge && shown && <>
        <button className="small" disabled={!!busy} onClick={() => act('', () => call('studio.universeGo', { to: node.id }))}>Fly to {node.name}</button>
        {LAYERS.map(([id, label]) => <label key={id} className="check small"><input type="checkbox" checked={on[id]} disabled={!!busy} onChange={() => layer(id)} /> {label}</label>)}
        <button className="small" disabled={!!busy} onClick={() => act('', () => call('studio.universeGo', { close: true }).then(() => setShown(false)))}>Leave the universe</button>
      </>}
      {busy && <span className="muted small" role="status"><span className="spinner" /> {busy}</span>}
    </div>
  );
}
