import { createContext, useContext, useMemo, useState } from 'react';
import { ReactFlow, Background, Controls, Handle, Position } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { treeLayout } from '../skillTree.js';

const Pick = createContext(/** @type {any} */ (null));

/** @param {{ id: string, data: any }} props */
function SkillNode({ id, data: { name } }) {
  const { status, sel, setSel, labels } = useContext(Pick);
  const st = status.get(id);
  return (
    <div className={`skill-node${st ? ` s-${st}` : ''}${sel === id ? ' sel' : ''}`}>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <button className="nodrag nopan" aria-pressed={sel === id} onClick={() => setSel(sel === id ? '' : id)}>{name}{st && <span className="small"> · {labels[st]}</span>}</button>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
const nodeTypes = { skill: SkillNode };

/**
 * The skill trees: which skill leads to which, and which of them this character has.
 * @param {{ lib: any, mine: any[], labels: Record<string, string>, rank: (k: any) => string, onAdd: (id: string, status: string) => void }} props
 */
export default function SkillTree({ lib, mine, labels, rank, onAdd }) {
  const status = useMemo(() => new Map(mine.map(s => [s.skill, s.status])), [mine]);
  const [every, setEvery] = useState(!mine.length);
  const [sel, setSel] = useState('');
  const have = useMemo(() => new Set(mine.map(s => s.skill)), [mine]);
  const g = useMemo(() => treeLayout(lib.skills, lib.ranks, have, every), [lib, have, every]);
  const byId = useMemo(() => new Map(lib.skills.map((/** @type {any} */ k) => [k.id, k])), [lib]);
  const nodes = useMemo(() => g.nodes.map(n => ({ id: n.id, type: 'skill', position: { x: n.x, y: n.y }, data: { name: byId.get(n.id)?.name } })), [g, byId]);
  const edges = useMemo(() => g.links.map(l => ({ id: `${l.from} ${l.to}`, source: l.from, target: l.to, className: `power-edge e-${l.kind === 'becomes' ? 'combine' : 'climb'}` })), [g]);
  const ctx = useMemo(() => ({ status, sel, setSel, labels }), [status, sel, labels]);
  const k = byId.get(sel);
  const names = (/** @type {string[]} */ ids) => ids.map(id => byId.get(id)?.name || id).join(', ');
  return (
    <div className="powers-graph">
      <p className="muted small">From the weakest rank on the left to the strongest. <span className="key" /> can turn into <span className="key needs" /> is needed first. Click a skill to read it.</p>
      <label className="check"><input type="checkbox" checked={every} onChange={e => setEvery(e.target.checked)} /> Show every tree, not only this character&apos;s</label>
      {!nodes.length ? <p className="muted">No trees to show yet.</p> : <div className="powers-flow skill-flow">
        <Pick.Provider value={ctx}>
          <ReactFlow key={String(every)} nodes={nodes} edges={edges} nodeTypes={nodeTypes} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false}
            fitView fitViewOptions={{ minZoom: 0.7, maxZoom: 1 }} minZoom={0.1} maxZoom={2} proOptions={{ hideAttribution: true }} deleteKeyCode={null} aria-label="Skill trees">
            <Background gap={24} /><Controls showInteractive={false} />
          </ReactFlow>
        </Pick.Provider>
      </div>}
      {k && <section className="skill-row" aria-label={k.name}>
        <div className="row"><b>{k.name}</b><span className="muted small grow">{k.type} · {rank(k)}</span>
          {status.has(k.id) ? <span className="tag">{labels[/** @type {string} */ (status.get(k.id))]}</span>
            : <><button className="small" onClick={() => onAdd(k.id, 'planned')}>Plan it</button><button className="small" onClick={() => onAdd(k.id, 'known')}>Knows it</button></>}</div>
        {k.effect && <span className="small">{k.effect}</span>}
        {k.limits.length > 0 && <span className="small">Limits: {k.limits.join('; ')}</span>}
        {k.prerequisites.skills.length > 0 && <span className="small">Needs first: {names(k.prerequisites.skills)}</span>}
        {k.evolvesInto.length > 0 && <span className="small">Can turn into: {names(k.evolvesInto)}</span>}
      </section>}
    </div>
  );
}
