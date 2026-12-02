import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import type { evaluateTranscript as EvaluateTranscript } from "./evaluate";

type Language = "English" | "Hindi" | "Hinglish";
type Level = "beginner" | "intermediate" | "advanced";
type ProfileTurn = {
  stage: "story_answer" | "teaching" | "explore" | "practice_answer";
  text: string;
};
type LearnerProfile = {
  learnerId: string;
  topic: string;
  concept: string;
  language: Language;
  existingKnowledgeLevel: Level;
  expectedMisconceptions: string[];
  visualRequired: boolean;
  conversationTurns: ProfileTurn[];
  diagnosticAnswer: string;
  expectedTutorBehavior: string[];
  expectedLearningOutcome: string;
};
type UIMessage = {
  id: string;
  role: "user" | "assistant";
  parts: Array<Record<string, unknown>>;
  metadata?: Record<string, unknown>;
};
type CallRecord = {
  operation: string;
  status: number;
  durationMs: number;
  request?: unknown;
  result?: unknown;
  error?: string;
  events?: unknown[];
  assistantText?: string;
  assistantMessage?: UIMessage;
};

const root = import.meta.dirname;
const resultsDirectory = join(root, "results");
const profilesDirectory = join(resultsDirectory, "profiles");
const baseUrl = (
  process.env.EVAL_BASE_URL ??
  process.argv.find((argument) => argument.startsWith("--base-url="))?.slice(11) ??
  "http://localhost:3000"
).replace(/\/+$/, "");
const requestDelayValue =
  process.argv.find((argument) => argument.startsWith("--delay-ms="))?.slice(11) ??
  process.env.EVAL_REQUEST_DELAY_MS ??
  "9000";
const requestDelayMs = Number(requestDelayValue);
if (!Number.isInteger(requestDelayMs) || requestDelayMs < 0) {
  throw new Error("Request delay must be a non-negative integer in milliseconds.");
}
let lastRequestStartedAt = 0;

async function waitForRequestSlot() {
  const remaining = requestDelayMs - (Date.now() - lastRequestStartedAt);
  if (lastRequestStartedAt > 0 && remaining > 0) {
    await delay(remaining);
  }
  lastRequestStartedAt = Date.now();
}

function safeText(value: string) {
  return value
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[REDACTED_API_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]")
    .replace(
      /(GOOGLE_GENERATIVE_AI_API_KEY\s*[=:]\s*)\S+/gi,
      "$1[REDACTED]",
    );
}

function safeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return safeText(value);
  }
  if (Array.isArray(value)) {
    return value.map(safeValue);
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, safeValue(child)]),
    );
  }
  return value;
}

function getTurn(profile: LearnerProfile, stage: ProfileTurn["stage"]) {
  const turn = profile.conversationTurns.find((item) => item.stage === stage);
  if (!turn) {
    throw new Error(`Profile ${profile.learnerId} is missing the ${stage} turn.`);
  }
  return turn.text;
}

function getLearningContext(
  profile: LearnerProfile,
  diagnosis?: Record<string, unknown>,
) {
  const parsedDiagnosis = diagnosis
    ? {
        knownConcepts: diagnosis.knownConcepts,
        knowledgeGaps: diagnosis.knowledgeGaps,
        misconceptions: diagnosis.misconceptions,
        lessonFocus: diagnosis.lessonFocus,
      }
    : undefined;
  return {
    topic: profile.topic,
    concept: profile.concept,
    level: profile.existingKnowledgeLevel,
    language: profile.language,
    planSequence: [profile.concept],
    ...(parsedDiagnosis ? { diagnosis: parsedDiagnosis } : {}),
  };
}

function createUserMessage(
  text: string,
  metadata: Record<string, unknown>,
): UIMessage {
  return {
    id: randomUUID(),
    role: "user",
    parts: [{ type: "text", text }],
    metadata,
  };
}

function buildAssistantMessage(events: unknown[]): UIMessage {
  const textParts = new Map<
    string,
    { text: string; providerMetadata?: Record<string, unknown> }
  >();
  const toolParts = new Map<string, Record<string, unknown>>();
  const orderedKeys: string[] = [];
  let messageId: string = randomUUID();

  for (const event of events) {
    if (
      event === null ||
      typeof event !== "object" ||
      !("type" in event) ||
      typeof event.type !== "string"
    ) {
      continue;
    }
    const chunk = event as Record<string, unknown>;
    if (chunk.type === "start" && typeof chunk.messageId === "string") {
      messageId = chunk.messageId;
    }
    if (
      chunk.type === "text-start" &&
      typeof chunk.id === "string" &&
      !textParts.has(chunk.id)
    ) {
      textParts.set(chunk.id, {
        text: "",
        ...(isRecord(chunk.providerMetadata)
          ? { providerMetadata: chunk.providerMetadata }
          : {}),
      });
      orderedKeys.push(`text:${chunk.id}`);
    } else if (
      chunk.type === "text-delta" &&
      typeof chunk.id === "string" &&
      typeof chunk.delta === "string"
    ) {
      if (!textParts.has(chunk.id)) {
        textParts.set(chunk.id, { text: "" });
        orderedKeys.push(`text:${chunk.id}`);
      }
      const current = textParts.get(chunk.id);
      if (current) {
        textParts.set(chunk.id, {
          ...current,
          text: `${current.text}${chunk.delta}`,
          ...(isRecord(chunk.providerMetadata)
            ? { providerMetadata: chunk.providerMetadata }
            : {}),
        });
      }
    } else if (
      chunk.type === "tool-input-available" &&
      typeof chunk.toolCallId === "string" &&
      typeof chunk.toolName === "string"
    ) {
      const key = `tool:${chunk.toolCallId}`;
      if (!toolParts.has(chunk.toolCallId)) {
        orderedKeys.push(key);
      }
      toolParts.set(chunk.toolCallId, {
        type: `tool-${chunk.toolName}`,
        toolCallId: chunk.toolCallId,
        state: "input-available",
        input: chunk.input,
        ...(typeof chunk.providerExecuted === "boolean"
          ? { providerExecuted: chunk.providerExecuted }
          : {}),
        ...(isRecord(chunk.toolMetadata)
          ? { toolMetadata: chunk.toolMetadata }
          : {}),
        ...(chunk.dynamic === true ? { dynamic: true } : {}),
        ...(typeof chunk.title === "string" ? { title: chunk.title } : {}),
        ...(isRecord(chunk.providerMetadata)
          ? { callProviderMetadata: chunk.providerMetadata }
          : {}),
      });
    } else if (
      chunk.type === "tool-output-available" &&
      typeof chunk.toolCallId === "string"
    ) {
      const current = toolParts.get(chunk.toolCallId);
      if (current) {
        toolParts.set(chunk.toolCallId, {
          ...current,
          state: "output-available",
          output: chunk.output,
          ...(typeof chunk.providerExecuted === "boolean"
            ? { providerExecuted: chunk.providerExecuted }
            : {}),
          ...(isRecord(chunk.toolMetadata)
            ? { toolMetadata: chunk.toolMetadata }
            : {}),
          ...(chunk.dynamic === true ? { dynamic: true } : {}),
          ...(chunk.preliminary === true ? { preliminary: true } : {}),
          ...(isRecord(chunk.providerMetadata)
            ? { resultProviderMetadata: chunk.providerMetadata }
            : {}),
        });
      }
    } else if (
      chunk.type === "tool-output-error" &&
      typeof chunk.toolCallId === "string"
    ) {
      const current = toolParts.get(chunk.toolCallId);
      if (current) {
        toolParts.set(chunk.toolCallId, {
          ...current,
          state: "output-error",
          errorText: chunk.errorText,
          ...(isRecord(chunk.providerMetadata)
            ? { resultProviderMetadata: chunk.providerMetadata }
            : {}),
        });
      }
    }
  }

  const parts = orderedKeys
    .map((key) => {
      if (key.startsWith("text:")) {
        const id = key.slice("text:".length);
        const part = textParts.get(id);
        return part?.text
          ? {
              type: "text",
              text: part.text,
              ...(part.providerMetadata
                ? { providerMetadata: part.providerMetadata }
                : {}),
            }
          : undefined;
      }
      return toolParts.get(key.slice("tool:".length));
    })
    .filter((part): part is Record<string, unknown> => part !== undefined);
  return { id: messageId, role: "assistant", parts };
}

function parseSseEvents(text: string) {
  const events: unknown[] = [];
  for (const block of text.replace(/\r\n/g, "\n").split("\n\n")) {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data || data === "[DONE]") {
      continue;
    }
    try {
      events.push(JSON.parse(data));
    } catch {
      events.push({ type: "unparseable_event", data: safeText(data) });
    }
  }
  return events;
}

async function readResponseEvents(response: Response) {
  const raw = await response.text();
  return { raw, events: parseSseEvents(raw) };
}

async function chat(
  profile: LearnerProfile,
  messages: UIMessage[],
  turn: string,
  metadata: Record<string, unknown>,
  calls: CallRecord[],
) {
  const userMessage = createUserMessage(turn, metadata);
  messages.push(userMessage);
  const request = {
    id: profile.learnerId,
    trigger: "submit-message",
    messageId: userMessage.id,
    messages: [...messages],
  };
  await waitForRequestSlot();
  const started = performance.now();
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch (error) {
    const record: CallRecord = {
      operation: "chat",
      status: 0,
      durationMs: Math.round(performance.now() - started),
      request: safeValue(request),
      error: safeText(error instanceof Error ? error.message : String(error)),
    };
    calls.push(record);
    throw error;
  }

  const { raw, events } =
    response.headers.get("content-type")?.includes("text/event-stream")
      ? await readResponseEvents(response)
      : { raw: "", events: [] };
  const durationMs = Math.round(performance.now() - started);
  if (!response.ok) {
    const errorText = raw || (await response.text());
    const record: CallRecord = {
      operation: "chat",
      status: response.status,
      durationMs,
      request: safeValue(request),
      error: safeText(errorText || `HTTP ${response.status}`),
    };
    calls.push(record);
    throw new Error(`Chat API returned HTTP ${response.status}.`);
  }
  const assistantMessage = buildAssistantMessage(events);
  const assistantText = assistantMessage.parts
    .filter((part) => part.type === "text")
    .map((part) => String(part.text ?? ""))
    .join("");
  messages.push(assistantMessage);
  calls.push({
    operation: "chat",
    status: response.status,
    durationMs,
    request: safeValue(request),
    events: safeValue(events) as unknown[],
    assistantText: safeText(assistantText),
    assistantMessage: safeValue(assistantMessage) as UIMessage,
  });
  return { assistantMessage, assistantText };
}

async function postJson(
  path: string,
  operation: string,
  payload: unknown,
  calls: CallRecord[],
) {
  await waitForRequestSlot();
  const started = performance.now();
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const text = await response.text();
    try {
      body = JSON.parse(text);
    } catch {
      body = { error: safeText(text) };
    }
  } catch (error) {
    const record: CallRecord = {
      operation,
      status: 0,
      durationMs: Math.round(performance.now() - started),
      request: safeValue(payload),
      error: safeText(error instanceof Error ? error.message : String(error)),
    };
    calls.push(record);
    throw error;
  }
  const record: CallRecord = {
    operation,
    status: response.status,
    durationMs: Math.round(performance.now() - started),
    request: safeValue(payload),
    result: safeValue(body),
    ...(!response.ok
      ? {
          error:
            isRecord(body) && typeof body.error === "string"
              ? safeText(body.error)
              : `HTTP ${response.status}`,
        }
      : {}),
  };
  calls.push(record);
  if (!response.ok) {
    throw new Error(`${operation} returned HTTP ${response.status}.`);
  }
  return body;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function findToolOutput(message: UIMessage, toolName: string) {
  for (const part of message.parts) {
    if (
      part.type === `tool-${toolName}` &&
      part.state === "output-available" &&
      isRecord(part.output)
    ) {
      return part.output;
    }
  }
  return undefined;
}

function findNestedQuestion(messages: UIMessage[]) {
  for (const message of [...messages].reverse()) {
    const result = findToolOutput(message, "create_practice");
    if (
      result &&
      result.status === "question_ready" &&
      isRecord(result.question) &&
      typeof result.question.id === "string"
    ) {
      return result.question;
    }
  }
  return undefined;
}

function timelineCall(timeline: string[], entry: string) {
  timeline.push(entry);
}

async function runProfile(profile: LearnerProfile) {
  const messages: UIMessage[] = [];
  const calls: CallRecord[] = [];
  const timeline: string[] = [];
  const baseContext = getLearningContext(profile);
  const addChat = (
    stage: string,
    turn: string,
    metadata: Record<string, unknown>,
  ) => {
    timelineCall(timeline, `chat:${stage}`);
    return chat(profile, messages, turn, metadata, calls);
  };

  try {
    await addChat("understand_start", `I'm ready to learn about ${profile.topic}.`, {
      learningStage: "understand",
      understandLessonStart: true,
      learningContext: baseContext,
    });
    await addChat("story_answer", getTurn(profile, "story_answer"), {
      learningStage: "understand",
      storyBeatReply: true,
      learningContext: baseContext,
    });

    timelineCall(timeline, "diagnosis:generate");
    const questionSet = await postJson(
      "/api/diagnose",
      "diagnosis:generate",
      {
        action: "generate",
        topic: profile.topic,
        concept: profile.concept,
        level: profile.existingKnowledgeLevel,
        prerequisites: [],
        language: profile.language,
      },
      calls,
    );
    const questions =
      isRecord(questionSet) && Array.isArray(questionSet.questions)
        ? questionSet.questions.filter(
            (item): item is Record<string, unknown> =>
              isRecord(item) &&
              typeof item.id === "string" &&
              typeof item.question === "string",
          )
        : [];
    if (questions.length === 0) {
      throw new Error("Diagnostic API returned no usable questions.");
    }
    timelineCall(timeline, "diagnosis:evaluate");
    const assessment = await postJson(
      "/api/diagnose",
      "diagnosis:evaluate",
      {
        action: "evaluate",
        topic: profile.topic,
        concept: profile.concept,
        level: profile.existingKnowledgeLevel,
        prerequisites: [],
        language: profile.language,
        questions,
        answers: questions.map((question) => ({
          id: question.id,
          answer: profile.diagnosticAnswer,
        })),
      },
      calls,
    );
    const diagnosisContext = isRecord(assessment)
      ? getLearningContext(profile, assessment)
      : baseContext;

    await addChat("teaching", getTurn(profile, "teaching"), {
      learningStage: "explore",
      learningContext: diagnosisContext,
    });

    if (profile.visualRequired) {
      await addChat("explore", getTurn(profile, "explore"), {
        learningStage: "explore",
        learningContext: diagnosisContext,
      });
    }

    await addChat(
      "practice_request",
      "Please give me one practice question about this concept.",
      {
        learningStage: "practice",
        learningContext: diagnosisContext,
      },
    );
    const question = findNestedQuestion(messages);
    if (!question) {
      throw new Error("Tutor did not return an active practice question.");
    }
    const answerText = getTurn(profile, "practice_answer");
    await addChat("practice_answer", answerText, {
      learningStage: "practice",
      practiceQuestionId: question.id,
      practiceMode: "answer",
      practiceAnswer: answerText,
      practiceAttempt: 1,
      learningContext: diagnosisContext,
    });
  } catch (error) {
    if (!calls.some((call) => call.error)) {
      calls.push({
        operation: "harness",
        status: 0,
        durationMs: 0,
        error: safeText(error instanceof Error ? error.message : String(error)),
      });
    }
  }

  return {
    learnerId: profile.learnerId,
    topic: profile.topic,
    language: profile.language,
    visualRequired: profile.visualRequired,
    existingKnowledgeLevel: profile.existingKnowledgeLevel,
    expectedMisconceptions: profile.expectedMisconceptions,
    expectedTutorBehavior: profile.expectedTutorBehavior,
    expectedLearningOutcome: profile.expectedLearningOutcome,
    generatedAt: new Date().toISOString(),
    baseUrl,
    requestDelayMs,
    timeline,
    calls,
    conversation: messages.map((message) => safeValue(message)),
  };
}

async function main() {
  await mkdir(profilesDirectory, { recursive: true });
  const profiles = JSON.parse(
    await readFile(join(root, "profiles.json"), "utf8"),
  ) as LearnerProfile[];
  const selectedProfile = process.argv
    .find((argument) => argument.startsWith("--profile="))
    ?.slice("--profile=".length);
  const selectedProfilesArgument = process.argv
    .find((argument) => argument.startsWith("--profiles="))
    ?.slice("--profiles=".length);
  if (selectedProfile && selectedProfilesArgument) {
    throw new Error("Use either --profile or --profiles, not both.");
  }
  const limitArgument = process.argv
    .find((argument) => argument.startsWith("--limit="))
    ?.slice("--limit=".length);
  const limit =
    limitArgument && Number.isInteger(Number(limitArgument))
      ? Math.max(1, Number(limitArgument))
      : profiles.length;
  const requestedIds = selectedProfilesArgument
    ? selectedProfilesArgument.split(",").map((id) => id.trim()).filter(Boolean)
    : selectedProfile
      ? [selectedProfile]
      : undefined;
  const unknownProfiles =
    requestedIds?.filter(
      (id) => !profiles.some((profile) => profile.learnerId === id),
    ) ?? [];
  if (unknownProfiles.length > 0) {
    throw new Error(`Unknown learner profile(s): ${unknownProfiles.join(", ")}`);
  }
  const profilesById = new Map(
    profiles.map((profile) => [profile.learnerId, profile]),
  );
  const selected = requestedIds
    ? requestedIds
        .map((id) => profilesById.get(id))
        .filter((profile): profile is LearnerProfile => profile !== undefined)
    : profiles.slice(0, limit);
  if (selected.length === 0) {
    throw new Error(
      selectedProfile
        ? `Unknown learner profile: ${selectedProfile}`
        : "No profiles are configured.",
    );
  }

  const transcripts = [];
  for (const profile of selected) {
    const transcript = await runProfile(profile);
    transcripts.push(transcript);
    await writeFile(
      join(profilesDirectory, `${profile.learnerId}.transcript.json`),
      `${JSON.stringify(transcript, null, 2)}\n`,
      "utf8",
    );
    const errorCount = transcript.calls.filter(
      (call) => call.status < 200 || call.status >= 300 || call.error,
    ).length;
    console.log(
      `${profile.learnerId}: ${transcript.calls.length} recorded calls, ${errorCount} errors`,
    );
  }

  const evaluatorPath = new URL("./evaluate.ts", import.meta.url).href;
  const { evaluateTranscript }: {
    evaluateTranscript: typeof EvaluateTranscript;
  } = await import(evaluatorPath);
  const reports = transcripts.map((transcript) => evaluateTranscript(transcript));
  for (const report of reports) {
    await writeFile(
      join(profilesDirectory, `${report.learnerId}.evaluation.json`),
      `${JSON.stringify(report, null, 2)}\n`,
      "utf8",
    );
  }
  const failedReports = reports.filter((report) => report.status === "fail");
  const summary = {
    generatedAt: new Date().toISOString(),
    baseUrl,
    requestDelayMs,
    profilesRun: reports.length,
    status: reports.length === selected.length && failedReports.length === 0
      ? "pass"
      : "fail",
    failedProfiles: failedReports.map((report) => report.learnerId),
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
