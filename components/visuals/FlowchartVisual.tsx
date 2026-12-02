"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ReactFlow, {
  Handle,
  MarkerType,
  Position,
  type Edge,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "reactflow";
import "reactflow/dist/style.css";
import type { FlowchartVisual as FlowchartVisualData } from "../../lib/visual-schema";

type FlowNodeData = {
  label: string;
  explanation: string;
  kind: FlowchartVisualData["data"]["nodes"][number]["kind"];
  selected: boolean;
};

const NODE_TONE: Record<FlowNodeData["kind"], string> = {
  start:
    "rounded-full border-transparent bg-[var(--home-purple)] text-white",
  end: "rounded-full border-transparent bg-[var(--gg-moon)] text-[var(--gg-night)]",
  process: "rounded-2xl border-[var(--home-border)] bg-white text-[var(--home-ink)]",
  decision: "border-transparent bg-[#fff1cf] text-[var(--home-ink)]",
};

function FlowchartNode({ data }: NodeProps<FlowNodeData>) {
  const isDecision = data.kind === "decision";
  const kindLabel = {
    start: "Start",
    process: "Step",
    decision: "Decision",
    end: "Outcome",
  }[data.kind];

  return (
    <div
      className={`relative flex min-h-[76px] w-[176px] flex-col items-center justify-center border px-5 py-3 text-center ${
        isDecision ? "min-h-[104px] w-[184px]" : ""
      } ${NODE_TONE[data.kind]} ${
        data.selected
          ? "shadow-[0_0_0_3px_var(--home-purple)]"
          : "shadow-[0_10px_24px_-18px_rgba(58,37,154,0.55)]"
      }`}
      style={
        isDecision
          ? { clipPath: "polygon(50% 0, 100% 50%, 50% 100%, 0 50%)" }
          : undefined
      }
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!h-0 !w-0 !min-w-0 !border-0 !bg-transparent"
      />
      <span className="text-[10px] font-medium opacity-70">{kindLabel}</span>
      <span className="mt-0.5 break-words text-xs font-semibold leading-4">
        {data.label}
      </span>
      <Handle
        type="source"
        position={Position.Bottom}
        className="!h-0 !w-0 !min-w-0 !border-0 !bg-transparent"
      />
    </div>
  );
}

const NODE_TYPES = { flowchart: FlowchartNode };
const EDGE_TYPES = {};
const FIT_VIEW_OPTIONS = { padding: 0.18 };
const PRO_OPTIONS = { hideAttribution: true };

function getNodeLevels(visual: FlowchartVisualData, compact: boolean) {
  const nodes = visual.data.nodes;
  const outgoing = new Map(nodes.map((node) => [node.id, [] as string[]]));
  const indegree = new Map(nodes.map((node) => [node.id, 0]));
  const levels = new Map(nodes.map((node) => [node.id, 0]));

  for (const edge of visual.data.edges) {
    outgoing.get(edge.source)?.push(edge.target);
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }

  const queue = nodes
    .filter((node) => indegree.get(node.id) === 0)
    .map((node) => node.id);
  const order: string[] = [];

  while (queue.length > 0) {
    const id = queue.shift();
    if (!id) {
      continue;
    }
    order.push(id);
    for (const target of outgoing.get(id) ?? []) {
      levels.set(target, Math.max(levels.get(target) ?? 0, (levels.get(id) ?? 0) + 1));
      const remaining = (indegree.get(target) ?? 0) - 1;
      indegree.set(target, remaining);
      if (remaining === 0) {
        queue.push(target);
      }
    }
  }

  const layers = new Map<number, string[]>();
  for (const id of order) {
    const level = levels.get(id) ?? 0;
    layers.set(level, [...(layers.get(level) ?? []), id]);
  }

  const positions = new Map<string, { x: number; y: number }>();
  if (compact) {
    let row = 0;
    for (const ids of layers.values()) {
      for (const id of ids) {
        positions.set(id, { x: 0, y: 30 + row * 118 });
        row += 1;
      }
    }
    return positions;
  }

  for (const [level, ids] of layers) {
    const layerWidth = (ids.length - 1) * 240;
    ids.forEach((id, index) => {
      positions.set(id, {
        x: 360 - layerWidth / 2 + index * 240,
        y: 30 + level * 142,
      });
    });
  }

  return positions;
}

export function FlowchartVisual({
  visual,
  completedStoryBeats,
}: {
  visual: FlowchartVisualData;
  completedStoryBeats?: number;
}) {
  const [selectedId, setSelectedId] = useState(visual.data.nodes[0]?.id ?? "");
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const [flowInstance, setFlowInstance] =
    useState<ReactFlowInstance | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const nodeTypes = useMemo(() => NODE_TYPES, []);
  const edgeTypes = useMemo(() => EDGE_TYPES, []);
  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: Node<FlowNodeData>) => setSelectedId(node.id),
    [],
  );
  const compact = containerWidth > 0 && containerWidth < 480;
  const positions = useMemo(
    () => getNodeLevels(visual, compact),
    [visual, compact],
  );
  const orderedNodes = useMemo(
    () =>
      [...visual.data.nodes].sort((first, second) => {
        const firstPosition = positions.get(first.id) ?? { x: 0, y: 0 };
        const secondPosition = positions.get(second.id) ?? { x: 0, y: 0 };
        return (
          firstPosition.y - secondPosition.y ||
          firstPosition.x - secondPosition.x
        );
      }),
    [positions, visual.data.nodes],
  );
  const visibleNodeCount =
    completedStoryBeats === undefined || showAllSteps
      ? orderedNodes.length
      : Math.min(orderedNodes.length, completedStoryBeats + 1);
  const visibleNodeIds = useMemo(
    () => new Set(orderedNodes.slice(0, visibleNodeCount).map((node) => node.id)),
    [orderedNodes, visibleNodeCount],
  );
  const nodes: Node<FlowNodeData>[] = useMemo(
    () =>
      visual.data.nodes
        .filter((node) => visibleNodeIds.has(node.id))
        .map((node) => ({
          id: node.id,
          type: "flowchart",
          position: positions.get(node.id) ?? { x: 0, y: 0 },
          data: {
            label: node.label,
            explanation: node.explanation,
            kind: node.kind,
            selected: selectedId === node.id,
          },
          draggable: false,
          selectable: false,
        })),
    [positions, selectedId, visual.data.nodes, visibleNodeIds],
  );
  const edges: Edge[] = useMemo(
    () =>
      visual.data.edges
        .filter(
          (edge) =>
            visibleNodeIds.has(edge.source) &&
            visibleNodeIds.has(edge.target),
        )
        .map((edge, index) => ({
          id: `${edge.source}-${edge.target}-${index}`,
          source: edge.source,
          target: edge.target,
          type: "smoothstep",
          label: edge.label,
          labelStyle: { fill: "var(--home-muted)", fontSize: 11 },
          labelBgStyle: { fill: "var(--home-cream)", fillOpacity: 0.95 },
          markerEnd: { type: MarkerType.ArrowClosed, color: "#6f6890" },
          style: { stroke: "var(--home-muted)", strokeWidth: 1.5 },
        })),
    [visual.data.edges, visibleNodeIds],
  );
  const selectedNode = orderedNodes.find(
    (node) => node.id === selectedId && visibleNodeIds.has(node.id),
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      setContainerWidth(entry.contentRect.width);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!flowInstance) {
      return;
    }

    const timer = window.setTimeout(() => {
      void flowInstance.fitView({ padding: 0.18 });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [compact, flowInstance, visual, visibleNodeCount]);

  return (
    <section className="min-w-0">
      <h3 className="font-gg-display text-lg font-semibold tracking-[-0.02em] text-[var(--home-ink)]">
        {visual.title}
      </h3>
      <p className="mt-1 max-w-[68ch] text-sm leading-6 text-[var(--home-muted)]">{visual.focus}</p>
      <div
        ref={containerRef}
        className="visual-whiteboard mt-4 min-w-0 overflow-hidden rounded-3xl h-[300px] sm:h-[360px]"
        style={
          compact
            ? { height: `${Math.max(300, visibleNodeCount * 118 + 60)}px` }
            : undefined
        }
        role="group"
        aria-label={`${visual.title} flowchart. Select a step to read its explanation.`}
      >
        <ReactFlow
          key={compact ? "compact" : "wide"}
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          fitViewOptions={FIT_VIEW_OPTIONS}
          onInit={setFlowInstance}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          zoomOnScroll={false}
          panOnDrag={false}
          proOptions={PRO_OPTIONS}
          onNodeClick={handleNodeClick}
        />
      </div>
      {visibleNodeCount < orderedNodes.length && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs leading-5 text-[var(--home-muted)]" role="status">
            More steps appear as you respond to the story.
          </p>
          <button
            type="button"
            onClick={() => setShowAllSteps(true)}
            className="rounded-full border border-[var(--home-border)] bg-white px-4 py-2 text-xs font-semibold text-[var(--home-purple-dark)] transition hover:bg-[var(--home-lavender)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--home-purple)]"
          >
            Show all steps
          </button>
        </div>
      )}
      {selectedNode && (
        <p
          aria-live="polite"
          className="mt-3 rounded-2xl bg-[var(--home-lavender)] px-5 py-4 text-sm leading-6 text-[var(--home-ink)]"
        >
          <span className="font-semibold">{selectedNode.label}: </span>
          {selectedNode.explanation}
        </p>
      )}
    </section>
  );
}