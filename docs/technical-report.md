# Pointing at the page while talking: seven mechanisms from a speech-to-speech oral examiner

Technical report DTR-2026-01 · working draft 0.6 · Dawlad Applied AI Lab · Aly Solamon

Code: this repository, tag `v0.1.0` (`e611359`); the resolver evaluation and the log summary are on branch
`resolver-eval`. Licence: MIT.

## Read this first

This report is for engineers building live voice agents that have to work on a document: an examiner, a tutor, a
support agent walking someone through a form. It is organised by mechanism. Each mechanism gets the same card:
the problem, what we did, what it cost, what we tried and did not try, how to lift it into your own code, the
evidence, and whether the details will age.

| If you are... | Read |
| --- | --- |
| Getting a voice model to mark the screen while it talks | M1 and M2, then M3 |
| Pointing a model at a PDF without letting it output coordinates | M2 (it needs no voice and no key) |
| Writing structured notes from live speech | M4 |
| Putting a speech-to-speech provider behind a browser | M6 |
| Measuring your own calls | M5 and M7, and `npm run runs` |
| Pricing it | [What it cost](#what-it-cost) |

Everything below was run. Numbers come from three places, and each one says which:

- **Offline checks** on this repository: `npm test`, `npm run probe`, `npm run eval:resolver`. Free, no key.
- **Call logs** from the private prototype the code was extracted from: 55 calls, 113 minutes, 6 to 11 November
  2026. Every call writes `.local/voice-sessions/<id>.jsonl`; `npm run runs` summarises a folder of them. The logs
  hold voices, so they are not published. The summary is in [evidence/live-runs-2026-11.md](evidence/live-runs-2026-11.md).
- **Build notes**: output captured while the prototype was built on 5 November 2026, before per-call logs existed.
  Marked as such where used.

## Context in one paragraph

The system is an oral examiner. A student (or a professor rehearsing) shares a PDF, a voice model asks questions
about it, and the examiner's ink appears on the page: it circles one number, underlines two to four items in the
order it says them, or points. Every line said and every mark goes into a timed ledger; afterwards a model drafts an
evaluation that counts for nothing until a professor approves it. The setting gives the other party a reason to
bluff, so the examiner has to stay on its sequence and its rules. Three voices sit behind one interface: OpenAI
Realtime (`gpt-realtime-2.1`), OpenAI GPT-Live (`gpt-live-1`, with a text backend that holds the tools) and Phonic
(`phonic-1`). The engine runs in the browser; one local server holds the keys.

## M1. Give the drawing to a separate pen

**Problem.** A spoken question about one number is much weaker if the student has to hunt for it. We gave the voice
models drawing tools (`circle`, `underline`, `point_at`, `highlight`) and told them to use them. Whether they did
depended on how the turn arrived:

- On a typed turn they drew. In three headless probe runs on 5 November (a typed message, a test tone as the
  microphone), GPT-Live circled twice and Realtime 2.1 once, each after `show_slide`, and every circle landed on
  the named words (build notes).
- In spoken conversation they did not. In the same evening's two scripted spoken runs (a recorded student reply
  played as the microphone, about 50 seconds and three examiner turns each), neither GPT-Live nor Realtime 2.1 drew
  anything or moved the question list. Both asked good follow-up questions (build notes).
- In the logged Phonic calls the voice never drew. In 7 exam calls (46 minutes, 81 examiner turns; 5 spoken by a
  person, 2 by the synthetic student) the voice was offered the four drawing tools and its instructions said "to
  show something: show_page, then point_at, circle, highlight or underline it by its exact words". It made 14 tool
  calls (`note_moment` 6, `professor_mode` 4, `show_page` 2, `end_conversation` 2) and no drawing calls
  (`npm run runs`, call logs).

Across all 55 logged calls, the voices made 0 drawing calls.

**What we did.** Drawing moved to a pen director (`src/engine/director.ts`, `penPlan.ts`): a text model that reads
the examiner's words as they stream and returns one plan per utterance as strict JSON (slide, action, up to four
targets, an optional three-word note, the current question, the board). The plan is executed through the same tool
functions a voice would call. The voice keeps the acts that need judgement: noting evidence, reading the student's
ink, opening the board when asked, ending the call.

The voice's text arrives ahead of its audio when the audio streams faster than real time (Phonic with background
sound off), so the director is asked early: at the first question mark, at 22 words, or at the end of the utterance
if it has three words or more (`shouldPlan`). Code, not the prompt, keeps it quiet during the greeting, for 8
seconds after the voice used a screen tool itself, and off the page controls when the student moves the pages.

**What it cost.** One helper call per examiner utterance that passes the trigger. In the call logs the director
returned 90 plans and 26 of them drew, putting 22 marks in the ledger. Its latency was a median of 2.2 s and a 90th
percentile of 3.7 s (n = 90). In the 7 calls above it was slower (median 2.6 s, p90 3.8 s, n = 64) than in the other exam
calls (median 1.5 s, p90 2.1 s, n = 26); we have not separated the causes (prompt size, deck, time of day). In money it is
small: about 1,500 input and 40 output tokens per plan, under a thousandth of a dollar per minute of call
([What it cost](#what-it-cost)). The real cost is time: a mark appears 2 to 4 seconds after the director is asked.

**Tried, and not tried.**

- Tried: stronger instructions. The Phonic calls above had explicit drawing instructions and still drew nothing.
- Not tried: forcing a tool call. Every voice session used `tool_choice: "auto"` (`server/openai.mjs`); nobody set
  `"required"`. On Realtime, forcing would make every response call a tool, including greetings and
  acknowledgements, so you would need a "no-op" tool and a way to keep it from slowing speech. Phonic's session
  config, as we used it, has no equivalent setting. This is the first thing we would try next, and we would like
  to hear from anyone who has.
- Not tried: Phonic with the director switched off. In the 7 Phonic calls the director was drawing in the same
  call, so the voice may have left drawing to it. The OpenAI spoken runs had no director and still drew nothing.
- Not tried: a smaller director model, or caching the director's fixed instructions to cut its input time.

**How to lift it.** Copy `penPlan.ts` (108 lines, pure): `PEN_RULES` and `PEN_SCHEMA` are the prompt and the
output schema, `buildPenContext` builds the input, `shouldPlan` is the trigger, `normalizePlan` turns a malformed
answer into "do nothing" instead of an exception mid-call, and `freshTargets` skips a target already marked
within 8 page units. `director.ts` shows the wiring to a voice session. Your voice adapter only needs to hand you
the examiner's text as it streams.

**Evidence.** `npm test` covers the trigger, plan parsing and duplicate skipping. `npm run runs` on your own
call logs prints the voice's tool calls next to the director's plans and latencies. Build-note output for the five
5 November runs is quoted in [evidence/live-runs-2026-11.md](evidence/live-runs-2026-11.md).

**Will it age?** The pattern will last longer than the finding. Whether a given voice model draws on its own is
specific to `gpt-realtime-2.1`, `gpt-live-1` and `phonic-1` in November 2026 and should be re-checked on each new
model. The latencies are specific to the helper model in use (`gpt-6-luna` at release).

## M2. The model names the words; the PDF supplies the box

**Problem.** A model asked for coordinates guesses. A plain string search fails on figures embedded in longer
lines, on labels split from their values, and on punctuation that differs between what the model says and what the
page prints.

**What we did.** pdf.js extracts the text layer (`pdfmap.ts`). Pieces on one baseline that nearly touch are joined
into a block; wide gaps stay separate, so table columns stay separate blocks. Each block gets a stable id
(`4.1` is page 4, block 1), a box in page units and a row. The model sees the page as `[id] "text"` lines and
names targets by id or by exact words. `resolveTarget` (`targets.ts`) searches the named or current page first,
then the others: a match inside one block, with the box cut out by character share so `$5.48` inside a longer line
marks only the figure; then a match across a row, so a label and its figure mark as one target; then a loose match
that ignores punctuation, spacing and case. No match returns an error naming the phrase, and nothing is drawn.

**What it cost.** No model and no network. Mapping the 8-page sample deck into 95 blocks took about 60 ms on one
machine (`npm run probe`).

**Tried, and not tried.** We measured each step's contribution by switching it off (Table M2). We did not try a
layout model or a vision model that reads the page image; we needed exact words and a known failure mode more
than coverage of scans.

Table M2. 110 targets in three invented documents (97 with an answer, 13 not in the document). A mark is on the
words when its IoU with the answer box is 0.5 or more. Answer boxes come from Chrome's layout when the PDF was
printed, not from our code. Targets and scoring rules were committed before the first run. Branch `resolver-eval`,
commit `a7dfc94`, one deterministic run.

| Method | On the words | False marks |
| --- | --- | --- |
| Resolver, as released | 91 of 97 | 0 of 13 |
| Plain string match | 51 of 97 | 0 of 13 |
| Without the cut-out | 71 of 97 | 0 of 13 |
| Without row matching | 83 of 97 | 0 of 13 |
| Without current page first | 85 of 97 | 0 of 13 |
| Without normalising text | 90 of 97 | 0 of 13 |
| Without loose matching | 91 of 97 | 0 of 13 |

The cut-out earns the most: without it, 20 marks grow to the whole line. All six misses were failures listed before
the run: a phrase broken by a line wrap, short values printed twice on one page ("14.5", "5", "0"), and two phrases
copied with different punctuation. An image-only copy of the slides refused all 10 of its targets.

**How to lift it.** `pdfmap.ts` and `targets.ts`, about 150 lines, need only pdf.js and no DOM, so they run in Node.
Keep the rule: the model names words, the PDF supplies coordinates. The README section "Using the resolver on its
own" has the calls.

**Evidence.** `npm run eval:resolver` reproduces Table M2; `eval/resolver/README.md` has the scoring rules and the
failures we expected. The targets were written by the author, so they cover the cases we expected rather than a
sample of what the director said in calls. Whether the director's 22 marks in the calls landed on the right words was not
labelled.

**Will it age?** Little. It depends on pdf.js's text-layer API (v6 changed one call during the build). It fails on
scans by design.

## M3. Underlines that wait for the spoken word

**Problem.** When the examiner walks through three items, drawing all three underlines at once gives away the order
and the point of the question.

**What we did.** The first underline appears with the plan. Later ones stay hidden until the examiner's words
mention their number ("two"), ordinal ("second"), a figure from the target, or its longest word, with a deadline as
the fallback (`reveals.ts`, 24 lines, pure).

**What it cost.** Nothing measurable; it runs on text already streaming.

**Tried, and not tried.** We did not align reveals to the audio clock, only to the text stream; when text runs far
ahead of audio, a reveal can land before the word is heard.

**How to lift it.** Copy `reveals.ts`: `revealKeys` builds the trigger words, `takeDueReveals` releases what is due.

**Evidence.** `npm test` (reveal keys and deadlines). Numbered underlines appear in the call ledgers as
`Underlined 1. "…", 2. "…"`.

**Will it age?** No.

## M4. A note-taker beside the voice

**Problem.** When a professor briefs the examiner by talking, the notes should update live. In three real runs the
voice said "that's in the notes" and wrote nothing: neither OpenAI voice called its note tool (build notes, 5
November). It is the same gap as drawing.

**What we did.** The same cure as M1. After each final professor line, a helper call returns short lines in the
professor's own words and the section each belongs in, or a removal when the professor corrects themselves
(`NOTE_RULES` in `director.ts`).

**What it cost.** One helper call per professor line. In the first spoken run after the change, each line appeared
1.5 to 1.8 s after the professor finished (build notes).

**Tried, and not tried.** We did not try forcing the voice's note tool (see M1).

**How to lift it.** `NOTE_RULES`, `NOTE_SCHEMA` and the call at the end of `director.ts`.

**Evidence.** Build notes only; the teach flow is not covered by an offline test.

**Will it age?** As M1.

## M5. One record of the call, kept apart from the model

**Problem.** After a call you need to know what was said, shown and drawn, when, and why a judgement was suggested.
The model's own context is not that record.

**What we did.** Every call writes ledger entries `{t, kind, who, text, data}` on a call clock that excludes pauses.
Separately, every call appends a JSONL log on the local machine: instructions, connection timing, every tool call
and result, each director plan with its latency, drops and rejoins. A `#/sessions` page shows a call as a timeline
beside its audio. The evaluator gets the ledger as text and is asked for timed evidence per criterion; a professor
agrees, changes or rejects each one, and nothing counts until Approve.

**What it cost.** Local disk only. One bug: log writes using `keepalive` were silently dropped once they passed the
browser's body quota; a retry path replaced them.

**Tried, and not tried.** The evidence request is a prompt, not a schema constraint: nothing checks that a returned
time exists in the ledger. That check is cheap and not written yet.

**How to lift it.** `call.ts` (ledger), `sessionlog.ts` and `server/sessions.mjs` (log), `tools/live-runs.mjs`
(summary).

**Evidence.** Every number in this report labelled "call logs" came from these files. `npm run runs` reads them.

**Will it age?** No.

## M6. Provider plumbing in the browser

**Problem.** Four separate things broke or would have broken a browser voice call.

**What we did.**

- *Keys.* Phonic's browser session tokens can read any live conversation in the organisation, so the page opens a
  WebSocket to the local server, which relays each frame with the key added. Realtime gets a client secret that
  expires in 60 seconds. The server binds to loopback and refuses requests whose Host or Origin is not itself
  (`server/guard.mjs`, 8 lines), so another website open in the same browser cannot spend the keys.
- *Echo.* Chrome cancels echo only for WebRTC audio, so Phonic's PCM stream is played through a local loopback
  peer connection.
- *Turn end with room tone.* With background sound on, the audio stream never stops, so "the player ran dry" never
  marked the end of a turn and the director stopped following. A turn now ends when the player passes a mark set
  when Phonic reports the assistant finished.
- *Speaking first.* GPT-Live waited for the participant to speak; a test tone on the microphone read as speech, so it
  never got the pause. The adapter now sends an event saying the participant has joined.

**What it cost.** Every Phonic frame crosses the local server. Measured from Phonic's "user finished speaking" event
to the first audio the page played, the reply gap had a median of 215 ms and a p90 of 3.6 s (n = 195, call logs).
That event fires after Phonic's own end-of-turn detection, so the gap from when the speaker actually stopped is
longer and is not logged.

**Tried, and not tried.** We did not try LiveKit or Pipecat for transport; for one participant in one browser the
relay was enough.

**How to lift it.** `server/phonic.mjs`, `server/openai.mjs`, `server/guard.mjs`, `src/engine/voice/`.

**Will it age?** Yes, fastest of anything here. The Phonic message shapes, the Realtime session fields and the model
ids are specific to November 2026.

## M7. A synthetic student, so calls repeat without a person

**Problem.** Every fix above needed a call to check it, and a person cannot sit through each one.

**What we did.** Add `?sim=strong`, `shaky` or `offtopic` to a call route. After each examiner utterance a helper
call writes the student's reply from the persona, the slide on screen and the last 14 lines; speech synthesis
speaks it into the call's input stream, so the examiner hears it as a microphone. It is a normal call: attempt,
recording and log are saved. `tools/shot.mjs` and `tools/call-trial.mjs` instead play a WAV file as the
microphone in headless Chromium.

**What it cost.** A paid call per run: voice minutes plus one helper call and one speech synthesis per student turn.

**Tried, and not tried.** We have not compared synthetic and human calls on the same deck.

**How to lift it.** `src/dev/studentSim.ts`, `student-personas.ts`.

**Evidence.** 2 of the 55 logged calls were synthetic-student runs (`npm run runs` counts them).

**Will it age?** The speech-synthesis call does (`gpt-4o-mini-tts`).

## What it cost

Prices are list prices checked on 27 November 2026: Phonic $0.07 a minute ([pricing](https://phonic.ai/pricing));
GPT-Live $0.05 an active minute; `gpt-6-luna` $0.10 input and $0.50 output per million tokens; Realtime 2.1 audio
$32 input and $64 output per million tokens ([OpenAI pricing](https://developers.openai.com/api/docs/pricing)).

**Per minute of call.**

| Part | How we counted | Cost |
| --- | --- | --- |
| Phonic voice | list price | $0.07 / min |
| GPT-Live voice | list price, active minutes; backend tokens not counted | $0.05 / min plus backend |
| Pen director | about 1,500 input and 40 output tokens per plan (below), 1.4 plans a minute in the 7 calls of M1 | about $0.0003 / min |
| Evaluation | one call after the call; tokens not counted yet | not measured |

Tokens per plan were counted with the `o200k_base` tokenizer on the prompt the released code builds
(`buildPenContext`) for each page of the sample deck: 856 for the fixed instructions and schema, 554 to 664 for the
call context, about 40 for the answer. No paid key is needed to repeat the count. At this rate the pen costs about
a third of a percent of a Phonic minute; its cost is latency, not money.

**What the prototype spent.** Phonic's own conversation records (its `/v1/conversations` API) list 26 examiner
conversations between 6 and 11 November 2026, 72.5 minutes in total, which is about $5.08 at list price. The 8
logged GPT-Live minutes come to about $0.40. The Realtime runs were a few minutes on 5 November and are not
logged. A 10-minute Phonic exam therefore costs about $0.70 in voice and under a cent in pen calls.

## What we claim

1. A speech-to-speech model given drawing tools may draw on a typed turn and not in spoken conversation; in our
   logged calls the voices made no drawing calls in 113 minutes. Moving drawing to a separate text model fixed it,
   for one helper call per utterance and 2 to 4 seconds before a mark (M1).
2. Naming words and resolving them against the PDF's text layer puts marks on the right words far more often than
   plain matching, with no false marks on our targets (M2).
3. Everything above can be re-measured on your own calls with the logs every call writes (M5, `npm run runs`), and
   repeated without a person (M7).

## Limits

- The live figures come from one machine, one network and 55 calls in one week. The resolver figures come from
  110 targets the author wrote.
- Provider APIs and model ids change; the adapters were last run live in November 2026.
- Targets must exist as text in the PDF.
- Transcription can invent words from silence and noise; lines with no readable letters or digits are dropped, but
  some junk gets through. On laptop speakers, wear headphones.
- One participant, one browser, no authentication. The screens are fixed-pixel and desktop-only.
- The examiner never gives a mark; a professor approves every evaluation.

## Reproducing

| Step | Command | Needs |
| --- | --- | --- |
| Install | `npm ci` | Node 22.18 or newer |
| Offline tests | `npm test` | nothing |
| Document probe | `npm run probe` | nothing |
| Table M2 | `npm run eval:resolver` | nothing |
| Summarise your calls | `npm run runs` | your own `.local/voice-sessions/` |
| Run | `npm run dev`, then `http://localhost:5310` | keys in `.env.local` |
| Synthetic-student call | `#/prof/exam?sim=shaky` | `OPENAI_API_KEY`, paid |

## Related work

Bolt's Put-That-There (1980) joined speech and pointing on a shared display; there the person pointed and the
system acted. Rea (Cassell et al., CHI 1999) turned this around, with an agent that gestures while it talks.
AutoTutor (Graesser et al., 2004) tutors through dialogue with no shared page to mark. Layout models (LayoutLM,
KDD 2020) and document question answering (DocVQA, WACV 2021) learn where content sits in a page image; we match
named words against the text layer instead. SWE-agent (Yang et al., NeurIPS 2024) found that the interface between
a model and its tools changes what the model does, which fits M1. For voice and tool plumbing we used the OpenAI
Realtime API and Phonic; Pipecat and LiveKit Agents cover the same layer. pdf.js renders and extracts text;
perfect-freehand draws the student's strokes.

## Disclosures

Dawlad Applied AI Lab is run by Dawlad AI Inc., a for-profit company that builds the system described. AI coding
and writing assistants were used in building the software and drafting this text; the author reviewed both.
