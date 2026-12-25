import { useEffect, useState } from 'react';
import { call } from '../api.js';
import { asButton } from '../keyboard.js';
import { columnsOf } from '../storyLanes.js';

const WHAT = { faction: 'faction', place: 'region' };

/**
 * The timeline with one lane per faction or region (ADR 164): what happens where at the same time. Columns are the
 * chapters, or the order in which things happen.
 * @param {{ st: any, by: 'faction' | 'place', happening: boolean, filter: string, selected?: string, onSelect: (id: string) => void, notify: (m: string, k?: string) => void }} props
 */
export default function StoryLanes({ st, by, happening, filter, selected, onSelect, notify }) {
  const [got, setGot] = useState(/** @type {{ by: string, lanes: { name: string, events: string[] }[] } | null} */ (null));
  useEffect(() => { let on = true; call('roadmap.lanes', by).then(lanes => { if (on) setGot({ by, lanes }); }).catch(e => notify(e.message, 'error')); return () => { on = false; }; }, [by, st]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (got?.by !== by) return <div className="lanes"><p className="muted small">Reading…</p></div>;
  const columns = columnsOf(st, happening, filter), shown = new Set(columns.flatMap(c => c.events.map(n => n.id)));
  const lanes = got.lanes.filter(l => l.events.some(id => shown.has(id))), inLane = new Set(lanes.flatMap(l => l.events)), rest = [...shown].filter(id => !inLane.has(id));
  const row = (/** @type {string} */ name, /** @type {Set<string>} */ ids, other = false) => <tr key={other ? ' other' : name} className={other ? 'other' : ''}>
    <th scope="row">{name}</th>
    {columns.map(c => <td key={c.key}>{c.events.filter(n => ids.has(n.id)).map(n => <div key={n.id} className={`tl-item${n.proposed ? ' proposed' : ''}${selected === n.id ? ' sel' : ''}`} {...asButton} title={n.summary || undefined} onClick={() => onSelect(n.id)}>
      <b>{n.title}</b>{happening && c.told[n.id] && <span className="muted small"> chapter {c.told[n.id]}</span>}</div>)}</td>)}</tr>;
  return (
    <div className="lanes">
      {!lanes.length && <p className="muted">No event belongs to a {WHAT[by]} yet. Name the {WHAT[by]} in the title or summary of an event, or wire the two on the graph. {by === 'faction' ? 'Factions' : 'Regions and places'} come from the Universe.</p>}
      {shown.size > 0 && <div className="lanes-scroll" tabIndex={0} role="region" aria-label={`Timeline with a lane for each ${WHAT[by]}`}><table>
        <thead><tr><th scope="col">{by === 'faction' ? 'Faction' : 'Region'}</th>{columns.map(c => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
        <tbody>{lanes.map(l => row(l.name, new Set(l.events)))}{rest.length > 0 && row(lanes.length ? 'Everything else' : 'Events', new Set(rest), true)}</tbody>
      </table></div>}
    </div>
  );
}
