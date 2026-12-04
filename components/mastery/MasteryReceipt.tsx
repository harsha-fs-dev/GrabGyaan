"use client";

import { useState } from "react";
import type { MasteryReceiptEvidence } from "../../lib/learning-progress";

const COPY = {
  English: {
    title: "Mastery receipt",
    subtitle: "Learning evidence recorded locally after a no-hint check",
    topic: "Topic",
    concept: "Concept",
    result: "Mastery result",
    resultValue: "Correct answer submitted without hints",
    questions: "Checked questions",
    language: "Learning language",
    diagnosis: "Diagnostic result",
    didWell: "What you did well",
    didWellValue: "Answered a fresh question correctly without hints.",
    struggled: "Where you struggled",
    next: "What to improve next",
    improved: "What you improved",
    improvedValue: "Your no-hint answer came after this misunderstanding was flagged.",
    notRecorded: "Not recorded for this concept.",
    noDifficulties: "No difficulties recorded.",
    noOpenWeakPoints: "No open weak points recorded.",
    noRemediation: "No targeted remediation happened for this concept.",
    correctedPrefix: "Corrected in targeted practice:",
    export: "Download PNG",
    exporting: "Preparing PNG…",
    exportError: "The receipt image couldn’t be created. Please try again.",
  },
  Hindi: {
    title: "मास्टरी रसीद",
    subtitle: "बिना संकेत की जाँच के बाद स्थानीय रूप से दर्ज सीखने का प्रमाण",
    topic: "विषय",
    concept: "अवधारणा",
    result: "मास्टरी परिणाम",
    resultValue: "बिना संकेत के सही उत्तर दिया",
    questions: "जाँचे गए सवाल",
    language: "सीखने की भाषा",
    diagnosis: "निदान परिणाम",
    didWell: "आपने क्या अच्छा किया",
    didWellValue: "एक नए सवाल का सही उत्तर बिना संकेत के दिया।",
    struggled: "कहाँ संघर्ष हुआ",
    next: "अगला सुधार",
    improved: "आपने क्या सुधारा",
    improvedValue: "आपका बिना संकेत का उत्तर इस गलतफहमी को चिह्नित करने के बाद आया।",
    notRecorded: "इस अवधारणा के लिए दर्ज नहीं है।",
    noDifficulties: "कोई कठिनाई दर्ज नहीं हुई।",
    noOpenWeakPoints: "कोई खुली कमज़ोरी दर्ज नहीं है।",
    noRemediation: "इस अवधारणा के लिए कोई लक्ष्य-आधारित सुधार अभ्यास नहीं हुआ।",
    correctedPrefix: "लक्ष्य-आधारित अभ्यास में सुधारा गया:",
    export: "PNG डाउनलोड करें",
    exporting: "PNG तैयार हो रहा है…",
    exportError: "रसीद की छवि नहीं बन सकी। कृपया फिर से कोशिश करें।",
  },
  Tamil: {
    title: "திறன் ரசீது",
    subtitle: "குறிப்பில்லா சோதனைக்குப் பிறகு உள்ளூரில் பதிவு செய்யப்பட்ட கற்றல் ஆதாரம்",
    topic: "தலைப்பு",
    concept: "கருத்து",
    result: "திறன் முடிவு",
    resultValue: "குறிப்புகள் இல்லாமல் சரியான பதில்",
    questions: "சோதிக்கப்பட்ட கேள்விகள்",
    language: "கற்றல் மொழி",
    diagnosis: "கண்டறிதல் முடிவு",
    didWell: "நீங்கள் நன்றாகச் செய்தது",
    didWellValue: "ஒரு புதிய கேள்விக்கு குறிப்பில்லாமல் சரியாகப் பதிலளித்தீர்கள்.",
    struggled: "எங்கே சிரமப்பட்டீர்கள்",
    next: "அடுத்து மேம்படுத்த வேண்டியது",
    improved: "நீங்கள் மேம்படுத்தியது",
    improvedValue: "இந்தத் தவறான புரிதல் சுட்டிக்காட்டப்பட்ட பிறகு உங்கள் குறிப்பில்லா பதில் வந்தது.",
    notRecorded: "இந்தக் கருத்துக்கு பதிவு செய்யப்படவில்லை.",
    noDifficulties: "சிரமங்கள் எதுவும் பதிவு செய்யப்படவில்லை.",
    noOpenWeakPoints: "திறந்த பலவீனங்கள் எதுவும் பதிவு செய்யப்படவில்லை.",
    noRemediation: "இந்தக் கருத்துக்கு இலக்கு சார்ந்த திருத்தப் பயிற்சி நடக்கவில்லை.",
    correctedPrefix: "இலக்கு சார்ந்த பயிற்சியில் திருத்தப்பட்டது:",
    export: "PNG பதிவிறக்கு",
    exporting: "PNG தயாராகிறது…",
    exportError: "ரசீது படத்தை உருவாக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
  },
  Hinglish: {
    title: "Mastery receipt",
    subtitle: "Bina hint check ke baad locally record kiya gaya learning evidence",
    topic: "Topic",
    concept: "Concept",
    result: "Mastery result",
    resultValue: "Bina hint ke correct answer diya",
    questions: "Checked questions",
    language: "Learning language",
    diagnosis: "Diagnostic result",
    didWell: "Aapne kya achha kiya",
    didWellValue: "Ek naye question ka correct answer bina hint ke diya.",
    struggled: "Kahan struggle hua",
    next: "Agla improvement",
    improved: "Aapne kya improve kiya",
    improvedValue: "Aapka bina hint wala answer misunderstanding flag hone ke baad aaya.",
    notRecorded: "Is concept ke liye record nahi hai.",
    noDifficulties: "Koi difficulty record nahi hui.",
    noOpenWeakPoints: "Koi open weak point record nahi hai.",
    noRemediation: "Is concept ke liye targeted remediation practice nahi hua.",
    correctedPrefix: "Targeted practice mein corrected:",
    export: "PNG download karein",
    exporting: "PNG taiyaar ho raha hai…",
    exportError: "Receipt image nahi ban paayi. Phir se try karein.",
  },
  Tanglish: {
    title: "Mastery receipt",
    subtitle: "Hint illaama check-ku aprom locala record aana kattral aadharam",
    topic: "Thalaippu",
    concept: "Karuthu",
    result: "Mastery result",
    resultValue: "Hint illaama correct answer anuppineenga",
    questions: "Sothikkappatta kelvigal",
    language: "Learning language",
    diagnosis: "Baseline result",
    didWell: "Neenga nalla panninga",
    didWellValue: "Oru pudhu kelvikku hint illaama correct-a badhil sonneenga.",
    struggled: "Enga struggle aanichu",
    next: "Adutha improve panna vendiyadhu",
    improved: "Neenga improve panninadhu",
    improvedValue: "Indha puridhal flag aanaadhukku aprom hint illaadha badhil vandhadhu.",
    notRecorded: "Indha concept-ku record aagala.",
    noDifficulties: "Sirama edhum record aagala.",
    noOpenWeakPoints: "Open weak point edhum record aagala.",
    noRemediation: "Indha concept-ku targeted remediation practice nadakkala.",
    correctedPrefix: "Targeted practice-la correct aanadhu:",
    export: "PNG download pannunga",
    exporting: "PNG thayaar aagudhu…",
    exportError: "Receipt image uruvaakka mudiyala. Meendum try pannunga.",
  },
} as const;

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }

  if (line) {
    lines.push(line);
  }

  return lines;
}

const RELEVANCE_STOP_WORDS = new Set([
  "about", "basic", "with", "from", "that", "this", "what", "which", "into",
  "their", "using", "understanding", "application", "introduction", "concept",
]);

function relevantTerms(text: string) {
  return new Set(
    text
      .toLocaleLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= 4 && !RELEVANCE_STOP_WORDS.has(word)),
  );
}

function isRelevantToConcept(gap: string, topic: string, concept: string) {
  const scope = relevantTerms(`${topic} ${concept}`);
  return [...relevantTerms(gap)].some((term) => scope.has(term));
}

export function MasteryReceipt({
  topic,
  receipt,
}: {
  topic: string;
  receipt: MasteryReceiptEvidence;
}) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const copy = COPY[receipt.language];

  const evidence = receipt.learningEvidence;
  const relevantGaps = evidence
    ? evidence.knowledgeGaps.filter((gap) =>
        isRelevantToConcept(gap, topic, receipt.concept),
      )
    : [];
  const nextItems = evidence
    ? Array.from(new Set([...relevantGaps, ...evidence.unresolved]))
    : [];
  const rows = [
    { label: copy.topic, value: topic },
    { label: copy.concept, value: receipt.concept },
    { label: copy.result, value: copy.resultValue },
    {
      label: copy.questions,
      value: String(receipt.verifiedQuestionCount),
    },
    { label: copy.language, value: receipt.language },
    ...(receipt.diagnosticResult
      ? [{ label: copy.diagnosis, value: receipt.diagnosticResult }]
      : []),
    {
      label: copy.didWell,
      value: evidence && evidence.correctQuestions.length > 0
        ? evidence.correctQuestions.map((answer) => `“${answer}”`).join("; ")
        : copy.didWellValue,
    },
    {
      label: copy.struggled,
      value: evidence
        ? evidence.misunderstandings.length > 0
          ? evidence.misunderstandings.join("; ")
          : copy.noDifficulties
        : receipt.misconceptionCorrected ?? receipt.diagnosticResult ?? copy.notRecorded,
    },
    {
      label: copy.next,
      value: evidence
        ? nextItems.length > 0
          ? nextItems.join("; ")
          : copy.noOpenWeakPoints
        : copy.notRecorded,
    },
    {
      label: copy.improved,
      value: evidence
        ? evidence.corrected.length > 0
          ? `${copy.correctedPrefix} ${evidence.corrected
              .map((item) => item.misunderstanding)
              .join("; ")}`
          : copy.noRemediation
        : receipt.misconceptionCorrected
          ? copy.improvedValue
          : copy.notRecorded,
    },
  ];

  async function downloadPng() {
    setExportError("");
    setExporting(true);

    try {
      await document.fonts.ready;
      const colors = {
        paper: "#FAF9FE",
        night: "#20175A",
        night2: "#2C1F74",
        violet: "#5A3FD1",
        muted: "#6F6890",
        ink: "#1D1545",
        line: "#E2DCF4",
        moon: "#FFE7AE",
        marigold: "#F3B13F",
      };
      const family =
        getComputedStyle(document.body).fontFamily || "sans-serif";
      const width = 1080;
      const padding = 72;
      const headerHeight = 230;
      const contentWidth = width - padding * 2;

      const measure = document.createElement("canvas").getContext("2d");
      if (!measure) {
        throw new Error("Canvas rendering is unavailable.");
      }
      measure.font = `500 26px ${family}`;
      const rowLayouts = rows.map((row) => ({
        ...row,
        lines: wrapText(measure, row.value, contentWidth),
      }));
      const rowsHeight = rowLayouts.reduce(
        (total, row) => total + 34 + Math.max(1, row.lines.length) * 38 + 40,
        0,
      );
      const height = headerHeight + 40 + rowsHeight + 110;

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Canvas rendering is unavailable.");
      }

      context.fillStyle = colors.paper;
      context.fillRect(0, 0, width, height);

      const band = context.createLinearGradient(0, 0, width, headerHeight);
      band.addColorStop(0, colors.night2);
      band.addColorStop(1, colors.night);
      context.fillStyle = band;
      context.fillRect(0, 0, width, headerHeight);

      context.fillStyle = colors.moon;
      context.font = `500 24px ${family}`;
      context.fillText(copy.subtitle, padding, 98);
      context.fillStyle = "#FFFFFF";
      context.font = `700 54px ${family}`;
      context.fillText(copy.title, padding, 160);

      const sealX = width - padding - 46;
      context.fillStyle = colors.marigold;
      context.beginPath();
      context.arc(sealX, 115, 46, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = colors.night;
      context.lineWidth = 9;
      context.lineCap = "round";
      context.lineJoin = "round";
      context.beginPath();
      context.moveTo(sealX - 18, 116);
      context.lineTo(sealX - 4, 130);
      context.lineTo(sealX + 20, 100);
      context.stroke();

      let y = headerHeight + 80;
      rowLayouts.forEach((row, index) => {
        context.fillStyle = colors.muted;
        context.font = `600 20px ${family}`;
        context.fillText(row.label, padding, y);
        y += 40;
        context.fillStyle = colors.ink;
        context.font = `500 26px ${family}`;
        for (const line of row.lines) {
          context.fillText(line, padding, y);
          y += 38;
        }
        if (index < rowLayouts.length - 1) {
          context.fillStyle = colors.line;
          context.fillRect(padding, y - 6, contentWidth, 2);
        }
        y += 30;
      });

      context.fillStyle = colors.violet;
      context.font = `700 30px ${family}`;
      context.fillText("GrabGyaan", padding, height - 50);
      const wordWidth = context.measureText("GrabGyaan").width;
      context.fillStyle = colors.marigold;
      context.fillText(".", padding + wordWidth, height - 50);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) {
        throw new Error("PNG encoding failed.");
      }

      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeTopic =
        topic.replace(/[^A-Za-z0-9-]+/g, "-").replace(/^-|-$/g, "") ||
        "learning";
      link.href = downloadUrl;
      link.download = `grabgyaan-mastery-${safeTopic}.png`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (error) {
      console.error("Mastery receipt export failed.", error);
      setExportError(copy.exportError);
    } finally {
      setExporting(false);
    }
  }

  return (
    <article className="progress-mastery-receipt gg-receipt">
      <header className="gg-receipt__head">
        <div>
          <p className="gg-receipt__sub">{copy.subtitle}</p>
          <h3 className="gg-receipt__title">{copy.title}</h3>
        </div>
        <span
          className="gg-receipt__seal"
          role="img"
          aria-label={copy.result}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m5 12.5 4.2 4.2L19 7" />
          </svg>
        </span>
      </header>

      <dl className="gg-receipt__rows">
        {rows.map((row) => (
          <div key={row.label} className="gg-receipt__row">
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>

      <footer className="gg-receipt__foot">
        <button
          type="button"
          onClick={() => void downloadPng()}
          disabled={exporting}
          className="gg-receipt__btn"
        >
          {exporting ? copy.exporting : copy.export}
        </button>
        {exportError && (
          <p className="gg-receipt__error" role="alert">
            {exportError}
          </p>
        )}
      </footer>
    </article>
  );
}