"use client";

import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useSearchParams } from "next/navigation";
import { PracticeCard } from "../../components/practice/PracticeCard";
import { MasteryReceipt } from "../../components/mastery/MasteryReceipt";
import { collectMasteryLearningEvidence } from "../../lib/mastery-evidence";
import { GyaanBuddy } from "../../components/tutor/GyaanBuddy";
import { VisualRenderer } from "../../components/visuals/VisualRenderer";
import {
  DiagnosticAssessmentSchema,
  DiagnosticEvidenceSchema,
  DiagnosticQuestionSetSchema,
  type DiagnosticAssessment,
  type DiagnosticEvidence,
  type DiagnosticQuestion,
} from "../../lib/diagnostic";
import {
  PracticeContextSchema,
  PracticeQuestionResultSchema,
  PracticeSupportResultSchema,
  type PracticeFeedback,
  type PracticeQuestion,
} from "../../lib/practice";
import {
  ShowVisualInputSchema,
  ShowVisualResultSchema,
  type SeekhoUIMessage,
} from "../../lib/visual-tool";
import { TopicPlanSchema, type TopicPlan } from "../../lib/topic-plan";
import {
  readLearningProgress,
  recordLearningDiagnostic,
  recordLearningMastery,
  recordLearningPractice,
  type MasteryReceiptEvidence,
  type PracticeLearningEvent,
  type PracticeLearningEvidence,
} from "../../lib/learning-progress";
import { MarkdownMessage } from "../../components/tutor/MarkdownMessage";

type Language = "English" | "Hindi" | "Tamil" | "Hinglish" | "Tanglish";
type LanguageSelection = Language | "Auto";
const LANGUAGES: readonly Language[] = [
  "English",
  "Hindi",
  "Tamil",
  "Hinglish",
  "Tanglish",
];

function parseLanguage(value: string | null): LanguageSelection {
  return LANGUAGES.find(
    (language) => language.toLowerCase() === value?.trim().toLowerCase(),
  ) ?? "Auto";
}
type VisualStatusText = {
  preparing: string;
  unavailable: string;
  invalid: string;
  retry: string;
};
type VisualToolPart = Extract<
  SeekhoUIMessage["parts"][number],
  { type: "tool-show_visual" }
>;
type CreatePracticePart = Extract<
  SeekhoUIMessage["parts"][number],
  { type: "tool-create_practice" }
>;
type LearningStageId =
  | "understand"
  | "diagnose"
  | "explore"
  | "practice"
  | "prove";

const LEARNING_STAGES: {
  id: LearningStageId;
  title: string;
  detail: string;
}[] = [
  { id: "understand", title: "Understand", detail: "Learn the basics" },
  { id: "diagnose", title: "Diagnose", detail: "Check your understanding" },
  { id: "explore", title: "Explore", detail: "See real examples" },
  { id: "practice", title: "Practice", detail: "Try it yourself" },
  { id: "prove", title: "Prove Mastery", detail: "Show what you know" },
];

function normalizeConcept(concept: string) {
  return concept.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function conceptsMatch(first: string, second: string) {
  const normalizedFirst = normalizeConcept(first);
  const normalizedSecond = normalizeConcept(second);
  return (
    normalizedFirst === normalizedSecond ||
    (Math.min(normalizedFirst.length, normalizedSecond.length) >= 12 &&
      (normalizedFirst.includes(normalizedSecond) ||
        normalizedSecond.includes(normalizedFirst)))
  );
}

type DerivedPracticeLearningEvent = PracticeLearningEvent & {
  id: string;
  unresolvedConfusion: boolean;
};

function getPracticeLearningEvents(messages: SeekhoUIMessage[]) {
  const concepts = new Map<string, string>();
  const pendingActions = new Map<
    string,
    {
      mode: "answer" | "hint" | "solution";
      attempt?: number;
      masteryCheck: boolean;
    }
  >();
  const hintsByQuestion = new Map<string, number>();
  const events: DerivedPracticeLearningEvent[] = [];

  messages.forEach((message, messageIndex) => {
    const metadata = message.role === "user" ? message.metadata : undefined;
    const questionId = metadata?.practiceQuestionId;
    const mode = metadata?.practiceMode;

    if (
      typeof questionId === "string" &&
      (mode === "answer" || mode === "hint" || mode === "solution")
    ) {
      pendingActions.set(questionId, {
        mode,
        attempt:
          typeof metadata?.practiceAttempt === "number" &&
          Number.isInteger(metadata.practiceAttempt)
            ? metadata.practiceAttempt
            : undefined,
        masteryCheck: metadata?.masteryCheck === true,
      });
    }

    for (const part of message.parts) {
      if (
        part.type === "tool-create_practice" &&
        part.state === "output-available"
      ) {
        const result = PracticeQuestionResultSchema.safeParse(part.output);
        if (result.success && result.data.status === "question_ready") {
          concepts.set(
            result.data.question.id,
            result.data.question.concept,
          );
        }
      }

      if (
        part.type !== "tool-support_practice" ||
        part.state !== "output-available"
      ) {
        continue;
      }

      const result = PracticeSupportResultSchema.safeParse(part.output);
      if (!result.success || result.data.status !== "feedback_ready") {
        continue;
      }

      const feedback = result.data.feedback;
      const action = pendingActions.get(feedback.questionId);
      const concept = concepts.get(feedback.questionId);
      const eventId = action
        ? `${feedback.questionId}:${action.attempt ?? messageIndex}:${action.mode}`
        : "";

      if (action && concept) {
        if (action.mode === "hint" && feedback.status === "hint") {
          events.push({
            id: eventId,
            concept,
            outcome: "hint",
            unresolvedConfusion: false,
          });
        } else if (
          action.mode === "answer" &&
          !action.masteryCheck &&
          (feedback.status === "correct" || feedback.status === "incorrect")
        ) {
          events.push({
            id: eventId,
            concept,
            outcome:
              feedback.status === "incorrect"
                ? "incorrect"
                : (hintsByQuestion.get(feedback.questionId) ?? 0) > 0
                  ? "correct_after_hints"
                  : "correct_without_hints",
            ...(feedback.hint ? { hintProvided: true } : {}),
            ...(feedback.likelyMisunderstanding
              ? { likelyMisunderstanding: feedback.likelyMisunderstanding }
              : {}),
            unresolvedConfusion: feedback.unresolvedConfusion !== false,
          });
        }
      }

      if (feedback.hint) {
        hintsByQuestion.set(
          feedback.questionId,
          (hintsByQuestion.get(feedback.questionId) ?? 0) + 1,
        );
      }
      pendingActions.delete(feedback.questionId);
    }
  });

  return events;
}

function getMasteryCheckQuestionIds(messages: SeekhoUIMessage[]) {
  const questionIds = new Set<string>();
  let awaitingMasteryQuestion = false;

  for (const message of messages) {
    if (message.role === "user") {
      awaitingMasteryQuestion =
        message.metadata?.masteryCheckRequest === true;
    }

    for (const part of message.parts) {
      if (
        part.type !== "tool-create_practice" ||
        part.state !== "output-available"
      ) {
        continue;
      }

      const result = PracticeQuestionResultSchema.safeParse(part.output);
      if (result.success && result.data.status === "question_ready") {
        if (awaitingMasteryQuestion) {
          questionIds.add(result.data.question.id);
        }
        awaitingMasteryQuestion = false;
      }
    }
  }

  return questionIds;
}

function isLanguagePreferenceMessage(text: string) {
  return /^(?:(?:please|now|from now on)\s+)?(?:(?:switch|speak|reply|respond|use|continue)(?:\s+(?:to|in))?\s+|in\s+)?(?:english|hindi|tamil|hinglish|tanglish)(?:\s+(?:please|only|from now on))?[.!?\s]*$/i.test(
    text.trim(),
  );
}

function getExplicitLanguage(text: string): Language | undefined {
  if (!isLanguagePreferenceMessage(text)) {
    return undefined;
  }

  const language = text.match(/\b(english|hindi|tamil|hinglish|tanglish)\b/i)?.[1];
  if (!language) {
    return undefined;
  }

  return (
    LANGUAGES.find(
      (option) => option.toLowerCase() === language.toLowerCase(),
    ) ?? undefined
  );
}

function getWhyThisStep(
  language: Language,
  topic: string,
  concept: string,
  planConcepts: string[],
  diagnosis:
    | {
        startingPoint: "next_concept" | "review_prerequisite";
        knowledgeGaps?: string[];
      }
    | null,
  practiceEvidence: PracticeLearningEvidence[],
) {
  const copy = {
    English: {
      title: "Why this step?",
      struggle: (current: string) =>
        `A couple of your recent practice answers on ${current} were tricky, so we’re slowing down and building it up step by step.`,
      progress: (previous: string, current: string) =>
        `Your practice on ${previous} showed progress, so this next step builds on it with ${current}.`,
      gap: (current: string, learningTopic: string) =>
        `Your baseline answers showed a gap around ${current}, so we’re starting here and connecting it to ${learningTopic}.`,
      foundation: (current: string, learningTopic: string) =>
        `Your baseline suggested revisiting a foundation first, so we’re starting with ${current} before returning to ${learningTopic}.`,
      ready: (current: string) =>
        `Your baseline suggested you’re ready to move ahead, so this path starts with ${current}.`,
      neutral: (learningTopic: string) =>
        `This step is part of your path toward ${learningTopic}; each concept builds on the last.`,
    },
    Hindi: {
      title: "यह कदम क्यों?",
      struggle: (current: string) =>
        `हाल के अभ्यास में ${current} के कुछ जवाब कठिन रहे, इसलिए हम इसे धीरे-धीरे समझेंगे।`,
      progress: (previous: string, current: string) =>
        `आपने ${previous} के अभ्यास में प्रगति दिखाई, इसलिए अगला कदम ${current} उसी पर आगे बढ़ाता है।`,
      gap: (current: string, learningTopic: string) =>
        `आपके शुरुआती जवाबों में ${current} पर एक कमी दिखी, इसलिए हम इसे ${learningTopic} से जोड़कर यहीं से शुरू करेंगे।`,
      foundation: (current: string, learningTopic: string) =>
        `आपके शुरुआती जवाबों से लगा कि पहले एक बुनियादी विचार दोहराना मददगार होगा। इसलिए ${learningTopic} पर लौटने से पहले ${current} से शुरू करेंगे।`,
      ready: (current: string) =>
        `आपके शुरुआती जवाबों ने आगे बढ़ने की तैयारी दिखाई, इसलिए यह रास्ता ${current} से शुरू होता है।`,
      neutral: (learningTopic: string) =>
        `यह ${learningTopic} तक पहुँचने के आपके सीखने के रास्ते का अगला कदम है; हर विचार पिछले पर बनता है।`,
    },
    Tamil: {
      title: "இந்த படி ஏன்?",
      struggle: (current: string) =>
        `சமீபத்திய பயிற்சியில் ${current} பற்றிய சில பதில்கள் சவாலாக இருந்தன; அதனால் இதை மெதுவாக, படிப்படியாகப் பார்ப்போம்.`,
      progress: (previous: string, current: string) =>
        `${previous} பற்றிய பயிற்சியில் நீங்கள் முன்னேற்றம் காட்டினீர்கள்; அதனால் அடுத்த படியாக ${current}-ஐ அதனுடன் இணைத்துப் பார்ப்போம்.`,
      gap: (current: string, learningTopic: string) =>
        `உங்கள் தொடக்கப் பதில்களில் ${current} பற்றிய இடைவெளி தெரிந்தது; அதனால் இதை ${learningTopic}-உடன் இணைத்து இங்கிருந்து தொடங்குகிறோம்.`,
      foundation: (current: string, learningTopic: string) =>
        `முதலில் அடிப்படையை மீண்டும் பார்ப்பது உதவும் என உங்கள் தொடக்கப் பதில்கள் காட்டின. ${learningTopic}-க்கு திரும்புவதற்கு முன் ${current}-இல் தொடங்குகிறோம்.`,
      ready: (current: string) =>
        `அடுத்த நிலைக்குச் செல்ல நீங்கள் தயாராக இருப்பதாக உங்கள் தொடக்கப் பதில்கள் காட்டின; அதனால் இந்தப் பாதை ${current}-இல் தொடங்குகிறது.`,
      neutral: (learningTopic: string) =>
        `${learningTopic}-ஐ நோக்கிய உங்கள் கற்றல் பாதையின் அடுத்த படி இது; ஒவ்வொரு கருத்தும் முந்தையதன் மீது கட்டப்படுகிறது.`,
    },
    Hinglish: {
      title: "Yeh step kyun?",
      struggle: (current: string) =>
        `Recent practice mein ${current} ke kuch answers tricky rahe, isliye hum ise dheere-dheere samjhenge.`,
      progress: (previous: string, current: string) =>
        `Aapne ${previous} ki practice mein progress dikhayi, isliye agla step ${current} usi par build karta hai.`,
      gap: (current: string, learningTopic: string) =>
        `Aapke baseline answers mein ${current} ko lekar ek gap dikha, isliye hum yahin se shuru karke ise ${learningTopic} se jodenge.`,
      foundation: (current: string, learningTopic: string) =>
        `Baseline se laga ki pehle ek foundation dobara dekhna helpful hoga. ${learningTopic} par lautne se pehle ${current} se shuru karte hain.`,
      ready: (current: string) =>
        `Baseline se laga ki aap aage badhne ke liye ready hain, isliye yeh path ${current} se shuru hota hai.`,
      neutral: (learningTopic: string) =>
        `Yeh ${learningTopic} tak pahunchne ke aapke learning path ka agla step hai; har concept pichhle par build karta hai.`,
    },
    Tanglish: {
      title: "Indha step yen?",
      struggle: (current: string) =>
        `${current} pathi recent practice-la sila badhilgal kashtama irundhadhu; adhanaala idhai medhuvaaga, step by step-a purinjukkolvom.`,
      progress: (previous: string, current: string) =>
        `${previous} practice-la neenga munneram kaattineenga; adhanaala indha adutha step ${current}-oda adhai thodarudhu.`,
      gap: (current: string, learningTopic: string) =>
        `Unga baseline badhilgal-la ${current} pathi oru gap therinjadhu; adhanaala idhai ${learningTopic}-oda inaithu inge thodangugirom.`,
      foundation: (current: string, learningTopic: string) =>
        `Mudhalil oru adippadaiyai meendum paarppadhu udhavum-nu unga baseline kaattiyadhu. ${learningTopic}-kku thirumbum mun ${current}-la thodangugirom.`,
      ready: (current: string) =>
        `Unga baseline badhilgal adutha concept-ku neenga thayaar-nu kaattiyadhu; adhanaala indha path ${current}-la thodangudhu.`,
      neutral: (learningTopic: string) =>
        `${learningTopic}-ai nokki pogum unga learning path-la idhu adutha step; ovvoru concept-um mundhaiyadhin mela uruvaagum.`,
    },
  }[language];

  if (!concept || !topic) {
    return null;
  }

  const currentPractice = practiceEvidence.find((evidence) =>
    conceptsMatch(evidence.concept, concept),
  );
  const recentOutcomes = currentPractice?.recentOutcomes.slice(-3) ?? [];
  if (recentOutcomes.filter((outcome) => outcome === "incorrect").length >= 2) {
    return { title: copy.title, message: copy.struggle(concept) };
  }

  const currentIndex = planConcepts.findIndex((item) =>
    conceptsMatch(item, concept),
  );
  const previousConcept = currentIndex > 0 ? planConcepts[currentIndex - 1] : "";
  const previousPractice = practiceEvidence.find((evidence) =>
    conceptsMatch(evidence.concept, previousConcept),
  );
  const previousOutcome =
    previousPractice?.recentOutcomes[
      previousPractice.recentOutcomes.length - 1
    ];
  if (
    previousConcept &&
    (previousOutcome === "correct_after_hints" ||
      previousOutcome === "correct_without_hints")
  ) {
    return {
      title: copy.title,
      message: copy.progress(previousConcept, concept),
    };
  }

  const matchingGap = diagnosis?.knowledgeGaps?.find((gap) =>
    conceptsMatch(gap, concept),
  );
  if (matchingGap) {
    return { title: copy.title, message: copy.gap(matchingGap, topic) };
  }

  if (
    diagnosis?.startingPoint === "review_prerequisite" &&
    planConcepts
      .slice(0, -1)
      .some((item) => conceptsMatch(item, concept))
  ) {
    return { title: copy.title, message: copy.foundation(concept, topic) };
  }

  if (
    diagnosis?.startingPoint === "next_concept" &&
    conceptsMatch(planConcepts[planConcepts.length - 1] ?? "", concept)
  ) {
    return { title: copy.title, message: copy.ready(concept) };
  }

  return { title: copy.title, message: copy.neutral(topic) };
}

const PRACTICE_STATUS: Record<
  Language,
  { preparing: string; unavailable: string }
> = {
  English: {
    preparing: "Preparing a practice question…",
    unavailable: "GrabGyaan couldn’t prepare a practice question. Please try again.",
  },
  Hindi: {
    preparing: "अभ्यास का सवाल तैयार हो रहा है…",
    unavailable: "GrabGyaan अभ्यास का सवाल नहीं बना सका। कृपया फिर से कोशिश करें।",
  },
  Tamil: {
    preparing: "பயிற்சி கேள்வி தயாராகிறது…",
    unavailable:
      "GrabGyaan-ஆல் பயிற்சி கேள்வியைத் தயாரிக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
  },
  Hinglish: {
    preparing: "Practice question taiyaar ho raha hai…",
    unavailable: "GrabGyaan practice question nahi bana paaya. Phir se try karein.",
  },
  Tanglish: {
    preparing: "Practice kelvi thayaar aagudhu…",
    unavailable:
      "GrabGyaan-ala practice kelvi thayaar panna mudiyala. Meendum try pannunga.",
  },
};

function getPracticeLanguage(part: CreatePracticePart): Language {
  const language = part.input?.language;

  if (
    language === "English" ||
    language === "Hindi" ||
    language === "Tamil" ||
    language === "Hinglish" ||
    language === "Tanglish"
  ) {
    return language;
  }

  return "English";
}

function getLearningContextConcept(message: SeekhoUIMessage) {
  const context =
    message.role === "user" ? message.metadata?.learningContext : undefined;
  if (
    !context ||
    typeof context !== "object" ||
    !("concept" in context) ||
    typeof context.concept !== "string"
  ) {
    return undefined;
  }

  return context.concept;
}

const VISUAL_STATUS: Record<
  Language,
  VisualStatusText
> = {
  English: {
    preparing: "Preparing your visual…",
    unavailable: "GrabGyaan couldn’t prepare a flowchart or mindmap. Please try again.",
    invalid: "The generated diagram didn’t pass validation. Please try again.",
    retry: "Try again",
  },
  Hindi: {
    preparing: "आपका दृश्य तैयार हो रहा है…",
    unavailable: "GrabGyaan अभी फ्लोचार्ट या माइंडमैप तैयार नहीं कर सका। फिर से कोशिश करें।",
    invalid: "डायग्राम जाँच में सफल नहीं हुआ। फिर से कोशिश करें।",
    retry: "फिर से कोशिश करें",
  },
  Tamil: {
    preparing: "உங்கள் காட்சி தயாராகிறது…",
    unavailable:
      "GrabGyaan-ஆல் இப்போது ஃப்ளோசார்ட் அல்லது மைண்ட்மேப் உருவாக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
    invalid: "உருவாக்கிய வரைபடம் சரிபார்ப்பில் தேர்ச்சி பெறவில்லை. மீண்டும் முயற்சிக்கவும்.",
    retry: "மீண்டும் முயற்சிக்கவும்",
  },
  Hinglish: {
    preparing: "Aapka visual taiyaar ho raha hai…",
    unavailable: "GrabGyaan abhi flowchart ya mindmap nahi bana paaya. Phir se try karein.",
    invalid: "Diagram validation pass nahi hua. Phir se try karein.",
    retry: "Phir se try karein",
  },
  Tanglish: {
    preparing: "Unga visual thayaar aagudhu…",
    unavailable:
      "GrabGyaan-ala flowchart illa mindmap thayaar panna mudiyala. Meendum try pannunga.",
    invalid:
      "Uruvaakkina diagram validation-la pass aagala. Meendum try pannunga.",
    retry: "Meendum try pannunga",
  },
};

function getLanguage(part: VisualToolPart): Language {
  const language = part.input?.language;

  if (
    language === "English" ||
    language === "Hindi" ||
    language === "Tamil" ||
    language === "Hinglish" ||
    language === "Tanglish"
  ) {
    return language;
  }

  return "English";
}

function VisualToolResult({
  part,
  onRetry,
  completedStoryBeats,
}: {
  part: VisualToolPart;
  onRetry: () => void;
  completedStoryBeats: number;
}) {
  const statusText = VISUAL_STATUS[getLanguage(part)];

  if (part.state === "input-streaming" || part.state === "input-available") {
    return (
      <p className="text-sm text-[var(--learn-muted)]" role="status">
        {statusText.preparing}
      </p>
    );
  }

  if (part.state === "output-available") {
    const validation = ShowVisualResultSchema.safeParse(part.output);
    const unavailableText =
      !validation.success ||
      (validation.data.status === "unavailable" &&
        validation.data.reason === "invalid_visual")
        ? statusText.invalid
        : statusText.unavailable;
    const diagnosticCode =
      validation.success && validation.data.status === "unavailable"
        ? validation.data.diagnosticCode
        : undefined;

    if (validation.success) {
      if (validation.data.status === "ready") {
        return (
          <VisualRenderer
            visual={validation.data.visual}
            completedStoryBeats={completedStoryBeats}
          />
        );
      }
    }

    return (
      <div
        className="flex flex-col items-start gap-3 rounded-xl border border-[var(--learn-border)] bg-[var(--learn-error-bg)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        role="status"
      >
        <p className="text-sm leading-6 text-[var(--learn-error-text)]">
          {unavailableText}
          {diagnosticCode && (
            <span className="mt-1 block text-xs">
              Validation details: {diagnosticCode}
            </span>
          )}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 rounded-lg border border-[var(--learn-border)] px-3 py-2 text-sm font-semibold text-[var(--learn-error-text)] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--learn-error-text)]"
        >
          {statusText.retry}
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col items-start gap-3 rounded-xl border border-[var(--learn-border)] bg-[var(--learn-error-bg)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
      role="status"
    >
      <p className="text-sm leading-6 text-[var(--learn-error-text)]">
        {statusText.unavailable}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="shrink-0 rounded-lg border border-[var(--learn-border)] px-3 py-2 text-sm font-semibold text-[var(--learn-error-text)] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--learn-error-text)]"
      >
        {statusText.retry}
      </button>
    </div>
  );
}

function LearnWorkspace() {
  const searchParams = useSearchParams();
  const initialTopic = searchParams.get("topic")?.trim() ?? "";
  const initialLanguage = parseLanguage(searchParams.get("language"));
  const {
    messages,
    sendMessage,
    status,
    error,
    clearError,
  } = useChat<SeekhoUIMessage>({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });
  const conversationMessagesRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState("");
  const [mobilePanel, setMobilePanel] = useState<"lesson" | "conversation">(
    "lesson",
  );
  const [topic, setTopic] = useState(initialTopic);
  const [selectedLanguage, setSelectedLanguage] =
    useState<LanguageSelection>(initialLanguage);
  const [lessonStarted, setLessonStarted] = useState(false);
  useEffect(() => {
    const messageList = conversationMessagesRef.current;
    if (messageList) {
      messageList.scrollTop = messageList.scrollHeight;
    }
  }, [messages]);
  const [diagnosticQuestions, setDiagnosticQuestions] = useState<
    DiagnosticQuestion[]
  >([]);
  const [diagnosticAnswers, setDiagnosticAnswers] = useState<string[]>([]);
  const [diagnosticAssessment, setDiagnosticAssessment] =
    useState<DiagnosticAssessment | null>(null);
  const [diagnosticEvidence, setDiagnosticEvidence] =
    useState<DiagnosticEvidence | null>(null);
  const [savedDiagnosticEvidence, setSavedDiagnosticEvidence] = useState<
    DiagnosticEvidence[]
  >([]);
  const [savedPracticeEvidence, setSavedPracticeEvidence] = useState<
    PracticeLearningEvidence[]
  >([]);
  const [diagnosticLanguage, setDiagnosticLanguage] =
    useState<Language>("English");
  const [diagnosticLoading, setDiagnosticLoading] = useState(false);
  const [diagnosticError, setDiagnosticError] = useState("");
  const [diagnosticSaveError, setDiagnosticSaveError] = useState("");
  const [selectedConcept, setSelectedConcept] = useState("");
  const [plan, setPlan] = useState<TopicPlan | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState("");
  const [progressSaveError, setProgressSaveError] = useState("");
  const [savedMasteryReceipts, setSavedMasteryReceipts] = useState<
    MasteryReceiptEvidence[]
  >([]);
  const [currentStage, setCurrentStage] = useState(0);
  const [hasManuallyChosenStage, setHasManuallyChosenStage] = useState(false);
  const [understandStoryBeatBaseline, setUnderstandStoryBeatBaseline] =
    useState(0);
  const [completedStagesByConcept, setCompletedStagesByConcept] = useState<
    Record<string, LearningStageId[]>
  >({});
  const [skippedStagesByConcept, setSkippedStagesByConcept] = useState<
    Record<string, LearningStageId[]>
  >({});
  const [journeyNotice, setJourneyNotice] = useState("");
  const masteryRecordedIds = useRef(new Set<string>());
  const practiceRecordedEventIds = useRef(new Set<string>());
  const practiceProgressionEventIds = useRef(new Set<string>());
  const isResponding = status === "submitted" || status === "streaming";
  const planConcepts = useMemo(
    () =>
      plan
        ? [...new Set([...plan.prerequisites, plan.concept])]
        : topic
          ? [topic]
          : [],
    [plan, topic],
  );
  const activeConcept = planConcepts.includes(selectedConcept)
    ? selectedConcept
    : plan?.concept || topic;
  const activeConceptKey = normalizeConcept(activeConcept);
  const whyDiagnosis =
    diagnosticAssessment ??
    savedDiagnosticEvidence.find((evidence) =>
      conceptsMatch(evidence.concept, plan?.concept ?? topic),
    ) ??
    null;
  const whyThisStep = getWhyThisStep(
    selectedLanguage === "Auto"
      ? diagnosticEvidence?.language ?? diagnosticLanguage
      : selectedLanguage,
    topic,
    activeConcept,
    planConcepts,
    whyDiagnosis,
    savedPracticeEvidence,
  );
  const masteryCheckQuestionIds = getMasteryCheckQuestionIds(messages);
  const practiceFeedbackById = new Map<
    string,
    PracticeFeedback
  >();
  const practiceFeedbackMessageIndexById = new Map<string, number>();
  const practiceQuestionById = new Map<string, PracticeQuestion>();
  const practiceConceptById = new Map<string, string>();
  const practiceAttemptsByQuestionId = new Map<string, number>();
  const practiceHintAttemptsByQuestionId = new Map<string, number>();
  const practiceFeedbackErrors = new Set<string>();
  const answeredQuestionIds = new Set<string>();
  const masteryCheckAnsweredQuestionIds = new Set<string>();
  const hintedQuestionIds = new Set<string>();
  const hintMessageIndexesByQuestionId = new Map<string, number[]>();
  const verifiedQuestionIds = new Set<string>();
  const verifiedFeedbackMessageIndexById = new Map<string, number>();
  const recordedMisconceptions: {
    concept: string;
    text: string;
    messageIndex: number;
  }[] = [];
  let latestPracticeQuestionId: string | undefined;
  let latestPracticeQuestion:
    | { question: PracticeQuestion }
    | undefined;

  messages.forEach((message, messageIndex) => {
    const userQuestionId = message.metadata?.practiceQuestionId;
    const userAttempt = message.metadata?.practiceAttempt;
    if (
      message.role === "user" &&
      typeof userQuestionId === "string" &&
      typeof userAttempt === "number" &&
      Number.isInteger(userAttempt) &&
      userAttempt >= 1 &&
      userAttempt <= 20
    ) {
      practiceAttemptsByQuestionId.set(
        userQuestionId,
        Math.max(
          practiceAttemptsByQuestionId.get(userQuestionId) ?? 0,
          userAttempt,
        ),
      );
      if (message.metadata?.practiceMode === "hint") {
        practiceHintAttemptsByQuestionId.set(
          userQuestionId,
          Math.max(
            practiceHintAttemptsByQuestionId.get(userQuestionId) ?? 0,
            userAttempt,
          ),
        );
      }
    }

    if (
      message.role === "user" &&
      typeof userQuestionId === "string" &&
      message.metadata?.practiceMode === "answer"
    ) {
      answeredQuestionIds.add(userQuestionId);
      if (
        message.metadata?.masteryCheck === true &&
        masteryCheckQuestionIds.has(userQuestionId)
      ) {
        masteryCheckAnsweredQuestionIds.add(userQuestionId);
      }
    }

    for (const part of message.parts) {
      if (
        part.type === "tool-create_practice" &&
        part.state === "output-available"
      ) {
        const result = PracticeQuestionResultSchema.safeParse(part.output);
        if (result.success && result.data.status === "question_ready") {
          const question = result.data.question;
          const questionConcept = question.concept;
          latestPracticeQuestionId = question.id;
          practiceQuestionById.set(question.id, question);
          practiceConceptById.set(question.id, questionConcept);
          if (normalizeConcept(questionConcept) === activeConceptKey) {
            latestPracticeQuestion = { question };
          }
        }
      }

      if (
        part.type === "tool-support_practice" &&
        part.state === "output-available"
      ) {
        const result = PracticeSupportResultSchema.safeParse(part.output);
        if (!result.success) {
          continue;
        }

        if (result.data.status === "feedback_ready") {
          const feedback = result.data.feedback;
          practiceFeedbackById.set(feedback.questionId, feedback);
          practiceFeedbackMessageIndexById.set(feedback.questionId, messageIndex);

          if (feedback.hint) {
            hintedQuestionIds.add(feedback.questionId);
            hintMessageIndexesByQuestionId.set(feedback.questionId, [
              ...(hintMessageIndexesByQuestionId.get(feedback.questionId) ?? []),
              messageIndex,
            ]);
          }

          if (feedback.status === "incorrect" && feedback.likelyMisunderstanding) {
            const question = practiceQuestionById.get(feedback.questionId);
            const concept =
              practiceConceptById.get(feedback.questionId) ?? question?.concept;
            if (concept) {
              recordedMisconceptions.push({
                concept,
                text: feedback.likelyMisunderstanding,
                messageIndex,
              });
            }
          }

          if (
            feedback.status === "correct" &&
            feedback.unresolvedConfusion === false &&
            masteryCheckAnsweredQuestionIds.has(feedback.questionId) &&
            !hintedQuestionIds.has(feedback.questionId)
          ) {
            verifiedQuestionIds.add(feedback.questionId);
            verifiedFeedbackMessageIndexById.set(feedback.questionId, messageIndex);
          }
        } else if (result.data.questionId) {
          practiceFeedbackErrors.add(result.data.questionId);
          practiceFeedbackMessageIndexById.set(
            result.data.questionId,
            messageIndex,
          );
        }
      }
    }
  });

  const activePracticeQuestionId =
    latestPracticeQuestion &&
    latestPracticeQuestion.question.id === latestPracticeQuestionId
      ? latestPracticeQuestion.question.id
      : undefined;
  const latestUserIndex = messages.reduce(
    (latestIndex, message, index) =>
      message.role === "user" ? index : latestIndex,
    -1,
  );
  const currentConceptQuestionIds = [...practiceConceptById.entries()]
    .filter(([, concept]) => normalizeConcept(concept) === activeConceptKey)
    .map(([questionId]) => questionId);
  const hasPracticeAttempt = currentConceptQuestionIds.some(
    (questionId) =>
      answeredQuestionIds.has(questionId) &&
      practiceFeedbackById.has(questionId) &&
      practiceFeedbackById.get(questionId)?.status !== "solution",
  );
  const verifiedQuestionIdsForConcept = [...verifiedQuestionIds].filter(
    (questionId) =>
      normalizeConcept(
        practiceConceptById.get(questionId) ??
          practiceQuestionById.get(questionId)?.concept ??
          "",
      ) === activeConceptKey,
  );
  const latestVerifiedQuestionId = verifiedQuestionIdsForConcept.sort(
    (first, second) =>
      (verifiedFeedbackMessageIndexById.get(first) ?? -1) -
      (verifiedFeedbackMessageIndexById.get(second) ?? -1),
  ).at(-1);
  const verifiedQuestion = latestVerifiedQuestionId
    ? practiceQuestionById.get(latestVerifiedQuestionId)
    : undefined;
  const latestVerifiedMessageIndex = latestVerifiedQuestionId
    ? verifiedFeedbackMessageIndexById.get(latestVerifiedQuestionId) ?? -1
    : -1;
  const correctedMisconception = recordedMisconceptions
    .filter(
      (item) =>
        normalizeConcept(item.concept) === activeConceptKey &&
        item.messageIndex < latestVerifiedMessageIndex,
    )
    .at(-1)?.text;
  // Hints on ordinary practice never count against a verified mastery question.
  const hintsUsedForVerified = verifiedQuestionIdsForConcept.reduce(
    (total, questionId) =>
      total +
      (hintMessageIndexesByQuestionId.get(questionId) ?? []).filter(
        (messageIndex) =>
          messageIndex < (verifiedFeedbackMessageIndexById.get(questionId) ?? -1),
      ).length,
    0,
  );
  const sessionMasteryReceipt: MasteryReceiptEvidence | undefined =
    verifiedQuestion && verifiedQuestionIdsForConcept.length > 0
      ? {
          concept: activeConcept,
          masteryResult: "correct_without_hints",
          verifiedQuestionCount: verifiedQuestionIdsForConcept.length,
          hintsUsed: hintsUsedForVerified,
          language: verifiedQuestion.language,
          ...(correctedMisconception
            ? { misconceptionCorrected: correctedMisconception }
            : {}),
          learningEvidence: collectMasteryLearningEvidence({
            messages,
            concept: activeConcept,
            verifiedMessageIndex: latestVerifiedMessageIndex,
            knowledgeGaps:
              savedDiagnosticEvidence.find(
                (evidence) => normalizeConcept(evidence.concept) === activeConceptKey,
              )?.knowledgeGaps ?? [],
          }),
        }
      : undefined;
  const savedMasteryReceipt = savedMasteryReceipts.find(
    (receipt) => normalizeConcept(receipt.concept) === activeConceptKey,
  );
  const activeMasteryReceipt = sessionMasteryReceipt ?? savedMasteryReceipt;
  const hasMastery = Boolean(activeMasteryReceipt);
  const latestIsMastery = Boolean(
    latestPracticeQuestion &&
      masteryCheckQuestionIds.has(latestPracticeQuestion.question.id),
  );
  // Why the latest correct answer did not produce verified mastery. Hints are judged only on
  // that question's own ID, so hints on earlier learning questions never appear here.
  const latestQuestionId = latestPracticeQuestion?.question.id;
  const latestQuestionFeedback = latestQuestionId
    ? practiceFeedbackById.get(latestQuestionId)
    : undefined;
  const unverifiedCorrectReason:
    | "hints_used"
    | "not_mastery_check"
    | "not_answered_as_mastery_check"
    | "confusion_flagged"
    | "not_verified"
    | undefined =
    latestQuestionId && latestQuestionFeedback?.status === "correct"
      ? hintedQuestionIds.has(latestQuestionId)
        ? "hints_used"
        : !latestIsMastery
          ? "not_mastery_check"
          : !masteryCheckAnsweredQuestionIds.has(latestQuestionId)
            ? "not_answered_as_mastery_check"
            : latestQuestionFeedback.unresolvedConfusion !== false
              ? "confusion_flagged"
              : "not_verified"
      : undefined;
  const lastMasteryQuestionId = [...masteryCheckQuestionIds].at(-1);
  const lastMasteryFeedback = lastMasteryQuestionId
    ? practiceFeedbackById.get(lastMasteryQuestionId)
    : undefined;
  // Failed mastery stays in remediation until a targeted question for it is answered correctly.
  const lastMasteryFailed =
    lastMasteryQuestionId !== undefined &&
    (lastMasteryFeedback?.status === "incorrect" ||
      practiceFeedbackErrors.has(lastMasteryQuestionId)) &&
    ![...practiceQuestionById.values()].some(
      (question) =>
        question.remediationFor === lastMasteryQuestionId &&
        practiceFeedbackById.get(question.id)?.status === "correct",
    );
  const failedMasteryMisunderstanding = lastMasteryFailed
    ? lastMasteryFeedback?.likelyMisunderstanding
    : undefined;
  const completedStageIds =
    completedStagesByConcept[activeConceptKey] ?? [];
  const skippedStageIds = skippedStagesByConcept[activeConceptKey] ?? [];
  const understandComplete = completedStageIds.includes("understand");
  const diagnoseComplete = completedStageIds.includes("diagnose");
  const exploreComplete =
    completedStageIds.includes("explore") || skippedStageIds.includes("explore");
  const practiceComplete = hasPracticeAttempt;
  const stageComplete = [
    understandComplete,
    diagnoseComplete,
    completedStageIds.includes("explore"),
    practiceComplete,
    hasMastery,
  ];
  const activeStage =
    hasMastery && !hasManuallyChosenStage
      ? 4
      : hasMastery && currentStage === 3
        ? 4
        : currentStage;
  const latestAssistantMessageIndex = messages.reduce(
    (latestIndex, message, index) =>
      message.role === "assistant" &&
      message.parts.some((part) => part.type === "text" && part.text.trim())
        ? index
        : latestIndex,
    -1,
  );
  const latestAssistantMessage = messages[latestAssistantMessageIndex];
  const tutorHasResponded =
    latestAssistantMessageIndex > latestUserIndex;
  const latestAssistantTextParts = tutorHasResponded
    ? latestAssistantMessage?.parts.filter(
        (part) => part.type === "text" && part.text.trim(),
      ) ?? []
    : [];
  let storyQuestionPending = false;
  let preservePendingStoryQuestion = false;
  for (const message of messages) {
    if (message.role === "user") {
      const userText = message.parts
        .map((part) => (part.type === "text" ? part.text : ""))
        .join("\n");
      if (
        storyQuestionPending &&
        isLanguagePreferenceMessage(userText)
      ) {
        preservePendingStoryQuestion = true;
      } else {
        storyQuestionPending = false;
        preservePendingStoryQuestion = false;
      }
      continue;
    }

    const assistantText = message.parts
      .map((part) => (part.type === "text" ? part.text : ""))
      .join("\n")
      .trim();
    if (!assistantText) {
      continue;
    }
    if (preservePendingStoryQuestion) {
      preservePendingStoryQuestion = false;
      continue;
    }
    storyQuestionPending = /[?؟？]\s*(?:[*_`)]*)$/.test(assistantText);
  }
  const tutorAwaitingChoice = storyQuestionPending;
  let pendingStoryReplies = 0;
  let completedStoryBeatCount = 0;
  for (const message of messages) {
    if (
      message.role === "user" &&
      (message.metadata?.understandInteractionReply === true ||
        message.metadata?.storyBeatReply === true)
    ) {
      pendingStoryReplies += 1;
    }
    if (
      message.role === "assistant" &&
      message.parts.some((part) => part.type === "text" && part.text.trim()) &&
      pendingStoryReplies > 0
    ) {
      completedStoryBeatCount += pendingStoryReplies;
      pendingStoryReplies = 0;
    }
  }
  const canContinueUnderstanding =
    tutorHasResponded &&
    completedStoryBeatCount > understandStoryBeatBaseline;
  const storyProgressForVisual =
    completedStoryBeatCount +
    (tutorHasResponded &&
    !tutorAwaitingChoice &&
    completedStoryBeatCount === 0
      ? 1
      : 0);

  const learningConceptAtMessageIndex = messages.reduce<
    (string | undefined)[]
  >(
    (concepts, message, index) => [
      ...concepts,
      getLearningContextConcept(message) ?? concepts[index - 1],
    ],
    [],
  );
  const hasChatVisual = messages.some((message) =>
      message.parts.some((part) => {
        if (
          part.type !== "tool-show_visual" ||
          part.state !== "output-available"
        ) {
          return false;
        }

        const result = ShowVisualResultSchema.safeParse(part.output);
        return (
          result.success &&
          result.data.status === "ready" &&
          normalizeConcept(result.data.visual.focus) === activeConceptKey
        );
      }),
    );
  const hasPlanVisual =
    normalizeConcept(plan?.concept ?? "") === activeConceptKey &&
    Boolean(plan?.visual);
  const hasVisual = hasChatVisual || hasPlanVisual;
  const matchingVisualParts = messages.flatMap((message, messageIndex) =>
    message.parts.filter((part): part is VisualToolPart => {
      if (part.type !== "tool-show_visual") {
        return false;
      }

      const result =
        part.state === "output-available"
          ? ShowVisualResultSchema.safeParse(part.output)
          : undefined;
      if (result?.success && result.data.status === "ready") {
        return normalizeConcept(result.data.visual.focus) === activeConceptKey;
      }

      const contextConcept = learningConceptAtMessageIndex[messageIndex];
      if (contextConcept) {
        return normalizeConcept(contextConcept) === activeConceptKey;
      }

      const visualInput = ShowVisualInputSchema.safeParse(part.input);
      return (
        !visualInput.success ||
        normalizeConcept(visualInput.data.concept) === activeConceptKey
      );
    }),
  );
  const matchingPracticeParts = messages.flatMap((message, messageIndex) =>
    message.parts.filter((part): part is CreatePracticePart => {
      if (part.type !== "tool-create_practice") {
        return false;
      }

      if (part.state === "output-available") {
        const result = PracticeQuestionResultSchema.safeParse(part.output);
        if (
          result.success &&
          result.data.status === "question_ready"
        ) {
          return (
            normalizeConcept(result.data.question.concept) ===
            activeConceptKey
          );
        }
      }

      const contextConcept = learningConceptAtMessageIndex[messageIndex];
      if (contextConcept) {
        return normalizeConcept(contextConcept) === activeConceptKey;
      }

      const context = PracticeContextSchema.safeParse(part.input);
      return (
        !context.success ||
        normalizeConcept(context.data.concept) === activeConceptKey
      );
    }),
  );
  const buildLearningContext = useCallback(
    (
      text: string,
      contextOverride?: { topic: string; concept: string },
    ) => {
      const contextConcept = contextOverride?.concept ?? activeConcept;
      const practiceEvidence = savedPracticeEvidence.find(
        (evidence) =>
          normalizeConcept(evidence.concept) ===
          normalizeConcept(contextConcept),
      );
      const language = getExplicitLanguage(text) ?? selectedLanguage;
      return {
        topic: contextOverride?.topic ?? (topic || text),
        concept: contextConcept || text,
        ...(plan ? { level: plan.estimatedLevel } : {}),
        ...(plan ? { planSequence: planConcepts } : {}),
        ...(diagnosticAssessment
          ? {
              diagnosis: {
                knownConcepts: diagnosticAssessment.knownConcepts,
                knowledgeGaps: diagnosticAssessment.knowledgeGaps,
                misconceptions: diagnosticAssessment.misconceptions,
                lessonFocus: diagnosticAssessment.lessonFocus,
              },
            }
          : {}),
        ...(practiceEvidence ? { practiceEvidence } : {}),
        ...(language !== "Auto" ? { language } : {}),
      };
    },
    [
      activeConcept,
      diagnosticAssessment,
      plan,
      planConcepts,
      savedPracticeEvidence,
      selectedLanguage,
      topic,
    ],
  );
  const startLearning = useCallback(
    (
      text: string,
      metadata?: Record<string, unknown>,
      contextOverride?: { topic: string; concept: string },
    ) => {
      void sendMessage({
        text,
        metadata: {
          ...metadata,
          learningContext: buildLearningContext(text, contextOverride),
        },
      });
    },
    [buildLearningContext, sendMessage],
  );

  useEffect(() => {
    if (!topic) {
      return;
    }

    const controller = new AbortController();

    async function loadPlan() {
      setPlanLoading(true);
      setPlanError("");

      try {
        const response = await fetch("/api/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            topic,
            ...(initialLanguage !== "Auto"
              ? { learnerProfile: { language: initialLanguage } }
              : {}),
          }),
          signal: controller.signal,
        });
        const body: unknown = await response.json();

        if (!response.ok) {
          const message =
            body &&
            typeof body === "object" &&
            "error" in body &&
            typeof body.error === "string"
              ? body.error
              : "The learning plan could not be created.";
          throw new Error(message);
        }

        const validation = TopicPlanSchema.safeParse(body);
        if (!validation.success) {
          throw new Error("The generated learning plan was not valid.");
        }

        setPlan(validation.data);
      } catch (loadError) {
        if (loadError instanceof Error && loadError.name === "AbortError") {
          return;
        }

        setPlan(null);
        setPlanError(
          loadError instanceof Error
            ? loadError.message
            : "The learning plan could not be created.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setPlanLoading(false);
        }
      }
    }

    void loadPlan();
    return () => controller.abort();
  }, [initialLanguage, topic]);

  useEffect(() => {
    if (!topic) {
      return;
    }

    void Promise.resolve().then(() => {
      try {
        const progress = readLearningProgress().find(
          (entry) => normalizeConcept(entry.topic) === normalizeConcept(topic),
        );
        setSavedMasteryReceipts(
          progress?.receipts?.filter((receipt) => receipt.masteryCheck === true) ??
            [],
        );
        setSavedDiagnosticEvidence(progress?.diagnostics ?? []);
        setSavedPracticeEvidence(progress?.practice ?? []);
      } catch (loadError) {
        setProgressSaveError(
          loadError instanceof Error
            ? loadError.message
            : "Saved learning progress could not be loaded on this device.",
        );
      }
    });
  }, [topic]);

  useEffect(() => {
    if (!topic) {
      return;
    }

    const practiceEvents = getPracticeLearningEvents(messages);
    const newEvents = practiceEvents.filter((event) => {
      if (practiceRecordedEventIds.current.has(event.id)) {
        return false;
      }
      practiceRecordedEventIds.current.add(event.id);
      return true;
    });

    if (status === "ready") {
      const latestAnswerEvent = [...practiceEvents]
        .reverse()
        .find(
          (event) =>
            normalizeConcept(event.concept) === activeConceptKey &&
            event.outcome !== "hint",
        );
      if (
        latestAnswerEvent &&
        !latestAnswerEvent.unresolvedConfusion &&
        (latestAnswerEvent.outcome === "correct_after_hints" ||
          latestAnswerEvent.outcome === "correct_without_hints") &&
        !practiceProgressionEventIds.current.has(latestAnswerEvent.id)
      ) {
        const currentIndex = planConcepts.findIndex(
          (concept) =>
            normalizeConcept(concept) ===
            normalizeConcept(latestAnswerEvent.concept),
        );
        const nextConcept = planConcepts
          .slice(currentIndex + 1)
          .find(
            (concept) =>
              !savedMasteryReceipts.some(
                (receipt) =>
                  normalizeConcept(receipt.concept) ===
                  normalizeConcept(concept),
              ),
          );
        if (nextConcept) {
            practiceProgressionEventIds.current.add(latestAnswerEvent.id);
          void Promise.resolve().then(() => {
            setSelectedConcept(nextConcept);
            setCurrentStage(2);
            setJourneyNotice(
                `You’ve made progress on ${latestAnswerEvent.concept}. Continue with ${nextConcept}.`,
            );
          });
        }
      }
    }

    if (newEvents.length === 0) {
      return;
    }

    void Promise.resolve().then(() => {
      try {
        let updatedProgress = readLearningProgress();
        for (const event of newEvents) {
          updatedProgress = recordLearningPractice(topic, {
            concept: event.concept,
            outcome: event.outcome,
            ...(event.hintProvided ? { hintProvided: true } : {}),
            ...(event.likelyMisunderstanding
              ? { likelyMisunderstanding: event.likelyMisunderstanding }
              : {}),
          });
        }
        const topicProgress = updatedProgress.find(
          (entry) => normalizeConcept(entry.topic) === normalizeConcept(topic),
        );
        setSavedPracticeEvidence(topicProgress?.practice ?? []);
        setProgressSaveError("");
      } catch (saveError) {
        for (const event of newEvents) {
          practiceRecordedEventIds.current.delete(event.id);
        }
        setProgressSaveError(
          saveError instanceof Error
            ? saveError.message
            : "Practice progress could not be saved on this device.",
        );
      }
    });
  }, [
    activeConceptKey,
    messages,
    planConcepts,
    savedMasteryReceipts,
    status,
    topic,
  ]);

  useEffect(() => {
    if (!topic) {
      return;
    }

    const questions = new Map<string, PracticeQuestion>();
    const concepts = new Map<string, string>();
    const masteryCheckAnswerIds = new Set<string>();
    const masteryCheckQuestionIds = getMasteryCheckQuestionIds(messages);
    const hintedQuestionIds = new Set<string>();
    const hintMessageIndexes = new Map<string, number[]>();
    const verifiedAt = new Map<string, number>();
    const misconceptions: {
      concept: string;
      text: string;
      messageIndex: number;
    }[] = [];

    messages.forEach((message, messageIndex) => {
      const questionId = message.metadata?.practiceQuestionId;
      if (
        message.role === "user" &&
        typeof questionId === "string" &&
        message.metadata?.practiceMode === "answer"
      ) {
        if (
          message.metadata?.masteryCheck === true &&
          masteryCheckQuestionIds.has(questionId)
        ) {
          masteryCheckAnswerIds.add(questionId);
        }
      }

      for (const part of message.parts) {
        if (
          part.type === "tool-create_practice" &&
          part.state === "output-available"
        ) {
          const result = PracticeQuestionResultSchema.safeParse(part.output);
          if (result.success && result.data.status === "question_ready") {
            questions.set(result.data.question.id, result.data.question);
            const context = PracticeContextSchema.safeParse(part.input);
            if (context.success) {
              concepts.set(result.data.question.id, context.data.concept);
            }
          }
        }

        if (
          part.type === "tool-support_practice" &&
          part.state === "output-available"
        ) {
          const result = PracticeSupportResultSchema.safeParse(part.output);
          if (!result.success || result.data.status !== "feedback_ready") {
            continue;
          }

          const feedback = result.data.feedback;
          if (feedback.hint) {
            hintedQuestionIds.add(feedback.questionId);
            hintMessageIndexes.set(feedback.questionId, [
              ...(hintMessageIndexes.get(feedback.questionId) ?? []),
              messageIndex,
            ]);
          }

          const question = questions.get(feedback.questionId);
          const concept =
            concepts.get(feedback.questionId) ?? question?.concept;
          if (
            feedback.status === "incorrect" &&
            feedback.likelyMisunderstanding &&
            concept
          ) {
            misconceptions.push({
              concept,
              text: feedback.likelyMisunderstanding,
              messageIndex,
            });
          }

          if (
            feedback.status === "correct" &&
            feedback.unresolvedConfusion === false &&
            masteryCheckAnswerIds.has(feedback.questionId) &&
            masteryCheckQuestionIds.has(feedback.questionId) &&
            !hintedQuestionIds.has(feedback.questionId)
          ) {
            verifiedAt.set(feedback.questionId, messageIndex);
          }
        }
      }
    });

    if (verifiedAt.size === 0) {
      return;
    }

    void Promise.resolve().then(() => {
      try {
        const verifiedByConcept = new Map<
          string,
          { concept: string; questionIds: string[] }
        >();
        for (const questionId of verifiedAt.keys()) {
          const question = questions.get(questionId);
          const concept = concepts.get(questionId) ?? question?.concept;
          if (!question || !concept) {
            continue;
          }
          const key = normalizeConcept(concept);
          const current = verifiedByConcept.get(key) ?? {
            concept,
            questionIds: [],
          };
          current.questionIds.push(questionId);
          verifiedByConcept.set(key, current);
        }

        for (const { concept, questionIds } of verifiedByConcept.values()) {
          if (!questionIds.some((questionId) => !masteryRecordedIds.current.has(questionId))) {
            continue;
          }

          const orderedQuestionIds = questionIds.sort(
            (first, second) =>
              (verifiedAt.get(first) ?? -1) - (verifiedAt.get(second) ?? -1),
          );
          const latestQuestionId = orderedQuestionIds.at(-1);
          const latestQuestion = latestQuestionId
            ? questions.get(latestQuestionId)
            : undefined;
          if (!latestQuestion) {
            continue;
          }

          const latestVerifiedAt = latestQuestionId
            ? verifiedAt.get(latestQuestionId) ?? -1
            : -1;
          // Count hints only on the verified questions themselves, never on other practice.
          const hintsUsed = questionIds.reduce(
            (total, questionId) =>
              total +
              (hintMessageIndexes.get(questionId) ?? []).filter(
                (messageIndex) => messageIndex < (verifiedAt.get(questionId) ?? -1),
              ).length,
            0,
          );
          const misconceptionCorrected = misconceptions
            .filter(
              (item) =>
                normalizeConcept(item.concept) === normalizeConcept(concept) &&
                item.messageIndex < latestVerifiedAt,
            )
            .at(-1)?.text;
          const receipt: MasteryReceiptEvidence = {
            concept,
            masteryResult: "correct_without_hints",
            masteryCheck: true,
            verifiedQuestionCount: orderedQuestionIds.length,
            hintsUsed,
            language: latestQuestion.language,
            ...(misconceptionCorrected
              ? { misconceptionCorrected }
              : {}),
            learningEvidence: collectMasteryLearningEvidence({
              messages,
              concept,
              verifiedMessageIndex: latestVerifiedAt,
              knowledgeGaps:
                savedDiagnosticEvidence.find(
                  (evidence) => normalizeConcept(evidence.concept) === normalizeConcept(concept),
                )?.knowledgeGaps ?? [],
            }),
          };

          recordLearningMastery(topic, concept, receipt);
          for (const questionId of questionIds) {
            masteryRecordedIds.current.add(questionId);
          }
          setSavedMasteryReceipts((current) => [
            ...current.filter(
              (savedReceipt) =>
                normalizeConcept(savedReceipt.concept) !==
                normalizeConcept(concept),
            ),
            receipt,
          ]);
        }
        setProgressSaveError("");
      } catch (saveError) {
        setProgressSaveError(
          saveError instanceof Error
            ? saveError.message
            : "Your demonstrated mastery could not be saved on this device.",
        );
      }
    });
  }, [messages, savedDiagnosticEvidence, topic]);

  async function beginDiagnostic(
    targetTopic = topic,
    targetConcept = activeConcept,
  ) {
    if (!targetTopic.trim() || isResponding || diagnosticLoading) {
      return;
    }

    const savedEvidence = savedDiagnosticEvidence.find(
      (evidence) =>
        normalizeConcept(evidence.concept) ===
        normalizeConcept(targetConcept || targetTopic),
    );
    if (savedEvidence) {
      restoreDiagnosticEvidence(savedEvidence);
      markStageCompleted("diagnose");
      setCurrentStage(1);
      setJourneyNotice("");
      return;
    }

    setDiagnosticLoading(true);
    setDiagnosticError("");
    setDiagnosticSaveError("");
    setDiagnosticQuestions([]);
    setDiagnosticAnswers([]);
    setDiagnosticAssessment(null);
    setDiagnosticEvidence(null);
    const targetConceptKey = normalizeConcept(targetConcept || targetTopic);
    setCompletedStagesByConcept((current) => ({
      ...current,
      [targetConceptKey]: (current[targetConceptKey] ?? []).filter(
        (stage) => stage !== "diagnose",
      ),
    }));
    setSkippedStagesByConcept((current) => ({
      ...current,
      [targetConceptKey]: (current[targetConceptKey] ?? []).filter(
        (stage) => stage !== "explore",
      ),
    }));
    setCurrentStage(1);
    setJourneyNotice("");
    clearError();

    try {
      const response = await fetch("/api/diagnose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          topic: targetTopic,
          concept: targetConcept || targetTopic,
          level: plan?.estimatedLevel ?? "beginner",
          prerequisites: plan?.prerequisites ?? [],
          ...(selectedLanguage !== "Auto"
            ? { language: selectedLanguage }
            : {}),
        }),
      });
      const body: unknown = await response.json();

      if (!response.ok) {
        const message =
          body &&
          typeof body === "object" &&
          "error" in body &&
          typeof body.error === "string"
            ? body.error
            : "GrabGyaan couldn’t prepare the diagnostic.";
        throw new Error(message);
      }

      const validation = DiagnosticQuestionSetSchema.safeParse(body);
      if (!validation.success) {
        throw new Error("GrabGyaan returned an invalid diagnostic.");
      }

      setDiagnosticQuestions(validation.data.questions);
      setDiagnosticAnswers(validation.data.questions.map(() => ""));
      setDiagnosticLanguage(validation.data.language);
    } catch (loadError) {
      setDiagnosticError(
        loadError instanceof Error
          ? loadError.message
          : "GrabGyaan couldn’t prepare the diagnostic. Please try again.",
      );
    } finally {
      setDiagnosticLoading(false);
    }
  }

  async function submitDiagnostic(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!diagnosticQuestions.length || diagnosticLoading || isResponding) {
      return;
    }

    const answers = diagnosticQuestions.map((question, index) => ({
      id: question.id,
      answer: diagnosticAnswers[index]?.trim() ?? "",
    }));
    if (answers.some((answer) => !answer.answer)) {
      return;
    }

    setDiagnosticLoading(true);
    setDiagnosticError("");
    clearError();

    try {
      const response = await fetch("/api/diagnose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "evaluate",
          topic,
          concept: activeConcept,
          level: plan?.estimatedLevel ?? "beginner",
          prerequisites: plan?.prerequisites ?? [],
          language: diagnosticLanguage,
          questions: diagnosticQuestions,
          answers,
        }),
      });
      const body: unknown = await response.json();

      if (!response.ok) {
        const message =
          body &&
          typeof body === "object" &&
          "error" in body &&
          typeof body.error === "string"
            ? body.error
            : "GrabGyaan couldn’t assess the diagnostic answers.";
        throw new Error(message);
      }

      const assessmentValidation = DiagnosticAssessmentSchema.safeParse(body);
      if (!assessmentValidation.success) {
        throw new Error("GrabGyaan returned an invalid diagnostic assessment.");
      }

      const assessment = assessmentValidation.data;
      const evidenceValidation = DiagnosticEvidenceSchema.safeParse({
        concept: activeConcept,
        questions: diagnosticQuestions.map((question, index) => ({
          question: question.question,
          answer: answers[index].answer,
        })),
        ...assessment,
        language: diagnosticLanguage,
        completedAt: new Date().toISOString(),
      });
      if (!evidenceValidation.success) {
        throw new Error("The diagnostic evidence could not be recorded.");
      }

      setDiagnosticAssessment(assessment);
      setDiagnosticEvidence(evidenceValidation.data);
      markStageCompleted("diagnose");
      setCurrentStage(1);

      try {
        const updatedProgress = recordLearningDiagnostic(
          topic,
          evidenceValidation.data,
        );
        const updatedTopicProgress = updatedProgress.find(
          (entry) => normalizeConcept(entry.topic) === normalizeConcept(topic),
        );
        setSavedDiagnosticEvidence(updatedTopicProgress?.diagnostics ?? []);
        setDiagnosticSaveError("");
      } catch (saveError) {
        setDiagnosticSaveError(
          saveError instanceof Error
            ? saveError.message
            : "Your baseline answers could not be saved on this device.",
        );
      }

    } catch (assessmentError) {
      setDiagnosticError(
        assessmentError instanceof Error
          ? assessmentError.message
          : "GrabGyaan couldn’t assess the diagnostic answers. Please try again.",
      );
    } finally {
      setDiagnosticLoading(false);
    }
  }

  function restoreDiagnosticEvidence(evidence: DiagnosticEvidence) {
    setDiagnosticEvidence(evidence);
    setDiagnosticQuestions(
      evidence.questions.map((question, index) => ({
        id: `saved-diagnostic-${index + 1}`,
        question: question.question,
      })),
    );
    setDiagnosticAnswers(evidence.questions.map((question) => question.answer));
    setDiagnosticLanguage(evidence.language);
    setDiagnosticAssessment({
      startingPoint: evidence.startingPoint,
      summary: evidence.summary,
      findings: evidence.findings ?? [evidence.summary],
      knownConcepts: evidence.knownConcepts ?? [],
      knowledgeGaps: evidence.knowledgeGaps ?? [],
      misconceptions: evidence.misconceptions ?? [],
      lessonFocus: evidence.lessonFocus,
    });
    setDiagnosticError("");
    setDiagnosticSaveError("");
  }

  async function continueToExplore() {
    if (!diagnosticEvidence || planLoading) {
      return;
    }

    setPlanLoading(true);
    setPlanError("");
    const learningGoal = plan?.concept ?? topic;
    const learnerLevel = plan?.estimatedLevel ?? "beginner";

    try {
      const evidence =
        savedDiagnosticEvidence.find(
          (item) =>
            normalizeConcept(item.concept) ===
            normalizeConcept(diagnosticEvidence.concept),
        ) ?? diagnosticEvidence;
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic,
          question: learningGoal,
          learnerProfile: {
            goal: learningGoal,
            level: learnerLevel,
            language:
              selectedLanguage === "Auto"
                ? evidence.language
                : selectedLanguage,
            diagnosis: {
              startingPoint: evidence.startingPoint,
              knownConcepts: evidence.knownConcepts ?? [],
              knowledgeGaps: evidence.knowledgeGaps ?? [],
              misconceptions: evidence.misconceptions ?? [],
              findings: evidence.findings ?? [evidence.summary],
              lessonFocus: evidence.lessonFocus,
            },
          },
        }),
      });
      const body: unknown = await response.json();

      if (!response.ok) {
        const message =
          body &&
          typeof body === "object" &&
          "error" in body &&
          typeof body.error === "string"
            ? body.error
            : "The personalized learning plan could not be created.";
        throw new Error(message);
      }

      const validation = TopicPlanSchema.safeParse(body);
      if (!validation.success) {
        throw new Error("The personalized learning plan was not valid.");
      }

      const knownConcepts = evidence.knownConcepts ?? [];
      const generatedConceptMatchesGoal =
        normalizeConcept(validation.data.concept) ===
        normalizeConcept(learningGoal);
      const diagnosisPrerequisites =
        evidence.startingPoint === "review_prerequisite"
          ? evidence.knowledgeGaps ?? []
          : [];
      const suggestedPrerequisites = [
        ...diagnosisPrerequisites,
        ...(!generatedConceptMatchesGoal ? [validation.data.concept] : []),
        ...validation.data.prerequisites,
      ];
      const prerequisites = suggestedPrerequisites.reduce<string[]>(
        (items, concept) => {
          if (
            items.length >= 8 ||
            conceptsMatch(concept, learningGoal) ||
            knownConcepts.some((known) => conceptsMatch(known, concept)) ||
            items.some((item) => conceptsMatch(item, concept))
          ) {
            return items;
          }

          return [...items, concept];
        },
        [],
      );
      const originalGoalVisual =
        plan?.visual &&
        normalizeConcept(plan.visual.focus) === normalizeConcept(learningGoal)
          ? plan.visual
          : null;
      const personalizedVisual =
        validation.data.visual ?? originalGoalVisual;
      const personalizedPlan = {
        ...validation.data,
        topic,
        concept: learningGoal,
        prerequisites,
        masteryMode: plan?.masteryMode ?? validation.data.masteryMode,
        realWorldDomains: plan?.realWorldDomains ?? validation.data.realWorldDomains,
        visual: generatedConceptMatchesGoal
          ? personalizedVisual
          : originalGoalVisual,
        visualSuggestion:
          (generatedConceptMatchesGoal ? personalizedVisual?.type : null) ??
          originalGoalVisual?.type ??
          (generatedConceptMatchesGoal
            ? validation.data.visualSuggestion
            : "none"),
      };
      setCompletedStagesByConcept((current) => {
        const updated = { ...current };
        for (const concept of [...personalizedPlan.prerequisites, learningGoal]) {
            const key = normalizeConcept(concept);
            const completedStages = updated[key] ?? [];
            updated[key] = [
              ...new Set([
                ...completedStages,
                "understand" as const,
                "diagnose" as const,
              ]),
            ];
        }
        return updated;
      });
      setPlan(personalizedPlan);
      setSelectedConcept(
        personalizedPlan.prerequisites.find(
          (concept) => !conceptIsMastered(concept),
        ) ?? personalizedPlan.concept,
      );
      setCurrentStage(2);
      setJourneyNotice("");
    } catch (planError) {
      setPlanError(
        planError instanceof Error
          ? planError.message
          : "The personalized learning plan could not be created.",
      );
      setCurrentStage(2);
    } finally {
      setPlanLoading(false);
    }
  }

  function selectLanguage(value: string) {
    const language = parseLanguage(value);
    setSelectedLanguage(language);
    if (language !== "Auto") {
      setDiagnosticLanguage(language);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = input.trim();

    if (!text || isResponding) {
      return;
    }

    clearError();
    if (!topic && messages.length === 0) {
      setTopic(text);
      setSelectedConcept(text);
      void beginLesson(text, text);
      setInput("");
      return;
    }
    if (
      !diagnoseComplete &&
      (activeStage !== 0 || !lessonStarted || understandComplete)
    ) {
      return;
    }
    const explicitLanguage = getExplicitLanguage(text);
    if (explicitLanguage) {
      setSelectedLanguage(explicitLanguage);
      setDiagnosticLanguage(explicitLanguage);
    }
    startLearning(text, {
      ...(!diagnoseComplete ? { learningStage: "understand" } : {}),
      ...(!diagnoseComplete && activeStage === 0
        ? { understandInteractionReply: true }
        : {}),
      ...(tutorAwaitingChoice && !isLanguagePreferenceMessage(text)
        ? { storyBeatReply: true }
        : {}),
    });
    setInput("");
  }

  function markStageCompleted(stageId: LearningStageId) {
    setCompletedStagesByConcept((current) => {
      const currentStages = current[activeConceptKey] ?? [];
      return {
        ...current,
        [activeConceptKey]: currentStages.includes(stageId)
          ? currentStages
          : [...currentStages, stageId],
      };
    });
    setSkippedStagesByConcept((current) => ({
      ...current,
      [activeConceptKey]: (current[activeConceptKey] ?? []).filter(
        (stage) => stage !== stageId,
      ),
    }));
  }

  function markStageSkipped(stageId: LearningStageId) {
    setSkippedStagesByConcept((current) => {
      const currentStages = current[activeConceptKey] ?? [];
      return {
        ...current,
        [activeConceptKey]: currentStages.includes(stageId)
          ? currentStages
          : [...currentStages, stageId],
      };
    });
  }

  function isStageAvailable(index: number) {
    if (index === 0) {
      return true;
    }
    if (index === 1) {
      return understandComplete;
    }
    if (index === 2) {
      return understandComplete && diagnoseComplete;
    }
    if (index === 3) {
      return exploreComplete;
    }
    return practiceComplete || hasMastery;
  }

  function openStage(index: number) {
    if (!isStageAvailable(index)) {
      const firstIncompletePrerequisite = [
        understandComplete,
        diagnoseComplete,
        exploreComplete,
        practiceComplete,
      ].findIndex((completed) => !completed);
      const prerequisite =
        LEARNING_STAGES[firstIncompletePrerequisite]?.title ??
        "the previous stage";
      setJourneyNotice(
        `Finish ${prerequisite} first to open ${LEARNING_STAGES[index].title}.`,
      );
      return;
    }

    setHasManuallyChosenStage(true);
    setCurrentStage(index);
    setJourneyNotice("");
    document.getElementById("stage-content")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  function beginLesson(
    targetTopic = topic,
    targetConcept = activeConcept,
  ) {
    if (!targetTopic.trim() || isResponding || diagnosticLoading) {
      return;
    }

    setHasManuallyChosenStage(true);
    setLessonStarted(true);
    setCurrentStage(0);
    setUnderstandStoryBeatBaseline(completedStoryBeatCount);
    setJourneyNotice("");
    clearError();
    startLearning(
      `I'm ready to learn about ${targetConcept || targetTopic}.`,
      { learningStage: "understand", understandLessonStart: true },
      { topic: targetTopic, concept: targetConcept || targetTopic },
    );
  }

  function selectConcept(concept: string) {
    if (isResponding) {
      return;
    }

    setSelectedConcept(concept);
    setCurrentStage(0);
    setLessonStarted(false);
    setDiagnosticQuestions([]);
    setDiagnosticAnswers([]);
    setDiagnosticAssessment(null);
    setDiagnosticEvidence(null);
    setDiagnosticError("");
    setDiagnosticSaveError("");
    setJourneyNotice("");
    const conceptKey = normalizeConcept(concept);
    setCompletedStagesByConcept((current) => ({
      ...current,
      [conceptKey]: (current[conceptKey] ?? []).filter(
        (stage) => stage !== "understand" && stage !== "diagnose",
      ),
    }));
    setSkippedStagesByConcept((current) => ({
      ...current,
      [conceptKey]: (current[conceptKey] ?? []).filter(
        (stage) => stage !== "explore",
      ),
    }));
    beginLesson(topic, concept);
  }

  function requestVisual() {
    clearError();
    const diagnosticGuidance = diagnosticAssessment
      ? ` Adapt it to these baseline findings: ${diagnosticAssessment.findings.join("; ")}. Lesson focus: ${diagnosticAssessment.lessonFocus}.`
      : "";
    startLearning(
      `Create a flowchart or mindmap for this concept, whichever fits best.${diagnosticGuidance}`,
    );
  }

  function requestPractice() {
    clearError();
    setCurrentStage(3);
    startLearning(
      `Please give me one new practice question about the concept we just learned.${
        diagnosticAssessment
          ? ` Use these baseline findings to focus it: ${diagnosticAssessment.findings.join("; ")}. Lesson focus: ${diagnosticAssessment.lessonFocus}.`
          : ""
      }`,
    );
  }

  function requestMasteryCheck() {
    clearError();
    setCurrentStage(4);
    startLearning(
      "Give me one practice question about this concept. I will answer without hints to prove mastery.",
      { masteryCheckRequest: true, masteryCheck: true },
    );
  }

  function requestWeakPointTeaching(misunderstanding?: string) {
    clearError();
    setCurrentStage(4);
    startLearning(
      misunderstanding
        ? `Teach me this specific misunderstanding simply, with one new everyday example, without revealing the answer to my last question: "${misunderstanding}". Then wait for me to ask for a question.`
        : `Teach me the part of ${activeConcept} I got wrong, simply, with one new everyday example, without revealing the answer to my last question. Then wait for me to ask for a question.`,
    );
  }

  function requestTargetedPractice(misunderstanding?: string) {
    clearError();
    setCurrentStage(4);
    startLearning(
      misunderstanding
        ? `Give me one practice question on this weak point: "${misunderstanding}".`
        : `Give me one practice question on the part of ${activeConcept} I got wrong.`,
    );
  }

  function continueToPractice() {
    if (hasVisual) {
      markStageCompleted("explore");
    } else {
      markStageSkipped("explore");
    }
    setCurrentStage(3);
    requestPractice();
  }

  function conceptIsMastered(concept: string) {
    const key = normalizeConcept(concept);
    return (
      savedMasteryReceipts.some(
        (receipt) => normalizeConcept(receipt.concept) === key,
      ) ||
      [...verifiedQuestionIds].some(
        (questionId) =>
          normalizeConcept(
            practiceConceptById.get(questionId) ??
              practiceQuestionById.get(questionId)?.concept ??
              "",
          ) === key,
      )
    );
  }

  function renderLatestPracticeCard(masteryCheck = false) {
    if (!latestPracticeQuestion) {
      return null;
    }

    const question = latestPracticeQuestion.question;
    return (
      <PracticeCard
        key={question.id}
        question={question}
        feedback={practiceFeedbackById.get(question.id)}
        feedbackError={practiceFeedbackErrors.has(question.id)}
        active={activePracticeQuestionId === question.id}
        initialAttempt={practiceAttemptsByQuestionId.get(question.id) ?? 0}
        initialHintCount={
          practiceHintAttemptsByQuestionId.get(question.id) ?? 0
        }
        masteryCheck={masteryCheck}
        onSubmit={(answer, attempt) => {
          clearError();
          void sendMessage({
            text: `My answer to the current practice question is: ${answer}`,
            metadata: {
              practiceQuestionId: question.id,
              practiceMode: "answer",
              practiceAnswer: answer,
              practiceAttempt: attempt,
              learningContext: buildLearningContext(
                `My answer to the current practice question is: ${answer}`,
              ),
              ...(masteryCheck ? { masteryCheck: true } : {}),
            },
          });
        }}
        onHint={(attempt) => {
          clearError();
          void sendMessage({
            text: "Please give me a hint for the current practice question.",
            metadata: {
              practiceQuestionId: question.id,
              practiceMode: "hint",
              practiceAttempt: attempt,
              learningContext: buildLearningContext(
                "Please give me a hint for the current practice question.",
              ),
            },
          });
        }}
        onTryAnother={
          masteryCheck
            ? () => requestWeakPointTeaching(failedMasteryMisunderstanding)
            : requestPractice
        }
      />
    );
  }

  function renderMatchingVisuals() {
    return matchingVisualParts.map((part) => (
      <VisualToolResult
        key={part.toolCallId}
        part={part}
        completedStoryBeats={storyProgressForVisual}
        onRetry={() => {
          const retryInput = ShowVisualInputSchema.safeParse(part.input);
          clearError();
          if (retryInput.success) {
            void sendMessage({
              text: "Retry the flowchart or mindmap for this same topic and concept.",
              metadata: { visualRetryInput: retryInput.data },
            });
          } else {
            requestVisual();
          }
        }}
      />
    ));
  }

  function renderMatchingPracticeStatuses() {
    return matchingPracticeParts.map((part) => {
      if (
        part.state === "input-streaming" ||
        part.state === "input-available"
      ) {
        return (
          <p
            key={part.toolCallId}
            className="learn-studio__callout"
            role="status"
          >
            {PRACTICE_STATUS[getPracticeLanguage(part)].preparing}
          </p>
        );
      }

      if (part.state === "output-error") {
        return (
          <p
            key={part.toolCallId}
            className="rounded-xl bg-[var(--learn-error-bg)] px-4 py-3 text-sm text-[var(--learn-error-text)]"
            role="status"
          >
            {PRACTICE_STATUS[getPracticeLanguage(part)].unavailable}
          </p>
        );
      }

      if (part.state !== "output-available") {
        return null;
      }

      const result = PracticeQuestionResultSchema.safeParse(part.output);
      if (result.success && result.data.status === "question_ready") {
        return null;
      }

      return (
        <p
          key={part.toolCallId}
          className="rounded-xl bg-[var(--learn-error-bg)] px-4 py-3 text-sm text-[var(--learn-error-text)]"
          role="status"
        >
          {PRACTICE_STATUS[getPracticeLanguage(part)].unavailable}
        </p>
      );
    });
  }

  return (
    <main className="learn-studio">
      <header className="learn-studio__header">
        <Link
          href="/"
          className="learn-studio__brand"
        >
          GrabGyaan<span className="text-[var(--home-coral)]">.</span>
        </Link>
        <div className="learn-studio__header-divider" />
        <div className="learn-studio__topic">
          <span className="learn-studio__topic-name">
            {topic || activeConcept || "Your learning journey"}
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            fill="none"
            className="learn-studio__topic-chevron"
          >
            <path
              d="m4.5 6 3.5 3.5L11.5 6"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="learn-studio__header-controls">
          <label htmlFor="learning-language" className="sr-only">
            Language
          </label>
          <div className="learn-studio__language-control">
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              className="learn-studio__control-icon"
            >
              <circle cx="10" cy="10" r="7.25" />
              <path d="M2.9 10h14.2M10 2.75c2 2.1 3 4.5 3 7.25s-1 5.15-3 7.25c-2-2.1-3-4.5-3-7.25s1-5.15 3-7.25Z" />
            </svg>
            <select
              id="learning-language"
              value={selectedLanguage === "Auto" ? "" : selectedLanguage}
              onChange={(event) => selectLanguage(event.target.value)}
              disabled={
                diagnosticLoading ||
                (diagnosticQuestions.length > 0 && !diagnosticAssessment)
              }
              className="learn-studio__language"
            >
              <option value="">Detect automatically</option>
              <option value="English">English</option>
              <option value="Hindi">Hindi</option>
              <option value="Tamil">Tamil</option>
              <option value="Hinglish">Hinglish</option>
              <option value="Tanglish">Tanglish (Tamil in English letters)</option>
            </select>
          </div>
          <Link
            href="/progress"
            className="learn-studio__header-link"
            aria-label="Your Progress"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              className="learn-studio__control-icon"
            >
              <path d="M3.5 16.25h13M5.25 14V9.5m4.75 4.5V5.75m4.75 8.25v-6" />
              <path d="m4.75 7.25 4-2.5 4 2.25 3-2" />
            </svg>
            <span>Your Progress</span>
          </Link>
          <Link
            href="/"
            className="learn-studio__exit"
          >
            <span>Exit Lesson</span>
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              className="learn-studio__exit-icon"
            >
              <path
                d="M11.5 4.75 16.75 10l-5.25 5.25M16.5 10H7"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </Link>
        </div>
      </header>

      <section className="learn-studio__page">
        <aside className="learn-studio__sidebar">
          <div className="learn-studio__sidebar-heading">
            <p className="learn-studio__sidebar-eyebrow">Learning journey</p>
            <h2 className="learn-studio__sidebar-topic">
              {topic || activeConcept || "Your learning journey"}
            </h2>
          </div>
          <nav className="learn-studio__journey" aria-label="Learning stages">
          <ol className="learn-studio__journey-list">
            {LEARNING_STAGES.map((stage, index) => {
              const isComplete = stageComplete[index];
              const isSkipped =
                stage.id === "explore" &&
                skippedStageIds.includes("explore") &&
                !completedStageIds.includes("explore");
              const isCurrent = activeStage === index;
              const isLocked = !isStageAvailable(index);
              const isVerifiedMastery =
                stage.id === "prove" && isComplete;
              const status = isComplete
                ? isCurrent
                  ? "Done, current"
                  : "Completed"
                : isSkipped
                  ? "Skipped"
                  : isCurrent
                    ? "Current"
                    : isLocked
                      ? "Locked"
                      : "Up next";

              return (
                <li
                  key={stage.id}
                  className={`learn-studio__journey-item ${
                    isComplete ? "is-complete" : ""
                  } ${isCurrent ? "is-current" : ""} ${
                    isVerifiedMastery ? "is-verified" : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openStage(index)}
                    aria-current={isCurrent ? "step" : undefined}
                    className={`learn-studio__step ${
                      isCurrent
                        ? "is-current"
                        : isComplete
                          ? "is-complete"
                          : isLocked
                            ? "is-locked"
                            : ""
                    }`}
                  >
                    <span
                      className={`learn-studio__step-marker ${
                        isComplete
                          ? "is-complete"
                          : isCurrent
                            ? "is-current"
                            : isSkipped
                              ? "is-skipped"
                              : ""
                      }`}
                      aria-hidden="true"
                    >
                      {isComplete
                        ? "✓"
                        : isSkipped
                          ? "–"
                          : `0${index + 1}`}
                    </span>
                    <span className="learn-studio__step-copy">
                      <span className="learn-studio__step-title">
                        {stage.title}
                      </span>
                      <span className="learn-studio__step-detail">
                        {stage.detail}
                      </span>
                      <span
                        className={`learn-studio__step-status ${
                          isCurrent
                            ? "is-current"
                            : isComplete
                              ? "is-complete"
                              : isSkipped
                                ? "is-skipped"
                                : ""
                        }`}
                      >
                        {status}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          {journeyNotice && (
            <p
              className="learn-studio__notice"
              role="status"
            >
              {journeyNotice}
            </p>
          )}
          </nav>

          <div className="learn-studio__concept-path">
            <p className="learn-studio__concept-label">Concept path</p>
            {planLoading ? (
              <p className="text-xs text-[var(--learn-muted)]" role="status">
                Shaping your learning path…
              </p>
            ) : plan ? (
              <ol className="learn-studio__concept-list">
                <li className="learn-studio__concept-root">
                  {topic || activeConcept}
                </li>
                {planConcepts.map((concept, index) => {
                  const isSelected =
                    normalizeConcept(concept) === activeConceptKey;
                  const isMastered = conceptIsMastered(concept);
                  const conceptStatus = isMastered
                    ? "Completed"
                    : isSelected
                      ? "Current"
                      : "Upcoming";

                  return (
                    <li
                      key={`${concept}-${index}`}
                      className={`learn-studio__concept-item ${
                        isSelected ? "is-current" : ""
                      } ${isMastered ? "is-complete" : ""}`}
                    >
                      <span
                        aria-hidden="true"
                        className="learn-studio__concept-branch"
                      >
                      </span>
                      <button
                        type="button"
                        onClick={() => selectConcept(concept)}
                        aria-current={isSelected ? "true" : undefined}
                        aria-label={`${concept}, ${conceptStatus}`}
                        className="learn-studio__concept-link"
                      >
                        <span className="learn-studio__concept-name">
                          {concept}
                        </span>
                        <span className="learn-studio__concept-status">
                          {isMastered ? "Completed" : isSelected ? "Current" : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-xs text-[var(--learn-muted)]">
                Your concepts will take shape as the lesson begins.
              </p>
            )}
            {planError && (
              <p className="text-xs text-[var(--learn-error-text)]" role="status">
                Plan unavailable: {planError}
              </p>
            )}
          </div>

          <div className="learn-studio__sidebar-illustration">
            <GyaanBuddy className="learn-studio__sidebar-mascot" />
            <p className="learn-studio__sidebar-tip">
              Gyaan Buddy is here to talk it through whenever you like.
            </p>
          </div>
        </aside>

        <div className="learn-studio__workspace">
          <nav className="learn-studio__mobile-tabs" aria-label="Learning panels">
            <button
              type="button"
              onClick={() => setMobilePanel("lesson")}
              aria-pressed={mobilePanel === "lesson"}
            >
              Lesson
            </button>
            <button
              type="button"
              onClick={() => setMobilePanel("conversation")}
              aria-pressed={mobilePanel === "conversation"}
            >
              Conversation
            </button>
          </nav>
          <nav
            className="learn-studio__progress-track"
            aria-label="Lesson progress"
          >
            <ol>
              {LEARNING_STAGES.map((stage, index) => {
                const isCurrent = activeStage === index;
                const isComplete = stageComplete[index] && !isCurrent;

                return (
                  <li
                    key={stage.id}
                    className={`learn-studio__progress-step ${
                      isCurrent
                        ? "is-current"
                        : isComplete
                          ? "is-complete"
                          : "is-upcoming"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openStage(index)}
                      aria-current={isCurrent ? "step" : undefined}
                      className="learn-studio__progress-button"
                    >
                      <span className="learn-studio__progress-marker">
                        {isComplete ? "✓" : index + 1}
                      </span>
                      <span className="learn-studio__progress-title">
                        {stage.title}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>
          <section
            className="learn-studio__canvas"
            data-mobile-active={mobilePanel === "lesson"}
          >

          <div
            id="stage-content"
            className="learn-studio__lesson-card"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="learn-studio__stage-label">
                  Step {activeStage + 1} of {LEARNING_STAGES.length}:{" "}
                  {LEARNING_STAGES[activeStage].title}
                </p>
                <h1 className="learn-studio__lesson-title">
                  {activeStage === 1
                    ? "Check Your Understanding"
                    : activeConcept || "Choose a topic to begin"}
                </h1>
                <p className="learn-studio__lesson-description">
                  {activeStage === 0
                    ? lessonStarted
                      ? "Respond to the story, then move on to a short baseline check."
                      : "Begin with a short story and make one prediction."
                    : activeStage === 1
                      ? "Solve the quick question below to help us understand where you are."
                      : activeStage === 2
                        ? "Explore the key idea in the visual, or continue without one."
                        : activeStage === 3
                          ? "Try a question. Ask Gyaan Buddy for a hint if you get stuck."
                          : "Recall the idea independently to verify mastery."}
                </p>
              </div>
            </div>

            {whyThisStep && activeStage !== 1 && (
              <div className="learn-studio__why">
                <p className="learn-studio__why-title">
                  {whyThisStep.title}
                </p>
                <p className="learn-studio__why-copy">
                  {whyThisStep.message}
                </p>
              </div>
            )}

            {planLoading && (
              <p
                className="learn-studio__callout mt-5 "
                role="status"
              >
                Your learning path is taking shape…
              </p>
            )}

            {activeStage === 0 && (
              <div className="learn-studio__stage-content">
                {!lessonStarted ? (
                  <div>
                    <p className="learn-studio__section-title">
                      Start with a story
                    </p>
                    <p className="learn-studio__section-copy">
                      A short scenario will introduce {activeConcept || "this topic"}. Make a prediction to begin.
                    </p>
                    <button
                      type="button"
                      onClick={() => beginLesson()}
                      disabled={
                        !topic ||
                        isResponding ||
                        diagnosticLoading ||
                        planLoading
                      }
                      className="learn-studio__primary-button mt-3"
                    >
                      Begin story lesson
                    </button>
                  </div>
                ) : (
                  <>
                    {latestAssistantTextParts.map((part, index) =>
                      part.type === "text" ? (
                        <article
                          key={`${latestAssistantMessage?.id}-${index}`}
                          className="learn-studio__story-content"
                        >
                          <MarkdownMessage text={part.text} />
                        </article>
                      ) : null,
                    )}
                    {tutorAwaitingChoice &&
                      completedStoryBeatCount <= understandStoryBeatBaseline && (
                      <p className="learn-studio__callout">
                        Respond to the story in the tutor panel first. GrabGyaan
                        will reveal what happens after your choice.
                      </p>
                    )}
                    {isResponding && (
                      <p
                        className="learn-studio__callout"
                        role="status"
                      >
                        Your lesson is on the way…
                      </p>
                    )}
                    {canContinueUnderstanding && !understandComplete && (
                      <button
                        type="button"
                        onClick={() => {
                          markStageCompleted("understand");
                          void beginDiagnostic();
                        }}
                        className="learn-studio__primary-button"
                      >
                        Continue to Diagnose
                      </button>
                    )}
                    {understandComplete && (
                      <p className="text-xs font-medium text-[var(--learn-primary)]">
                        You’ve completed this lesson. Choose a stage or concept
                        to continue.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}

            {activeStage === 1 && (
              <div className="learn-studio__stage-content">
                {diagnosticLoading && (
                  <p
                    className="learn-studio__callout"
                    role="status"
                  >
                    {diagnosticQuestions.length
                      ? "Reviewing your answers…"
                      : "Preparing questions for this topic and level…"}
                  </p>
                )}
                {diagnosticQuestions.length > 0 && !diagnosticAssessment ? (
                  <form
                    onSubmit={(event) => void submitDiagnostic(event)}
                    className="learn-studio__diagnostic-form"
                  >
                    <div className="learn-studio__question-surface">
                      <div className="learn-studio__question-heading">
                        <span
                          className="learn-studio__question-icon"
                          aria-hidden="true"
                        >
                          <svg viewBox="0 0 20 20" fill="none">
                            <path
                              d="M7.75 7.25a2.3 2.3 0 1 1 3.8 1.74c-.9.77-1.55 1.2-1.55 2.51M10 14.5h.01"
                              stroke="currentColor"
                              strokeWidth="1.7"
                              strokeLinecap="round"
                            />
                            <circle
                              cx="10"
                              cy="10"
                              r="7.5"
                              stroke="currentColor"
                              strokeWidth="1.5"
                            />
                          </svg>
                        </span>
                        <p>
                          {diagnosticQuestions.length > 1
                            ? "Quick Questions"
                            : "Quick Question"}
                        </p>
                      </div>
                      {diagnosticQuestions.map((question, index) => (
                        <div
                          key={question.id}
                          className="learn-studio__diagnostic-item"
                        >
                          <label
                            htmlFor={`diagnostic-answer-${question.id}`}
                            className="learn-studio__diagnostic-prompt"
                          >
                            {question.question}
                          </label>
                          <textarea
                            id={`diagnostic-answer-${question.id}`}
                            value={diagnosticAnswers[index] ?? ""}
                            onChange={(event) =>
                              setDiagnosticAnswers((current) =>
                                current.map((answer, answerIndex) =>
                                  answerIndex === index
                                    ? event.target.value
                                    : answer,
                                ),
                              )
                            }
                            required
                            maxLength={2000}
                            rows={3}
                            disabled={diagnosticLoading}
                            className="learn-studio__diagnostic-input"
                            placeholder="Share what you think, in your own words…"
                          />
                        </div>
                      ))}
                    </div>
                    <p className="text-xs leading-5 text-[var(--learn-muted)]">
                      Your answers are saved as baseline learning evidence. They do not count as practice or mastery.
                    </p>
                    <button
                      type="submit"
                      disabled={
                        diagnosticLoading ||
                        diagnosticAnswers.some((answer) => !answer.trim())
                      }
                      className="learn-studio__primary-button"
                    >
                      Submit baseline answers
                    </button>
                  </form>
                ) : diagnosticAssessment ? (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-[var(--learn-border)] bg-[var(--learn-soft-violet)] p-5">
                      <p className="text-xs font-semibold text-[var(--learn-primary)]">
                        Baseline result. This is not practice or mastery.
                      </p>
                      <p className="mt-2 text-sm leading-6 text-[var(--learn-ink)]">
                        {diagnosticAssessment.summary}
                      </p>
                      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-[var(--learn-muted)]">
                        {diagnosticAssessment.findings.map((finding) => (
                          <li key={finding}>{finding}</li>
                        ))}
                      </ul>
                      <p className="mt-3 text-xs leading-5 text-[var(--learn-muted)]">
                        Lesson focus: {diagnosticAssessment.lessonFocus}
                      </p>
                    </div>
                    <div className="space-y-3">
                      {diagnosticQuestions.map((question, index) => (
                        <div
                          key={question.id}
                          className="learn-studio__callout"
                        >
                          <p className="text-xs font-semibold text-[var(--learn-ink)]">
                            {question.question}
                          </p>
                          <p className="mt-1 text-sm leading-6 text-[var(--learn-muted)]">
                            {diagnosticAnswers[index]}
                          </p>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => void continueToExplore()}
                      disabled={planLoading}
                      className="learn-studio__primary-button"
                    >
                      {planLoading
                        ? "Personalizing your learning path…"
                        : "Continue to Explore"}
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[var(--learn-soft-violet)] p-5">
                    <p className="text-sm leading-6 text-[var(--learn-muted)]">
                      Start a tailored baseline check for {activeConcept || topic}.
                    </p>
                    <button
                      type="button"
                      onClick={() => void beginDiagnostic()}
                      disabled={
                        !topic ||
                        diagnosticLoading ||
                        isResponding ||
                        planLoading
                      }
                      className="learn-studio__primary-button mt-4"
                    >
                      Prepare diagnostic questions
                    </button>
                  </div>
                )}
                {diagnosticError && (
                  <p
                    className="learn-studio__alert"
                    role="alert"
                  >
                    {diagnosticError}
                  </p>
                )}
                {diagnosticSaveError && (
                  <p
                    className="learn-studio__alert"
                    role="alert"
                  >
                    The lesson can continue, but your baseline answers could not be saved on this device: {diagnosticSaveError}
                  </p>
                )}
              </div>
            )}

            {activeStage === 2 && (
              <div className="learn-studio__stage-content">
                {!hasVisual ? (
                  <div className="rounded-2xl border border-[var(--learn-border)] bg-white p-4 sm:p-5">
                    <p className="text-sm font-semibold text-[var(--learn-ink)]">
                      {plan?.visualSuggestion === "none"
                        ? "No diagram recommended for this step"
                        : "No visual ready yet"}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-[var(--learn-muted)]">
                      {plan?.visualSuggestion === "none"
                        ? "A diagram wasn’t recommended for this concept. Continue to practice or ask GrabGyaan for a flowchart or mindmap."
                        : "No flowchart or mindmap is ready for this concept yet. Ask GrabGyaan to create one, or continue without it."}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={requestVisual}
                        disabled={isResponding}
                        className="learn-studio__primary-button"
                      >
                        Explore with a flowchart or mindmap
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          markStageSkipped("explore");
                          setCurrentStage(3);
                          requestPractice();
                        }}
                        disabled={isResponding}
                        className="rounded-xl border border-[var(--learn-border)] bg-white px-4 py-2.5 text-sm font-semibold text-[var(--learn-hover)] transition hover:border-[var(--learn-primary)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Continue to practice without a visual
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={continueToPractice}
                    disabled={isResponding}
                    className="learn-studio__primary-button"
                  >
                    Try a question
                  </button>
                )}
              </div>
            )}

            {activeStage === 2 &&
              (hasVisual || matchingVisualParts.length > 0) && (
              <section className="learn-studio__visual">
                <div
                  className={`learn-studio__visual-body ${
                    hasVisual ? "has-visual" : ""
                  }`}
                >
                  <div className="space-y-3">
                    {hasPlanVisual && plan?.visual && (
                      <VisualRenderer
                        visual={plan.visual}
                        completedStoryBeats={storyProgressForVisual}
                      />
                    )}
                    {renderMatchingVisuals()}
                  </div>
                </div>
              </section>
            )}
        {activeStage === 3 && (
          <section className="learn-studio__stage-panel">
            {latestPracticeQuestion ? (
              renderLatestPracticeCard(latestIsMastery)
            ) : (
              <div className="rounded-[22px] border border-[var(--learn-border)] bg-white p-5 sm:p-6">
                {renderMatchingPracticeStatuses()}
                <p className="text-sm leading-6 text-[var(--learn-muted)]">
                  Your turn: try a short question about {activeConcept}. You can ask for a hint if you get stuck.
                </p>
                <button
                  type="button"
                  onClick={requestPractice}
                  disabled={isResponding}
                  className="learn-studio__primary-button mt-4"
                >
                  Try a question
                </button>
              </div>
            )}
            {practiceComplete && !hasMastery && (
              <button
                type="button"
                onClick={() => {
                  setCurrentStage(4);
                  setJourneyNotice("");
                }}
                className="learn-studio__primary-button"
              >
                Continue to Prove Mastery
              </button>
            )}
          </section>
        )}

        {activeStage === 4 && (
          <section className="learn-studio__stage-panel">
            {activeMasteryReceipt ? (
              <>
                <div className="learn-studio__mastery-banner" role="status">
                  <GyaanBuddy className="learn-studio__mastery-buddy" />
                  <div>
                    <p className="learn-studio__mastery-title">
                      Concept mastered — verified!
                    </p>
                    <p className="learn-studio__mastery-copy">
                      You demonstrated this concept independently, without hints.
                    </p>
                  </div>
                  <span aria-hidden="true" className="learn-studio__mastery-sparkle">
                    ✦
                  </span>
                </div>
                <MasteryReceipt
                  topic={topic}
                  receipt={activeMasteryReceipt}
                />
              </>
            ) : (
              <>
                {latestPracticeQuestion &&
                  practiceFeedbackById.get(
                    latestPracticeQuestion.question.id,
                  )?.status !== "correct" &&
                  practiceFeedbackById.get(
                    latestPracticeQuestion.question.id,
                  )?.status !== "solution" &&
                  renderLatestPracticeCard(latestIsMastery)}
                {!latestPracticeQuestion && renderMatchingPracticeStatuses()}
                <div className="rounded-[22px] border border-[var(--learn-border)] bg-[var(--learn-soft-violet)] p-5">
                  <p className="text-sm leading-6 text-[var(--learn-muted)]">
                    {lastMasteryFailed
                      ? "Review this weak point first. A fresh mastery check unlocks only after a correct targeted answer."
                      : latestPracticeQuestion &&
                          practiceFeedbackById.get(
                            latestPracticeQuestion.question.id,
                          )?.status === "correct"
                        ? unverifiedCorrectReason === "hints_used"
                          ? "That answer was correct, but hints were used on that question. A fresh question answered without hints is needed for verified mastery."
                          : unverifiedCorrectReason === "confusion_flagged"
                            ? "That answer was correct, but your reply suggested some confusion remains. Review the idea once more, then try a fresh no-hint check."
                            : unverifiedCorrectReason === "not_verified"
                              ? "That answer was correct, but it could not be verified as mastery. Try a fresh no-hint check."
                              : "That was a practice question, so it does not count as a mastery check. Try a fresh no-hint check to prove mastery."
                        : latestPracticeQuestion &&
                            practiceFeedbackById.get(
                              latestPracticeQuestion.question.id,
                            )?.status === "solution"
                          ? "A solution was shown for that question. Try a fresh question and answer it without hints to verify mastery."
                          : "Ready to prove it? Try a fresh question without looking at the lesson first. Hints remain available for learning, but not for this check."}
                  </p>
                  {lastMasteryFailed ? (
                    <button
                      type="button"
                      onClick={() =>
                        requestTargetedPractice(failedMasteryMisunderstanding)
                      }
                      disabled={isResponding}
                      className="learn-studio__primary-button mt-4"
                    >
                      Practice this weak point
                    </button>
                  ) : (
                    (!latestPracticeQuestion ||
                      ["correct", "solution"].includes(
                        practiceFeedbackById.get(
                          latestPracticeQuestion.question.id,
                        )?.status ?? "",
                      )) && (
                      <button
                        type="button"
                        onClick={requestMasteryCheck}
                        disabled={isResponding}
                        className="learn-studio__primary-button mt-4"
                      >
                        Try a fresh no-hint check
                      </button>
                    )
                  )}
                </div>
              </>
            )}
          </section>
        )}

          </div>
        </section>

        <section
          aria-label="Tutor interaction"
          className="learn-studio__chat"
          data-empty={messages.length === 0}
          data-mobile-active={mobilePanel === "conversation"}
        >
          <div className="learn-studio__chat-header">
            <GyaanBuddy className="learn-studio__buddy" />
            <div className="min-w-0">
              <p className="learn-studio__chat-kicker">
                Your tutor
              </p>
              <p className="learn-studio__chat-name">
                Gyaan Buddy
              </p>
              <p className="learn-studio__chat-status">
                <span className="learn-studio__online-dot" aria-hidden="true" />
                Here with you
              </p>
            </div>
          </div>
          <div
            aria-live="polite"
            ref={conversationMessagesRef}
            className="learn-studio__chat-history"
          >
            {messages.length === 0 ? (
              <div className="learn-studio__chat-empty">
                <GyaanBuddy className="learn-studio__chat-empty-buddy" />
                <div className="learn-studio__chat-empty-message">
                  <p className="learn-studio__chat-empty-title">
                    Hi, I’m Gyaan Buddy.
                  </p>
                  <p className="learn-studio__chat-empty-copy">
                    {activeStage === 0 && !lessonStarted
                      ? "Start the story lesson, and I’ll be here to talk it through with you."
                      : "I’m here to help as you work through this lesson."}
                  </p>
                </div>
              </div>
            ) : (
              messages.map((message) => {
                const textParts = message.parts.filter(
                  (part) => part.type === "text",
                );
                if (textParts.length === 0) {
                  return null;
                }

                const isUser = message.role === "user";
                if (
                  activeStage === 0 &&
                  message.id === latestAssistantMessage?.id
                ) {
                  return null;
                }

                return (
                  <div
                    key={message.id}
                    className={`learn-studio__message-row ${
                      isUser ? "is-learner" : "is-tutor"
                    }`}
                  >
                    {!isUser && (
                      <GyaanBuddy className="learn-studio__message-buddy" />
                    )}
                    <div
                      className={`learn-studio__message w-fit max-w-[92%] px-4 py-3 sm:max-w-[84%] ${
                        isUser
                          ? "learn-studio__message--learner"
                          : "learn-studio__message--tutor"
                      }`}
                    >
                      <p
                        className={`mb-1 text-[11px] font-semibold ${
                          isUser ? "text-white/80" : "text-[var(--learn-muted)]"
                        }`}
                      >
                        {isUser ? "You" : "Gyaan Buddy"}
                      </p>
                      {textParts.map((part, index) =>
                        part.type === "text" ? (
                          <MarkdownMessage
                            key={`${message.id}-${index}`}
                            text={part.text}
                          />
                        ) : null,
                      )}
                    </div>
                  </div>
                );
              })
            )}
            {isResponding && (
              <p className="learn-studio__typing" role="status">
                <span className="sr-only">Gyaan Buddy is thinking</span>
                <span aria-hidden="true" />
                <span aria-hidden="true" />
                <span aria-hidden="true" />
              </p>
            )}
          </div>
          {(error || status === "error") && (
            <p
              className="learn-studio__alert mt-4 "
              role="alert"
            >
              GrabGyaan is temporarily busy. Please try again.
            </p>
          )}
          {progressSaveError && (
            <p
              className="learn-studio__alert mt-4 "
              role="alert"
            >
              Your correct answer was received, but progress could not be
              saved on this device: {progressSaveError}
            </p>
          )}
          <div className="learn-studio__chat-footer">
            <p className="learn-studio__chat-note">
              Baseline checks guide the lesson; practice and mastery are tracked
              separately.
            </p>
            <form
              onSubmit={handleSubmit}
              className="learn-studio__composer"
            >
              <label className="sr-only" htmlFor="chat-message">
                Your message
              </label>
              <input
                id="chat-message"
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Ask me anything..."
                className="learn-studio__composer-input"
              />
              <button
                type="submit"
                disabled={
                  !input.trim() ||
                  isResponding ||
                  (Boolean(topic) && !lessonStarted) ||
                  (!diagnoseComplete &&
                    (activeStage !== 0 || !lessonStarted || understandComplete))
                }
                className="learn-studio__composer-send"
              >
                <span className="sr-only">Send</span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 20 20"
                  fill="none"
                  className="learn-studio__send-icon"
                >
                  <path
                    d="m3.25 9.5 13.5-6-4 13-2.8-5.2-6.7-1.8Z"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                  <path
                    d="m10 11.25 4.1-4.1"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </form>
          </div>
        </section>
        </div>
      </section>
    </main>
  );
}

export default function LearnPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[var(--home-cream)] text-sm text-[var(--home-muted)]">
          Opening your learning studio…
        </main>
      }
    >
      <LearnWorkspace />
    </Suspense>
  );
}