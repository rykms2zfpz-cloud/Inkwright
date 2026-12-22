import { useMemo } from 'react';
import { ReactFlow, Background, Controls, Handle, MarkerType, Position } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { planeLayout } from '../world.js';

const SIDES = /** @type {[string, Position][]} */ ([['top', Position.Top], ['bottom', Position.Bottom], ['left', Position.Left], ['right', Position.Right]]);

/** @param {{ data: any }} props */
function PlaneNode({ data: { p, open } }) {
  return (
    <div className={`plane-node k-${p.kind}`}>
      {SIDES.map(([id, at]) => <Handle key={`s${id}`} id={id} type="source" position={at} isConnectable={false} />)}
      <button className="nodrag nopan" onClick={() => open(p.id)}><b>{p.name}</b><span className="small">{p.kind}{p.inside ? ` · ${p.inside} place${p.inside === 1 ? '' : 's'} inside` : ''}</span></button>
      {SIDES.map(([id, at]) => <Handle key={`t${id}`} id={id} type="target" position={at} isConnectable={false} />)}
    </div>
  );
}
const nodeTypes = { plane: PlaneNode };

/** The planes of the universe and the ways between them. A click opens a plane. @param {{ nodes: any[], universe: string, onOpen: (id: string) => void }} props */
export default function PlaneMap({ nodes, universe, onOpen }) {
  const g = useMemo(() => planeLayout(nodes, universe), [nodes, universe]);
  const boxes = useMemo(() => g.nodes.map(p => ({ id: p.id, type: 'plane', position: { x: p.x, y: p.y }, origin: /** @type {[number, number]} */ ([0.5, 0.5]), data: { p, open: onOpen } })), [g, onOpen]);
  const lines = useMemo(() => g.edges.map(e => ({ id: e.id, source: e.from, target: e.to, sourceHandle: e.out, targetHandle: e.in, label: e.via, className: 'power-edge e-climb', markerEnd: { type: MarkerType.ArrowClosed }, ...(e.twoWay ? { markerStart: { type: MarkerType.ArrowClosed } } : {}) })), [g]);
  if (!boxes.length) return <p className="muted">No planes yet. Add one under Inside.</p>;
  return (
    <div className="powers-flow plane-map">
      <ReactFlow nodes={boxes} edges={lines} nodeTypes={nodeTypes} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false}
        fitView fitViewOptions={{ maxZoom: 1.1 }} minZoom={0.2} maxZoom={2} proOptions={{ hideAttribution: true }} deleteKeyCode={null} aria-label="Picture of the planes">
        <Background gap={24} /><Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
