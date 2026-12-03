"use client";

import { useRef, useState, type FormEvent } from "react";
import type {
  PracticeFeedback,
  PracticeQuestion,
} from "../../lib/practice";

const COPY = {
  English: {
    answer: "Your answer",
    submit: "Submit answer",
    yourTurn: "Your turn",
    practiceSupport: "Work it out in your own words. You’ve got this.",
    masterySupport: "Take a moment and answer from what you remember.",
    hint: "Give me a hint",
    retry: "Try again",
    newQuestion: "Try another question",
    newCheck: "Try a fresh no-hint check",
    teachWeakPoint: "Review this weak point",
    unavailable: "Practice feedback isn’t available right now.",
    questionUnavailable: "This practice question is no longer active.",
    notMastery: "Seeing a solution is not counted as a correct answer.",
    choose: "Choose an option",
  },
  Hindi: {
    answer: "आपका उत्तर",
    submit: "उत्तर जमा करें",
    yourTurn: "अब आपकी बारी",
    practiceSupport: "अपने शब्दों में हल करें। आप कर सकते हैं!",
    masterySupport: "थोड़ा सोचें और जो याद है उससे जवाब दें।",
    hint: "एक संकेत दें",
    retry: "फिर से कोशिश करें",
    newQuestion: "एक और सवाल करें",
    newCheck: "बिना संकेत के नया सवाल करें",
    teachWeakPoint: "इस कमज़ोर बिंदु को समझें",
    unavailable: "अभी अभ्यास प्रतिक्रिया उपलब्ध नहीं है।",
    questionUnavailable: "यह अभ्यास प्रश्न अब सक्रिय नहीं है।",
    notMastery: "समाधान देखना सही उत्तर देने के रूप में नहीं गिना जाता।",
    choose: "एक विकल्प चुनें",
  },
  Tamil: {
    answer: "உங்கள் பதில்",
    submit: "பதிலைச் சமர்ப்பிக்கவும்",
    yourTurn: "இப்போது உங்கள் முறை",
    practiceSupport: "உங்கள் சொந்த வார்த்தைகளில் முயற்சி செய்யுங்கள். உங்களால் முடியும்!",
    masterySupport: "சிறிது யோசித்து நினைவில் உள்ளதை வைத்து பதிலளிக்கவும்.",
    hint: "ஒரு குறிப்பைக் கொடுங்கள்",
    retry: "மீண்டும் முயற்சிக்கவும்",
    newQuestion: "மற்றொரு கேள்வி முயற்சிக்கவும்",
    newCheck: "குறிப்பில்லாமல் புதிய கேள்வியை முயற்சிக்கவும்",
    teachWeakPoint: "இந்தப் பலவீனமான பகுதியை மீள்பார்வையிடுங்கள்",
    unavailable: "இப்போது பயிற்சி பின்னூட்டம் கிடைக்கவில்லை.",
    questionUnavailable: "இந்தப் பயிற்சிக் கேள்வி இப்போது செயலில் இல்லை.",
    notMastery: "தீர்வைப் பார்ப்பது சரியான பதிலாகக் கணக்கிடப்படாது.",
    choose: "ஒரு விருப்பத்தைத் தேர்ந்தெடுக்கவும்",
  },
  Hinglish: {
    answer: "Aapka answer",
    submit: "Answer bhejein",
    yourTurn: "Ab aapki baari",
    practiceSupport: "Apne words mein solve karein. Aap kar sakte hain!",
    masterySupport: "Thoda sochiye aur jo yaad hai usse answer dein.",
    hint: "Ek hint dein",
    retry: "Phir se try karein",
    newQuestion: "Ek aur question try karein",
    newCheck: "Bina hint ek naya check karein",
    teachWeakPoint: "Is weak point ko samjhein",
    unavailable: "Abhi practice feedback available nahi hai.",
    questionUnavailable: "Yeh practice question ab active nahi hai.",
    notMastery: "Solution dekhna correct answer dene ke barabar nahi maana jayega.",
    choose: "Ek option choose karein",
  },
  Tanglish: {
    answer: "Unga badhil",
    submit: "Badhilai anuppunga",
    yourTurn: "Ippo unga murai",
    practiceSupport: "Unga vaarthaigal-la solve pannunga. Ungalaala mudiyum!",
    masterySupport: "Konjam yosichu, nyabagam irukkaradha vechu badhil sollunga.",
    hint: "Oru hint kudunga",
    retry: "Meendum try pannunga",
    newQuestion: "Innorru kelvi try pannunga",
    newCheck: "Hint illaama pudhu check try pannunga",
    teachWeakPoint: "Indha weak point-a purinjukonga",
    unavailable: "Ippodhu practice feedback kidaikkala.",
    questionUnavailable: "Indha practice kelvi ippo active-a illa.",
    notMastery: "Solution paarkaradhu correct answer-aa count aagadhu.",
    choose: "Oru option choose pannunga",
  },
} as const;

function FeedbackIcon({ status }: { status: PracticeFeedback["status"] }) {
  const path =
    status === "correct"
      ? "m5 12.5 4.2 4.2L19 7"
      : status === "incorrect"
        ? "M12 7v6m0 3.5v.01"
        : status === "solution"
          ? "M5 12h14M13 6l6 6-6 6"
          : "M12 8v.01M12 11.5V17";
  return (
    <span aria-hidden="true" className="practice-feedback__icon">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d={path} />
      </svg>
    </span>
  );
}

export function PracticeCard({
  question,
  feedback,
  feedbackError = false,
  active,
  initialAttempt = 0,
  initialHintCount = 0,
  masteryCheck = false,
  onSubmit,
  onHint,
  onTryAnother,
}: {
  question: PracticeQuestion;
  feedback?: PracticeFeedback;
  feedbackError?: boolean;
  active: boolean;
  initialAttempt?: number;
  initialHintCount?: number;
  masteryCheck?: boolean;
  onSubmit: (answer: string, attempt: number) => void;
  onHint: (attempt: number) => void;
  onTryAnother: () => void;
}) {
  const [answer, setAnswer] = useState("");
  const [attempt, setAttempt] = useState(initialAttempt);
  const [hintCount, setHintCount] = useState(initialHintCount);
  const [selectedChoice, setSelectedChoice] = useState("");
  const [submittedChoice, setSubmittedChoice] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const copy = COPY[question.language];
  const completed =
    feedback?.status === "correct" || feedback?.status === "solution";
  const attemptFinished =
    masteryCheck &&
    (feedback?.status === "incorrect" || feedback?.status === "hint");

  function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response =
      question.type === "multiple_choice" ? selectedChoice : answer.trim();

    if (!response || !active || completed || attemptFinished) {
      return;
    }

    const nextAttempt = Math.max(attempt, hintCount) + 1;
    setAttempt(nextAttempt);
    setSubmittedChoice(
      question.type === "multiple_choice" ? response : "",
    );
    setAnswer("");
    setSelectedChoice("");
    onSubmit(response, nextAttempt);
  }

  function requestHint() {
    if (!active || completed) {
      return;
    }

    const nextAttempt = Math.max(attempt, hintCount) + 1;
    setAttempt(nextAttempt);
    setHintCount(nextAttempt);
    onHint(nextAttempt);
  }

  return (
    <section className="learn-studio__practice-card">
      <div className="learn-studio__practice-question">
        <p className="learn-studio__practice-label">{copy.yourTurn}</p>
        <h3 className="learn-studio__practice-title">{question.question}</h3>
        <p className="learn-studio__practice-support">
          {masteryCheck ? copy.masterySupport : copy.practiceSupport}
        </p>
      </div>

      {feedback && (
        <div
          className={`practice-feedback flex items-start gap-3 rounded-2xl px-4 py-3.5 text-sm leading-6 ${
            feedback.status === "correct"
              ? "practice-feedback--correct"
              : feedback.status === "incorrect"
                ? "practice-feedback--incorrect"
                : feedback.status === "solution"
                  ? "practice-feedback--solution"
                  : "practice-feedback--hint"
          }`}
          role="status"
        >
          <FeedbackIcon status={feedback.status} />
          <div className="min-w-0 flex-1">
          <p>{feedback.feedback}</p>
          {feedback.likelyMisunderstanding && (
            <p className="mt-2">{feedback.likelyMisunderstanding}</p>
          )}
          {feedback.hint && !masteryCheck && (
            <p className="mt-2">{feedback.hint}</p>
          )}
          {feedback.explanation && (
            <p className="mt-2">{feedback.explanation}</p>
          )}
          {feedback.status === "solution" && (
            <p className="mt-2 text-xs">{copy.notMastery}</p>
          )}
          </div>
        </div>
      )}
      {feedbackError && !feedback && (
        <p className="rounded-2xl bg-[var(--learn-error-bg)] px-4 py-3.5 text-sm text-[var(--learn-error-text)]" role="status">
          {copy.unavailable}
        </p>
      )}

      {!active ? (
        <p className="text-sm text-[var(--learn-muted)]" role="status">
          {copy.questionUnavailable}
        </p>
      ) : completed ? (
        <>
          {feedback?.status === "correct" &&
            question.type === "multiple_choice" && (
              <div
                className="learn-studio__choice-results"
                role="group"
                aria-label={copy.choose}
              >
                {question.choices?.map((choice) => {
                  const isCorrect = choice === submittedChoice;

                  return (
                    <div
                      key={choice}
                      className={`learn-studio__choice-result ${
                        isCorrect ? "is-correct" : ""
                      }`}
                    >
                      <span>{choice}</span>
                      {isCorrect && (
                        <svg
                          aria-label="Correct answer"
                          role="img"
                          viewBox="0 0 20 20"
                          fill="none"
                        >
                          <path
                            d="m4.5 10.25 3.6 3.5 7.4-7.5"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          <button
            type="button"
            onClick={onTryAnother}
            className="learn-studio__practice-next"
          >
            {copy.newQuestion}
          </button>
        </>
      ) : attemptFinished ? (
        <button
          type="button"
          onClick={onTryAnother}
          className="learn-studio__practice-next"
        >
          {copy.teachWeakPoint}
        </button>
      ) : (
        <>
          <form onSubmit={submitAnswer} className="learn-studio__practice-form">
            {question.type === "multiple_choice" ? (
              <fieldset className="min-w-0">
                <legend className="mb-2.5 text-sm font-medium text-[var(--learn-muted)]">
                  {copy.choose}
                </legend>
                <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                  {question.choices?.map((choice) => (
                    <label
                      key={choice}
                      className="learn-studio__choice"
                    >
                      <input
                        type="radio"
                        name={`practice-${question.id}`}
                        value={choice}
                        checked={selectedChoice === choice}
                        onChange={() => setSelectedChoice(choice)}
                        className="h-4 w-4 shrink-0 accent-[var(--learn-primary)]"
                        disabled={completed || attemptFinished}
                      />
                      <span className="min-w-0 break-words font-medium">
                        {choice}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : question.type === "conceptual" ? (
              <textarea
                ref={textareaRef}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                placeholder={question.inputHint ?? copy.answer}
                rows={3}
                className="w-full resize-y rounded-2xl border border-[var(--learn-border)] bg-white px-4 py-3.5 text-[15px] leading-6 text-[var(--learn-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--learn-primary)]"
                disabled={completed || attemptFinished}
              />
            ) : (
              <input
                ref={inputRef}
                type={question.type === "numeric" ? "number" : "text"}
                step={question.type === "numeric" ? "any" : undefined}
                value={answer}
                onChange={(event) => setAnswer(event.target.value)}
                placeholder={question.inputHint ?? copy.answer}
                className="w-full rounded-2xl border border-[var(--learn-border)] bg-white px-4 py-3.5 text-[15px] text-[var(--learn-ink)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--learn-primary)]"
                disabled={completed}
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {!masteryCheck && (
                  <button
                    type="button"
                    onClick={requestHint}
                    className="learn-studio__hint-button"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                    >
                      <path
                        d="M7.25 14.5h5.5m-4.75 2.25h4m-3.75-4.5a5 5 0 1 1 4.25 0c-.5.3-.75.8-.75 1.25h-3c0-.45-.25-.95-.75-1.25Z"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    {copy.hint}
                  </button>
                )}
                {!masteryCheck && feedback?.canTryAgain && (
                  <button
                    type="button"
                    onClick={() => {
                      inputRef.current?.focus();
                      textareaRef.current?.focus();
                    }}
                    className="learn-studio__practice-retry"
                  >
                    {copy.retry}
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={
                  !active ||
                  attemptFinished ||
                  (question.type === "multiple_choice"
                    ? !selectedChoice
                    : !answer.trim())
                }
                className="learn-studio__practice-submit"
              >
                {copy.submit}
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
