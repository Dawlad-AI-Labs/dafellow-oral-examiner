![DaFellow Oral Examiner — Research preview](docs/assets/banner.png)

# DaFellow Oral Examiner

An open-source reference implementation of real-time, document-grounded AI oral examination and tutoring.

It also shows how a real-time voice agent (OpenAI Realtime, GPT-Live or Phonic) can highlight, underline and circle the words it is talking about on a shared PDF without the voice model calling a tool: a second, text-only model plans the marks from the voice's streaming transcript, and code turns the words it names into boxes on the page.

**Status: Research preview.** It shows how to build the engine, and it is not production ready. The engineering write-up (why drawing runs in a separate model, the alternatives, cost and latency) is technical report DL-TR-261127, [On-Screen Actions Without Voice Tool Calls](https://www.dawlad.ai/research/reports/on-screen-actions-without-voice-tool-calls) (DOI [10.5281/zenodo.24618900](https://doi.org/10.5281/zenodo.24618900), all versions). The code itself is archived with its own DOI, [10.5281/zenodo.24665269](https://doi.org/10.5281/zenodo.24665269) (all versions). See also [Limits and known failures](#limits-and-known-failures).

The banner shows the original prototype with demonstration identities. This extraction ships the synthetic Northwind Roasters deck described below.

[Quickstart](#quickstart) · [Architecture](#architecture) · [Checks](#checks) · [Limits](#limits-and-known-failures) · [Release procedure](docs/RELEASING.md)

## Who this helps

Applied-AI engineers who want to see, in running code, how to build a live voice agent that works on a **specific document** rather than on a chat transcript:

- a speech-to-speech examiner that talks about the student's own PDF and **points at, circles and underlines the exact words or numbers** it is talking about, as it speaks;
- a **shared board** the examiner draws on, and the student's own **ink** on the slides and the board, read back by a vision model only when needed;
- a **timestamped ledger** of everything said, shown and drawn, kept apart from the model's memory;
- an **evidence-linked evaluation** (per outcome: independent, partial or not shown, with moments and quotes) that a person approves. Nothing counts until they do;
- **testing tools**: a synthetic student that answers by voice, scripted fake-microphone runs, and an offline probe for the document engine.

## When to use the pen director

Use it when your voice provider streams the text of what it says, marks are frequent but optional, and your pages have a text layer. Skip it when your voice model already calls optional screen tools mid-conversation, when you need marks timed to the audio word by word (the marks follow the text stream), or when your pages are scans with no text layer. What happens to a mark still pending when speech moves on is in section 4.4 of the report, and every rule has an offline test (`npm test`).

## What is in it

| Piece | Where | Needs a key? |
|---|---|---|
| Document engine: pdf.js text layer to stable block ids, and "what the examiner names" to a box on the page | `src/engine/targets.ts`, `pdfmap.ts`, `document.ts` | no |
| Instruction composition from an Activity record | `src/engine/instructions.ts`, `activityJson.ts` | no |
| Pen director: decides what the student should be looking at, from the examiner's words as they stream | `src/engine/director.ts`, `penPlan.ts`, `tools.ts` | helper model |
| Voice adapters behind one interface: OpenAI Realtime, OpenAI GPT-Live, Phonic | `src/engine/voice/`, `server/` | voice key |
| Ink, shared board, stage | `src/ui/`, `src/engine/ink.ts`, `board.ts` | no |
| Call store, ledger, recorder, session log | `src/engine/call.ts`, `session.ts`, `recorder.ts`, `sessionlog.ts` | no |
| Evaluation and question planning | `src/engine/evaluate.ts`, `evaluationInput.ts` | helper model |
| Sessions timeline viewer (transcript, marks, decisions beside the audio) | `#/sessions` | no |
| Synthetic student, fake-microphone runs | `src/dev/studentSim.ts`, `tools/` | voice and helper keys |

## Quickstart

You need Node 22.18 or newer and Chrome.

```sh
git clone https://github.com/Dawlad-AI-Labs/dafellow-oral-examiner.git
cd dafellow-oral-examiner
npm ci
cp .env.example .env.local     # then put your key(s) in .env.local
npm run dev                    # http://localhost:5310
```

Open <http://localhost:5310>. The launcher lets you pick a PDF (or use the bundled sample deck), edit the Activity JSON, choose a voice and start a journey. Allow the microphone, and **wear headphones** so the examiner does not hear itself.

### Keys

Put these in `.env.local` (git-ignored). They are read by the local server only; the browser never sees them.

| You want | You need |
|---|---|
| Any spoken journey with the OpenAI voices (Realtime, GPT-Live) | `OPENAI_API_KEY` |
| The Phonic voice | `PHONIC_API_KEY` **and** `OPENAI_API_KEY` (the pen director, note-taker and evaluator are OpenAI helper calls) |
| Pen director, note-taker, evaluation, question planning | `OPENAI_API_KEY` (or `OPENROUTER_API_KEY` with `EXAMINER_HELPER_PROVIDER=openrouter`) |
| Synthetic student (`?sim=`) | `OPENAI_API_KEY` (reply and speech); `&tts=phonic` uses Phonic for the speech |
| Document engine, ink, board, sessions viewer, all tests | nothing |

Model ids in `.env.example` are defaults that may need changing for your account.

### The journeys

| Route | What happens |
|---|---|
| `#/student/call` | The student's call: the examiner and the student's pen on the shared document. |
| `#/prof/exam` | The professor sits the exam as a student would, with the shared board. |
| `#/prof/teach` | The professor teaches the examiner by talking; a note-taker writes the activity's notes live. |
| `#/prof/review` | The evaluation with moments, quotes, audio and the professor's agree/change/approve. |
| `#/sessions` | Every call kept on this machine, as a timeline beside its audio. |

## Checks

### Offline: free, no key, no network

```sh
npm run typecheck
npm run build
npm test                     # 146 tests, at most 2 test files at a time
npm run probe                # resolves targets on the sample deck, same code the app uses
node tools/probe-offline.mjs my.pdf '$5.48' 'Card fees $0.82' 4.1     # try your own deck
npm run eval:resolver        # scores the resolver on 110 labelled targets in three invented documents
node tools/example-adapter.mjs # synthetic host adapter, no key
node tools/measure-boxes.mjs   # sample PDF token boxes against embedded glyph advances
node tools/aggregates/replay-plans.mjs test/fixtures/voice-sessions # normalised plan replay
python3 tools/aggregates/sweep.py test/fixtures/voice-sessions     # log aggregates
npm run runs                 # summarises your own call logs in .local/voice-sessions (voice tool calls, pen plans, latency)
```

With the dev server running, `#/dev/doc`, `#/dev/ink` and `#/dev/board` show the document map, the examiner's ink and the board drawn through the real tools, with no voice.

The tests also exercise director lifecycle cancellation, protected-answer compatibility, signed and decimal targets, overlapping quotes, explicit page restrictions, and aggregate replay using synthetic transports and fixtures. They do not exercise live audio.

The tests cover: target resolution on the real sample PDF, instruction composition, the pen director's parsing and trigger rules, transcript-keyed reveals, the fixes from the 27 November review (`test/review-fixes.test.ts`), ledger and evaluation input building, the Activity JSON, the sample-deck generator, JSON parsing and key scrubbing on the server, and the Host/Origin guard.

`npm run eval:resolver` checks whether a named target lands on the right words, against an answer key read from
Chrome's layout. It also runs a plain string-match baseline and the resolver with one step removed at a time. The
rules, the targets and what we expected before running are in [eval/resolver/README.md](eval/resolver/README.md).

### Paid: needs a key and talks to a provider

Every one of these starts a real call and costs money. Run them deliberately.

```sh
# a call you drive yourself: launcher, then "Sit it as the student"
# a call a synthetic student drives:      #/prof/exam?sim=shaky   (also strong, offtopic)
tools/make-student-audio.sh                                   # scripted student audio (macOS say)
AUDIO=.local/audio/student.wav node tools/shot.mjs '/student/call' 60 .local/call.png
FAKE_AUDIO=.local/audio/student.wav node tools/call-trial.mjs '/student/call' 150
node tools/probe.mjs '/dev/voice?voice=realtime' '#probe' 60000     # one typed turn, prints what was drawn
```

The headless tools need Chrome (`CHROME_PATH=/path/to/chromium` if it is not installed as Google Chrome).

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    MIC[Microphone] --> VA[Voice adapter<br/>Realtime / GPT-Live / Phonic]
    VA --> SPK[Speaker]
    VA -- speech text, ahead of the audio --> DIR[Pen director]
    DIR --> TOOLS[Tools: show, point, circle,<br/>underline, board]
    VA -- judgement tools --> TOOLS
    TOOLS --> DOC[Document engine<br/>text map and targets]
    TOOLS --> CALL[Call store and ledger]
    CALL --> UI[Stage, ink, board]
    UI -- student's ink --> CALL
    CALL --> REC[Recorder and session log]
    CALL --> EVAL[Evaluation]
  end
  subgraph Server["Local server (loopback only)"]
    API["/api/respond, /api/live/session,<br/>/api/realtime/secret, /api/speech"]
    RELAY["/api/phonic/ws relay"]
    LOGS[".local/voice-sessions"]
  end
  VA -- SDP offer / socket --> API
  VA -- frames --> RELAY
  DIR -- helper call --> API
  EVAL -- helper call --> API
  REC --> LOGS
  API --> OAI[OpenAI]
  RELAY --> PH[Phonic]
```

The server is the only place keys exist. The long version, including why the screen does not depend on the voice's own tool calls, is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Trying the pen on your own document

`npm run pen` runs the planner and the resolver on your PDF and a line of speech, with no examiner, voice or browser.
It prints the plan the model returned and where each target landed, in page units:

```sh
npm run pen -- your.pdf "Green coffee, shipping and card fees: which of those hurts most?" --page 4
npm run pen -- your.pdf "..." --plan '{"action":"circle","targets":["$5.48"]}'   # resolve a plan you wrote; no key
npm run pen -- your.pdf "..." --dry                                               # print what the model reads; no key
npm run pen -- your.pdf "..." --protect "Average lifetime"                        # a target the student must find
```

Planning takes one helper call (about $0.0002 with `OPENAI_API_KEY` in `.env.local`). The file is
`tools/pen-demo.mjs`, about 60 lines; it shows which functions to lift: `buildPenContext`, `PEN_RULES` and
`PEN_SCHEMA` (what the model reads and returns), `normalizePlan` (the whole-plan check), `resolveTarget` (words to
a box) and `answerTargets` (what stays unmarked).

## Using the resolver on its own

The part most likely to be useful outside this app is the step that turns words into a box on a PDF page. It is two
files with no app dependencies: `src/engine/pdfmap.ts` builds a text map from any pdf.js document, and
`src/engine/targets.ts` resolves a phrase or a block id against that map. Neither imports the voice, the director or
the UI; the only other import is the `Box` type from `records.ts`. Copy them, or run them through the probe:

```sh
node tools/probe-offline.mjs your.pdf 'the words as printed' 'Card fees $0.82'
```

The one rule worth keeping if you adapt it: the model names words, never coordinates. Coordinates come from the PDF.
On the labelled set the resolver put 93 of 97 marks on the right words, none in the wrong place, and never marked text that was not there;
see the limits below for where it fails.

## Repository layout

```
src/engine/      the engine (call, session, tools, director, document, instructions, evaluation, ink, board, voice/)
src/ui/          stage, ink layer, shared board, device media helpers
src/screens/     launcher, the call and review journeys, sessions viewer
src/dev/         probes, synthetic student and its personas
server/          one loopback process: Vite in dev, the API, the Phonic relay, session logs
tools/           sample-deck generator, offline probe, pen demo, resolver evaluation, call-log summary, headless Chrome runs
test/            offline tests (node:test; type stripping, no build step)
examples/        a sample Activity JSON
public/samples/  the synthetic sample deck (generated by tools/make-sample-deck.mjs)
eval/resolver/   evaluation documents, answer key, targets and results
docs/            ARCHITECTURE.md
```

The sample deck, "Northwind Roasters", is invented. It is eight slides on the unit economics of a made-up coffee subscription, with a real text layer, generated by `npm run sample-deck`.

## Limits and known failures

Read these before relying on anything here.

- **Not a grading tool.** The evaluation is a draft for a person; the examiner never gives marks and nothing counts until a professor approves it. Using it for real grades needs your own validation and policy.
- **Late voice output is bounded by provider metadata.** Realtime transcript and tool events must match the current response ID; interrupted or completed transcripts cannot restart speech. Phonic admits text only between `assistant_started_speaking` and `assistant_finished_speaking`, closing admission immediately on either interruption event. Phonic chunks have no response ID, so an old chunk delivered inside a later assistant lifecycle cannot be distinguished. GPT-Live speech deltas have session timestamps but no response/item ID or assistant turn lifecycle: the adapter rejects intervals older than participant input or newer output, and drops missing timing. An old reply with a timestamp after the interruption boundary cannot be attributed reliably. Missing participant timing or a local directive closes Live speech admission until the next timed participant input; this can withhold legitimate speech from the screen director. Delegated Live backend tool events bind separately to response IDs. These guards are covered offline in `test/voice-turn-binding.test.ts`; they are not live-adapter qualification. Protocol references: [Phonic schema](https://docs.phonic.ai/asyncapi.json), [Live events](https://developers.openai.com/api/reference/resources/live/primary-websocket).
- **Live voice was not exercised in this release.** The extraction was checked with offline tests and a headless browser only. The three voice adapters and the Phonic relay come from a private prototype where they were run against the live APIs in autumn 2026, but they were not re-run after extraction. Provider APIs and model ids change; expect to adjust `server/openai.mjs`, `src/engine/voice/` and the model ids in `.env.example`.
- **Voice models don't point on their own in spoken conversation.** They do act on the page when the action answers the person (the voice wrote a note on a slide and drew on the board), and on typed turns the OpenAI voices did call `circle`. But in 55 logged prototype calls (113 minutes) no voice circled, underlined or pointed at anything on its own, including 7 Phonic exams where those tools were offered and asked for. That is why a separate pen director drives the screen. It costs a helper call per examiner utterance (well under a cent a minute) and a plan comes back a median 2.2 s after the director is asked (90th percentile 3.7 s); 11 of 13 timed marks appeared while the reply was still playing. Forcing tool calls (`tool_choice: "required"`) was not tried. The logged numbers are in [docs/evidence/live-runs-2026-11.md](docs/evidence/live-runs-2026-11.md); run `npm run runs` on your own calls.
- **Targets must exist as text.** The document engine reads the PDF text layer. Scans and image-only slides cannot be pointed at (the image-only copy in `eval/resolver` refuses all 10 of its targets).
- **Words that run onto the next line are not found.** Each printed line is its own block, so a phrase broken by a line wrap is refused.
- **A short value printed twice on one page lands on the first one.** In the weekly table, "14.5", "5" and "0" were marked in the wrong row.
- **Transcription invents words from silence and noise.** Lines with no readable letters or digits are dropped; some junk still gets through.
- **Echo.** On laptop speakers the Phonic voice is played through a local loopback peer connection so Chrome cancels echo. The OpenAI voices rely on the browser's own cancellation. Wear headphones.
- **A closed tab loses its audio.** The ledger and log lines are flushed on page hide; the recording is not.
- **One participant, one browser.** No accounts, no hosted storage, no multi-user rooms. State lives in `localStorage`, IndexedDB and `.local/` on your machine.
- **Privacy.** Session logs and recordings contain voices and are written under `.local/voice-sessions/` (git-ignored). The page loads fonts from Google Fonts. Calls go to OpenAI and/or Phonic under their terms.
- **Security.** The server binds to loopback and refuses requests whose Host or Origin is not itself, so another website cannot spend your keys. It has no authentication; do not expose it to a network.
- **Hot reload can end a call.** Editing source during a call can reload the page.
- **UI.** The screens are fixed-pixel and desktop-only, tuned for a roughly 1440 by 900 window.

## Licence

MIT. Copyright (c) 2026 Aly Dawlad. See [LICENSE](LICENSE).
