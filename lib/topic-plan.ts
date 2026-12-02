import { z } from "zod";
import { VisualDataSchema } from "./visual-schema";

export const TopicPlanSchema = z.object({
  topic: z.string().trim().min(1),
  concept: z.string().trim().min(1),
  prerequisites: z.array(z.string().trim().min(1)).max(8),
  estimatedLevel: z.enum(["beginner", "intermediate", "advanced"]),
  visualSuggestion: z.enum(["flowchart", "mindmap", "none"]),
  visual: VisualDataSchema.nullable(),
  masteryMode: z.enum(["computable", "explanatory"]),
  realWorldDomains: z.array(z.string().trim().min(1)),
});

export type TopicPlan = z.infer<typeof TopicPlanSchema>;
