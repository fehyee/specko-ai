'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { GraphEntityNode } from '@/components/graph/GraphEntityNode';
import {
  walletCardStats,
  type GraphEdge,
  type GraphNode,
} from '@/lib/graph-desk';

const nodeTypes = { entity: GraphEntityNode };

function edgeStroke(kind?: string, highlighted?: boolean) {
  if (highlighted) return 'var(--sic-primary)';
  if (kind === 'bought') return 'var(--sic-success)';
  if (kind === 'sold') return 'var(--sic-danger)';
  if (kind === 'path') return 'var(--sic-warning)';
  if (kind === 'shared_funding') return 'var(--sic-danger)';
  return 'color-mix(in oklab, var(--sic-muted) 70%, transparent)';
}

function edgeMarker(kind?: string, highlighted?: boolean) {
  if (highlighted) return 'var(--sic-primary)';
  if (kind === 'bought') return 'var(--sic-success)';
  if (kind === 'sold') return 'var(--sic-danger)';
  if (kind === 'path') return 'var(--sic-warning)';
  if (kind === 'shared_funding') return 'var(--sic-danger)';
  return 'var(--sic-muted)';
}

function layoutNodes(
  nodes: GraphNode[],
  seedId: string | null | undefined,
  edges: GraphEdge[],
  selectedId?: string | null,
): Node[] {
  const seed = seedId || nodes[0]?.id;
  const seedNode = nodes.find((n) => n.id === seed);
  const others = nodes.filter((n) => n.id !== seed);
  const result: Node[] = [];
  const withCard = (node: GraphNode) => ({
    ...node,
    card: walletCardStats(node, edges, seedNode, nodes),
    focus: 'none' as const,
    center: node.id === seed,
  });
  if (seedNode) {
    result.push({
      id: seedNode.id,
      type: 'entity',
      position: { x: 320, y: 240 },
      selected: seedNode.id === selectedId,
      data: withCard(seedNode),
    });
  }
  const radius = Math.max(180, Math.min(340, 80 + others.length * 18));
  others.forEach((node, index) => {
    const angle = (index / Math.max(others.length, 1)) * Math.PI * 2 - Math.PI / 2;
    result.push({
      id: node.id,
      type: 'entity',
      position: {
        x: 320 + Math.cos(angle) * radius,
        y: 240 + Math.sin(angle) * radius,
      },
      selected: node.id === selectedId,
      data: withCard(node),
    });
  });
  return result;
}

function toFlowEdges(edges: GraphEdge[], highlightIds?: Set<string>): Edge[] {
  return edges.map((edge) => {
    const highlighted = highlightIds?.has(edge.id) ?? false;
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      animated: highlighted || edge.kind === 'path',
      data: { kind: edge.kind },
      style: {
        stroke: edgeStroke(edge.kind, highlighted),
        strokeWidth: highlighted ? 2.5 : 1.4,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        width: 14,
        height: 14,
        color: edgeMarker(edge.kind, highlighted),
      },
    };
  });
}

function edgeTouchesCenter(edge: Edge, hoveredId: string, seedId?: string | null) {
  if (hoveredId === seedId) {
    return edge.source === hoveredId || edge.target === hoveredId;
  }
  if (!seedId) {
    return edge.source === hoveredId || edge.target === hoveredId;
  }
  return (
    (edge.source === hoveredId && edge.target === seedId) ||
    (edge.target === hoveredId && edge.source === seedId)
  );
}

function applyEdgeHover(edge: Edge, highlighted: boolean): Edge {
  const kind = (edge.data as { kind?: string } | undefined)?.kind;
  return {
    ...edge,
    animated: highlighted || kind === 'path',
    style: {
      ...edge.style,
      stroke: edgeStroke(kind, highlighted),
      strokeWidth: highlighted ? 2.5 : 1.4,
    },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      width: 14,
      height: 14,
      color: edgeMarker(kind, highlighted),
    },
  };
}

export function GraphCanvas({
  nodes,
  edges,
  seedId,
  selectedId,
  highlightEdgeIds,
  onSelect,
}: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  seedId?: string | null;
  selectedId?: string | null;
  highlightEdgeIds?: string[];
  onSelect: (id: string | null) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const highlight = useMemo(() => new Set(highlightEdgeIds ?? []), [highlightEdgeIds]);
  const laidOut = useMemo(
    () => layoutNodes(nodes, seedId, edges, selectedId),
    [nodes, seedId, edges, selectedId],
  );
  const drawnEdges = useMemo(() => toFlowEdges(edges, highlight), [edges, highlight]);

  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState(laidOut);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState(drawnEdges);

  useEffect(() => {
    setFlowNodes((prev) => {
      const pos = new Map(prev.map((n) => [n.id, n.position]));
      return laidOut.map((n) => {
        const focus = hoveredId ? (n.id === hoveredId ? 'self' : 'other') : 'none';
        return {
          ...n,
          position: pos.get(n.id) ?? n.position,
          zIndex: n.id === hoveredId ? 8 : 0,
          data: { ...n.data, focus },
        };
      });
    });
  }, [laidOut, hoveredId, setFlowNodes]);

  useEffect(() => {
    setFlowEdges(
      drawnEdges.map((edge) => {
        const hoverOn =
          hoveredId != null && edgeTouchesCenter(edge, hoveredId, seedId);
        const pathOn = highlight.has(edge.id);
        return applyEdgeHover(edge, hoverOn || pathOn);
      }),
    );
  }, [drawnEdges, hoveredId, seedId, highlight, setFlowEdges]);

  return (
    <div className="sic-graph-flow h-[min(70vh,720px)] w-full border border-sic-border bg-sic-background/40">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.24 }}
        minZoom={0.3}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
        nodesFocusable={false}
        onPaneClick={() => {
          setHoveredId(null);
          onSelect(null);
        }}
        onNodeClick={(_, node) => onSelect(node.id)}
        onNodeMouseEnter={(_, node) => {
          setHoveredId((prev) => (prev === node.id ? prev : node.id));
        }}
      >
        <Background gap={18} size={1} color="color-mix(in oklab, var(--sic-border) 80%, transparent)" />
        <Controls showInteractive />
        <MiniMap
          nodeColor={() => 'var(--sic-primary)'}
          maskColor="color-mix(in oklab, var(--sic-background) 72%, transparent)"
          pannable
          zoomable
        />
      </ReactFlow>
    </div>
  );
}
