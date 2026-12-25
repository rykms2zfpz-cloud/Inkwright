import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { scenesAt } from '../placeScenes.js';
import { ChapterDoor } from './Door.jsx';
import LongList from './LongList.jsx';

/** The table of "Who is where", or null while it is read. The map still shows without it. @param {number} stamp */
export function useScenes(stamp) {
  const [t, setT] = useState(/** @type {any} */ (null));
  useEffect(() => { let here = true; call('whereabouts.get').then(x => { if (here) setT(x); }).catch(() => {}); return () => { here = false; }; }, [stamp]);
  return t;
}

/** Every scene at a place or inside it (ADR 159). @param {{ table: any, nodes: any[], node: { id: string, name: string } }} props */
export default function PlaceScenes({ table, nodes, node }) {
  if (!table) return null;
  const list = scenesAt(table, nodes, node.id);
  if (!list.length) return <p className="muted small">No scene names {node.name} yet.</p>;
  return (
    <details className="place-scenes" open={list.length <= 12}><summary>Scenes here ({list.length.toLocaleString()})</summary>
      <ul className="orbits"><LongList items={list} first={30}>{({ scene: s, at }) => (
        <li key={s.id}>{s.path ? <ChapterDoor path={s.path}>{s.chapter}.{s.n}</ChapterDoor> : <span className="muted">{s.chapter}.{s.n} planned</span>} {s.start}{at.some(a => a.toLowerCase() !== node.name.toLowerCase()) && <span className="muted small"> · {at.join(', ')}</span>}</li>)}</LongList></ul>
    </details>
  );
}
