"use client";

import { useState } from "react";
import type { MasteryReceiptEvidence } from "../../lib/learning-progress";

const COPY = {
  English: {
    title: "Mastery receipt",
    subtitle: "Verified learning evidence",
    topic: "Topic",
    concept: "Concept",
    result: "Mastery result",
    resultValue: "Correct answer submitted without hints",
    questions: "Verified questions",
    hints: "Hints used before proof",
    language: "Learning language",
    diagnosis: "Diagnostic result",
    misconception: "Misconception corrected",
    hintSummary: (count: number) =>
      `${count} hint${count === 1 ? "" : "s"} used during practice; none on verified answers`,
    export: "Download PNG",
    exporting: "Preparing PNG…",
    exportError: "The receipt image couldn’t be created. Please try again.",
  },
  Hindi: {
    title: "मास्टरी रसीद",
    subtitle: "सीखने का सत्यापित प्रमाण",
    topic: "विषय",
    concept: "अवधारणा",
    result: "मास्टरी परिणाम",
    resultValue: "बिना संकेत के सही उत्तर दिया",
    questions: "सत्यापित प्रश्न",
    hints: "प्रमाण से पहले मिले संकेत",
    language: "सीखने की भाषा",
    diagnosis: "निदान परिणाम",
    misconception: "सुधारी गई गलतफहमी",
    hintSummary: (count: number) =>
      `अभ्यास में ${count} संकेत मिले; सत्यापित उत्तरों में कोई संकेत नहीं`,
    export: "PNG डाउनलोड करें",
    exporting: "PNG तैयार हो रहा है…",
    exportError: "रसीद की छवि नहीं बन सकी। कृपया फिर से कोशिश करें।",
  },
  Tamil: {
    title: "திறன் ரசீது",
    subtitle: "சரிபார்க்கப்பட்ட கற்றல் ஆதாரம்",
    topic: "தலைப்பு",
    concept: "கருத்து",
    result: "திறன் முடிவு",
    resultValue: "குறிப்புகள் இல்லாமல் சரியான பதில்",
    questions: "சரிபார்க்கப்பட்ட கேள்விகள்",
    hints: "ஆதாரத்திற்கு முன் பயன்படுத்திய குறிப்புகள்",
    language: "கற்றல் மொழி",
    diagnosis: "கண்டறிதல் முடிவு",
    misconception: "திருத்தப்பட்ட தவறான புரிதல்",
    hintSummary: (count: number) =>
      `பயிற்சியில் ${count} குறிப்புகள் பயன்படுத்தப்பட்டன; சரிபார்க்கப்பட்ட பதில்களில் இல்லை`,
    export: "PNG பதிவிறக்கு",
    exporting: "PNG தயாராகிறது…",
    exportError: "ரசீது படத்தை உருவாக்க முடியவில்லை. மீண்டும் முயற்சிக்கவும்.",
  },
  Hinglish: {
    title: "Mastery receipt",
    subtitle: "Verified learning proof",
    topic: "Topic",
    concept: "Concept",
    result: "Mastery result",
    resultValue: "Bina hint ke correct answer diya",
    questions: "Verified questions",
    hints: "Proof se pehle use hue hints",
    language: "Learning language",
    diagnosis: "Diagnostic result",
    misconception: "Correct hui misunderstanding",
    hintSummary: (count: number) =>
      `Practice mein ${count} hints use hue; verified answers mein koi hint nahi`,
    export: "PNG download karein",
    exporting: "PNG taiyaar ho raha hai…",
    exportError: "Receipt image nahi ban paayi. Phir se try karein.",
  },
  Tanglish: {
    title: "Mastery receipt",
    subtitle: "Kattral urudhi seyyappatta aadharam",
    topic: "Thalaippu",
    concept: "Karuthu",
    result: "Mastery result",
    resultValue: "Hint illaama correct answer anuppineenga",
    questions: "Urudhi seyyappatta kelvigal",
    hints: "Proof-ku mun use panna hints",
    language: "Learning language",
    diagnosis: "Baseline result",
    misconception: "Thavaraana puridhal sari seyyappattadhu",
    hintSummary: (count: number) =>
      `Practice-la ${count} hint${count === 1 ? "" : "s"} use pannineenga; proof answers-la hint illai`,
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

  const rows = [
    { label: copy.topic, value: topic },
    { label: copy.concept, value: receipt.concept },
    { label: copy.result, value: copy.resultValue },
    {
      label: copy.questions,
      value: String(receipt.verifiedQuestionCount),
    },
    {
      label: copy.hints,
      value: copy.hintSummary(receipt.hintsUsed),
    },
    { label: copy.language, value: receipt.language },
    ...(receipt.diagnosticResult
      ? [{ label: copy.diagnosis, value: receipt.diagnosticResult }]
      : []),
    ...(receipt.misconceptionCorrected
      ? [{ label: copy.misconception, value: receipt.misconceptionCorrected }]
      : []),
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
