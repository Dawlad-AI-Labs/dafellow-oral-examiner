# Architecture

How the engine under the examiner works, and why it is built this way. Research preview: where a number below came from the private prototype this was extracted from, it says so, and it has not been re-measured.

One engine runs every call: a student sitting an exam, a professor sitting the same exam as a student, and a professor teaching the examiner by talking. The screens only read the call store and call a handful of functions; everything below is shared.

```
                ┌──────────────── browser ────────────────────────────────────────────┐
 mic ──WebRTC──▶│ voice adapter (Realtime | GPT-Live | Phonic) ──events──▶ session.ts   │
 speaker ◀──────│        ▲ tools (judgement acts)                       │   │   │        │
                │        │                                              ▼   ▼   ▼        │
                │   tools.ts ◀── director.ts (the pen) ◀── examiner words  call store   │──▶ screens
                │        │            ▲                                    ledger        │
                │        ▼            │ POST /api/respond                recorder        │
                │   targets.ts (text map, target → box)                  ink.ts / board.ts │
                └──────────────────────┬───────────────────────────────────────────────┘
                                       │ /api/*  (loopback only, Host/Origin checked)
                              server/openai.mjs, phonic.mjs  ── the only place keys exist
```

## Records (`src/engine/records.ts`)

An **Activity** is the reusable anatomy of any oral task: what students defend, what a good answer shows (outcomes), what document they bring (or none), how to ask, what to leave alone, examples, what to note, and the planned questions. A defence is one kind; a tutorial or a critique uses the same record. The launcher edits it as a small JSON (`activityJson.ts`).

An **Attempt** is one call: its ledger, its marks, its board, its recording, and later its evaluation.

## Document engine (`targets.ts`, `pdfmap.ts`, `document.ts`)

pdf.js extracts the text layer of each page (`pdfmap.ts`). Pieces on one baseline are joined into **blocks** with stable ids (`4.14` is page 4, block 14) and grouped into rows. `resolveTarget` (`targets.ts`) turns what the examiner names into a box on the page:

1. a block id (`4.14`, or `4.9+4.10` for several on one page);
2. a quote inside a block, cut out using glyph advances where available (character share otherwise) (`$5.48` inside a longer line);
3. a quote spanning a table row (`Shipping -$4.20`, which is two blocks: label and value);
4. normalized case, Unicode punctuation and spacing, with whole-word and signed-number boundaries. Competing quotes or decimal/block-id readings are refused.

An explicit page restricts the search to that page. Otherwise the current page is searched first, then the rest. Coordinates are in page units, so ink stays on the number at any window size. The model never guesses coordinates; it names words, and this code finds them. If the words are not on the page the tool answers with an error that says so, and the examiner is told to use the words as printed.

The split matters for testing: `targets.ts` and `pdfmap.ts` use no DOM and no pdf.js runtime, so the tests and `tools/probe-offline.mjs` run the same code in Node. On the sample deck, 8 pages map to 95 blocks in about 60 ms in Node.

## Voice (`src/engine/voice/`)

Three adapters behind one interface (`VoiceSession`: stop, mute, context, event, directive, type, streams):

| | OpenAI GPT-Live | OpenAI Realtime | Phonic |
|---|---|---|---|
| Shape | a voice that listens and speaks, plus a text backend (Responses) that holds the tools | one speech-to-speech model with the tools | one speech-to-speech model with the tools and its own turn-taking |
| Start | the page's SDP offer goes to `POST /api/live/session`; the server calls the provider with the key | the server mints a 60 s client secret; the page posts SDP to the provider | the page opens `ws://…/api/phonic/ws`; the server relays every frame upstream with the key |
| Notes | does not speak first by itself: the adapter sends an `[Event]` line so it opens the call | `response.create` after the greeting instruction | audio streams ahead of real time into a player worklet, so the text runs ahead of the voice |

**The key stays on the server.** Phonic's browser session tokens can read any live conversation in the organisation, so they never go to a page; the relay is the reason. The relay also adds Phonic's own record of the call to the session log when it closes.

**Echo (Phonic).** Chrome only cancels echo for audio played through WebRTC, so the examiner's voice is played through a local loopback peer connection; if the loopback does not carry sound, the direct path comes back.

**Events** all adapters emit are the same: `state`, `level`, `said` (partial and final, with `replace` for a cut-off turn), `heard`, `dropped`, `ended`, `error`, `trace`. `session.ts` is the only consumer.

The voice-specific settings for Phonic (time to think, small acknowledgements, background sound, pace, model, interruption, voice detection) are in `voiceSettings.ts`. Defaults are values hand-tuned in the prototype; override them in `localStorage` key `examiner.voiceSettings` (same shape, partial is fine).

## The pen director (`director.ts`, `penPlan.ts`): why the screen does not depend on the voice's tools

In real spoken runs in the prototype, both OpenAI voice models asked good questions and drew nothing: drawing was left to their discretion and they skipped it. So the screen is driven separately.

The examiner's words arrive as text ahead of the audio. Once per utterance (at its question mark, once it is 22 words long, or at its end if it has three words or more: `shouldPlan`) the director asks a fast helper model what the student should be looking at, given the slide's block map, the plan, what is already marked and what the student last said. The model returns a small structured answer: a slide, one act (circle one number, underline two to four things numbered in speaking order, point, or nothing), an optional three-word note when an assumption changes, a question-list move, and the board when an assumption changes.

Guards in code, each covered by a test unless marked:

- the answer is checked as a whole at run time (`rejectPlan`, `normalizePlan`): any malformed field turns the whole plan into "do nothing", with the reason logged, so a broken answer never half-applies. The server also asks the provider for strict JSON-schema output;
- pending plans and reveals are discarded on participant input, interruption, a new utterance, a page or document change, call end, or a voice screen tool. `test/guards.mjs`, `test/round3.test.ts` and `test/release-compatibility.test.ts` exercise these paths with synthetic stores and transports;
- when the activity says the student moves the pages, no mark from the voice or the pen can turn the page: `onSlide` in `tools.ts` resolves on the current page only (`resolveTarget(..., { onlyPage })`), and the pen never asks for a page change;
- the resolver refuses words that appear twice on a page (unless one block is exactly those words), and matches numbers and words only on their boundaries ("5" is not inside "50");
- it never marks during the greeting (waits until the student has spoken once) and never marks twice (`freshTargets`); it keeps out of the way for 8 seconds after the voice used a screen tool itself (checked before asking and again when the answer arrives);
- each utterance is admitted once, including across a director page change; a newer utterance supersedes pending work without waiting for the older helper;
- it does not hand over an answer. A planned question can list what the student must find unaided (`protect` in the Activity JSON; the Northwind example protects the lifetime on slide 5). While that question is current, `onSlide` in `tools.ts` refuses any mark on it, from the voice or the pen, and the director drops it from its plan (`isProtected`, `answerTargets` in `penPlan.ts`, logged as `withheld`). For questions without a list the examiner turns on a fallback: while asking, before the examiner has said any figure, lines with figures stay unmarked. Replayed on the 20 logged pen marks, the fallback withholds the one that showed an answer and none of the 14 on the point; it is a fallback because it misses a protected figure once another figure was said, and holds back a figure the question is only about (both in `test/review-fixes.test.ts`);
- numbered underlines after the first wait until the examiner's transcript says them as a whole word (`reveals.ts`: its number, its ordinal, a figure or a key word of the target), or until a deadline of 0.9 s per item plus 0.6 s. This follows the text, not the audio.

Rules in the prompt only (not enforced by code, not tested): mark only what the examiner is asking about right now (the answer guard above covers the figures case); never write a result the student has not said; on the board, reproduce only the student's own working. Board math and flow spans, numeric titles, and bar values are checked against the triggering transcript; this does not prove semantic correctness.

The voice keeps the acts that need its judgement: noting evidence (`note_moment`), reading the student's ink (`look_at_their_ink`: one image to a vision model, only then), drawing on the board when asked, going back to slides, clearing its marks, ending the exam.

## The note-taker (also `director.ts`)

Teaching had the same gap: in three real runs the examiner said "that's in the notes" and neither voice wrote one. So each final line from the professor goes to the helper model with the notes as they stand, and comes back as short lines in the professor's own words, filed under how to ask, leave alone, examples or note for you. A correction replaces the line it corrects.

## Ink and the board (`ink.ts`, `board.ts`, `src/ui/`)

Marks are records: author, kind, surface (`deck:<page>` or `board`), box, text, number, time. Examiner strokes are hand-drawn geometry (an ellipse that overshoots its start, a wavering underline, a curved arrow) that draws itself in. Student strokes are perfect-freehand outlines. Every stroke sits on a thin paper halo so it reads on dark parts of a slide.

The board's layout is fixed (title, subtitle, before/now bars, lines of working, a flow of up to four boxes with arrows). The model says what, never where.

## Session, ledger, recording (`session.ts`, `call.ts`, `recorder.ts`)

`startCall` resets the store, puts the document on stage, builds instructions from the activity (`instructions.ts`), starts the voice and the recorder, and wires events: captions, the examiner's state, the mic level, the ledger. The clock (`callTime`) excludes pauses and the recorder pauses with it, so a second of audio is a second of call time and ledger timestamps line up with the player.

A dropped connection pauses everything and keeps the ledger; `reconnect()` starts a fresh voice session with a recap so the examiner picks up the same question. "Ask for a person" pauses the clock, writes a ledger event and tells the examiner to wait. Nobody is paged. `endCall` saves the attempt and its recording (IndexedDB).

The **ledger** is a list of `{ t, kind, who, text, data }` with kinds `said`, `heard`, `mark`, `question`, `moment`, `slide`, `board`, `pause`, `resume`, `hand`, `event`, `error`. It is the only input the evaluator sees about what happened.

## Instruction composition (`instructions.ts`)

`examInstructions(activity, person, doc, trial)` returns the text each voice needs: a `voice` brief and a `backend` brief for GPT-Live (the backend also gets the document map), a `single` brief for Realtime and Phonic, a `greeting` and the opening `page`. Conduct rules (how it sounds, one question at a time, hints after two tries, never give marks, never narrate the drawing, note evidence quietly) are one constant shared by all variants; the activity supplies the exam brief (title, outcomes with ids, how to ask, leave alone, examples, numbered questions, whether a document is shared). `teachInstructions` does the same for the teaching call.

## Voice-session logs (`sessionlog.ts`, `server/sessions.mjs`, `#/sessions`)

Every call writes `.local/voice-sessions/<attempt>.jsonl` on your machine, and its audio next to it when the call ends: the activity and instructions the model got, the connection timing, every line said and heard (with call time), every mark, slide, board and question move, every tool call by the voice with its result, every pen and note decision with what it read and how long it took, drops and rejoins, and later the evaluation and the professor's decisions. `#/sessions` lists the calls and shows one as a timeline beside its audio (click a time to hear that moment). The folder is git-ignored: it holds people's voices.

## After the call (`evaluate.ts`, `evaluationInput.ts`)

`planQuestions` (before the exam) writes questions from the document map, the chosen outcomes and the professor's notes. `evaluateAttempt` reads the timestamped ledger and suggests, per outcome, independent / partial / not shown with moments and quotes, says "not sure" with a reason, counts questions and hints, and drafts feedback. The prompt, the ledger-to-text step and the JSON-to-Evaluation mapping are pure functions in `evaluationInput.ts` and are tested; the call to the model is the thin part. **Nothing counts until the professor approves**: `approved` is never set by the evaluator.

## Server (`server/`)

`npm run dev` runs one loopback-only process: Vite as middleware (hot updates ride on the same HTTP server) plus `/api/config`, `/api/health`, `/api/live/session`, `/api/realtime/secret`, `/api/respond`, `/api/speech`, `/api/phonic/voices`, `/api/phonic/tts`, the session log routes and the Phonic WebSocket relay. Keys are read from `.env.local` and never reach the browser; provider errors are stripped of anything key-shaped. `server/guard.mjs` refuses any request whose Host or Origin is not this server, so a page on another site cannot spend your keys. Model ids can be changed with `EXAMINER_*_MODEL` variables. Helper calls go to OpenAI's Responses API by default; `EXAMINER_HELPER_PROVIDER=openrouter` sends them through OpenRouter instead (the voices never go through it).

## Testing without a person (`src/dev/studentSim.ts`, `tools/`)

Add `?sim=<persona>` to a call route. After each thing the examiner finishes saying, a helper model writes the student's reply from the persona (`student-personas.ts`: `strong`, `shaky`, `offtopic`), the slide on screen and the conversation so far; speech synthesis speaks it into the call's input stream, so the examiner hears it exactly as it would hear a microphone. Every line goes into the session log as `sim_line`.

`tools/make-student-audio.sh` plus `tools/shot.mjs` or `tools/call-trial.mjs` run a scripted student through Chrome's fake microphone. `tools/probe-offline.mjs` and `#/dev/doc` check the document engine without any key.

## Not built

- Several people in one room (a teacher, a teaching assistant and the examiner): this needs a media server such as LiveKit.
- Authentication, permissions and hosted storage: anyone who can reach the server can use it. Fine on one machine, not for a hosted demo.
- Other document types: only PDFs with a text layer.
- A second examiner voice provider beyond the three here (for example Gemini Live).
- Any validation of the evaluation against human examiners.
