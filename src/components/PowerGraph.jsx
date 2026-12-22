import { createContext, useContext, useMemo, useState } from 'react';
import { ReactFlow, Background, Controls, Handle, Position } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { layout } from '../powersCheck.js';

const Pick = createContext(/** @type {any} */ (null));

/** One box: a button, so mouse and keyboard work the same. @param {{ data: any }} props */
function PowerNode({ data: { n } }) {
  const { open, setHover, issues } = useContext(Pick);
  const round = n.kind === 'affinities';
  return (
    <div className={`power-node p-${n.kind}`}>
      <Handle type="target" position={n.kind === 'ranks' ? Position.Bottom : Position.Left} className={round ? 'mid' : ''} isConnectable={false} />
      {n.kind === 'head' ? <b>{n.text}</b> : <button className="nodrag nopan" title={n.text} onClick={() => open(n.part, n.index)} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover('')} onFocus={() => setHover(n.id)} onBlur={() => setHover('')}>
        {issues.has(n.id) && <span role="img" aria-label="see Check">⚠ </span>}{n.text}</button>}
      <Handle type="source" position={n.kind === 'ranks' ? Position.Top : Position.Right} className={round ? 'mid' : ''} isConnectable={false} />
    </div>
  );
}
const nodeTypes = { power: PowerNode };

/**
 * The whole system in one picture (Builders M14 item 9). Look only: a click opens the entry in its tab.
 * @param {{ sys: any, findings: import('../powersCheck.js').Finding[], onOpen: (part: string, index: number) => void }} props
 */
export default function PowerGraph({ sys, findings, onOpen }) {
  const [hover, setHover] = useState('');
  const g = useMemo(() => layout(sys), [sys]);
  const ctx = useMemo(() => ({ open: onOpen, setHover, issues: new Set(findings.filter(f => f.index !== undefined).map(f => `${f.part}:${f.index}`)) }), [findings, onOpen]);
  const nodes = useMemo(() => g.nodes.map(n => ({ id: n.id, type: 'power', position: { x: n.x, y: n.y }, origin: /** @type {[number, number]} */ ([0.5, 0.5]), data: { n } })), [g]);
  const edges = useMemo(() => g.edges.map(e => {
    const lit = !!hover && (e.from === hover || e.to === hover);
    return { id: e.id, source: e.from, target: e.to, type: 'straight', className: `power-edge e-${e.kind}${lit ? ' lit' : hover.startsWith('affinities') && (e.kind === 'opposed' || e.kind === 'combine') ? ' dim' : ''}`, ...(lit && e.text ? { label: e.text } : {}) };
  }), [g, hover]);
  return (
    <div className="powers-graph">
      <p className="muted small">Point at an affinity to see what it makes together with others. Click a box to change it. <span className="key opposed" /> opposed <span className="key combine" /> make something together</p>
      <div className="powers-flow">
        <Pick.Provider value={ctx}>
          <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false}
            fitView minZoom={0.1} maxZoom={2} proOptions={{ hideAttribution: true }} deleteKeyCode={null} aria-label="Picture of the power system">
            <Background gap={24} />
            <Controls showInteractive={false} />
          </ReactFlow>
        </Pick.Provider>
      </div>
    </div>
  );
}
