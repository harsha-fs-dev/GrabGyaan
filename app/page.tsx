"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

type Language = "English" | "Hindi" | "Tamil" | "Hinglish" | "Tanglish";
type LanguageSelection = Language | "Auto";
const LANGUAGES: readonly Language[] = [
  "English",
  "Hindi",
  "Tamil",
  "Hinglish",
  "Tanglish",
];

const LANGUAGE_OPTIONS: readonly {
  id: LanguageSelection;
  value: string;
  label: string;
}[] = [
  { id: "Auto", value: "", label: "Auto-detect" },
  ...LANGUAGES.map((language) => ({
    id: language,
    value: language,
    label: language,
  })),
];

function getLearnHref(topic: string, language: LanguageSelection) {
  const topicParam = `topic=${encodeURIComponent(topic)}`;
  return language === "Auto"
    ? `/learn?${topicParam}`
    : `/learn?${topicParam}&language=${encodeURIComponent(language)}`;
}

const SAMPLE_QUESTION = "Why does the moon change shape?";

const previews: Record<Language, { text: string; lang: string }> = {
  English: { text: SAMPLE_QUESTION, lang: "en" },
  Hindi: { text: "चाँद का आकार क्यों बदलता है?", lang: "hi" },
  Tamil: { text: "நிலா ஏன் வடிவம் மாறுகிறது?", lang: "ta" },
  Hinglish: { text: "Chaand ka shape kyun badalta hai?", lang: "en" },
  Tanglish: { text: "Nila yen shape maaruthu?", lang: "en" },
};

const suggestions = [
  "How do airplanes fly?",
  "Understand compound interest",
  SAMPLE_QUESTION,
];

const icon = (children: ReactNode) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="h-full w-full"
  >
    {children}
  </svg>
);

const topics = [
  {
    title: "Artificial Intelligence",
    description: "Explore how smart tools learn and make decisions.",
    tone: "bg-[#ebe6ff] text-[#4b34a8]",
    chip: "bg-[#d9cfff]",
    span: "lg:col-span-2 lg:row-span-2 lg:min-h-[360px]",
    big: true,
    glyph: icon(
      <>
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
        <path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" />
      </>,
    ),
  },
  {
    title: "Space & Astronomy",
    description: "Get curious about planets, stars, and beyond.",
    tone: "bg-[#e6efff] text-[#33518f]",
    chip: "bg-[#cfe0ff]",
    span: "",
    glyph: icon(
      <>
        <circle cx="12" cy="12" r="5" />
        <ellipse
          cx="12"
          cy="12"
          rx="10"
          ry="3.5"
          transform="rotate(-20 12 12)"
        />
      </>,
    ),
  },
  {
    title: "Psychology",
    description: "Understand the thoughts and feelings behind us.",
    tone: "bg-[#ffece4] text-[#97503d]",
    chip: "bg-[#ffd9c8]",
    span: "",
    glyph: icon(
      <>
        <path d="M12 5.5C12 4 10.8 3 9.5 3S7 4 7 5.5C5.5 5.8 4.5 7 4.5 8.5c0 1 .5 1.8 1.2 2.3-.5.5-.7 1.1-.7 1.8 0 1.3 1 2.4 2.3 2.6C7.5 16.8 8.6 18 10 18c.8 0 1.5-.4 2-1z" />
        <path d="M12 5.5C12 4 13.2 3 14.5 3S17 4 17 5.5c1.5.3 2.5 1.5 2.5 3 0 1-.5 1.8-1.2 2.3.5.5.7 1.1.7 1.8 0 1.3-1 2.4-2.3 2.6-.2 1.2-1.3 2.4-2.7 2.4-.8 0-1.5-.4-2-1" />
        <path d="M12 18v3" />
      </>,
    ),
  },
  {
    title: "Coding",
    description: "Turn ideas into things you can build.",
    tone: "bg-[#e4f4ec] text-[#2f6849]",
    chip: "bg-[#c9e8d8]",
    span: "",
    glyph: icon(<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />),
  },
  {
    title: "Business",
    description: "Discover how ideas grow into real-world value.",
    tone: "bg-[#fff2d6] text-[#8a5f17]",
    chip: "bg-[#ffe3a6]",
    span: "",
    glyph: icon(<path d="M4 17l5-5 4 4 7-8M15 8h5v5" />),
  },
  {
    title: "Biology",
    description: "Look closer at the life all around you.",
    tone: "bg-[#fde7ee] text-[#8f3c5b]",
    chip: "bg-[#f9cfdd]",
    span: "",
    glyph: icon(
      <>
        <path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15" />
        <path d="M5 19c3-5 6-8 10-10" />
      </>,
    ),
  },
];

const journey = [
  { number: "01", label: "Understand", detail: "Start with a clear story" },
  { number: "02", label: "Diagnose", detail: "Find your starting point" },
  { number: "03", label: "Explore", detail: "See the idea take shape" },
  { number: "04", label: "Practice", detail: "Try it for yourself" },
  { number: "05", label: "Prove Mastery", detail: "Show what you know" },
];

/* New moon → full moon. rx is the width of the terminator curve. */
const MOON_PHASES: readonly {
  rx: number;
  sweep: 0 | 1;
  kind?: "new" | "full";
}[] = [
  { rx: 0, sweep: 0, kind: "new" },
  { rx: 11, sweep: 0 },
  { rx: 0, sweep: 0 },
  { rx: 11, sweep: 1 },
  { rx: 0, sweep: 0, kind: "full" },
];

function Moon({ rx, sweep, kind }: (typeof MOON_PHASES)[number]) {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" className="h-10 w-10">
      <circle cx="24" cy="24" r="20" fill="rgba(255,255,255,0.09)" />
      {kind === "full" ? (
        <circle cx="24" cy="24" r="20" fill="var(--color-gg-moon)" />
      ) : kind === "new" ? null : (
        <path
          d={`M24 4A20 20 0 0 1 24 44A${rx} 20 0 0 ${sweep} 24 4Z`}
          fill="var(--color-gg-moon)"
        />
      )}
    </svg>
  );
}

export default function Home() {
  const [selectedLanguage, setSelectedLanguage] =
    useState<LanguageSelection>("Auto");
  const [cycle, setCycle] = useState(0);

  // Auto mode: the sample question moves through every language.
  useEffect(() => {
    if (selectedLanguage !== "Auto") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(
      () => setCycle((value) => (value + 1) % LANGUAGES.length),
      3400,
    );
    return () => window.clearInterval(id);
  }, [selectedLanguage]);

  const shown: Language =
    selectedLanguage === "Auto" ? LANGUAGES[cycle] : selectedLanguage;
  const preview = previews[shown];

  const navLink =
    "rounded-full px-3.5 py-2 text-sm font-medium text-gg-muted transition hover:bg-gg-mist hover:text-gg-violet-deep";

  return (
    <main className="gg-home relative min-h-screen overflow-x-clip font-gg-body text-gg-ink">
      <header className="sticky top-0 z-30 border-b border-gg-line/60 bg-gg-paper/80 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3.5 sm:px-8 lg:px-10">
          <Link
            href="/"
            className="shrink-0 font-gg-display text-[26px] font-bold tracking-[-0.05em] text-gg-violet-deep"
            aria-label="GrabGyaan home"
          >
            GrabGyaan<span className="text-gg-marigold">.</span>
          </Link>

          <nav
            aria-label="Main navigation"
            className="order-3 flex w-full items-center justify-center gap-1 sm:order-none sm:w-auto"
          >
            <Link href="#topics" className={navLink}>
              Explore
            </Link>
            <Link href="/learn" className={navLink}>
              My Learning
            </Link>
            <Link href="/progress" className={navLink}>
              Progress
            </Link>
          </nav>

          <span
            role="img"
            aria-label="Profile"
            className="ml-auto flex h-10 w-10 items-center justify-center rounded-full border border-gg-line bg-white text-gg-violet-deep sm:ml-0"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5">
              <circle cx="12" cy="8" r="3.25" stroke="currentColor" strokeWidth="1.7" />
              <path
                d="M5.5 20c.7-3.2 3.1-5 6.5-5s5.8 1.8 6.5 5"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          </span>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto grid w-full max-w-[1240px] items-center gap-14 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16 lg:px-10 lg:pb-28 lg:pt-20">
        <div>
          <h1 className="font-gg-display text-[clamp(2.6rem,6vw,4.6rem)] font-semibold leading-[1.02] tracking-[-0.045em]">
            Learn anything in the language you think in.
          </h1>
          <p className="mt-6 max-w-[34rem] text-lg leading-8 text-gg-muted">
            Bring a question. GrabGyaan explains it clearly, finds where you
            stand, lets you explore it, and helps you prove you understand.
          </p>

          <form action="/learn" className="mt-10 max-w-[640px]">
            <label className="sr-only" htmlFor="topic">
              Topic or learning goal
            </label>
            <div className="flex flex-col gap-2 rounded-[24px] border border-gg-line bg-white p-2 shadow-[0_30px_70px_-36px_rgba(58,37,154,0.45)] transition focus-within:border-gg-violet/50 sm:flex-row sm:items-center">
              <input
                id="topic"
                name="topic"
                type="text"
                required
                placeholder="What would you like to learn?"
                className="h-14 min-w-0 flex-1 rounded-[16px] bg-transparent px-4 text-base text-gg-ink outline-none placeholder:text-[#9c95b8]"
              />
              <button
                type="submit"
                className="h-14 rounded-[18px] bg-gg-violet px-7 text-[15px] font-semibold text-white transition hover:bg-gg-violet-deep sm:whitespace-nowrap"
              >
                Start exploring
              </button>
            </div>

            <fieldset className="mt-6 min-w-0">
              <legend className="mb-2.5 text-sm font-medium text-gg-muted">
                Learn in
              </legend>
              <div className="flex flex-wrap gap-2">
                {LANGUAGE_OPTIONS.map((option) => (
                  <label key={option.id} className="cursor-pointer">
                    <input
                      type="radio"
                      name="language"
                      value={option.value}
                      checked={selectedLanguage === option.id}
                      onChange={() => setSelectedLanguage(option.id)}
                      className="peer sr-only"
                    />
                    <span className="block rounded-full border border-gg-line bg-white px-4 py-2 text-sm font-medium text-gg-muted transition hover:border-gg-violet/40 peer-checked:border-gg-violet peer-checked:bg-gg-violet peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gg-violet">
                      {option.label}
                    </span>
                  </label>
                ))}
              </div>
              <p className="mt-3 text-[13px] leading-5 text-gg-muted">
                Hinglish is Hindi and Tanglish is Tamil, both written in
                English letters.
              </p>
            </fieldset>
          </form>

          <p className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <span className="text-gg-muted">Try asking</span>
            {suggestions.map((suggestion) => (
              <Link
                key={suggestion}
                href={getLearnHref(suggestion, selectedLanguage)}
                className="font-medium text-gg-ink underline decoration-gg-line decoration-2 underline-offset-4 transition hover:text-gg-violet hover:decoration-gg-violet"
              >
                {suggestion}
              </Link>
            ))}
          </p>
        </div>

        {/* The same question, in every language */}
        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-10 -z-10 bg-[radial-gradient(closest-side,rgba(90,63,209,0.2),transparent)]"
          />
          <div className="gg-stars relative overflow-hidden rounded-[32px] bg-[linear-gradient(160deg,#2c1f74_0%,#1b1250_100%)] p-7 text-white shadow-[0_50px_90px_-44px_rgba(32,23,90,0.8)] sm:p-10">
            <p className="text-sm text-white/65">
              One question, explained in {shown}
            </p>
            <p
              key={shown}
              lang={preview.lang}
              className="gg-swap mt-5 min-h-[9.5rem] font-gg-display text-[clamp(2rem,3.6vw,2.9rem)] font-medium leading-[1.14] tracking-[-0.02em]"
            >
              {preview.text}
            </p>

            <div className="mt-6 flex items-end justify-between gap-6">
              <div className="flex gap-3.5" aria-hidden="true">
                {MOON_PHASES.map((phase, index) => (
                  <Moon key={index} {...phase} />
                ))}
              </div>
              <Link
                href={getLearnHref(SAMPLE_QUESTION, selectedLanguage)}
                className="shrink-0 rounded-full bg-gg-moon px-5 py-2.5 text-sm font-semibold text-gg-night transition hover:bg-white"
              >
                Try this question
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Topics */}
      <section
        id="topics"
        className="mx-auto w-full max-w-[1240px] scroll-mt-24 px-5 pb-24 sm:px-8 lg:px-10"
      >
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <h2 className="max-w-xl font-gg-display text-[clamp(2rem,4vw,3rem)] font-semibold leading-[1.06] tracking-[-0.035em]">
            A world of things to wonder about
          </h2>
          <p className="max-w-sm text-base leading-7 text-gg-muted">
            Choose a topic to begin, or search for anything on your mind.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((topic) => (
            <Link
              key={topic.title}
              href={getLearnHref(topic.title, selectedLanguage)}
              className={`group relative flex min-h-[200px] flex-col justify-between overflow-hidden rounded-[28px] p-6 sm:p-7 ${topic.tone} ${topic.span}`}
            >
              <span
                aria-hidden="true"
                className={`flex shrink-0 items-center justify-center rounded-2xl p-3 ${topic.chip} ${
                  topic.big ? "h-16 w-16" : "h-12 w-12"
                }`}
              >
                {topic.glyph}
              </span>
              <span className="mt-10 block">
                <span
                  className={`block font-gg-display font-semibold tracking-[-0.03em] text-gg-ink ${
                    topic.big ? "text-[2.1rem] leading-[1.05]" : "text-xl"
                  }`}
                >
                  {topic.title}
                </span>
                <span
                  className={`mt-2 block text-gg-ink/65 ${
                    topic.big ? "max-w-xs text-base leading-7" : "text-sm leading-6"
                  }`}
                >
                  {topic.description}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-white/70 text-gg-ink transition group-hover:bg-gg-ink group-hover:text-white"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4">
                  <path d="M7 17L17 7M9 7h8v8" />
                </svg>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Journey */}
      <section className="mx-auto w-full max-w-[1240px] px-5 pb-24 sm:px-8 lg:px-10">
        <div className="rounded-[36px] bg-gg-mist px-6 py-12 sm:px-12 sm:py-16">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="max-w-lg font-gg-display text-[clamp(2rem,4vw,3rem)] font-semibold leading-[1.06] tracking-[-0.035em]">
              Learning that moves with you
            </h2>
            <p className="max-w-sm text-base leading-7 text-gg-muted">
              Each step turns a first question into understanding you can
              trust.
            </p>
          </div>

          <ol className="mt-14 grid gap-8 lg:grid-cols-5 lg:gap-6">
            {journey.map((step, index) => {
              const last = index === journey.length - 1;
              return (
                <li
                  key={step.number}
                  className={`relative pl-16 lg:pl-0 ${
                    last
                      ? ""
                      : "before:absolute before:bottom-[-2rem] before:left-[21px] before:top-12 before:w-px before:bg-gg-line before:content-[''] lg:before:bottom-auto lg:before:left-14 lg:before:right-[-0.5rem] lg:before:top-[21px] lg:before:h-px lg:before:w-auto"
                  }`}
                >
                  <span
                    className={`absolute left-0 top-0 flex h-11 w-11 items-center justify-center rounded-full font-gg-display text-sm font-semibold lg:static ${
                      last
                        ? "bg-gg-marigold text-gg-night"
                        : "bg-gg-violet text-white"
                    }`}
                  >
                    {step.number}
                  </span>
                  <h3 className="font-gg-display text-xl font-semibold tracking-[-0.02em] lg:mt-5">
                    {step.label}
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-gg-muted">
                    {step.detail}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {/* Closing call to action */}
      <section className="mx-auto w-full max-w-[1240px] px-5 pb-20 sm:px-8 lg:px-10">
        <div className="gg-stars relative overflow-hidden rounded-[36px] bg-[linear-gradient(160deg,#2c1f74_0%,#1b1250_100%)] px-7 py-14 text-white sm:px-14 sm:py-20">
          <span
            aria-hidden="true"
            className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gg-moon shadow-[0_0_120px_20px_rgba(255,231,174,0.35)] sm:h-96 sm:w-96"
          />
          <span
            aria-hidden="true"
            className="absolute -right-10 -top-28 h-72 w-72 rounded-full bg-[#1f1557] sm:h-96 sm:w-96"
          />
          <h2 className="relative max-w-2xl font-gg-display text-[clamp(2rem,4.6vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.04em]">
            Your next “aha!” is just one question away.
          </h2>
          <Link
            href="/learn"
            className="relative mt-9 inline-flex min-h-12 items-center rounded-full bg-white px-7 py-3 text-[15px] font-semibold text-gg-night transition hover:bg-gg-moon"
          >
            Open your learning space
          </Link>
        </div>
      </section>

      <footer className="mx-auto flex w-full max-w-[1240px] flex-col items-center justify-between gap-3 border-t border-gg-line px-5 py-7 text-sm text-gg-muted sm:flex-row sm:px-8 lg:px-10">
        <Link
          href="/"
          className="font-gg-display text-lg font-bold tracking-[-0.04em] text-gg-violet-deep"
        >
          GrabGyaan<span className="text-gg-marigold">.</span>
        </Link>
        <p>For every curious mind.</p>
        <div className="flex items-center gap-5">
          <Link className="transition hover:text-gg-violet" href="/learn">
            My Learning
          </Link>
          <Link className="transition hover:text-gg-violet" href="/progress">
            Progress
          </Link>
        </div>
      </footer>
    </main>
  );
}