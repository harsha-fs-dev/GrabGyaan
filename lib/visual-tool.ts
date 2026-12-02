import type { UIMessage } from "ai";
import { z } from "zod";
import type {
  PracticeContext,
  PracticeQuestionResult,
  PracticeSupportInput,
  PracticeSupportResult,
} from "./practice";
import {
  isVisualDataConsistent,
  VisualDataSchema,
  type VisualData,
} from "./visual-schema";
import { generateVisual } from "./visual-generation";

export const ShowVisualInputSchema = z.strictObject({
  topic: z.string().trim().min(1).max(500).describe("The learner's current topic."),
  question: z
    .string()
    .trim()
    .min(1)
    .max(1000)
    .describe("The learner's current question or visual request."),
  concept: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .describe("The specific concept to represent visually."),
  language: z
    .enum(["English", "Hindi", "Tamil", "Hinglish", "Tanglish"])
    .describe("The learner's latest stated language preference."),
  level: z.enum(["beginner", "intermediate", "advanced"]).optional(),
  goal: z.string().trim().min(1).max(500).optional(),
});

export const ShowVisualResultSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("ready"),
    visual: VisualDataSchema,
  }),
  z.strictObject({
    status: z.literal("unavailable"),
    reason: z
      .enum(["invalid_visual", "context_mismatch", "generation_failed"])
      .optional(),
    diagnosticCode: z.string().max(180).optional(),
  }),
]);

export type ShowVisualInput = z.infer<typeof ShowVisualInputSchema>;
export type ShowVisualResult = z.infer<typeof ShowVisualResultSchema>;

type SeekhoTools = {
  show_visual: {
    input: ShowVisualInput;
    output: ShowVisualResult;
  };
  create_practice: {
    input: PracticeContext;
    output: PracticeQuestionResult;
  };
  support_practice: {
    input: PracticeSupportInput;
    output: PracticeSupportResult;
  };
};

export type SeekhoUIMessage = UIMessage<
  Record<string, unknown>,
  Record<string, unknown>,
  SeekhoTools
>;

export function getVisualRetryInput(
  messages: SeekhoUIMessage[],
): ShowVisualInput | undefined {
  const lastUserMessage = [...messages]
    .reverse()
    .find((message) => message.role === "user");
  const validation = ShowVisualInputSchema.safeParse(
    lastUserMessage?.metadata?.visualRetryInput,
  );

  return validation.success ? validation.data : undefined;
}

export function getVisualFailureReason(
  error: unknown,
): "invalid_visual" | "context_mismatch" | "generation_failed" {
  if (!(error instanceof Error)) {
    return "generation_failed";
  }

  if (
    error.message.startsWith("VISUAL_GENERATION_invalid_visual") ||
    error.message.startsWith("VISUAL_GENERATION_invalid_structure") ||
    error.message.startsWith("VISUAL_GENERATION_focus_mismatch")
  ) {
    return "invalid_visual";
  }

  if (/^VISUAL_GENERATION_(?:concept|language)_mismatch$/.test(error.message)) {
    return "context_mismatch";
  }

  return "generation_failed";
}

export async function executeShowVisual(
  input: ShowVisualInput,
  generate: (input: ShowVisualInput) => Promise<VisualData> = generateVisual,
): Promise<ShowVisualResult> {
  try {
    const visual = await generate(input);
    const validation = VisualDataSchema.safeParse(visual);
    if (
      !validation.success ||
      !isVisualDataConsistent(validation.data, input.concept)
    ) {
      throw new Error("VISUAL_GENERATION_invalid_visual");
    }
    return { status: "ready", visual: validation.data };
  } catch (error) {
    const reason = getVisualFailureReason(error);
    const diagnosticCode =
      error instanceof Error && error.message.startsWith("VISUAL_GENERATION_")
        ? error.message
            .slice("VISUAL_GENERATION_".length)
            .replace(/[^A-Za-z0-9._+-]/g, "")
            .slice(0, 180)
        : undefined;
    console.error("Flowchart or mindmap generation failed.", {
      reason,
      ...(diagnosticCode ? { diagnosticCode } : {}),
    });
    return {
      status: "unavailable",
      reason,
      ...(diagnosticCode ? { diagnosticCode } : {}),
    };
  }
}
