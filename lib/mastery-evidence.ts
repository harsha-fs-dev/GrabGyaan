import {
  PracticeQuestionResultSchema,
  PracticeSupportResultSchema,
  type PracticeHistoryMessage,
  type PracticeQuestion,
} from "./practice";
import type { MasteryLearningEvidence } from "./learning-progress";

const MAX_ITEMS = 5;

function conceptKey(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function uniqueText(values: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    const text = value.trim();
    const key = text.toLocaleLowerCase();
    if (text && !seen.has(key)) {
      seen.add(key);
      result.push(text);
    }
  }
  return result;
}

// The page stores the learner's typed or chosen answer in user-message metadata
// (practiceQuestionId, practiceMode "answer", practiceAnswer).
function readAnswerSubmission(
  metadata: unknown,
): { questionId: string; answer: string } | undefined {
  if (!metadata || typeof metadata !== "object") {
    return undefined;
  }
  const data = metadata as Record<string, unknown>;
  if (
    data.practiceMode !== "answer" ||
    typeof data.practiceQuestionId !== "string" ||
    typeof data.practiceAnswer !== "string"
  ) {
    return undefined;
  }
  const answer = data.practiceAnswer.trim();
  return answer ? { questionId: data.practiceQuestionId, answer } : undefined;
}

/**
 * Evidence for one concept's learning session, read from the chat history up to and including the
 * verified mastery answer. It reports only what the learner actually did; nothing is inferred.
 *
 * `correctQuestions` holds the learner's own answers to questions they answered correctly without
 * a hint on that question. It does not hold question text.
 */
export function collectMasteryLearningEvidence({
  messages,
  concept,
  verifiedMessageIndex,
  knowledgeGaps = [],
}: {
  messages: ReadonlyArray<PracticeHistoryMessage>;
  concept: string;
  verifiedMessageIndex: number;
  knowledgeGaps?: string[];
}): MasteryLearningEvidence {
  const key = conceptKey(concept);
  const questions = new Map<string, PracticeQuestion>();
  const submissions: { questionId: string; answer: string; messageIndex: number }[] = [];
  const feedback: {
    questionId: string;
    status: string;
    likelyMisunderstanding?: string;
    hasHint: boolean;
    messageIndex: number;
  }[] = [];

  messages.forEach((message, messageIndex) => {
    // Same as the page's practice-tool scan: no role filter, bounded by the verified message index.
    if (messageIndex > verifiedMessageIndex) {
      return;
    }

    const submitted = readAnswerSubmission(
      (message as { metadata?: unknown }).metadata,
    );
    if (submitted) {
      submissions.push({ ...submitted, messageIndex });
    }

    for (const part of message.parts) {
      if (part.type === "tool-create_practice" && part.state === "output-available") {
        const result = PracticeQuestionResultSchema.safeParse(part.output);
        if (result.success && result.data.status === "question_ready") {
          questions.set(result.data.question.id, result.data.question);
        }
      }

      if (part.type === "tool-support_practice" && part.state === "output-available") {
        const result = PracticeSupportResultSchema.safeParse(part.output);
        if (result.success && result.data.status === "feedback_ready") {
          feedback.push({
            questionId: result.data.feedback.questionId,
            status: result.data.feedback.status,
            likelyMisunderstanding: result.data.feedback.likelyMisunderstanding,
            hasHint: Boolean(result.data.feedback.hint),
            messageIndex,
          });
        }
      }
    }
  });

  const conceptFeedback = feedback.filter((item) => {
    const question = questions.get(item.questionId);
    return question !== undefined && conceptKey(question.concept) === key;
  });
  const hintedQuestionIds = new Set(
    conceptFeedback.filter((item) => item.hasHint).map((item) => item.questionId),
  );
  const questionText = (questionId: string) => questions.get(questionId)?.question;

  // The learner's latest answer submitted before this feedback arrived.
  const answerBefore = (item: { questionId: string; messageIndex: number }) => {
    let answer: string | undefined;
    for (const submission of submissions) {
      if (
        submission.questionId === item.questionId &&
        submission.messageIndex < item.messageIndex
      ) {
        answer = submission.answer;
      }
    }
    return answer;
  };

  const correctAnswers = conceptFeedback
    .filter((item) => item.status === "correct" && !hintedQuestionIds.has(item.questionId))
    .map((item) => answerBefore(item))
    .filter((answer): answer is string => Boolean(answer));

  const misunderstandings = uniqueText(
    conceptFeedback
      .filter((item) => item.status === "incorrect" && item.likelyMisunderstanding)
      .map((item) => item.likelyMisunderstanding as string),
  );

  // A misunderstanding counts as corrected only when a targeted question linked to the failed
  // mastery question was answered correctly afterwards.
  const corrected: { misunderstanding: string; targetedQuestion: string }[] = [];
  for (const failure of conceptFeedback) {
    if (failure.status !== "incorrect" || !failure.likelyMisunderstanding) {
      continue;
    }
    if (questions.get(failure.questionId)?.purpose !== "mastery") {
      continue;
    }
    const fix = conceptFeedback.find(
      (item) =>
        item.status === "correct" &&
        item.messageIndex > failure.messageIndex &&
        questions.get(item.questionId)?.remediationFor === failure.questionId,
    );
    const targetedQuestion = fix ? questionText(fix.questionId) : undefined;
    if (targetedQuestion) {
      corrected.push({
        misunderstanding: failure.likelyMisunderstanding,
        targetedQuestion,
      });
    }
  }

  const correctedKeys = new Set(
    corrected.map((item) => item.misunderstanding.toLocaleLowerCase()),
  );
  const unresolved = uniqueText(
    misunderstandings.filter(
      (text) => !correctedKeys.has(text.toLocaleLowerCase()),
    ),
  );

  return {
    correctQuestions: uniqueText(correctAnswers).slice(0, MAX_ITEMS),
    misunderstandings: misunderstandings.slice(0, MAX_ITEMS),
    corrected: corrected.slice(0, MAX_ITEMS),
    unresolved: unresolved.slice(0, MAX_ITEMS),
    knowledgeGaps: uniqueText(knowledgeGaps).slice(0, MAX_ITEMS),
  };
}