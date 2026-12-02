import { VisualRenderer } from "../../components/visuals/VisualRenderer";
import type {
  FlowchartVisual,
  MindmapVisual,
} from "../../lib/visual-schema";

const flowchart: FlowchartVisual = {
  type: "flowchart",
  title: "Test a prediction",
  focus: "A simple learning decision",
  data: {
    nodes: [
      {
        id: "start",
        label: "Read the situation",
        explanation: "Notice the important details before deciding.",
        kind: "start",
      },
      {
        id: "predict",
        label: "Does the evidence support your prediction?",
        explanation: "Compare the prediction with the available evidence.",
        kind: "decision",
      },
      {
        id: "supported",
        label: "Explain why it fits",
        explanation: "Connect the evidence to the idea you are learning.",
        kind: "process",
      },
      {
        id: "revise",
        label: "Revise your prediction",
        explanation: "Use the evidence to adjust your first idea.",
        kind: "process",
      },
      {
        id: "finish",
        label: "Continue the lesson",
        explanation: "Use the explanation to move to the next step.",
        kind: "end",
      },
    ],
    edges: [
      { source: "start", target: "predict" },
      { source: "predict", target: "supported", label: "Yes" },
      { source: "predict", target: "revise", label: "Not yet" },
      { source: "supported", target: "finish" },
      { source: "revise", target: "finish" },
    ],
  },
};

const mindmap: MindmapVisual = {
  type: "mindmap",
  title: "A concept's parts and connections",
  focus: "A simple learning concept",
  data: {
    root: {
      label: "Main idea",
      explanation: "The central concept being explored.",
    },
    branches: [
      {
        id: "meaning",
        label: "Meaning",
        explanation: "What the idea describes.",
        children: [
          {
            id: "definition",
            label: "Definition",
            explanation: "A concise description.",
          },
        ],
      },
      {
        id: "use",
        label: "Use",
        explanation: "Where the idea helps explain something.",
        children: [
          {
            id: "example",
            label: "Example",
            explanation: "A familiar case connected to the idea.",
          },
        ],
      },
    ],
  },
};

export default function VisualTestPage() {
  return (
    <main className="mx-auto min-h-screen max-w-4xl space-y-8 px-4 py-10 sm:px-8">
      <header>
        <h1 className="text-2xl font-semibold text-[#194d3b]">
          Flowchart and mindmap checks
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#62766c]">
          The flowchart checks directed steps and decision branches. The
          mindmap checks a central concept with related branches.
        </p>
      </header>
      <VisualRenderer visual={flowchart} />
      <VisualRenderer visual={mindmap} />
    </main>
  );
}
