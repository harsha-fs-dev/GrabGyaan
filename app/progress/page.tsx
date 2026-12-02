"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  deleteLearningProgressEntry,
  getLearningProgressServerSnapshot,
  getLearningProgressSnapshot,
  parseLearningProgress,
  subscribeToLearningProgress,
  type LearningProgressEntry,
} from "../../lib/learning-progress";
import { MasteryReceipt } from "../../components/mastery/MasteryReceipt";
import { GyaanBuddy } from "../../components/tutor/GyaanBuddy";

function formatStoredDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function getLearningRecap(entry: LearningProgressEntry) {
  const practice = entry.practice ?? [];
  const diagnostics = entry.diagnostics ?? [];
  const masteredConceptsByKey = new Map<string, string>();
  for (const concept of entry.masteredConcepts) {
    const key = concept.trim().toLocaleLowerCase();
    if (key && !masteredConceptsByKey.has(key)) {
      masteredConceptsByKey.set(key, concept.trim());
    }
  }
  const masteredConcepts = [...masteredConceptsByKey.values()];
  const subtopics = new Map<string, { name: string; evidence: string[] }>();
  const addSubtopic = (name: string, evidence: string) => {
    const key = name.trim().toLocaleLowerCase();
    if (!key) {
      return;
    }

    const current = subtopics.get(key) ?? { name, evidence: [] };
    if (!current.evidence.includes(evidence)) {
      current.evidence.push(evidence);
    }
    subtopics.set(key, current);
  };

  for (const item of practice) {
    if (
      item.attempts > 0 ||
      item.correctAfterHints > 0 ||
      item.correctWithoutHints > 0 ||
      item.incorrectAttempts > 0
    ) {
      addSubtopic(item.concept, "Practiced");
    }
    if (item.hintsUsed > 0) {
      addSubtopic(item.concept, "Hints used");
    }
  }
  for (const diagnostic of diagnostics) {
    addSubtopic(diagnostic.concept, "Baseline checked");
  }
  for (const concept of masteredConcepts) {
    addSubtopic(concept, "Mastered");
  }

  const practiceAttempts = practice.reduce(
    (total, item) => total + item.attempts,
    0,
  );
  const correctAnswers = practice.reduce(
    (total, item) =>
      total + item.correctAfterHints + item.correctWithoutHints,
    0,
  );
  const incorrectAnswers = practice.reduce(
    (total, item) => total + item.incorrectAttempts,
    0,
  );
  const hintsUsed = practice.reduce((total, item) => total + item.hintsUsed, 0);
  const recordedOutcomes = correctAnswers + incorrectAnswers;
  const practiceDiscrepancies = practice
    .map((item) => ({
      concept: item.concept,
      attempts: item.attempts,
      outcomes:
        item.correctAfterHints +
        item.correctWithoutHints +
        item.incorrectAttempts,
    }))
    .filter((item) => item.attempts !== item.outcomes);
  const revisionTargets = new Map<string, { name: string; evidence: string[] }>();
  const addRevisionTarget = (name: string, evidence: string) => {
    const key = name.trim().toLocaleLowerCase();
    if (!key) {
      return;
    }
    const current = revisionTargets.get(key) ?? { name, evidence: [] };
    if (!current.evidence.includes(evidence)) {
      current.evidence.push(evidence);
    }
    revisionTargets.set(key, current);
  };

  for (const item of practice) {
    if (item.incorrectAttempts > 0) {
      addRevisionTarget(
        item.concept,
        `${item.incorrectAttempts} incorrect Practice ${
          item.incorrectAttempts === 1 ? "answer" : "answers"
        } recorded`,
      );
    }
  }
  for (const diagnostic of diagnostics) {
    for (const gap of diagnostic.knowledgeGaps ?? []) {
      addRevisionTarget(gap, `Identified in the baseline check for ${diagnostic.concept}`);
    }
    for (const misconception of diagnostic.misconceptions ?? []) {
      addRevisionTarget(
        misconception,
        `Misconception recorded in the baseline check for ${diagnostic.concept}`,
      );
    }
  }

  const recommendations = [...revisionTargets.values()].map((target) => ({
    concept: target.name,
    reason: target.evidence.join("; "),
    action: "Review learning",
  }));
  for (const item of practice) {
    const key = item.concept.trim().toLocaleLowerCase();
    const hasCorrectAnswer =
      item.correctAfterHints + item.correctWithoutHints > 0;
    const isMastered = masteredConceptsByKey.has(key);
    if (
      hasCorrectAnswer &&
      !isMastered &&
      !revisionTargets.has(key)
    ) {
      recommendations.push({
        concept: item.concept,
        reason: "Practice answers are recorded; a no-hint Mastery check has not been recorded yet.",
        action: "Continue learning",
      });
    }
  }

  return {
    subtopics: [...subtopics.values()],
    practiceAttempts,
    correctAnswers,
    incorrectAnswers,
    recordedOutcomes,
    hasPracticeCountMismatch: practiceDiscrepancies.length > 0,
    practiceDiscrepancies,
    hintsUsed,
    masteredConcepts,
    revisionTargets: [...revisionTargets.values()],
    recommendations,
    hasPracticeEvidence: practice.some(
      (item) =>
        item.attempts > 0 ||
        item.incorrectAttempts > 0 ||
        item.correctAfterHints > 0 ||
        item.correctWithoutHints > 0 ||
        item.hintsUsed > 0,
    ),
    hasBaselineEvidence: diagnostics.length > 0,
    baselineCount: diagnostics.length,
  };
}

export default function ProgressPage() {
  const [deleteError, setDeleteError] = useState("");
  const snapshot = useSyncExternalStore(
    subscribeToLearningProgress,
    getLearningProgressSnapshot,
    getLearningProgressServerSnapshot,
  );
  const progress = useMemo(() => {
    try {
      if (snapshot === "__seekho_server_snapshot__") {
        return { entries: [] as LearningProgressEntry[], error: "", loading: true };
      }

      return {
        entries: parseLearningProgress(snapshot).sort((first, second) =>
          second.updatedAt.localeCompare(first.updatedAt),
        ),
        error: "",
        loading: false,
      };
    } catch (loadError) {
      return {
        entries: [] as LearningProgressEntry[],
        error:
          loadError instanceof Error
            ? loadError.message
            : "Your saved progress could not be loaded.",
        loading: false,
      };
    }
  }, [snapshot]);
  const { entries, error, loading } = progress;
  const recaps = useMemo(() => entries.map(getLearningRecap), [entries]);
  const topicsExplored = entries.length;
  const masteredConceptCount = recaps.reduce(
    (total, recap) => total + recap.masteredConcepts.length,
    0,
  );
  const practiceAttempts = recaps.reduce(
    (total, recap) => total + recap.practiceAttempts,
    0,
  );
  const recordedOutcomes = recaps.reduce(
    (total, recap) => total + recap.recordedOutcomes,
    0,
  );
  const hintsUsed = recaps.reduce((total, recap) => total + recap.hintsUsed, 0);
  const hasPracticeCountMismatch = recaps.some(
    (recap) => recap.hasPracticeCountMismatch,
  );
  const masteryItems = entries.flatMap((entry, index) =>
    recaps[index].masteredConcepts.map((concept) => {
      const receipt = entry.receipts?.find(
        (savedReceipt) =>
          savedReceipt.concept.toLocaleLowerCase() ===
            concept.toLocaleLowerCase() &&
          savedReceipt.masteryResult === "correct_without_hints",
      );
      return { topic: entry.topic, concept, receipt };
    }),
  );
  const recommendations = entries.flatMap((entry, index) =>
    recaps[index].recommendations.map((recommendation) => ({
      ...recommendation,
      topic: entry.topic,
    })),
  );
  const returnToLearningHref = entries[0]
    ? `/learn?topic=${encodeURIComponent(entries[0].topic)}`
    : "/learn";

  function confirmDelete(topic: string) {
    setDeleteError("");
    if (
      !window.confirm(
        `Delete the saved learning record for "${topic}"? This removes only this topic from this browser and cannot be undone.`,
      )
    ) {
      return;
    }

    try {
      deleteLearningProgressEntry(topic);
    } catch (deleteFailure) {
      setDeleteError(
        deleteFailure instanceof Error
          ? deleteFailure.message
          : "The learning record could not be deleted.",
      );
    }
  }

  const metrics = [
    { label: "Topics explored", value: topicsExplored },
    { label: "Concepts verified", value: masteredConceptCount },
    { label: "Practice answers", value: practiceAttempts },
    { label: "Hints used", value: hintsUsed },
  ];

  return (
    <main className="pg">
      <header className="pg-header">
        <div className="pg-header__inner">
          <Link href="/" className="pg-brand" aria-label="GrabGyaan home">
            GrabGyaan<span aria-hidden="true">.</span>
          </Link>
          <nav className="pg-nav" aria-label="Progress navigation">
            <Link className="pg-nav__link" href="/learn">
              Learning Studio
            </Link>
            <Link
              className="pg-btn pg-btn--primary pg-btn--small"
              href={returnToLearningHref}
            >
              Return to learning
            </Link>
          </nav>
        </div>
      </header>

      <div className="pg-content">
        <section className="pg-hero gg-stars" aria-labelledby="pg-title">
          <span className="pg-hero__moon" aria-hidden="true" />
          <h1 id="pg-title">Look how far you&apos;ve come.</h1>
          <p className="pg-hero__sub">Every concept you understand is progress.</p>
          <dl className="pg-stats" aria-label="Learning summary">
            {metrics.map((metric) => (
              <div className="pg-stat" key={metric.label}>
                <dt>{metric.label}</dt>
                <dd>{loading || error ? "—" : metric.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {deleteError && (
          <p className="pg-note pg-note--error" role="alert">
            {deleteError}
          </p>
        )}

        {hasPracticeCountMismatch && !loading && !error && (
          <p className="pg-note" role="status">
            At least one saved concept has different submitted-answer and recorded
            outcome counts. Across all topics: {practiceAttempts} submitted answers
            and {recordedOutcomes} correct or incorrect outcomes. Values are shown
            as stored; none have been adjusted.
          </p>
        )}

        {error ? (
          <p className="pg-note pg-note--error" role="alert">
            {error}
          </p>
        ) : loading ? (
          <p className="pg-note" role="status">
            Loading your learning record…
          </p>
        ) : entries.length === 0 ? (
          <section className="pg-empty">
            <GyaanBuddy className="pg-empty__buddy" />
            <h2>Your learning record starts here.</h2>
            <p>
              Baseline checks, Practice activity, and verified mastery are saved
              here as you learn.
            </p>
            <Link className="pg-btn pg-btn--primary" href="/">
              Choose a topic
            </Link>
          </section>
        ) : (
          <>
            <div className="pg-grid">
              <section className="pg-panel" aria-labelledby="your-learning">
                <header className="pg-panel__head">
                  <h2 id="your-learning">Your learning</h2>
                  <span className="pg-count">
                    {entries.length} {entries.length === 1 ? "topic" : "topics"}
                  </span>
                </header>

                <div className="pg-topics">
                  {entries.map((entry, index) => {
                    const recap = recaps[index];
                    const savedDate = formatStoredDate(entry.updatedAt);
                    const isVerified = recap.masteredConcepts.length > 0;
                    const status = isVerified
                      ? "Mastery verified"
                      : recap.practiceAttempts > 0
                        ? "Practice recorded"
                        : recap.hasPracticeEvidence
                          ? "Hints recorded"
                          : recap.hasBaselineEvidence
                            ? "Baseline checked"
                            : "Learning activity saved";

                    return (
                      <article
                        className="pg-topic"
                        key={`${entry.topic}-${index}`}
                      >
                        <div className="pg-topic__top">
                          <h3>{entry.topic}</h3>
                          <span
                            className={`pg-status ${isVerified ? "is-verified" : ""}`}
                          >
                            {status}
                          </span>
                        </div>

                        <p className="pg-topic__meta">
                          {recap.subtopics.length > 0 && (
                            <span>
                              {recap.subtopics.length}{" "}
                              {recap.subtopics.length === 1
                                ? "concept with evidence"
                                : "concepts with evidence"}
                            </span>
                          )}
                          {recap.baselineCount > 0 && (
                            <span>
                              {recap.baselineCount} baseline{" "}
                              {recap.baselineCount === 1 ? "check" : "checks"}
                            </span>
                          )}
                          {savedDate && <span>Updated {savedDate}</span>}
                        </p>

                        {recap.subtopics.length > 0 && (
                          <ul
                            className="pg-concepts"
                            aria-label={`Concepts with learning evidence for ${entry.topic}`}
                          >
                            {recap.subtopics.map((subtopic) => (
                              <li key={subtopic.name}>
                                <span>{subtopic.name}</span>
                                <span className="pg-tags">
                                  {subtopic.evidence.map((tag) => (
                                    <span className="pg-tag" key={tag}>
                                      {tag}
                                    </span>
                                  ))}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                        <section className="pg-practice">
                          <h4>Practice activity</h4>
                          {recap.hasPracticeEvidence ? (
                            <>
                              <div className="pg-practice__stats">
                                {[
                                  ["Submitted", recap.practiceAttempts],
                                  ["Correct", recap.correctAnswers],
                                  ["Incorrect", recap.incorrectAnswers],
                                  ["Hints", recap.hintsUsed],
                                ].map(([label, value]) => (
                                  <div key={label}>
                                    <strong>{value}</strong>
                                    <span>{label}</span>
                                  </div>
                                ))}
                              </div>
                              {recap.hasPracticeCountMismatch && (
                                <p className="pg-note pg-note--compact">
                                  Saved concept counts differ:{" "}
                                  {recap.practiceDiscrepancies
                                    .map(
                                      (item) =>
                                        `${item.concept}: ${item.attempts} submitted, ${item.outcomes} outcomes`,
                                    )
                                    .join("; ")}
                                  . Topic totals are {recap.practiceAttempts} submitted
                                  answers and {recap.recordedOutcomes} correct/incorrect
                                  outcomes; all are shown as recorded.
                                </p>
                              )}
                            </>
                          ) : (
                            <p className="pg-muted">
                              No Practice activity is recorded for this topic yet.
                            </p>
                          )}
                        </section>

                        {recap.hasBaselineEvidence && (
                          <details className="pg-baseline">
                            <summary>
                              View baseline evidence ({recap.baselineCount})
                            </summary>
                            <ul>
                              {entry.diagnostics?.map((diagnostic) => (
                                <li
                                  key={`${diagnostic.concept}-${diagnostic.completedAt}`}
                                >
                                  <h4>{diagnostic.concept}</h4>
                                  <p>{diagnostic.summary}</p>
                                  {diagnostic.knownConcepts &&
                                    diagnostic.knownConcepts.length > 0 && (
                                      <p>
                                        Baseline recognized:{" "}
                                        {diagnostic.knownConcepts.join(", ")}
                                      </p>
                                    )}
                                  {diagnostic.questions.map((item, questionIndex) => (
                                    <div
                                      className="pg-baseline__answer"
                                      key={`${item.question}-${questionIndex}`}
                                    >
                                      <strong>{item.question}</strong>
                                      <span>{item.answer}</span>
                                    </div>
                                  ))}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}

                        <div className="pg-topic__actions">
                          <Link
                            className="pg-btn pg-btn--primary pg-btn--small"
                            href={`/learn?topic=${encodeURIComponent(entry.topic)}`}
                          >
                            Continue learning
                          </Link>
                          <button
                            className="pg-delete"
                            type="button"
                            onClick={() => confirmDelete(entry.topic)}
                            aria-label={`Delete progress record for ${entry.topic}`}
                          >
                            Delete record
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>

              <section
                className="pg-panel pg-panel--mastery"
                aria-labelledby="verified-mastery"
              >
                <header className="pg-panel__head">
                  <h2 id="verified-mastery">What you can confidently explain</h2>
                </header>

                {masteryItems.length > 0 ? (
                  <div className="pg-receipts">
                    {masteryItems.map(({ topic, concept, receipt }, index) =>
                      receipt ? (
                        <MasteryReceipt
                          key={`${topic}-${concept}-${index}`}
                          topic={topic}
                          receipt={receipt}
                        />
                      ) : (
                        <article
                          className="pg-legacy"
                          key={`${topic}-${concept}-${index}`}
                        >
                          <span className="pg-legacy__seal" aria-hidden="true">
                            ✓
                          </span>
                          <div>
                            <h3>{concept}</h3>
                            <p>{topic}</p>
                            <p>
                              Recorded as verified mastery. A detailed receipt
                              is not available in this saved record.
                            </p>
                          </div>
                        </article>
                      ),
                    )}
                  </div>
                ) : (
                  <div className="pg-mastery-empty">
                    <GyaanBuddy className="pg-mastery-empty__buddy" />
                    <p>
                      No verified mastery is recorded yet. Independent Practice
                      can establish mastery when a concept passes its
                      no-hint verification check.
                    </p>
                  </div>
                )}
              </section>
            </div>

            <section className="pg-panel" aria-labelledby="ready-for-review">
              <header className="pg-panel__head">
                <h2 id="ready-for-review">Ready for another look?</h2>
              </header>
              {recommendations.length > 0 ? (
                <ul className="pg-recs">
                  {recommendations.map((recommendation, index) => (
                    <li
                      className="pg-rec"
                      key={`${recommendation.topic}-${recommendation.concept}-${index}`}
                    >
                      <div className="pg-rec__text">
                        <span className="pg-rec__topic">
                          {recommendation.topic}
                        </span>
                        <h3>{recommendation.concept}</h3>
                        <p>{recommendation.reason}</p>
                      </div>
                      <Link
                        className="pg-btn pg-btn--outline pg-btn--small"
                        href={`/learn?topic=${encodeURIComponent(recommendation.topic)}`}
                      >
                        {recommendation.action}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="pg-muted">
                  No specific review target is available from the saved baseline
                  or Practice evidence yet.
                </p>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}