# Live runs, November 2026: what the call logs show

The private prototype this repository was extracted from wrote one JSONL log per call under
`.local/voice-sessions/`. Those logs hold voices and are not published. This page is the summary, produced by
`npm run runs` (`tools/live-runs.mjs`) on that folder on 27 November 2026 (rerun after the tool gained mark timing
and the plan-to-mark count). Run the same command on your own calls.

Call ids are the random attempt ids in the log file names, so anyone with access to the logs can check a row.

## All logged calls, 6 to 11 November 2026

| Group | Calls | Minutes | Examiner turns | Voice pointing calls (circle, underline, point_at, highlight) | Pen plans (drew) | Marks | Pen latency median / p90 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| All calls | 55 (2 synthetic) | 112.9 | 237 | 0 | 90 (26) | 22 | 2.2 s / 3.7 s |
| Exams, voice offered drawing tools | 7 (2 synthetic) | 46.3 | 81 | 0 | 64 (13) | 12 | 2.6 s / 3.8 s |
| Exams, only the pen could draw | 30 | 28.6 | 75 | 0 | 26 (13) | 10 | 1.5 s / 2.1 s |
| Phonic voice | 47 (2 synthetic) | 104.9 | 209 | 0 | 80 (17) | 16 | 2.3 s / 3.8 s |
| GPT-Live voice | 8 | 8.0 | 28 | 0 | 10 (9) | 6 | 1.3 s / 1.9 s |

The voice did make other ink on its own: one handwritten note on a slide (`write_note`, Phonic, call attiy0vg37r) and one board (`board`, GPT-Live, call attyr2z2j4p). Of the 22 marks in the ledgers, 20 match a pen-director plan, 1 is that voice note, and 1 (call atttkwnmvkc) comes from an early log that did not yet record plans; that call offered the voice no pointing tools.

### Plans, marks and lost log tails

26 plans asked for a mark and 20 left one. Of the 6 that did not, 4 named something already marked on that page (the
director moved the pointer instead, `freshTargets`) and 2 named words not on the page as printed, which the resolver
refused. 26 of the 55 logs have no `end` event: the tab was closed, or the last write was lost (see "Silent log
loss" in the report). Counts from those calls are a floor.

### When the marks appeared

GPT-Live calls log no player events, so only Phonic marks can be timed. For each pen mark, the reply it was planned
from is the first audio the page played after the student's last end-of-speech event, until the player next
reported it had finished. 11 of the 13 timed marks appeared while that reply was still playing, a median 5.9 s
after it began; the other 2 appeared 0.2 s and 3.8 s after it ended. This is reply-level timing: the logs have no
word timestamps, so we cannot say whether a mark landed before or after the particular words it marks.

A mark here is one logged mark event, one per tool call: an underline of three lines counts once.

### Were the marks right? (labelled 27 November 2026)

The 20 director mark events were labelled from the logged text (the sentence that triggered the plan, the student's line
before it, the marked words). One labeller, the coding agent that drafted the report, not blind to the design; the
list with call ids is kept with the private logs because the marked words come from a third-party deck.

| Label | Marks |
| --- | --- |
| On the thing the sentence was about | 14 |
| On the topic, but not the point the question asked about | 1 |
| A general prompt or question the pen's rules say to leave unmarked | 3 |
| On the wrong words | 1 |
| Marked the answer the question asked the student to produce | 1 |

The answer-giving mark: the examiner asked how the business makes money per ride and what it takes to break even,
and the pen underlined the slide's per-ride contribution line and its break-even line. The pen's prompt asks it to
mark only what the examiner is asking the student to look at. Since v0.2.0 a question can list what the student must find
(`protect`, enforced in the marking tools), and where it has none, a fallback covers this case (`answerTargets`,
docs/ARCHITECTURE.md): while the examiner is asking and has not yet said a figure, lines carrying figures stay
unmarked. Replayed on the logged plans and their words, it withholds both lines of the answer-giving
mark and none of the 14 marks on the point. The 64 plans that asked for no mark were not labelled; of the 26 that
asked for one, 20 left a mark, 4 found it already marked and 2 were refused.

### Was the page lock ever needed?

No logged call had the activity setting "the student moves the pages", so the defect fixed on 27 November (a mark on
another page could turn the page despite that setting) could not have fired in these calls.

The other calls are teaching calls (the professor briefs the examiner) and practice meetings, where the pen does not
run. Calls under a few seconds are connection attempts and are counted as calls.

## The 7 exam calls where the voice had drawing tools

Each was a Phonic call. The voice was offered `show_page`, `point_at`, `circle`, `highlight`, `underline`,
`clear_my_marks`, `board`, `back_to_page`, `look_at_their_ink`, `note_moment`, `ask_for_a_person`,
`arrange_another_time`, `end_conversation` (and `professor_mode` from 7 November 04:22), and its instructions said:
"To show something: show_page, then point_at, circle, highlight or underline it by its exact words." The pen director
ran in the same calls.

| Call | Started (UTC) | Length | Driven by | Voice tool calls | Pen plans | Plans that drew | Marks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| attzxo44p9k | 2026-11-07 02:15 | 1 min 46 s | person | show_page | 6 | 1 | 1 |
| att09xecgp7 | 2026-11-07 04:22 | 7 min 20 s | person | none | 11 | 0 | 0 |
| attjjsvyfmu | 2026-11-07 04:30 | 8 min 31 s | synthetic student | none | 11 | 2 | 2 |
| attp816pu2b | 2026-11-11 02:36 | 2 min 42 s | synthetic student | note_moment | 4 | 1 | 0 |
| att8hg3dnn0 | 2026-11-11 02:39 | 15 s | person | none | 0 | 0 | 0 |
| atttggicw6f | 2026-11-11 04:09 | 21 min 54 s | person | note_moment ×5, end_conversation | 24 | 6 | 6 |
| attjozif94r | 2026-11-11 05:18 | 3 min 51 s | person | show_page, professor_mode ×4, end_conversation | 8 | 3 | 3 |

## Before the logs: the 5 November runs (build notes)

Per-call logs started on 6 November. The first runs were headless Chromium with a fake microphone, and their output
was captured in the build notes. Times are UTC on 6 November (the evening of 5 November, local time).

| Time | Voice | Microphone | What the voice did with its tools |
| --- | --- | --- | --- |
| 01:23 | GPT-Live | test tone, typed turn | `show_slide` 4, `set_question` 1 current, `circle` "5% of our ten cities is $75M a year." (done) |
| 01:24 | Realtime 2.1 | test tone, typed turn | `show_slide` 4, `show_slide` 9, `set_question` 3 current, `circle` "Card fees and support" (done) |
| 01:37 | GPT-Live | test tone, typed turn | `show_slide` 9, `circle` "Card fees and support" (done), `show_slide` 4 |
| 01:38 | GPT-Live | recorded student, spoken | three examiner turns in about 50 s; no tool calls, no marks |
| 01:40 | Realtime 2.1 | recorded student, spoken | three examiner turns in about 50 s; no tool calls, no marks |

The pen director was written at 01:41 and first drew at 01:43.

## Phonic usage from the provider

Phonic's `/v1/conversations` API (read-only) lists every conversation in the workspace. Filtering to conversations
whose system prompt opens as the examiner's does gives 26 conversations between 6 and 11 November 2026, 72.5
minutes in total (15 of them a minute or longer, 68.0 minutes). The provider's minutes are the ones billed; the local
call lengths above also include connection time and reconnects.
