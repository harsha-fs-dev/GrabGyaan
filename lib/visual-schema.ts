import { z } from "zod";

const VisualLabelSchema = z.string().trim().min(1).max(120);
const VisualExplanationSchema = z.string().trim().min(1).max(500);
const VisualIdSchema = z.string().regex(/^[A-Za-z0-9_-]+$/).min(1).max(32);

export const FlowchartVisualSchema = z.strictObject({
  type: z.literal("flowchart"),
  title: VisualLabelSchema,
  focus: VisualLabelSchema,
  data: z.strictObject({
    nodes: z
      .array(
        z.strictObject({
          id: VisualIdSchema,
          label: VisualLabelSchema,
          explanation: VisualExplanationSchema,
          kind: z.enum(["start", "process", "decision", "end"]),
        }),
      )
      .min(2)
      .max(12),
    edges: z
      .array(
        z.strictObject({
          source: VisualIdSchema,
          target: VisualIdSchema,
          label: VisualLabelSchema.optional(),
        }),
      )
      .min(1)
      .max(24),
  }),
});

export const MindmapVisualSchema = z.strictObject({
  type: z.literal("mindmap"),
  title: VisualLabelSchema,
  focus: VisualLabelSchema,
  data: z.strictObject({
    root: z.strictObject({
      label: VisualLabelSchema,
      explanation: VisualExplanationSchema,
    }),
    branches: z
      .array(
        z.strictObject({
          id: VisualIdSchema,
          label: VisualLabelSchema,
          explanation: VisualExplanationSchema,
          children: z
            .array(
              z.strictObject({
                id: VisualIdSchema,
                label: VisualLabelSchema,
                explanation: VisualExplanationSchema,
              }),
            )
            .max(4),
        }),
      )
      .min(2)
      .max(6),
  }),
});

export const VisualDataSchema = z.discriminatedUnion("type", [
  FlowchartVisualSchema,
  MindmapVisualSchema,
]);

export type VisualData = z.infer<typeof VisualDataSchema>;
export type FlowchartVisual = z.infer<typeof FlowchartVisualSchema>;
export type MindmapVisual = z.infer<typeof MindmapVisualSchema>;

function normalizeText(value: string) {
  return value.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

function isValidFlowchart(visual: FlowchartVisual) {
  const { nodes, edges } = visual.data;
  const nodeIds = nodes.map((node) => node.id);
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const starts = nodes.filter((node) => node.kind === "start");
  const ends = nodes.filter((node) => node.kind === "end");

  if (
    new Set(nodeIds).size !== nodeIds.length ||
    starts.length !== 1 ||
    ends.length === 0
  ) {
    return false;
  }

  const outgoing = new Map(nodeIds.map((id) => [id, [] as string[]]));
  const incoming = new Map(nodeIds.map((id) => [id, [] as string[]]));

  for (const edge of edges) {
    if (
      !nodeById.has(edge.source) ||
      !nodeById.has(edge.target) ||
      edge.source === edge.target
    ) {
      return false;
    }

    outgoing.get(edge.source)?.push(edge.target);
    incoming.get(edge.target)?.push(edge.source);
  }

  if (
    nodes.some((node) => {
      const next = outgoing.get(node.id) ?? [];
      if (node.kind === "end") {
        return next.length > 0;
      }
      if (node.kind === "decision") {
        const labels = edges
          .filter((edge) => edge.source === node.id)
          .map((edge) => edge.label?.trim().toLowerCase());
        return (
          next.length < 2 ||
          labels.some((label) => !label) ||
          new Set(labels).size !== labels.length
        );
      }
      return next.length !== 1;
    })
  ) {
    return false;
  }

  const reachableFromStart = new Set<string>();
  const visit = (id: string, graph: Map<string, string[]>, seen: Set<string>) => {
    if (seen.has(id)) {
      return;
    }
    seen.add(id);
    for (const neighbor of graph.get(id) ?? []) {
      visit(neighbor, graph, seen);
    }
  };
  visit(starts[0].id, outgoing, reachableFromStart);

  const reverseGraph = new Map(
    nodeIds.map((id) => [id, incoming.get(id) ?? []]),
  );
  const canReachEnd = new Set<string>();
  for (const end of ends) {
    visit(end.id, reverseGraph, canReachEnd);
  }

  if (
    reachableFromStart.size !== nodes.length ||
    canReachEnd.size !== nodes.length
  ) {
    return false;
  }

  const indegree = new Map(
    nodeIds.map((id) => [id, (incoming.get(id) ?? []).length]),
  );
  const queue = nodeIds.filter((id) => indegree.get(id) === 0);
  let visitedCount = 0;

  while (queue.length > 0) {
    const id = queue.shift();
    if (!id) {
      continue;
    }
    visitedCount += 1;
    for (const next of outgoing.get(id) ?? []) {
      const nextIndegree = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, nextIndegree);
      if (nextIndegree === 0) {
        queue.push(next);
      }
    }
  }

  return visitedCount === nodes.length;
}

function hasUniqueMindmapIds(visual: MindmapVisual) {
  const ids = [
    ...visual.data.branches.map((branch) => branch.id),
    ...visual.data.branches.flatMap((branch) =>
      branch.children.map((child) => child.id),
    ),
  ];

  return new Set(ids).size === ids.length;
}

export function isVisualDataConsistent(
  visual: VisualData,
  expectedFocus?: string,
) {
  if (
    expectedFocus !== undefined &&
    normalizeText(visual.focus) !== normalizeText(expectedFocus)
  ) {
    return false;
  }

  return visual.type === "flowchart"
    ? isValidFlowchart(visual)
    : hasUniqueMindmapIds(visual);
}
