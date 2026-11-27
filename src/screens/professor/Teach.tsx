// Teach the examiner by talking. Route #/prof/teach.
// Live: a real voice call. The notes panel reads the draft, which the examiner's tools write as the professor
// talks (the newest line is marked "just now"); captions show both sides; the professor's tile is the real camera.
import { useEffect, useRef, useState, type Ref } from 'react';
import { call, formatClockPadded, useCall } from '../../engine/call';
import { endCall, lastTeachCall, reconnect, setMuted } from '../../engine/session';
import { useApp, updateDraft } from '../../engine/app';
import type { Activity, Note } from '../../engine/records';
import { course, sampleDeck, trialProfessor } from '../../fixtures';
import { go } from '../../router';
import { CameraVideo, levelBars, usePreview } from '../../ui/media';
import { savedDevices, useCallRuntime, useTick } from '../useCallRuntime';
import { Rail, Steps, ResearchPreview, ICONS, Mark } from './chrome';
import { deckLabel } from './deck';

const P = {
  wave: 'M736-610q-23 23-54 36t-65 12-64-13q-32-12-55-35l-74-74q-17-17-38-25t-45-8q-22 0-43 8t-37 25l-50 48q-8 8-18 8t-18-8-8-18 8-18l49-50q23-23 54-36t63-12 64 12q32 13 55 36l74 74q18 17 38 26t45 10 45-10 37-26l49-48q8-8 18-8t19 8 8 18-8 19z m0 185q-24 24-55 37t-64 13-64-13-55-37l-74-74q-17-17-38-25t-45-8q-22 0-43 9t-37 24l-49 49q-9 8-18 8t-18-8-8-18 8-19l48-48q23-24 54-37t63-13 64 13 55 37l74 74q18 16 39 25t44 9 44-9 38-25l50-49q8-8 18-8t18 8 8 18-8 18z m1 187q-24 24-55 36t-65 12-65-12-54-37l-74-73q-17-18-38-26t-46-8q-22 0-43 9t-36 25l-49 49q-9 8-18 7t-18-9-8-18 8-17l48-50q23-23 53-36t64-13 64 13q32 13 55 36l74 74q18 17 38 26t46 8q23 0 44-9t37-25l50-48q8-8 18-8t18 8 8 18-8 18z',
  notes: 'M384-232q-10 3-19-2t-13-15 1-19 16-13l159-54q13-4 21-16t9-25v-415q0-23-19-36t-40-3l-207 82q-14 5-21 16t-7 25v497q0 18 12 31t31 12h345q18 0 31-13t13-30v-443q0-10-4-18t-11-15-8-19 8-18q8-8 19-7t19 8q13 14 21 31t8 38v443q0 39-28 67t-67 28h-346q-40 0-67-28t-28-67v-497q0-29 17-54t43-35l207-82q48-19 89 9t42 78v415q0 31-18 56t-48 35z',
  course: 'M256-366v-126l-105-47q-18-8-27-24t-8-32 10-33q10-15 27-22l304-124q5-3 11-4t12-2 12 1 12 5l305 125q18 7 27 22t8 32v174q0 11-7 18t-19 8q-10 0-18-8t-8-18v-111l-88 40v126q0 28-14 52t-40 36l-128 64q-10 5-21 8t-21 3-21-3-20-8l-128-64q-26-13-40-36t-15-52z m198-37l-146-65v102q0 15 7 25t17 17l129 64q9 4 19 4t20-4l128-64q11-6 18-17t6-25v-102l-144 65q-13 7-27 7t-27-7z m27-44l305-137q5-3 5-9t-5-8l-305-127-306 126q-5 3-5 9t5 8z',
  brings: 'M421-677q-10 0-18-7t-8-18 8-19 18-8h281q11 0 19 8t7 18-7 19q-8 7-19 7z m-167 509h289q15 0 27 0t21-1q18-3 25-10t10-25q1-10 2-22t1-28v-172q0-15-1-27t-2-21q-3-18-10-25t-25-10q-9-2-21-2t-27-1h-289q-16 0-28 1t-22 2q-18 2-25 10t-10 25q-1 9-1 21t0 27v172q0 16 0 28t1 22q3 18 10 25t25 10q10 1 22 1t28 0z m4-228q-11 0-18-8t-8-18 7-19q8-7 19-7h281q11 0 18 7t8 18-8 19q-7 8-18 8z m21-168v-142q0-34 2-54t9-32 18-24q10-10 24-17t32-9 53-2h289q34 0 54 2t32 9 24 17q10 11 17 24t9 32 2 54v172q0 34-2 53t-9 33-17 24-24 17q-8 5-26 8t-85 3v142q0 34-2 54t-9 32-18 24q-10 10-24 17t-32 9-53 2h-289q-34 0-54-2t-32-9-24-17q-10-11-17-24t-9-32-2-54v-172q0-34 2-53t9-33 17-24 24-17 34-8 77-3z m402 118q54 0 77-4t29-25q3-11 4-24t1-35v-172q0-15-1-27t-2-22q-2-18-9-25t-25-9q-10-2-22-2t-27-1h-289q-16 0-28 1t-21 2q-18 2-25 9t-10 25q-1 10-1 22t-1 27v142h212q34 0 53 2t32 9 24 17 18 24q5 11 8 26t3 40z',
  length: 'M506-506v-188q0-11-7-19t-19-7-18 7q-8 8-8 19v197q0 7 3 13t7 10l139 139q8 8 18 8t19-9 9-19-9-18z m-26 390q-75 0-141-28t-116-79q-50-49-79-116t-28-141q0-76 28-142t79-116q49-49 116-78t141-28q76 0 142 29t116 77q49 50 77 116t29 142-28 141q-29 67-78 116t-116 79q-66 28-142 28z m0-52q130 0 221-92t91-220q0-130-91-221t-221-91-220 91q-92 91-92 221t92 220q91 92 220 92z',
  todo: 'M429-424l-67-66q-8-8-18-9t-18 9-9 18q0 10 9 19l81 81q10 10 22 10t22-10l184-184q8-8 8-18t-8-19-18-9-18 9z m3 260q-19 0-36 0t-31-1q-17 0-31-1-76-6-119-49t-49-118q0-14 0-32-1-13-2-30t0-37v-96q0-19 0-36t2-32q0-16 0-30 6-76 49-119t119-49q14 0 31-1 13 0 31-1t36 0h96q19 0 36 0t32 1 30 1q76 6 119 49t49 119q1 14 1 30 0 14 1 32t0 36v96q0 19 0 37t0 30q-1 18-2 32-6 76-49 118t-118 49q-14 1-30 1t-32 1q-18 0-37 0z',
  chevronUp: 'M480-538l-171 170q-8 9-18 9t-19-9-9-18 9-19l186-185q4-5 10-7t12-3 12 3q6 2 10 7l186 185q8 9 9 18t-9 18-18 9q-10 0-19-9z',
  youMic: 'M557-516v-146q0-33-22-58t-55-24-55 24-22 59v145q0 34 22 58t55 25 55-25q22-24 22-58z m-103 326v-85q-88-11-147-79t-59-162q0-13 8-20t18-6 18 6q8 7 8 20 0 79 52 135t128 56 128-56 52-135q0-13 8-20t18-6 18 6q8 7 8 20 0 93-59 162t-147 79v85q0 11-7 19t-19 7-18-7q-8-8-8-19z m26-191q-54 0-92-40t-37-96v-144q0-56 37-95t92-40 92 40q37 39 37 95v144q0 56-37 96t-92 40z',
  mic: 'M454-190v-85q-88-11-147-79t-59-162q0-13 8-20t18-6 18 6q8 7 8 20 0 79 52 135t128 56 128-56 52-135q0-13 8-20t18-6 18 6q8 7 8 20 0 93-59 162t-147 79v85q0 11-7 19t-19 7-18-7q-8-8-8-19z m26-191q-54 0-92-40t-37-96v-144q0-56 37-95t92-40 92 40q37 39 37 95v144q0 56-37 96t-92 40z',
  camera: 'M95-164q-9 0-17-7t-8-19q0-9 8-18t18-8h768q9 0 17 8t9 18-9 18q-8 8-17 8z m283-115q-38 0-68-1t-30-1q-72-5-114-45t-49-107q0-12 0-26-1-12-1-28t0-34v-34q0-17 0-33t1-28q0-14 0-26 6-68 49-107t114-45q-1 0 30-1t68-1h203q19 0 37 0t32 1q16 1 30 1 72 6 114 45t48 107q0 12 1 26 0 12 0 28t0 33v34q0 18 0 34t0 28q-1 14-1 26-6 68-48 107t-114 45q-15 1-31 1-13 0-31 0t-37 0z m0-52l202-1q19 0 36 0t30 0q15 0 30-1 50-3 80-30t34-74q0-12 0-27 0-12 1-27t0-30v-34q0-15 0-29t-1-27 0-27q-4-46-34-74t-80-30q-15-1-30-1t-30-1q-17 0-35 0h-203q-37 0-66 1t-28 1q-51 3-81 30t-34 74q0 13 0 26t-1 28 0 29v34q0 15 0 30t1 27q0 14 0 27 4 47 34 74t81 30q-1 0 28 1t66 1z',
  present: 'M333-162q-52-3-90-24t-62-67q-13-25-16-63t-2-104v-116q0-67 2-104t16-62q12-24 32-44t44-32 61-16q37-2 103-2h116q67 0 104 2t61 16 44 32q20 20 32 44t16 62q2 37 2 104v116q0 67-2 104t-16 63q-24 47-62 67t-89 24q-14 2-21-6t-8-19 6-18 19-9q36-2 63-16t46-47q11-22 11-54t1-89v-117q0-56-1-88t-11-54q-9-17-23-30t-30-23q-22-11-53-11t-88-1h-117q-56 0-88 1t-53 11q-17 9-30 23t-22 30q-11 22-12 54t-1 88v118q0 56 1 88t12 54q18 34 45 47t63 16q14 1 20 9t5 18-8 19-20 6z m-4-443q-11 0-19-7t-7-19q0-9 7-17t19-9h302q9 0 18 9t8 18-8 18q-9 7-18 7z m151 508q-11 0-18-8t-8-18v-235l-72 72q-9 8-19 9t-18-9q-8-8-8-18t8-18l116-117q8-9 19-9t18 9l116 117q8 8 8 18t-8 18-18 9-19-9l-71-72v235q0 11-8 18t-18 8z',
  draw: 'M204-158h-9q-13 0-23-9t-9-23v-9q0-60 22-113t63-95l334-339-26-27q-6-6-14-9t-16-4-16 4q-8 3-15 10l-143 143q-8 7-18 7t-18-8-8-18 8-19l143-141q14-15 31-22t36-8 35 8q18 7 32 22l29 29q13-9 28-13t31-4q49 0 82 33t33 81q0 23-9 44t-24 37l-352 358q-43 41-96 63t-111 22z m250-383l89 89 183-185q9-9 13-21t5-24q0-27-18-45t-45-18q-12 0-24 5t-20 13z m-238 330q44-2 86-20t72-49l134-135-90-90-133 136q-32 31-49 71t-20 87z',
  cc: 'M382-342q25 0 45-11t28-36q1-9-3-15t-11-9-14 1-11 10q-6 9-13 14t-19 5q-26 0-34-28t-7-56v-12q0-29 7-56t34-28q12 0 19 5t11 15q7 11 15 14t14-1 9-12q3-6 1-13-6-25-25-38t-45-13q-51 0-70 39t-19 87v13q0 50 19 87t69 38z m213 0q24 0 44-11t27-36q2-8-2-14t-10-8-15-1q-8 3-11 10-5 9-13 14t-19 5q-26 0-33-28t-8-56v-12q0-29 8-56t32-28q12 0 19 5t13 15q4 10 12 13t15 0q5-3 9-10t2-15q-7-25-26-38t-44-13q-51 0-69 39t-19 87v13q0 50 18 87t70 38z m-163 178q-19 0-36 0t-31-1q-17 0-31-1-76-6-119-49t-49-120q0-13 0-31-1-12-2-30t0-36v-96q0-19 0-36t2-32q0-16 0-30 6-76 49-119t119-49q14 0 31-1 13 0 31-1t36 0h96q19 0 36 0t32 1 30 1q76 6 119 49t49 119q1 14 1 30 0 14 1 32t0 36v96q0 19 0 36t0 30q-1 18-2 31-6 77-49 120t-118 49q-14 1-30 1t-32 1q-18 0-37 0z',
  people: 'M128-163q-11 0-18-7t-8-19v-40q0-51 15-82t42-50 60-33q35-14 73-29 14-7 23-21t-3-24q-20-20-34-47t-14-58v-75q0-62 45-105t107-43 107 43 44 105v75q0 32-13 58t-34 47q-11 11-3 24t23 21q37 15 72 29t60 33 42 50 16 82v40q0 11-8 19t-18 7-19-7q-7-8-7-19v-40q0-37-10-58t-29-35-50-26q-29-11-69-28-22-10-36-24t-20-33-1-37 21-36q16-14 23-31t8-36v-75q0-39-29-67t-70-29-71 29q-29 28-29 67v75q0 19 8 36t24 31q16 17 21 36t0 37-20 32-37 25q-39 16-70 27t-49 26-29 36-10 58v40q0 11-8 19t-18 7z m681-26v-29q0-117-51-167t-109-69q-10-4-14-15t0-20q8-20 12-39t4-44v-76q0-26-9-48t-30-40q-8-7-10-17t5-19 17-11 19 5q32 26 46 60t14 70v76q0 12-2 34t-9 45q66 28 118 91t51 184v29q0 11-7 19t-19 7q-10 0-18-7t-8-19z',
};

const VB = '51.43 -908.57 857.14 857.14';

/** The voice pill's bar heights at rest. */
const VOICE = [8, 14, 22, 12, 18, 26, 14, 9, 16, 10];

/** "What could I say?" (composed: no frame shows it open). */
const PROMPTS = ['How friendly or strict should it be?', 'What should it push on?', 'What should it leave alone?', 'Give it a question you like.'];

/** How long a new line keeps its "just now" mark. */
const FRESH_MS = 8000;

type Line = { id: string; text: string };
type NotesView = { title: string; brings: string; length: string; shows: string[]; ask: Line[]; leave: Line[]; examples: Line[]; note: Line[]; fresh?: string };

/** "They bring" in a short form ("Northwind Roasters"). */
function bringsLabel(a: Activity) {
  if (a.brings.kind === 'talk') return deckLabel(a);
  return (a.brings.documentName ?? sampleDeck.name).replace(/\.pdf$/i, '').split(' · ')[0];
}

/** A note line's text. Lines wrap instead of running out of the panel. */
const lineText = () => 'text-[13.5px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-normal text-left min-w-0';

function Heading({ name }: { name: string }) {
  return (
    <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[6px] p-[8px_0px_2px_0px] justify-start items-center">
      <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[15px] shrink-0 h-[15px] overflow-visible">
        <path d={ICONS.chevronDown} fill="#6F695F" />
      </svg>
      <div className="text-[13.5px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
        {name}
      </div>
    </div>
  );
}

function Bullet({ text, fresh, rowRef }: { text: string; fresh: boolean; rowRef?: Ref<HTMLDivElement> }) {
  return (
    <div ref={rowRef} className={fresh ? 'box-border w-full h-fit shrink-0 flex flex-row gap-[9px] p-[4px_6px] justify-start items-center bg-[#F6EBD8] rounded-[8px]' : 'box-border w-full h-fit shrink-0 flex flex-row gap-[9px] p-[4px_6px] justify-start items-center rounded-[8px]'}>
      <div className="box-border w-[5px] shrink-0 h-[5px] flex flex-row gap-0 justify-start items-start bg-[#4D4943] rounded-[3px]" />
      <div className={lineText()}>
        {text}
      </div>
      {fresh && (
        <>
          <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
          <div className="text-[11.5px]/[normal] box-border text-[#9A6A1E] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
            just now
          </div>
        </>
      )}
    </div>
  );
}

function Prop({ name, value, d }: { name: string; value: string; d: string }) {
  return (
    <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] p-[4px_0px] justify-start items-center">
      <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[15px] shrink-0 h-[15px] overflow-visible">
        <path d={d} fill="#6F695F" />
      </svg>
      <div className="box-border w-[96px] shrink-0 h-fit flex flex-row gap-0 justify-start items-start">
        <div className="text-[13px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
          {name}
        </div>
      </div>
      <div className="text-[13px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
        {value}
      </div>
    </div>
  );
}

/** The Exam notes panel. Live, it scrolls when the notes outgrow it and keeps the "just now" line in view. */
function NotesPanel({ n }: { n: NotesView }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const freshRef = useRef<HTMLDivElement>(null);
  const count = n.ask.length + n.leave.length + n.examples.length + n.note.length + n.shows.length;
  useEffect(() => {
    // Scroll only the panel (never the window around it) so the new line sits inside its padding.
    const panel = panelRef.current, row = freshRef.current;
    if (!panel || !row) return;
    const p = panel.getBoundingClientRect(), r = row.getBoundingClientRect();
    if (r.bottom > p.bottom - 18) panel.scrollTo({ top: panel.scrollTop + r.bottom - p.bottom + 18, behavior: 'smooth' });
    else if (r.top < p.top + 16) panel.scrollTo({ top: panel.scrollTop - (p.top + 16 - r.top), behavior: 'smooth' });
  }, [n.fresh, count]);
  const bullets = (lines: Line[]) => lines.map((l) => (
    <Bullet key={l.id} text={l.text} fresh={l.id === n.fresh} rowRef={l.id === n.fresh ? freshRef : undefined} />
  ));
  return (
    <div ref={panelRef} className={`box-border w-[348px] shrink-0 h-full flex flex-col gap-[4px] p-[16px_18px_18px_18px] justify-start items-start bg-[#FAF9F5] rounded-[24px] overflow-x-hidden overflow-y-auto`}>
      <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] p-[0px_0px_8px_0px] justify-start items-center">
        <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[17px] shrink-0 h-[17px] overflow-visible">
          <path d={P.notes} fill="#4D4943" />
        </svg>
        <div className="text-[13px]/[normal] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
          Exam notes
        </div>
        <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
        <div className="text-[12px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
          Writing as you talk
        </div>
      </div>
      <div className={`text-[22px]/[normal] box-border text-[#1A1916] font-[Newsreader,system-ui,sans-serif] font-normal text-left max-w-full`}>
        {n.title}
      </div>
      <div className="box-border w-full h-fit shrink-0 flex flex-col gap-[2px] p-[6px_0px_8px_0px] justify-start items-start">
        <Prop name="Course" value={course.code} d={P.course} />
        <Prop name="They bring" value={n.brings} d={P.brings} />
        <Prop name="Length" value={n.length} d={P.length} />
      </div>
      <Heading name="They should show" />
      {n.shows.map((text) => (
        <div key={text} className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] p-[3px_0px_3px_2px] justify-start items-center">
          <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible">
            <path d={P.todo} fill="#1A1916" />
          </svg>
          <div className={lineText()}>
            {text}
          </div>
        </div>
      ))}
      <Heading name="How to ask" />
      {bullets(n.ask)}
      <Heading name="Leave alone" />
      {bullets(n.leave)}
      {n.examples.length > 0 && <Heading name="Examples" />}
      {bullets(n.examples)}
      {n.note.length > 0 && <Heading name="Note for you" />}
      {bullets(n.note)}
    </div>
  );
}

/** The examiner's voice pill. Bars move only while it speaks; otherwise they rest low. */
function Voice({ speaking }: { speaking: boolean }) {
  const [, setFrame] = useState(0);
  useEffect(() => {
    if (!speaking) return;
    const t = setInterval(() => setFrame((f) => f + 1), 90);
    return () => clearInterval(t);
  }, [speaking]);
  const bars = levelBars(speaking ? 0.4 : 0, VOICE);
  return (
    <div className={`box-border w-fit h-fit shrink-0 flex flex-row gap-[4px] p-[8px_14px] justify-start items-center bg-[#FEFDFA] rounded-[999px] relative [z-index:1] min-h-[42px]`}>
      {bars.map((h, i) => (
        <div key={i} className="box-border w-[3px] shrink-0 flex flex-row gap-0 justify-start items-start bg-[#1A1916] rounded-[2px]" style={{ height: h }} />
      ))}
    </div>
  );
}

/** A round call button: dark when on (`dark`), light otherwise; `dim` greys the icon (off). */
function Round({ name, d, dark, dim, disabled, title, onClick }: { name: string; d: string; dark?: boolean; dim?: boolean; disabled?: boolean; title: string; onClick?: () => void }) {
  return (
    <button type="button" title={title} aria-label={title} disabled={disabled} onClick={onClick} className={`box-border w-[46px] shrink-0 h-[46px] flex flex-row gap-0 justify-center items-center ${dark ? 'bg-[#1A1916]' : 'bg-[#EFEDE6]'} rounded-[23px] ${disabled ? 'opacity-40 cursor-default' : 'cursor-pointer'}`}>
      <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className={`box-border w-[20px] shrink-0 h-[20px] overflow-visible${dim ? ' opacity-50' : ''}`}>
        <path d={d} fill={dark ? '#FAF9F5' : '#1A1916'} />
      </svg>
    </button>
  );
}

const SMALL = 'text-[12.5px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]';
const NOW = 'text-[23px]/[normal] box-border text-[#1A1916] font-[Newsreader,system-ui,sans-serif] font-normal text-left';

/** The captions card: the previous line small, the current one large. Live lines wrap to at most two lines, newest words kept. */
function Captions() {
  const status = useCall((s) => s.status);
  const error = useCall((s) => s.error);
  const captionsOn = useCall((s) => s.captionsOn);
  const captions = useCall((s) => s.captions);
  const started = useCall((s) => !!s.startedAt);
  const message = status === 'idle' || status === 'connecting' ? 'The examiner is joining…'
    : status === 'error' || (status === 'reconnecting' && !started) ? error ?? 'The examiner could not join.'
      : status === 'reconnecting' ? (error ? `The connection dropped. ${error}` : 'The connection dropped. Reconnecting…')
        : undefined;
  const lines = captions.filter((c) => c.text.trim());
  const now = lines[lines.length - 1];
  const prev = lines[lines.length - 2];
  if (!message && (!captionsOn || !now)) return null;
  const label = (who: string) => (who === 'examiner' ? 'Examiner' : 'You');
  return (
    <div className="box-border w-full h-fit shrink-0 flex flex-col gap-[6px] p-[14px_20px] justify-start items-start bg-[#FAF9F5] rounded-[22px]">
      {!message && prev && (
        <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[8px] justify-start items-center max-w-full">
          <div className={SMALL}>{label(prev.who)}</div>
          <div className="text-[13.5px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap] min-w-0 overflow-hidden text-ellipsis">
            {prev.text.trim()}
          </div>
        </div>
      )}
      {!message && now && (
        <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[8px] justify-start items-center">
          <div className={SMALL}>{label(now.who)}</div>
        </div>
      )}
      <div className="box-border w-full max-h-[46px] shrink-0 flex flex-col justify-end overflow-hidden">
        <div className={`${NOW} shrink-0`}>
          {message ?? now?.text.trim()}
        </div>
      </div>
    </div>
  );
}

export default function Teach() {
  const draft = useApp((s) => s.draft);
  useCallRuntime({ mode: 'teach', activity: draft, who: { ...trialProfessor, role: 'trial' } });
  const clock = useTick();
  const status = useCall((s) => s.status);
  const error = useCall((s) => s.error);
  const examiner = useCall((s) => s.examiner);
  const muted = useCall((s) => s.muted);
  const captionsOn = useCall((s) => s.captionsOn);
  const [camOn, setCamOn] = useState(true);
  const [notesOpen, setNotesOpen] = useState(true);
  const [tips, setTips] = useState(false);
  const [ending, setEnding] = useState(false);
  const { stream } = usePreview({ camera: camOn, mic: false, cameraId: savedDevices().cameraId });
  const speaking = examiner === 'speaking' && status === 'live';

  // A dropped teaching call reconnects by itself (a few tries); the captions say what is happening.
  const retries = useRef(0);
  useEffect(() => {
    if (status === 'live') { retries.current = 0; return; }
    if (status !== 'reconnecting' || retries.current >= 3) return;
    const t = setTimeout(() => { retries.current++; void reconnect(savedDevices().micId); }, 2000);
    return () => clearTimeout(t);
  }, [status, error]);

  // "just now": the newest line written during this call, for a few seconds.
  const before = useRef<Set<string> | undefined>(undefined);
  before.current ??= new Set([...draft.howToAsk, ...draft.leaveAlone, ...draft.examples, ...draft.noteForYou].map((x) => x.id));
  const written = [...draft.howToAsk, ...draft.leaveAlone, ...draft.examples, ...draft.noteForYou].filter((x) => x.at != null && !before.current!.has(x.id));
  const newest = written.reduce<Note | undefined>((m, x) => (!m || (x.at ?? 0) >= (m.at ?? 0) ? x : m), undefined);
  const fresh = newest && clock >= (newest.at ?? 0) && clock - (newest.at ?? 0) < FRESH_MS ? newest.id : undefined;
  const lines = (xs: Note[]): Line[] => xs.map((x) => ({ id: x.id, text: x.text }));
  const notes: NotesView = {
    title: draft.title,
    brings: bringsLabel(draft),
    length: `About ${draft.lengthMin} min`,
    shows: draft.outcomes.filter((o) => o.chosen).map((o) => o.short),
    ask: lines(draft.howToAsk),
    leave: lines(draft.leaveAlone),
    examples: lines(draft.examples),
    note: lines(draft.noteForYou),
    fresh,
  };

  const done = async () => {
    if (ending) return;
    setEnding(true);
    await endCall('teach-done');
    const t = lastTeachCall();
    updateDraft({ madeFrom: { callMs: t?.callMs ?? 0, recordingId: t?.recordingId } });
    go('/prof/exam');
  };

  return (
    <div id="screen" className="box-border w-screen h-screen shrink-0 [box-shadow:0px_30px_70px_#1A19162E] flex flex-row gap-[10px] p-[10px_10px_10px_0px] justify-start items-start bg-[#F2F0EA] rounded-[18px] overflow-hidden">
      <Rail />
      <div className="box-border [flex:1_1_0] h-full flex flex-row gap-[10px] justify-start items-start">
        <div className="box-border [flex:1_1_0] h-full flex flex-col gap-0 justify-start items-start bg-[#FEFDFA] rounded-[22px] overflow-hidden">
          <div className="box-border w-full h-[60px] shrink-0 flex flex-row gap-[10px] p-[0px_20px] justify-start items-center">
            <div className="box-border [flex:1_1_0] h-fit flex flex-row gap-[10px] justify-start items-center">
              <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[7px] p-[6px_12px_6px_10px] justify-start items-center bg-[#EFEDE6] rounded-[999px]">
                <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[15px] shrink-0 h-[15px] overflow-visible">
                  <path d={P.wave} fill="#1A1916" />
                </svg>
                <div className="text-[12.5px]/[normal] box-border text-[#1A1916] font-['JetBrains_Mono',system-ui,sans-serif] font-medium text-left [white-space:nowrap]">
                  {formatClockPadded(clock)}
                </div>
              </div>
              <div className="text-[14px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
                Teaching your examiner
              </div>
            </div>
            <Steps current={1} />
            <ResearchPreview />
          </div>
          <div className="box-border w-full [flex:1_1_0] flex flex-row gap-[14px] p-[0px_20px] justify-start items-start min-h-0">
            <div className="box-border [flex:1_1_0] h-full flex flex-col gap-[12px] justify-start items-start min-w-0">
              <div className="box-border w-full [flex:1_1_0] flex flex-row gap-[12px] justify-start items-start min-h-0">
                <div className="box-border [flex:1_1_0] h-full flex flex-col gap-[16px] justify-center items-center bg-[#EFEDE6] rounded-[28px] relative">
                  <div className="box-border w-[230px] h-[230px] shrink-0 relative [z-index:0]">
                    <div className={`box-border w-[230px] h-[230px] absolute left-0 top-0 bg-[#1A19160A] rounded-[50%] [z-index:0] transition-opacity duration-300${speaking ? '' : ' opacity-0'}`} />
                    <div className={`box-border w-[178px] h-[178px] absolute left-[26px] top-[26px] bg-[#1A191612] rounded-[50%] [z-index:1] transition-opacity duration-300${speaking ? '' : ' opacity-0'}`} />
                    <div className="box-border w-[128px] h-[128px] absolute left-[51px] top-[51px] bg-[#FEFDFA] rounded-[50%] [z-index:2]" />
                    <Mark className="box-border w-[70px] h-[62px] absolute left-[80px] top-[84px] flex flex-row gap-0 justify-start items-start [z-index:3]" />
                  </div>
                  <Voice speaking={speaking} />
                  <div className="box-border w-fit h-fit absolute left-[16px] top-[16px] flex flex-row gap-[7px] p-[6px_12px_6px_10px] justify-start items-center bg-[#FEFDFA] rounded-[999px] [z-index:2]">
                    <Mark className="box-border w-[16px] shrink-0 h-[14px] flex flex-row gap-0 justify-start items-start" />
                    <div className="text-[13px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
                      Examiner
                    </div>
                  </div>
                </div>
                <div className="box-border [flex:1_1_0] h-full flex flex-col gap-0 p-[16px] justify-end items-start bg-[#1A1916] rounded-[28px] overflow-hidden relative">
                  <CameraVideo stream={camOn ? stream : undefined} />
                  <div className={`box-border w-fit h-fit shrink-0 flex flex-row gap-[7px] p-[6px_12px_6px_10px] justify-start items-center bg-[#FEFDFA] rounded-[999px] relative`}>
                    <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className={`box-border w-[15px] shrink-0 h-[15px] overflow-visible${muted ? ' opacity-50' : ''}`}>
                      <path d={P.youMic} fill="#1A1916" />
                    </svg>
                    <div className="text-[13px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
                      {trialProfessor.short}
                    </div>
                  </div>
                </div>
              </div>
              <Captions />
            </div>
            {notesOpen && <NotesPanel n={notes} />}
          </div>
          <div className="box-border w-full h-[76px] shrink-0 flex flex-row gap-[10px] p-[0px_20px] justify-start items-center relative">
            <button type="button" onClick={() => setTips((o) => !o)} aria-expanded={tips} className="box-border w-fit shrink-0 h-fit flex flex-row gap-[7px] p-[10px_14px] justify-start items-center bg-[#EFEDE6] rounded-[999px] cursor-pointer">
              <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible">
                <path d={ICONS.help} fill="#4D4943" />
              </svg>
              <div className="text-[13.5px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">
                What could I say?
              </div>
              <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className={`box-border w-[14px] shrink-0 h-[14px] overflow-visible${tips ? ' [transform:rotate(180deg)]' : ''}`}>
                <path d={P.chevronUp} fill="#6F695F" />
              </svg>
            </button>
            {tips && (
              <div className="box-border w-fit h-fit absolute left-[20px] bottom-[64px] flex flex-col gap-[8px] p-[14px_16px] justify-start items-start bg-[#FEFDFA] rounded-[18px] [box-shadow:0px_12px_40px_#1A19162E] [z-index:5]">
                {PROMPTS.map((p) => (
                  <div key={p} className="box-border w-fit h-fit shrink-0 flex flex-row gap-[9px] justify-start items-center">
                    <div className="box-border w-[5px] shrink-0 h-[5px] flex flex-row gap-0 justify-start items-start bg-[#4D4943] rounded-[3px]" />
                    <div className="text-[13.5px]/[normal] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                      {p}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
            <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[10px] justify-start items-center">
              <Round name="Mic" d={P.mic} dark={!muted} dim={muted} title={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted(!muted)} />
              <Round name="Camera" d={P.camera} dim={!camOn} title={camOn ? 'Turn camera off' : 'Turn camera on'} onClick={() => setCamOn((v) => !v)} />
              <Round name="Present" d={P.present} disabled title="Not in this version" />
              <Round name="Draw" d={P.draw} disabled title="Not in this version" />
              <Round name="Captions" d={P.cc} dim={!captionsOn} title={captionsOn ? 'Hide captions' : 'Show captions'} onClick={() => call.set({ captionsOn: !captionsOn })} />
              <button type="button" onClick={() => void done()} disabled={ending} className="box-border w-fit shrink-0 h-[46px] flex flex-row gap-[8px] p-[0px_18px] justify-start items-center bg-[#1A1916] rounded-[999px] cursor-pointer">
                <div className="text-[14px]/[normal] box-border text-[#FAF9F5] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
                  I’m done teaching
                </div>
                <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible">
                  <path d={ICONS.arrowRight} fill="#FAF9F5" />
                </svg>
              </button>
            </div>
            <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
            <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[8px] justify-start items-center">
              <Round name="Notes" d={P.notes} dark={notesOpen} title={notesOpen ? 'Hide the notes' : 'Show the notes'} onClick={() => setNotesOpen((o) => !o)} />
              <div className="box-border w-[46px] shrink-0 h-[46px] flex flex-row gap-0 justify-center items-center bg-[#EFEDE6] rounded-[23px]">
                <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[20px] shrink-0 h-[20px] overflow-visible">
                  <path d={P.people} fill="#1A1916" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
