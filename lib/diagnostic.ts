import { z } from "zod";

export const DiagnosticLanguageSchema = z.enum([
  "English",
  "Hindi",
  "Tamil",
  "Hinglish",
  "Tanglish",
]);

export const DiagnosticQuestionSchema = z.strictObject({
  id: z.string().trim().min(1),
  question: z.string().trim().min(1).max(500),
});

export const DiagnosticQuestionSetSchema = z.strictObject({
  language: DiagnosticLanguageSchema,
  questions: z.array(DiagnosticQuestionSchema).min(1).max(2),
});

const DiagnosticFindingsSchema = z
  .array(z.string().trim().min(1).max(300))
  .min(1)
  .max(3);

export const DiagnosticAssessmentSchema = z.strictObject({
  startingPoint: z.enum(["next_concept", "review_prerequisite"]),
  summary: z.string().trim().min(1).max(500),
  findings: DiagnosticFindingsSchema,
  knownConcepts: z.array(z.string().trim().min(1).max(300)).max(5),
  knowledgeGaps: z.array(z.string().trim().min(1).max(300)).max(5),
  misconceptions: z.array(z.string().trim().min(1).max(300)).max(5),
  lessonFocus: z.string().trim().min(1).max(500),
});

export const DiagnosticEvidenceSchema = z.strictObject({
  concept: z.string().trim().min(1).max(300),
  questions: z
    .array(
      z.strictObject({
        question: z.string().trim().min(1).max(500),
        answer: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1)
    .max(2),
  startingPoint: z.enum(["next_concept", "review_prerequisite"]),
  summary: z.string().trim().min(1).max(500),
  findings: DiagnosticFindingsSchema.optional(),
  knownConcepts: z
    .array(z.string().trim().min(1).max(300))
    .max(5)
    .optional(),
  knowledgeGaps: z
    .array(z.string().trim().min(1).max(300))
    .max(5)
    .optional(),
  misconceptions: z
    .array(z.string().trim().min(1).max(300))
    .max(5)
    .optional(),
  lessonFocus: z.string().trim().min(1).max(500),
  language: DiagnosticLanguageSchema,
  completedAt: z.string().datetime(),
});

export type DiagnosticQuestion = z.infer<typeof DiagnosticQuestionSchema>;
export type DiagnosticQuestionSet = z.infer<
  typeof DiagnosticQuestionSetSchema
>;
export type DiagnosticAssessment = z.infer<
  typeof DiagnosticAssessmentSchema
>;
export type DiagnosticEvidence = z.infer<typeof DiagnosticEvidenceSchema>;
