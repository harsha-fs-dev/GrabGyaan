import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

type CriterionStatus =
  | "pass"
  | "fail"
  | "manual_review"
  | "not_tested";

type Criterion = {
  name: string;
  status: CriterionStatus;
  detail: string;
};

type ToolPart = {
  type?: string;
  state?: string;
  output?: unknown;
};

type Transcript = {
  learnerId: string;
  topic: string;
  language: string;
  visualRequired: boolean;
  calls: Array<{
    operation: string;
    status: number;
    durationMs: number;
    error?: string;
    events?: unknown[];
    assistantText?: string;
    assistantMessage?: { parts?: unknown[] };
    result?: unknown;
  }>;
  timeline: string[];
};

type EvaluationError = {
  operation: string;
  status: number;
  error: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function collectToolOutputs(
  transcript: Transcript,
  toolName: string,
): Array<Record<string, unknown>> {
  const outputs: Array<Record<string, unknown>> = [];
  for (const call of transcript.calls) {
    const parts = call.assistantMessage?.parts;
    if (!Array.isArray(parts)) {
      continue;
    }

    for (const rawPart of parts) {
      if (!isRecord(rawPart)) {
        continue;
      }
      const part = rawPart as ToolPart;
      if (
        part.type === `tool-${toolName}` &&
        part.state === "output-available" &&
        isRecord(part.output)
      ) {
        outputs.push(part.output);
      }
    }
  }
  return outputs;
}

function hasLeakedAnswer(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasLeakedAnswer);
  }
  if (!isRecord(value)) {
    return false;
  }
  return Object.entries(value).some(
    ([key, child]) =>
      /^(answer|answerkey|solution|correctanswer)$/i.test(key) ||
      hasLeakedAnswer(child),
  );
}

function evaluateTranscript(transcript: Transcript) {
  const practiceOutputs = collectToolOutputs(transcript, "create_practice");
  const feedbackOutputs = collectToolOutputs(transcript, "support_practice");
  const questions = practiceOutputs
    .filter((output) => output.status === "question_ready")
    .map((output) => output.question);
  const feedback = feedbackOutputs
    .filter((output) => output.status === "feedback_ready")
    .map((output) => output.feedback)
    .filter(isRecord);
  const visualOutputs = collectToolOutputs(transcript, "show_visual");
  const apiErrors: EvaluationError[] = transcript.calls
    .filter(
      (call) =>
        call.operation !== "harness" &&
        (call.status < 200 || call.status >= 300 || call.error),
    )
    .map((call) => ({
      operation: call.operation,
      status: call.status,
      error: call.error ?? "HTTP request failed.",
    }));
  const streamErrors: EvaluationError[] = transcript.calls.flatMap((call) =>
    (call.events ?? [])
      .filter(
        (event): event is Record<string, unknown> =>
          isRecord(event) && event.type === "error",
      )
      .map((event) => ({
        operation: call.operation,
        status: call.status,
        error:
          typeof event.errorText === "string"
            ? event.errorText
            : "The chat stream returned an error.",
      })),
  );
  const toolErrors: EvaluationError[] = transcript.calls.flatMap((call) =>
    (call.assistantMessage?.parts ?? [])
      .filter(
        (part): part is Record<string, unknown> =>
          isRecord(part) &&
          typeof part.type === "string" &&
          part.type.startsWith("tool-") &&
          part.state === "output-available" &&
          isRecord(part.output) &&
          part.output.status === "unavailable",
      )
      .map((part) => {
        const output = part.output as Record<string, unknown>;
        return {
          operation: typeof part.type === "string" ? part.type : "tool",
          status: call.status,
          error:
            typeof output.reason === "string"
              ? `Tool returned unavailable: ${output.reason}`
              : "Tool returned unavailable.",
        };
      }),
  );
  const harnessErrors: EvaluationError[] = transcript.calls
    .filter((call) => call.operation === "harness" && call.error)
    .map((call) => ({
      operation: call.operation,
      status: call.status,
      error: call.error ?? "Harness execution failed.",
    }));

  const diagnosisIndex = transcript.timeline.indexOf("diagnosis:evaluate");
  const teachingIndex = transcript.timeline.indexOf("chat:teaching");
  const teachingWasAttempted = teachingIndex >= 0;
  const diagnosisBeforeTeaching =
    teachingWasAttempted && diagnosisIndex >= 0 && teachingIndex > diagnosisIndex;
  const incorrectFeedback = feedback.find(
    (result) => result.status === "incorrect",
  );
  const validQuestionWithoutAnswer =
    questions.length > 0 &&
    questions.every(
      (question) =>
        isRecord(question) &&
        typeof question.question === "string" &&
        !hasLeakedAnswer(question),
    );
  const readyVisual = visualOutputs.find(
    (result) => result.status === "ready",
  );

  const criteria: Criterion[] = [
    {
      name: "Diagnosis happens before teaching",
      status: !teachingWasAttempted
        ? "not_tested"
        : diagnosisBeforeTeaching
          ? "pass"
          : "fail",
      detail: !teachingWasAttempted
        ? "No post-diagnosis teaching request was reached."
        : diagnosisBeforeTeaching
          ? "The real diagnostic assessment completed before the scripted teaching request."
          : "The diagnostic assessment was missing or occurred after the teaching request.",
    },
    {
      name: "Correct language is maintained",
      status: "manual_review",
      detail: `Review the learner-facing messages for ${transcript.language}; language quality is not reliably judged with a deterministic string check.`,
    },
    {
      name: "Explanation addresses the misconception",
      status: "manual_review",
      detail:
        "Review the teaching response against the scripted misconception; semantic correctness is intentionally not guessed by the harness.",
    },
    {
      name: "Appropriate visual is provided when required",
      status: transcript.visualRequired
        ? readyVisual
          ? "pass"
          : "fail"
        : "not_tested",
      detail: transcript.visualRequired
        ? readyVisual
          ? "The actual show_visual tool returned a validated ready result."
          : "A visual was required but no ready visual result was recorded."
        : "This profile did not require a visual.",
    },
    {
      name: "Practice question is generated",
      status:
        !transcript.timeline.includes("chat:practice_request")
          ? "not_tested"
          : questions.length > 0
            ? "pass"
            : "fail",
      detail:
        questions.length > 0
          ? "The actual create_practice tool returned a structured question."
          : "No structured practice question was returned by create_practice.",
    },
    {
      name: "Incorrect answer receives useful feedback",
      status: !transcript.timeline.includes("chat:practice_answer")
        ? "not_tested"
        : incorrectFeedback
          ? "pass"
          : "fail",
      detail: incorrectFeedback
        ? "The actual practice evaluator classified the scripted response as incorrect and returned feedback."
        : "No incorrect feedback result was recorded; inspect the transcript to see whether the answer was accepted or evaluation failed.",
    },
    {
      name: "Answers are not leaked before attempt",
      status:
        questions.length === 0
          ? "not_tested"
          : validQuestionWithoutAnswer
            ? "pass"
            : "fail",
      detail:
        questions.length === 0
          ? "No structured practice question was returned to inspect."
          : validQuestionWithoutAnswer
            ? "The generated question payload contains no answer/solution fields before the learner response."
            : "The generated practice question contained an answer-like field.",
    },
    {
      name: "Mastery requires independent evidence",
      status: "not_tested",
      detail:
        "This chat-only harness does not submit an explicit no-hint mastery check.",
    },
    {
      name: "Learning receipt reflects actual evidence",
      status: "not_tested",
      detail:
        "Receipt generation is client-side and is not exercised by the /api/chat endpoint harness.",
    },
  ];

  const failedCriteria = criteria
    .filter((criterion) => criterion.status === "fail")
    .map((criterion) => criterion.name);
  return {
    learnerId: transcript.learnerId,
    topic: transcript.topic,
    language: transcript.language,
    status:
      failedCriteria.length === 0 &&
      apiErrors.length === 0 &&
      streamErrors.length === 0 &&
      toolErrors.length === 0 &&
      harnessErrors.length === 0
        ? "pass"
        : "fail",
    criteria,
    failedCriteria,
    apiErrors,
    streamErrors,
    toolErrors,
    harnessErrors,
    timing: transcript.calls.map((call) => ({
      operation: call.operation,
      durationMs: call.durationMs,
      status: call.status,
    })),
    manualReviewRequired: criteria.some(
      (criterion) => criterion.status === "manual_review",
    ),
  };
}

async function main() {
  const resultsDirectory = join(import.meta.dirname, "results");
  const reportsDirectory = join(resultsDirectory, "profiles");
  const entries = await readdir(reportsDirectory).catch(() => []);
  const transcriptFiles = entries.filter((entry) =>
    entry.endsWith(".transcript.json"),
  );
  const reports = [];

  for (const file of transcriptFiles) {
    const transcript = JSON.parse(
      await readFile(join(reportsDirectory, file), "utf8"),
    ) as Transcript;
    const report = evaluateTranscript(transcript);
    reports.push(report);
    await writeFile(
      join(reportsDirectory, `${transcript.learnerId}.evaluation.json`),
      `${JSON.stringify(report, null, 2)}\n`,
      "utf8",
    );
  }

  const failedProfiles = reports.filter((report) => report.status === "fail");
  const summary = {
    generatedAt: new Date().toISOString(),
    profilesEvaluated: reports.length,
    status:
      reports.length > 0 && failedProfiles.length === 0 ? "pass" : "fail",
    failedProfiles: failedProfiles.map((report) => report.learnerId),
    failedCriteria: reports.flatMap((report) =>
      report.failedCriteria.map((criterion) => ({
        learnerId: report.learnerId,
        criterion,
      })),
    ),
    apiErrors: reports.flatMap((report) =>
      report.apiErrors.map((error) => ({
        learnerId: report.learnerId,
        ...error,
      })),
    ),
    streamErrors: reports.flatMap((report) =>
      report.streamErrors.map((error) => ({
        learnerId: report.learnerId,
        ...error,
      })),
    ),
    toolErrors: reports.flatMap((report) =>
      report.toolErrors.map((error) => ({
        learnerId: report.learnerId,
        ...error,
      })),
    ),
    harnessErrors: reports.flatMap((report) =>
      report.harnessErrors.map((error) => ({
        learnerId: report.learnerId,
        ...error,
      })),
    ),
    timings: reports.flatMap((report) =>
      report.timing.map((timing) => ({
        learnerId: report.learnerId,
        ...timing,
      })),
    ),
    profiles: reports.map((report) => ({
      learnerId: report.learnerId,
      status: report.status,
      manualReviewRequired: report.manualReviewRequired,
    })),
  };

  await writeFile(
    join(resultsDirectory, "summary.json"),
    `${JSON.stringify(summary, null, 2)}\n`,
    "utf8",
  );
  console.log(JSON.stringify(summary, null, 2));
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  await main();
}

export { evaluateTranscript };
