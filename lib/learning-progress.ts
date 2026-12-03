import {
  DiagnosticEvidenceSchema,
  type DiagnosticEvidence,
} from "./diagnostic";
import { z } from "zod";

const PracticeOutcomeSchema = z.enum([
  "incorrect",
  "correct_after_hints",
  "correct_without_hints",
]);

export const PracticeLearningEvidenceSchema = z.strictObject({
  concept: z.string().trim().min(1).max(300),
  attempts: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  incorrectAttempts: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  correctAfterHints: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  correctWithoutHints: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  hintsUsed: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  recentOutcomes: z.array(PracticeOutcomeSchema).max(5),
  lastMisunderstanding: z.string().trim().min(1).max(500).optional(),
  updatedAt: z.string().datetime(),
});

const PracticeLearningEventSchema = z.strictObject({
  concept: z.string().trim().min(1).max(300),
  outcome: z.enum([
    "hint",
    "incorrect",
    "correct_after_hints",
    "correct_without_hints",
  ]),
  hintProvided: z.boolean().optional(),
  likelyMisunderstanding: z.string().trim().min(1).max(500).optional(),
});

export type PracticeLearningEvidence = z.infer<
  typeof PracticeLearningEvidenceSchema
>;
export type PracticeLearningEvent = z.infer<typeof PracticeLearningEventSchema>;

export type LearningProgressEntry = {
  topic: string;
  masteredConcepts: string[];
  receipts?: MasteryReceiptEvidence[];
  diagnostics?: DiagnosticEvidence[];
  practice?: PracticeLearningEvidence[];
  updatedAt: string;
};

export type MasteryLearningEvidence = {
  correctQuestions: string[];
  misunderstandings: string[];
  corrected: { misunderstanding: string; targetedQuestion: string }[];
  unresolved: string[];
  knowledgeGaps: string[];
};

export type MasteryReceiptEvidence = {
  concept: string;
  masteryResult: "correct_without_hints";
  masteryCheck?: true;
  verifiedQuestionCount: number;
  hintsUsed: number;
  language: "English" | "Hindi" | "Tamil" | "Hinglish" | "Tanglish";
  diagnosticResult?: string;
  misconceptionCorrected?: string;
  learningEvidence?: MasteryLearningEvidence;
};

const STORAGE_KEY = "seekho.learning-progress.v1";
const SERVER_SNAPSHOT = "__seekho_server_snapshot__";
const STORAGE_UNAVAILABLE_SNAPSHOT = "__seekho_storage_unavailable__";

function isLearningProgressEntry(value: unknown): value is LearningProgressEntry {
  if (!value || typeof value !== "object") {
    return false;
  }

  const entry = value as Record<string, unknown>;

  return (
    typeof entry.topic === "string" &&
    Array.isArray(entry.masteredConcepts) &&
    entry.masteredConcepts.every((concept) => typeof concept === "string") &&
    (entry.receipts === undefined ||
      (Array.isArray(entry.receipts) &&
        entry.receipts.every(isMasteryReceiptEvidence))) &&
    (entry.diagnostics === undefined ||
      (Array.isArray(entry.diagnostics) &&
        entry.diagnostics.every((diagnostic) =>
          DiagnosticEvidenceSchema.safeParse(diagnostic).success,
        ))) &&
    (entry.practice === undefined ||
      (Array.isArray(entry.practice) &&
        entry.practice.every((practice) =>
          PracticeLearningEvidenceSchema.safeParse(practice).success,
        ))) &&
    typeof entry.updatedAt === "string"
  );
}

function isBoundedText(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= 1000
  );
}

function isMasteryLearningEvidence(
  value: unknown,
): value is MasteryLearningEvidence {
  if (!value || typeof value !== "object") {
    return false;
  }

  const evidence = value as Record<string, unknown>;
  const isTextList = (list: unknown) =>
    Array.isArray(list) && list.length <= 20 && list.every(isBoundedText);

  return (
    isTextList(evidence.correctQuestions) &&
    isTextList(evidence.misunderstandings) &&
    isTextList(evidence.unresolved) &&
    isTextList(evidence.knowledgeGaps) &&
    Array.isArray(evidence.corrected) &&
    evidence.corrected.length <= 20 &&
    evidence.corrected.every((item) => {
      if (!item || typeof item !== "object") {
        return false;
      }
      const entry = item as Record<string, unknown>;
      return (
        isBoundedText(entry.misunderstanding) &&
        isBoundedText(entry.targetedQuestion)
      );
    })
  );
}

function isMasteryReceiptEvidence(
  value: unknown,
): value is MasteryReceiptEvidence {
  if (!value || typeof value !== "object") {
    return false;
  }

  const receipt = value as Record<string, unknown>;
  return (
    typeof receipt.concept === "string" &&
    receipt.concept.trim().length > 0 &&
    receipt.masteryResult === "correct_without_hints" &&
    (receipt.masteryCheck === undefined || receipt.masteryCheck === true) &&
    typeof receipt.verifiedQuestionCount === "number" &&
    Number.isSafeInteger(receipt.verifiedQuestionCount) &&
    receipt.verifiedQuestionCount > 0 &&
    typeof receipt.hintsUsed === "number" &&
    Number.isSafeInteger(receipt.hintsUsed) &&
    receipt.hintsUsed >= 0 &&
    (receipt.language === "English" ||
      receipt.language === "Hindi" ||
      receipt.language === "Tamil" ||
      receipt.language === "Hinglish" ||
      receipt.language === "Tanglish") &&
    (receipt.diagnosticResult === undefined ||
      (typeof receipt.diagnosticResult === "string" &&
        receipt.diagnosticResult.trim().length > 0)) &&
    (receipt.misconceptionCorrected === undefined ||
      (typeof receipt.misconceptionCorrected === "string" &&
        receipt.misconceptionCorrected.trim().length > 0)) &&
    (receipt.learningEvidence === undefined ||
      isMasteryLearningEvidence(receipt.learningEvidence))
  );
}

export function readLearningProgress(
  storage: Pick<Storage, "getItem"> = window.localStorage,
): LearningProgressEntry[] {
  const stored = storage.getItem(STORAGE_KEY);
  if (stored === null) {
    return [];
  }

  return parseLearningProgress(stored);
}

export function deleteLearningProgressEntry(
  topic: string,
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): LearningProgressEntry[] {
  const selectedTopic = topic.trim();
  if (!selectedTopic) {
    throw new Error("A topic is required to delete a learning record.");
  }

  const entries = readLearningProgress(storage);
  const entryIndex = entries.findIndex(
    (entry) => entry.topic === selectedTopic,
  );
  if (entryIndex < 0) {
    throw new Error("The selected learning record could not be found.");
  }

  const updatedEntries = entries.filter((_, index) => index !== entryIndex);
  storage.setItem(STORAGE_KEY, JSON.stringify(updatedEntries));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("seekho-progress-change"));
  }
  return updatedEntries;
}

export function parseLearningProgress(
  stored: string | null,
): LearningProgressEntry[] {
  if (stored === STORAGE_UNAVAILABLE_SNAPSHOT) {
    throw new Error("Browser storage is unavailable; your progress could not be loaded.");
  }

  if (stored === null) {
    return [];
  }

  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed) || !parsed.every(isLearningProgressEntry)) {
    throw new Error("Saved learning progress has an invalid format.");
  }

  return parsed;
}

export function getLearningProgressSnapshot() {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    if (error instanceof DOMException) {
      return STORAGE_UNAVAILABLE_SNAPSHOT;
    }

    throw error;
  }
}

export function getLearningProgressServerSnapshot() {
  return SERVER_SNAPSHOT;
}

export function subscribeToLearningProgress(onChange: () => void) {
  function handleStorageChange(event: StorageEvent) {
    if (event.key === STORAGE_KEY || event.key === null) {
      onChange();
    }
  }

  window.addEventListener("storage", handleStorageChange);
  window.addEventListener("seekho-progress-change", onChange);

  return () => {
    window.removeEventListener("storage", handleStorageChange);
    window.removeEventListener("seekho-progress-change", onChange);
  };
}

export function recordLearningMastery(
  topic: string,
  concept: string,
  receipt: MasteryReceiptEvidence,
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): LearningProgressEntry[] {
  const normalizedTopic = topic.trim();
  const normalizedConcept = concept.trim();

  if (!normalizedTopic || !normalizedConcept) {
    throw new Error("A topic and concept are required to record mastery.");
  }
  if (
    !isMasteryReceiptEvidence(receipt) ||
    receipt.masteryCheck !== true ||
    receipt.concept.trim().toLocaleLowerCase() !==
      normalizedConcept.toLocaleLowerCase()
  ) {
    throw new Error("Verified mastery receipt evidence is invalid.");
  }
  if (receipt.hintsUsed !== 0) {
    throw new Error("Mastery can only be recorded for a question answered without hints.");
  }

  const entries = readLearningProgress(storage);
  const existingIndex = entries.findIndex(
    (entry) => entry.topic.toLowerCase() === normalizedTopic.toLowerCase(),
  );
  const existing =
    existingIndex >= 0
      ? entries[existingIndex]
      : { topic: normalizedTopic, masteredConcepts: [], updatedAt: "" };
  const masteredConcepts = existing.masteredConcepts.some(
    (item) => item.toLowerCase() === normalizedConcept.toLowerCase(),
  )
    ? existing.masteredConcepts
    : [...existing.masteredConcepts, normalizedConcept];
  const updatedEntry: LearningProgressEntry = {
    ...existing,
    masteredConcepts,
    receipts: [
      ...(existing.receipts ?? []).filter(
        (savedReceipt) =>
          savedReceipt.concept.toLocaleLowerCase() !==
          normalizedConcept.toLocaleLowerCase(),
      ),
      { ...receipt, concept: normalizedConcept },
    ],
    updatedAt: new Date().toISOString(),
  };
  const updatedEntries = [...entries];

  if (existingIndex >= 0) {
    updatedEntries[existingIndex] = updatedEntry;
  } else {
    updatedEntries.push(updatedEntry);
  }

  storage.setItem(STORAGE_KEY, JSON.stringify(updatedEntries));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("seekho-progress-change"));
  }
  return updatedEntries;
}

export function recordLearningDiagnostic(
  topic: string,
  evidence: DiagnosticEvidence,
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): LearningProgressEntry[] {
  const normalizedTopic = topic.trim();
  const validation = DiagnosticEvidenceSchema.safeParse(evidence);

  if (!normalizedTopic || !validation.success) {
    throw new Error("A topic and valid diagnostic evidence are required.");
  }

  const entries = readLearningProgress(storage);
  const existingIndex = entries.findIndex(
    (entry) => entry.topic.toLowerCase() === normalizedTopic.toLowerCase(),
  );
  const existing =
    existingIndex >= 0
      ? entries[existingIndex]
      : { topic: normalizedTopic, masteredConcepts: [], updatedAt: "" };
  const updatedEntry: LearningProgressEntry = {
    ...existing,
    diagnostics: [
      ...(existing.diagnostics ?? []).filter(
        (diagnostic) =>
          diagnostic.concept.toLocaleLowerCase() !==
          validation.data.concept.toLocaleLowerCase(),
      ),
      validation.data,
    ],
    updatedAt: new Date().toISOString(),
  };
  const updatedEntries = [...entries];

  if (existingIndex >= 0) {
    updatedEntries[existingIndex] = updatedEntry;
  } else {
    updatedEntries.push(updatedEntry);
  }

  storage.setItem(STORAGE_KEY, JSON.stringify(updatedEntries));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("seekho-progress-change"));
  }
  return updatedEntries;
}

export function recordLearningPractice(
  topic: string,
  event: PracticeLearningEvent,
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): LearningProgressEntry[] {
  const normalizedTopic = topic.trim();
  const validation = PracticeLearningEventSchema.safeParse(event);

  if (!normalizedTopic || !validation.success) {
    throw new Error("A topic and valid practice evidence are required.");
  }

  const entries = readLearningProgress(storage);
  const existingIndex = entries.findIndex(
    (entry) => entry.topic.toLowerCase() === normalizedTopic.toLowerCase(),
  );
  const existing =
    existingIndex >= 0
      ? entries[existingIndex]
      : { topic: normalizedTopic, masteredConcepts: [], updatedAt: "" };
  const eventData = validation.data;
  const existingPractice = (existing.practice ?? []).find(
    (item) =>
      item.concept.toLocaleLowerCase() ===
      eventData.concept.toLocaleLowerCase(),
  );
  const outcome = eventData.outcome;
  const answered = outcome !== "hint";
  const lastMisunderstanding =
    outcome === "correct_without_hints"
      ? undefined
      : eventData.likelyMisunderstanding ??
        existingPractice?.lastMisunderstanding;
  const updatedPractice = PracticeLearningEvidenceSchema.parse({
    concept: eventData.concept,
    attempts: (existingPractice?.attempts ?? 0) + Number(answered),
    incorrectAttempts:
      (existingPractice?.incorrectAttempts ?? 0) +
      Number(outcome === "incorrect"),
    correctAfterHints:
      (existingPractice?.correctAfterHints ?? 0) +
      Number(outcome === "correct_after_hints"),
    correctWithoutHints:
      (existingPractice?.correctWithoutHints ?? 0) +
      Number(outcome === "correct_without_hints"),
    hintsUsed:
      (existingPractice?.hintsUsed ?? 0) +
      Number(outcome === "hint" || eventData.hintProvided === true),
    recentOutcomes: answered
      ? [...(existingPractice?.recentOutcomes ?? []), outcome].slice(-5)
      : (existingPractice?.recentOutcomes ?? []),
    ...(lastMisunderstanding ? { lastMisunderstanding } : {}),
    updatedAt: new Date().toISOString(),
  });
  const updatedEntry: LearningProgressEntry = {
    ...existing,
    practice: [
      ...(existing.practice ?? []).filter(
        (item) =>
          item.concept.toLocaleLowerCase() !==
          eventData.concept.toLocaleLowerCase(),
      ),
      updatedPractice,
    ],
    updatedAt: new Date().toISOString(),
  };
  const updatedEntries = [...entries];

  if (existingIndex >= 0) {
    updatedEntries[existingIndex] = updatedEntry;
  } else {
    updatedEntries.push(updatedEntry);
  }

  storage.setItem(STORAGE_KEY, JSON.stringify(updatedEntries));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("seekho-progress-change"));
  }
  return updatedEntries;
}