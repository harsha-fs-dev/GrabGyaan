"use client";

import { FlowchartVisual } from "./FlowchartVisual";
import { MindmapVisual } from "./MindmapVisual";
import {
  isVisualDataConsistent,
  VisualDataSchema,
} from "../../lib/visual-schema";

function InvalidVisualFallback() {
  return (
    <p
      role="status"
      className="rounded-2xl border border-dashed border-[var(--home-border)] bg-white px-4 py-3.5 text-sm leading-6 text-[var(--home-muted)]"
    >
      This flowchart or mindmap isn&apos;t available right now.
    </p>
  );
}

export function VisualRenderer({
  visual,
  completedStoryBeats,
}: {
  visual: unknown;
  completedStoryBeats?: number;
}) {
  if (visual === null || visual === undefined) {
    return null;
  }

  const validation = VisualDataSchema.safeParse(visual);

  if (!validation.success) {
    return <InvalidVisualFallback />;
  }

  const parsedVisual = validation.data;

  if (!isVisualDataConsistent(parsedVisual)) {
    return <InvalidVisualFallback />;
  }

  switch (parsedVisual.type) {
    case "flowchart":
      return (
        <FlowchartVisual
          visual={parsedVisual}
          completedStoryBeats={completedStoryBeats}
        />
      );
    case "mindmap":
      return <MindmapVisual visual={parsedVisual} />;
  }
}