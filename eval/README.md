# GrabGyaan API evaluation harness

This harness exercises the real `/api/chat` and `/api/diagnose` endpoints. It
does not mock tutor responses or use an LLM judge. API keys stay in the app
server environment; they are never sent by the harness or written to results.

## Requirements

- Node.js 24 or newer (the runner uses Node's built-in TypeScript stripping).
- The GrabGyaan app running with `GOOGLE_GENERATIVE_AI_API_KEY` configured on the
  server.

## Run

From the project root:

```powershell
npm run dev
```

In another terminal:

```powershell
node --experimental-strip-types .\eval\run.ts
```

To select a profile or limit the run:

```powershell
node --experimental-strip-types .\eval\run.ts --profile=fractions-en
node --experimental-strip-types .\eval\run.ts --limit=3
node --experimental-strip-types .\eval\run.ts --profiles=fractions-hi,binary-search-en
```

Set `EVAL_BASE_URL` or pass `--base-url=` to use another app URL:

```powershell
$env:EVAL_BASE_URL = "http://localhost:3001"
node --experimental-strip-types .\eval\run.ts
node --experimental-strip-types .\eval\run.ts --base-url=http://localhost:3001
```

Requests are spaced by 9 seconds by default to stay within the configured
Gemini free-tier request quota. Override this with `EVAL_REQUEST_DELAY_MS` or
`--delay-ms=` when the server has a different quota.

The nine learner profiles cover Fractions, Photosynthesis, and Binary Search
in English, Hindi, and Hinglish. Each run starts with the actual story lesson,
submits a generated baseline diagnostic, sends diagnosis context to the tutor,
and exercises Practice. Profiles marked `visualRequired` also request the
existing flowchart tool.

## Results

The runner writes complete request/response transcripts and an evaluation
report per profile under `eval/results/profiles/`, plus
`eval/results/summary.json`. Results include HTTP/API errors, streamed tutor
errors, tool-level failures, harness errors, and per-request timing. The output
directory is generated at run time and should not be committed.

Checks for request ordering, structured question generation, answer-field
leaks, visual tool output, and evaluator feedback are deterministic. Language
quality and misconception handling require manual review. Mastery-check
independence is marked not tested because these scripts exercise ordinary
Practice only. Receipt generation is client-side and is not exercised by these
API endpoints.

The overall status is not a claim that tutoring quality passed: API failures
and failed deterministic criteria fail the report, and subjective checks
remain explicitly marked for review.
