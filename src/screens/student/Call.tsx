// The student's call: the shared document with the examiner's ink and the student's pen, captions, the question
// list, leaving early, and a dropped connection with rejoin. Route #/student/call.
// Live parts: the real deck (pdf.js), the examiner's ink and cursor, the student's pen, the questions, captions, the clock.
import { useEffect, useState, type ReactNode } from 'react';
import { call, formatClock, useCall } from '../../engine/call';
import { pageThumb, type Doc } from '../../engine/document';
import { useApp } from '../../engine/app';
import { askForPerson, endCall, examinerStop, reconnect, setMuted } from '../../engine/session';
import { DeckStage } from '../../ui/DeckStage';
import { darkInk } from '../../ui/ink-theme';
import { student, course } from '../../fixtures';
import { go } from '../../router';
import { savedDevices, useCallRuntime, useTick } from '../useCallRuntime';
import { ICON } from './call-icons-extra';

const P = {
  record: 'M480-308q72 0 122-50t50-122-50-122-122-50-122 50-50 122 50 122 122 50z m0 192q-75 0-141-28t-116-79q-50-49-79-116t-28-141q0-76 28-142t79-115q49-50 116-79t141-28q76 0 142 28t115 79q50 49 79 115t28 142-28 141q-29 67-79 116t-115 79q-67 28-142 28z m0-52q130 0 221-91t91-221-91-221-221-91-221 91-91 221 91 221 221 91z',
  pen: 'M204-158h-9q-13 0-23-9t-9-23v-9q0-60 22-113t63-95l334-339-26-27q-6-6-14-9t-16-4-16 4q-8 3-15 10l-143 143q-8 7-18 7t-18-8-8-18 8-19l143-141q14-15 31-22t36-8 35 8q18 7 32 22l29 29q13-9 28-13t31-4q49 0 82 33t33 81q0 23-9 44t-24 37l-352 358q-43 41-96 63t-111 22z m250-383l89 89 183-185q9-9 13-21t5-24q0-27-18-45t-45-18q-12 0-24 5t-20 13z m-238 330q44-2 86-20t72-49l134-135-90-90-133 136q-32 31-49 71t-20 87z',
  spotlight: 'M454-104v-61q-121-13-198-91t-91-198h-61q-11 0-18-8t-8-18 8-18q7-8 18-8h61q13-120 91-198t198-91v-61q0-11 8-18t18-8 18 8q8 7 8 18v61q121 13 198 91t91 198h61q11 0 18 8t8 18-8 18q-7 8-18 8h-61q-13 120-91 198t-198 91v61q0 11-8 18t-18 8-18-8q-8-7-8-18z m26-112q110 0 187-77t77-187-77-187-187-77-187 77-77 187 77 187 187 77z m0-140q-52 0-88-36t-36-88 36-88 88-36 88 36 36 88-36 88-88 36z m0-45q33 0 56-23t23-56-23-56-56-23-56 23-23 56 23 56 56 23z',
  highlighter: 'M400-164q-11 0-19-8t-7-18v-10q0-38 15-74t41-61l228-228q24-25 58-24t57 24 23 58q0 33-23 57l-229 229q-27 26-62 41t-73 14z m28-54q23-2 43-11t36-27l229-229q8-9 8-21t-8-20-21-8-20 8l-229 227q-17 17-26 38t-12 43z m-238-248q-11 0-19-7t-7-19 7-18q8-8 19-8h207q11 0 19 7t8 19-8 18q-7 8-18 8z m0-139q-11 0-19-7t-7-19 7-18q8-8 19-8h346q11 0 19 7t8 19-8 18q-7 8-18 8z m0-139q-11 0-19-7t-7-19 7-18q8-8 19-8h346q11 0 19 7t8 19-8 18q-7 8-18 8z',
  text: 'M288-241v-441h-134q-12 0-21-9t-9-21 9-21 21-9h327q12 0 21 9t9 21-9 21-21 9h-133v441q0 12-9 21t-21 9-21-9-9-21z m366 0v-283h-92q-12 0-21-9t-9-21 9-21 21-9h244q12 0 21 9t9 21-9 21-21 9h-92v283q0 12-9 21t-21 9-21-9-9-21z',
  undo: 'M322-212q-11 0-18-8t-8-18 8-18q7-8 18-8h265q50 0 83-36t34-87-34-87q-33-37-83-37h-275l82 83q8 8 8 18t-8 19-19 8q-9 0-18-8l-123-123q-4-5-7-11t-2-12 2-11q3-6 7-11l122-122q9-9 19-9t19 9 9 18-8 18l-83 82h275q71 0 120 52t49 124-49 123-120 52z',
  prev: 'M424-480l171 171q8 8 9 18t-9 19-19 9-18-9l-186-186q-4-4-7-10t-2-12 2-12q3-6 7-10l186-186q8-8 18-9t19 9 9 18q0 10-9 19z',
  next: 'M536-480l-171-171q-8-8-9-18t9-19 19-9 18 9l186 186q4 4 7 10t2 12-2 12q-3 6-7 10l-186 186q-8 8-18 8t-18-9-9-19 9-18z',
  minus: 'M286-454h388q11 0 18.5-7.5t7.5-18.5q0-11-7.5-18.5t-18.5-7.5h-388q-11 0-18.5 7.5t-7.5 18.5q0 11 7.5 18.5t18.5 7.5z',
  plus: 'M454-454h-168q-11 0-19-7t-7-19 7-18q8-8 19-8h168v-168q0-11 7-19t19-7 18 7q8 8 8 19v168h168q11 0 19 7t7 19-7 18q-8 8-19 8h-168v168q0 11-7 19t-19 7-18-7q-8-8-8-19z',
  mic: 'M557-516v-146q0-33-22-58t-55-24-55 24-22 59v145q0 34 22 58t55 25 55-25q22-24 22-58z m-103 326v-85q-88-11-147-79t-59-162q0-13 8-20t18-6 18 6q8 7 8 20 0 79 52 135t128 56 128-56 52-135q0-13 8-20t18-6 18 6q8 7 8 20 0 93-59 162t-147 79v85q0 11-7 19t-19 7-18-7q-8-8-8-19z m26-191q-54 0-92-40t-37-96v-144q0-56 37-95t92-40 92 40q37 39 37 95v144q0 56-37 96t-92 40z',
  cc: 'M382-342q25 0 45-11t28-36q1-9-3-15t-11-9-14 1-11 10q-6 9-13 14t-19 5q-26 0-34-28t-7-56v-12q0-29 7-56t34-28q12 0 19 5t11 15q7 11 15 14t14-1 9-12q3-6 1-13-6-25-25-38t-45-13q-51 0-70 39t-19 87v13q0 50 19 87t69 38z m213 0q24 0 44-11t27-36q2-8-2-14t-10-8-15-1q-8 3-11 10-5 9-13 14t-19 5q-26 0-33-28t-8-56v-12q0-29 8-56t32-28q12 0 19 5t13 15q4 10 12 13t15 0q5-3 9-10t2-15q-7-25-26-38t-44-13q-51 0-69 39t-19 87v13q0 50 18 87t70 38z m-163 178q-19 0-36 0t-31-1q-17 0-31-1-76-6-119-49t-49-120q0-13 0-31-1-12-2-30t0-36v-96q0-19 0-36t2-32q0-16 0-30 6-76 49-119t119-49q14 0 31-1 13 0 31-1t36 0h96q19 0 36 0t32 1 30 1q76 6 119 49t49 119q1 14 1 30 0 14 1 32t0 36v96q0 19 0 36t0 30q-1 18-2 31-6 77-49 120t-118 49q-14 1-30 1t-32 1q-18 0-37 0z',
  hand: 'M212-387v-280q0-10 7-18t19-8 18 8q8 8 8 18v281q0 103 70 175t170 73 170-73 70-175v-87q0-3-3-6t-5-3q-18 0-31 13t-13 31v11q0 40-30 68t-71 28q-20 0-35 13t-15 31v52q0 11-7 19t-19 7q-10 0-18-7t-8-19v-52q0-41 30-68t72-28q19 0 34-13t15-31v-11q0-39 29-67t67-29q26 0 43 18t17 43v86q0 63-23 117t-62 96-93 64q-53 24-114 24t-114-24-93-64-62-96q-23-54-23-117z m165-84q-10 0-18-8t-8-18v-328q0-11 8-18t18-8 18 8q8 7 8 18v328q0 11-8 18t-18 8z m138-29q-9 0-17-8t-9-18v-358q0-11 9-19t18-7 18 7q7 8 7 19v358q0 11-7 18t-19 8z m139-105q-10 0-18-8t-8-18v-135q0-11 8-18t19-8 17 8q8 7 8 18v135q0 11-7 18t-19 8z',
  more: 'M273-428q-22 0-37-15t-15-37 16-37 36-15q22 0 37 15t15 37-15 37-37 15z m207 0q-22 0-37-15t-15-37 15-37 37-15 37 15 15 37-15 37-37 15z m207 0q-22 0-37-15t-15-37 15-37 37-15 37 15 15 37-16 37-36 15z',
  callEnd: 'M648-164q-94 0-182-40t-154-108q-68-67-108-154t-40-182q0-61 43-105t105-43q30 0 56 15t35 47l32 98q13 37-4 73t-53 48l-10 3q27 42 65 79t79 65l3-10q13-37 48-54t73-3l98 32q32 10 47 35t15 56q0 61-43 105t-105 43z',
  info: 'M506-324v-178q0-11-7-19t-19-7-18 7q-8 8-8 19v178q0 11 7 19t19 7 18-7q8-8 8-19z m2-293q0-11-8-20t-20-8-20 8-8 20 8 20q8 9 20 9t20-9 8-20z m-28 501q-75 0-141-28t-116-79q-50-49-79-116t-28-141q0-76 28-142t79-115q49-50 116-79t141-28q76 0 142 28t115 79q50 49 79 115t28 142-28 141q-29 67-79 116t-115 79q-67 28-142 28z m0-52q130 0 221-91t91-221-91-221-221-91-221 91-91 221 91 221 221 91z',
  people: 'M128-163q-11 0-18-7t-8-19v-40q0-51 15-82t42-50 60-33q35-14 73-29 14-7 23-21t-3-24q-20-20-34-47t-14-58v-75q0-62 45-105t107-43 107 43 44 105v75q0 32-13 58t-34 47q-11 11-3 24t23 21q37 15 72 29t60 33 42 50 16 82v40q0 11-8 19t-18 7-19-7q-7-8-7-19v-40q0-37-10-58t-29-35-50-26q-29-11-69-28-22-10-36-24t-20-33-1-37 21-36q16-14 23-31t8-36v-75q0-39-29-67t-70-29-71 29q-29 28-29 67v75q0 19 8 36t24 31q16 17 21 36t0 37-20 32-37 25q-39 16-70 27t-49 26-29 36-10 58v40q0 11-8 19t-18 7z m681-26v-29q0-117-51-167t-109-69q-10-4-14-15t0-20q8-20 12-39t4-44v-76q0-26-9-48t-30-40q-8-7-10-17t5-19 17-11 19 5q32 26 46 60t14 70v76q0 12-2 34t-9 45q66 28 118 91t51 184v29q0 11-7 19t-19 7q-10 0-18-7t-8-19z',
  check: 'M389-354l306-306q7-8 18-8t19 8 8 18-8 19l-320 320q-10 10-22 10t-23-10l-138-138q-8-8-9-18t8-19 19-8 18 8z',
};

const VB = '51.43 -908.57 857.14 857.14';
const I = ({ d, fill, cls }: { d: string; fill: string; cls: string }) => (
  <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className={`box-border ${cls} overflow-visible`}><path d={d} fill={fill} /></svg>
);
/** The examiner's glyph: a plain ring with a dot. */
const DarkMark = ({ cls, fill }: { cls: string; fill: string }) => (
  <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className={`box-border ${cls} overflow-visible`}><circle cx="12" cy="12" r="9" fill="none" stroke={fill} strokeWidth="3" /><circle cx="12" cy="12" r="3" fill={fill} /></svg>
);

/** A round control: light (#DCE6D6, dark icon) when on, dark (#2E3631, light icon) when off. */
function Round({ name, on, d, dim, onClick, slash, title }: { name: string; on: boolean; d: string; dim?: boolean; onClick?: () => void; slash?: boolean; title: string }) {
  return (
    <button type="button" title={title} aria-pressed={on} onClick={onClick} className={`box-border w-[46px] shrink-0 h-[46px] ${dim ? 'opacity-[0.35]' : ''} flex flex-row gap-0 justify-center items-center ${on ? 'bg-[#DCE6D6]' : 'bg-[#2E3631]'} rounded-[23px] relative`}>
      <I d={d} fill={on ? '#161B18' : '#F2F1EA'} cls="w-[21px] shrink-0 h-[21px]" />
      {slash && <span className="absolute w-[26px] h-[2px] bg-[#F2F1EA] rotate-45 rounded-[1px]" />}
    </button>
  );
}

function Tool({ name, d, active, onClick, title }: { name: string; d: string; active: boolean; onClick: () => void; title: string }) {
  return (
    <button type="button" title={title} onClick={onClick} className={`box-border w-[36px] shrink-0 h-[36px] flex flex-row gap-0 justify-center items-center ${active ? 'bg-[#DCE6D6]' : ''} rounded-[13px]`}>
      <I d={d} fill={active ? '#161B18' : '#F2F1EA'} cls="w-[18px] shrink-0 h-[18px]" />
    </button>
  );
}

/** The level-driven bars of the "Speaking" badge. */
function SpeakingBars({ bg, bar, level }: { bg: string; bar: string; level: number }) {
  const h = [8, 13, 6].map((x, i) => Math.max(4, Math.round(x * (0.5 + level * (0.8 + 0.4 * Math.sin(Date.now() / 120 + i * 2))))));
  return (
    <div className={`box-border w-[28px] h-[28px] absolute left-[248px] top-[12px] flex flex-row gap-[2.5px] justify-center items-center ${bg} rounded-[14px] [z-index:2]`}>
      {h.map((x, i) => <div key={i} className={`box-border w-[3px] shrink-0 ${bar} rounded-[1.5px]`} style={{ height: x }} />)}
    </div>
  );
}

function Thumbs({ doc, page }: { doc?: Doc; page: number }) {
  const [urls, setUrls] = useState<Record<number, string>>({});
  useEffect(() => {
    if (!doc) return;
    let alive = true;
    doc.pages.forEach((p) => void pageThumb(doc, p.n, 184).then((u) => { if (alive) setUrls((m) => ({ ...m, [p.n]: u })); }));
    return () => { alive = false; };
  }, [doc]);
  const list: [number, string][] = (doc?.pages ?? []).map((p) => [p.n, urls[p.n] ?? '']);
  useEffect(() => { document.querySelector(`[data-thumb="${page}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [page]);
  return (
    <div className="box-border w-[112px] shrink-0 h-full flex flex-col gap-[6px] justify-start items-start overflow-hidden overflow-y-auto [scrollbar-width:none]">
      {list.map(([n, url]) => {
        const here = n === page;
        return (
          <button type="button" key={n} data-thumb={n} onClick={() => call.set({ surface: 'deck', page: n })} className={`box-border w-full h-fit shrink-0 flex flex-col gap-[5px] p-[6px_10px] justify-start items-center ${here ? 'bg-[#343E37]' : ''} rounded-[12px]`}>
            <div className="box-border w-[92px] h-[52px] shrink-0 flex flex-row gap-0 justify-start items-start bg-no-repeat bg-cover bg-center rounded-[4px] bg-[#2E3631]" style={url ? { backgroundImage: `url('${url}')` } : undefined} />
            <div className={`text-[11px]/[normal] box-border ${here ? 'text-[#F2F1EA] font-semibold' : 'text-[#A7B1A6] font-normal'} font-[Inter,system-ui,sans-serif] text-left [white-space:nowrap]`}>{n}</div>
          </button>
        );
      })}
    </div>
  );
}

function PenTag({ name, color, pill, text }: { name: string; color: string; pill: string; text: string }) {
  return (
    <div className="box-border w-fit h-fit flex flex-row gap-[4px] justify-start items-center">
      <I d={P.pen} fill={color} cls="w-[14px] shrink-0 h-[14px]" />
      <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-0 p-[2px_7px] justify-start items-start rounded-[8px]" style={{ background: pill }}>
        <div className="text-[11px]/[normal] box-border font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]" style={{ color: text }}>{name}</div>
      </div>
    </div>
  );
}

export default function Call() {
  const published = useApp((s) => s.published);
  const { doc } = useCallRuntime({ mode: 'exam', activity: published, who: { ...student, role: 'student' }, onEnd: () => go('/student/done') });
  const clock = useTick();
  const status = useCall((s) => s.status);
  const error = useCall((s) => s.error);
  const examinerState = useCall((s) => s.examiner);
  const micLevel = useCall((s) => s.micLevel);
  const muted = useCall((s) => s.muted);
  const captionsOn = useCall((s) => s.captionsOn);
  const captions = useCall((s) => s.captions);
  const questions = useCall((s) => s.questions);
  const page = useCall((s) => s.page);
  const pen = useCall((s) => s.pen);
  const hand = useCall((s) => s.hand);
  const marks = useCall((s) => s.marks);
  const rejoinBy = useCall((s) => s.rejoinBy);
  const [leaving, setLeaving] = useState(false);
  const [moment, setMoment] = useState(false);
  const [menu, setMenu] = useState<'more' | 'rules' | null>(null);

  const owner = published.owner.short;
  const reconnecting = status === 'reconnecting';
  const total = doc?.pages.length ?? 0;
  const shownPage = page;
  const qList = questions;
  const currentQ = qList.findIndex((q) => q.status === 'current');
  const examinerSpeaking = examinerState === 'speaking' && !reconnecting;
  const youSpeaking = !reconnecting && !muted && micLevel > 0.12 && !examinerSpeaking;
  const last = captions[captions.length - 1];
  const caption = last;
  const connecting = status === 'connecting' || status === 'idle';
  const annotating = pen !== 'off';
  const mine = marks.filter((m) => m.author === 'student' && m.surface === `deck:${page}`);
  const lastMine = mine[mine.length - 1];
  const rejoinLeft = rejoinBy ? Math.max(0, rejoinBy - Date.now()) : 0;

  const leave = async () => { setLeaving(false); await endCall('left'); go('/student/done'); };
  const toggleMoment = () => {
    const on = !moment;
    setMoment(on);
    if (on) examinerStop();
  };

  return (
    <div id="screen" className="box-border w-screen h-screen shrink-0 flex flex-col gap-[10px] p-[0px_16px_12px_16px] justify-start items-start bg-[#161B18] rounded-[14px] overflow-hidden relative">
      <div className="box-border w-full h-[44px] shrink-0 flex flex-row gap-0 justify-between items-center">
        <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[22px] justify-start items-center">
          <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[7px] justify-start items-start">
            <div className="box-border w-[11px] shrink-0 h-[11px] bg-[#FF5F57] rounded-[50%]" />
            <div className="box-border w-[11px] shrink-0 h-[11px] bg-[#FEBC2E] rounded-[50%]" />
            <div className="box-border w-[11px] shrink-0 h-[11px] bg-[#28C840] rounded-[50%]" />
          </div>
          <div className="text-[13px]/[normal] box-border text-[#E9ECE6] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
            {course.code.replace(' ', '')} · {published.title}
          </div>
        </div>
        <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[7px] justify-start items-center">
          {reconnecting || hand
            ? <I d={ICON.pauseCircle} fill="#A7B1A6" cls="w-[16px] shrink-0 h-[16px]" />
            : <I d={P.record} fill="#E5574A" cls="w-[16px] shrink-0 h-[16px]" />}
          <div className="text-[12.5px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
            {reconnecting ? 'Paused · recording resumes when you’re back' : hand ? 'Paused · you asked for a person' : `Recorded for ${owner} · your voice and drawings`}
          </div>
        </div>
      </div>

      <div className="box-border w-full [flex:1_1_0] flex flex-row gap-[12px] justify-start items-start min-h-0">
        <div className="box-border [flex:1_1_0] h-full flex flex-col gap-[8px] p-[12px_14px_14px_14px] justify-start items-start bg-[#1F2521] rounded-[20px] relative min-w-0">
          <div className={`box-border w-full h-[32px] shrink-0 ${reconnecting ? 'opacity-[0.4]' : ''} flex flex-row gap-0 justify-between items-center relative [z-index:0]`}>
            <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[8px] p-[0px_4px] justify-start items-center">
              <DarkMark cls="w-[16px] shrink-0 h-[16px]" fill="#8FC4A3" />
              <div className="text-[13px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">Examiner is presenting</div>
              <div className="text-[13px]/[normal] box-border text-[#E9ECE6] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">{doc?.name ?? published.brings.documentName ?? ''}</div>
            </div>
            <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[14px] p-[0px_6px] justify-start items-center">
              <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[5px] justify-start items-center">
                <I d={P.pen} fill="#8FC4A3" cls="w-[14px] shrink-0 h-[14px]" />
                <div className="text-[12.5px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">Examiner</div>
              </div>
              <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[5px] justify-start items-center">
                <I d={P.pen} fill="#E5574A" cls="w-[14px] shrink-0 h-[14px]" />
                <div className="text-[12.5px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">You</div>
              </div>
            </div>
          </div>
          <div className={`box-border w-full [flex:1_1_0] ${reconnecting ? 'opacity-[0.25]' : ''} flex flex-row gap-[14px] justify-start items-start relative [z-index:1] min-h-0`}>
            <Thumbs doc={doc} page={shownPage} />
            <div className="box-border [flex:1_1_0] h-full flex flex-col gap-[16px] justify-center items-center min-w-0">
              {annotating && (
                <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[2px] p-[5px] justify-start items-center bg-[#2E3631] rounded-[18px]">
                  <Tool name="Spotlight" title="Point without drawing" d={P.spotlight} active={pen === 'pointer'} onClick={() => call.set({ pen: 'pointer' })} />
                  <Tool name="Pen" title="Pen" d={P.pen} active={pen === 'pen'} onClick={() => call.set({ pen: 'pen' })} />
                  <Tool name="Highlighter" title="Highlighter" d={P.highlighter} active={pen === 'highlighter'} onClick={() => call.set({ pen: 'highlighter' })} />
                  <Tool name="Text" title="Type on the slide" d={P.text} active={pen === 'text'} onClick={() => call.set({ pen: 'text' })} />
                  <Tool name="Undo" title="Undo your last mark" d={P.undo} active={false} onClick={() => call.set((s) => { const i = s.marks.map((m) => m.author).lastIndexOf('student'); return i < 0 ? {} : { marks: s.marks.filter((_, k) => k !== i) }; })} />
                  <div className="box-border w-[36px] shrink-0 h-[36px] flex flex-row gap-0 justify-center items-center">
                    <div className="box-border w-[16px] shrink-0 h-[16px] bg-[#D64B3B] rounded-[50%]" />
                  </div>
                  <button type="button" onClick={() => call.set({ pen: 'off' })} className="box-border w-fit shrink-0 h-[36px] flex flex-row gap-0 p-[0px_12px_0px_8px] justify-start items-center">
                    <div className="text-[13px]/[normal] box-border text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Done</div>
                  </button>
                </div>
              )}
              {(
                <div className="box-border w-full [flex:1_1_0] min-h-0 flex items-center justify-center">
                  {doc ? (
                    <DeckStage doc={doc} theme={darkInk} author="student" slideClass="rounded-[8px] overflow-hidden" cursorLabel={<PenTag name="Examiner" color="#2C6B57" pill="#104B3B" text="#F2F1EA" />}>
                      {lastMine?.points && (() => {
                        const info = doc.pages[page - 1];
                        const xs = lastMine.points.map((p) => p[0]), ys = lastMine.points.map((p) => p[1]);
                        return <div className="absolute pointer-events-none [z-index:3]" style={{ left: `${(Math.min(...xs) / info.width) * 100}%`, top: `${((Math.max(...ys) + 12) / info.height) * 100}%` }}><PenTag name={student.name} color="#D64B3B" pill="#D64B3B" text="#FFFFFF" /></div>;
                      })()}
                    </DeckStage>
                  ) : <div className="text-[13px] text-[#A7B1A6] font-[Inter,system-ui,sans-serif]">{connecting ? 'Opening your deck…' : ''}</div>}
                </div>
              )}
              <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[14px] p-[8px_14px] justify-start items-center bg-[#2E3631] rounded-[18px]">
                <button type="button" title="Previous slide" onClick={() => page > 1 && call.set({ surface: 'deck', page: page - 1 })}><I d={P.prev} fill="#A7B1A6" cls="w-[18px] shrink-0 h-[18px]" /></button>
                <div className="text-[13px]/[normal] box-border text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">{shownPage} / {total}</div>
                <button type="button" title="Next slide" onClick={() => page < total && call.set({ surface: 'deck', page: page + 1 })}><I d={P.next} fill="#A7B1A6" cls="w-[18px] shrink-0 h-[18px]" /></button>
                <div className="box-border w-[1px] shrink-0 h-[16px] bg-[#00000000]" />
                <I d={P.minus} fill="#A7B1A6" cls="w-[16px] shrink-0 h-[16px]" />
                <div className="text-[13px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">Fit</div>
                <I d={P.plus} fill="#A7B1A6" cls="w-[16px] shrink-0 h-[16px]" />
              </div>
            </div>
          </div>
          {reconnecting && (
            <div className="box-border w-full h-full absolute left-0 top-0 flex flex-col gap-[14px] justify-center items-center bg-[#1F2521D9] rounded-[20px] [z-index:2]">
              <div className="box-border w-[60px] h-[60px] shrink-0 flex flex-row gap-0 justify-center items-center bg-[#2E3631] rounded-[30px]">
                <I d={ICON.wifiOff} fill="#F2F1EA" cls="w-[28px] shrink-0 h-[28px]" />
              </div>
              <div className="text-[22px]/[normal] box-border text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Connection lost</div>
              <div className="text-[15px]/[22px] box-border w-[420px] text-[#C9D1C4] font-[Inter,system-ui,sans-serif] font-normal text-center">
                {error && /could not|failed|unexpected/i.test(error) ? `Still trying. The clock stopped at ${formatClock(clock)}, and everything you said is saved.` : `Reconnecting. The clock stopped at ${formatClock(clock)}, and everything you said is saved.`}
              </div>
              <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[12px] p-[8px_0px_0px_0px] justify-start items-center">
                <button type="button" onClick={() => void reconnect(savedDevices().micId)} className="box-border w-fit shrink-0 h-fit flex flex-row gap-0 p-[10px_20px] justify-start items-start bg-[#F2F1EA] rounded-[20px]">
                  <div className="text-[14px]/[normal] box-border text-[#161B18] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Try again</div>
                </button>
                <div className="text-[13.5px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">Rejoin within {formatClock(rejoinLeft)}</div>
              </div>
            </div>
          )}
        </div>

        <div className="box-border w-[288px] shrink-0 h-full flex flex-col gap-[12px] justify-start items-start">
          <div className={`box-border w-full h-[196px] shrink-0 ${reconnecting ? 'opacity-[0.5]' : ''} flex flex-col gap-0 justify-center items-center bg-[#262D28] rounded-[20px] relative`}>
            <div className="box-border w-[104px] h-[104px] shrink-0 relative [z-index:0]">
              {examinerSpeaking && <div className="box-border w-[104px] h-[104px] absolute left-0 top-0 [outline:3px_solid_#8FC4A3] [outline-offset:-1.5px] rounded-[50%] [z-index:0]" />}
              <div className="box-border w-[86px] h-[86px] absolute left-[9px] top-[9px] flex flex-row gap-0 justify-center items-center bg-[#104B3B] rounded-[43px] [z-index:1]">
                <DarkMark cls="w-[44px] shrink-0 h-[44px]" fill="#E6EBE1" />
              </div>
            </div>
            <div className="box-border w-fit h-fit absolute left-[14px] top-[164px] flex flex-row gap-[6px] justify-start items-center [z-index:1]">
              <div className="text-[13px]/[normal] box-border text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Examiner</div>
              <div className="text-[13px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">for {owner}</div>
            </div>
            {examinerSpeaking && <SpeakingBars bg="bg-[#104B3B]" bar="bg-[#E6EBE1]" level={0.7} />}
            {connecting && <div className="absolute left-[14px] top-[14px] text-[12px] text-[#A7B1A6] font-[Inter,system-ui,sans-serif]">Joining…</div>}
          </div>
          <div className="box-border w-full h-[196px] shrink-0 flex flex-col gap-0 justify-center items-center bg-[#262D28] rounded-[20px] relative">
            <div className="box-border w-[104px] h-[104px] shrink-0 relative [z-index:0]">
              <div className="box-border w-[86px] h-[86px] absolute left-[9px] top-[9px] flex flex-row gap-0 justify-center items-center bg-[#805C43] rounded-[43px] [z-index:0]">
                <div className="text-[28px]/[normal] box-border text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">{student.initials}</div>
              </div>
              {youSpeaking && <div className="box-border w-[104px] h-[104px] absolute left-0 top-0 [outline:3px_solid_#8FC4A3] [outline-offset:-1.5px] rounded-[50%] [z-index:1]" />}
            </div>
            <div className="box-border w-fit h-fit absolute left-[14px] top-[164px] flex flex-row gap-[6px] justify-start items-center [z-index:1]">
              <I d={P.mic} fill="#A7B1A6" cls="w-[14px] shrink-0 h-[14px]" />
              <div className="text-[13px]/[normal] box-border text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">{student.name}</div>
              <div className="text-[13px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">you</div>
            </div>
            {youSpeaking && (<SpeakingBars bg="bg-[#805C43]" bar="bg-[#FCFBF7]" level={micLevel} />)}
          </div>
          <div className="box-border w-full h-fit shrink-0 flex flex-col gap-[2px] p-[10px_0px_0px_0px] justify-start items-start">
            <div className="text-[12px]/[normal] box-border text-[#8B958C] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">{owner}’s questions</div>
            {qList.map((q, i) => q.status === 'done' ? (
              <div key={i} className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[9px_12px] justify-start items-center rounded-[12px]">
                <I d={P.check} fill="#8FC4A3" cls="w-[16px] shrink-0 h-[16px]" />
                <div className="text-[13px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">{q.title}</div>
              </div>
            ) : q.status === 'current' ? (
              <div key={i} className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[9px_12px] justify-start items-center bg-[#262D28] rounded-[12px]">
                <div className="text-[12px]/[normal] box-border w-[16px] shrink-0 text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-semibold text-center">{i + 1}</div>
                <div className="text-[13px]/[normal] box-border text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">{q.title}</div>
              </div>
            ) : (
              <div key={i} className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[9px_12px] justify-start items-center rounded-[12px]">
                <div className="text-[12px]/[normal] box-border w-[16px] shrink-0 text-[#6E786F] font-[Inter,system-ui,sans-serif] font-semibold text-center">{i + 1}</div>
                <div className="text-[13px]/[normal] box-border text-[#6E786F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">{q.title}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="box-border w-full h-fit shrink-0 flex flex-row gap-0 p-[2px_0px] justify-center items-start relative [z-index:2] min-h-[60px]">
        <div className="box-border w-[860px] shrink-0 h-fit flex flex-col gap-[6px] justify-start items-start">
          {reconnecting ? (
            <div className="text-[19px]/[27px] box-border w-full text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left">Paused while you reconnect. This doesn’t count against you.</div>
          ) : connecting ? (
            <div className="text-[19px]/[27px] box-border w-full text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left">The examiner is joining…</div>
          ) : status === 'error' ? (
            <div className="text-[19px]/[27px] box-border w-full text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left">{error}</div>
          ) : captionsOn && caption && caption.text.trim() ? (
            <>
              <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[8px] justify-start items-center">
                {caption.who === 'examiner' ? (
                  <div className="box-border w-[22px] shrink-0 h-[22px] flex flex-row gap-0 justify-center items-center bg-[#104B3B] rounded-[11px]"><DarkMark cls="w-[12px] shrink-0 h-[12px]" fill="#E6EBE1" /></div>
                ) : (
                  <div className="box-border w-[22px] shrink-0 h-[22px] flex flex-row gap-0 justify-center items-center bg-[#805C43] rounded-[11px]">
                    <div className="text-[9px]/[normal] box-border text-[#FCFBF7] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">{student.initials}</div>
                  </div>
                )}
                <div className="text-[13px]/[normal] box-border text-[#E9ECE6] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">{caption.who === 'examiner' ? 'Examiner' : 'You'}</div>
              </div>
              <div className="text-[19px]/[27px] box-border w-full text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-normal text-left line-clamp-2">{caption.text.trim()}</div>
            </>
          ) : null}
        </div>
      </div>

      <div className="box-border w-full h-[56px] shrink-0 flex flex-row gap-0 justify-between items-center relative [z-index:3]">
        <div className="box-border w-[300px] shrink-0 h-fit flex flex-row gap-[12px] justify-start items-center">
          <div className="text-[14px]/[normal] box-border text-[#F2F1EA] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">{formatClock(clock)}</div>
          <div className="box-border w-[1px] shrink-0 h-[14px] bg-[#3A443D]" />
          <div className="text-[14px]/[normal] box-border text-[#A7B1A6] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">Question {Math.max(1, currentQ + 1)} of {qList.length}</div>
        </div>
        <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[10px] justify-start items-center">
          <Round name="Mic" title={muted ? 'Unmute' : 'Mute'} on={false} d={P.mic} dim={reconnecting} slash={muted} onClick={() => setMuted(!muted)} />
          <Round name="Captions" title="Captions" on={captionsOn} d={P.cc} dim={reconnecting} onClick={() => call.set({ captionsOn: !captionsOn })} />
          <Round name="One moment" title="One moment: the examiner waits while you think" on={moment} d={P.hand} dim={reconnecting} onClick={toggleMoment} />
          <Round name="Annotate" title="Draw on the slide" on={annotating} d={P.pen} dim={reconnecting} onClick={() => call.set({ pen: pen === 'off' ? 'pen' : 'off' })} />
          <div className="relative">
            <Round name="More" title="More" on={menu === 'more'} d={P.more} dim={reconnecting} onClick={() => setMenu(menu === 'more' ? null : 'more')} />
            {menu === 'more' && (
              <MenuCard>
                <MenuItem onClick={() => { askForPerson(!hand); setMenu(null); }}>{hand ? 'I’m ready to carry on' : 'Ask for a person · the clock pauses'}</MenuItem>
                <MenuItem onClick={() => setMenu('rules')}>{owner}’s rules</MenuItem>
              </MenuCard>
            )}
          </div>
          <button type="button" onClick={() => setLeaving(true)} className={`box-border w-fit shrink-0 h-[46px] ${reconnecting ? 'opacity-[0.35]' : ''} flex flex-row gap-[8px] p-[0px_20px_0px_16px] justify-start items-center bg-[#D64B3B] rounded-[23px]`}>
            <div className="box-border w-[22px] shrink-0 h-[22px] relative">
              <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[22px] h-[22px] [transform:rotate(135deg)] [transform-origin:top_left] absolute left-[26.56px] top-[11px] overflow-visible [z-index:0]"><path d={P.callEnd} fill="#FFFFFF" /></svg>
            </div>
            <div className="text-[14px]/[normal] box-border text-[#FFFFFF] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Leave</div>
          </button>
        </div>
        <div className="box-border w-[300px] shrink-0 h-fit flex flex-row gap-[6px] justify-end items-center">
          <button type="button" title={`${owner}’s rules`} onClick={() => setMenu(menu === 'rules' ? null : 'rules')} className="box-border w-[42px] shrink-0 h-[42px] flex flex-row gap-0 justify-center items-center rounded-[21px]">
            <I d={P.info} fill="#F2F1EA" cls="w-[21px] shrink-0 h-[21px]" />
          </button>
          <div className="box-border w-[42px] shrink-0 h-[42px] flex flex-row gap-0 justify-center items-center rounded-[21px]">
            <I d={P.people} fill="#F2F1EA" cls="w-[21px] shrink-0 h-[21px]" />
          </div>
        </div>
      </div>

      {menu === 'rules' && (
        <Scrim onClose={() => setMenu(null)}>
          <div className="text-[21px]/[normal] box-border text-[#242A27] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">{owner}’s rules</div>
          {['Only your own deck is on screen.', 'No other apps or tabs.', 'Nobody else in the room, and no notes.', 'Working it out on your deck is fine.', 'Ask for a person any time. The clock pauses.', `Your voice, camera, screen and drawings are recorded. Only ${owner} and his TAs see them.`].map((r) => (
            <div key={r} className="text-[14.5px]/[21px] box-border w-full text-[#4A554E] font-[Inter,system-ui,sans-serif] font-normal text-left">{r}</div>
          ))}
          <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[16px_0px_0px_0px] justify-end items-start">
            <DialogButton kind="stay" onClick={() => setMenu(null)}>Close</DialogButton>
          </div>
        </Scrim>
      )}
      {leaving && (
        <Scrim onClose={() => setLeaving(false)}>
          <div className="text-[21px]/[normal] box-border text-[#242A27] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Leave the defence?</div>
          <div className="text-[14.5px]/[21px] box-border w-full text-[#4A554E] font-[Inter,system-ui,sans-serif] font-normal text-left">You only get one try. {owner} gets what you’ve said so far, as it is.</div>
          <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[8px] p-[8px_0px_0px_0px] justify-start items-center">
            <I d={ICON.wifiOff} fill="#687269" cls="w-[16px] shrink-0 h-[16px]" />
            <div className="text-[13px]/[normal] box-border text-[#687269] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">Dropped by accident? You can rejoin for 10 minutes.</div>
          </div>
          <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[16px_0px_0px_0px] justify-end items-start">
            <DialogButton kind="stay" onClick={() => setLeaving(false)}>Stay</DialogButton>
            <DialogButton kind="leave" onClick={() => void leave()}>Leave</DialogButton>
          </div>
        </Scrim>
      )}
    </div>
  );
}

/** The scrim and dialog card for leaving early. */
function Scrim({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div onClick={(e) => e.target === e.currentTarget && onClose()} className="box-border w-full h-full absolute left-0 top-0 flex flex-col gap-0 justify-center items-center bg-[#0B0F0D99] [z-index:4]">
      <div className="box-border w-[440px] h-fit shrink-0 flex flex-col gap-[8px] p-[26px_28px_24px_28px] justify-start items-start bg-[#FCFBF7] rounded-[24px]">{children}</div>
    </div>
  );
}
function DialogButton({ kind, onClick, children }: { kind: 'stay' | 'leave'; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={`box-border w-fit shrink-0 h-fit flex flex-row gap-0 p-[11px_22px] justify-start items-start ${kind === 'stay' ? 'bg-[#F0F1EB]' : 'bg-[#D64B3B]'} rounded-[999px]`}>
      <div className={`text-[14px]/[normal] box-border ${kind === 'stay' ? 'text-[#242A27]' : 'text-[#FFFFFF]'} font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]`}>{children}</div>
    </button>
  );
}
/** A small menu above "More", in the dialog card's colours (composed: no frame for it). */
function MenuCard({ children }: { children: ReactNode }) {
  return <div className="absolute bottom-[56px] left-1/2 -translate-x-1/2 w-[280px] flex flex-col p-[6px] bg-[#FCFBF7] rounded-[18px] [box-shadow:0px_12px_40px_#0B0F0D66] [z-index:5]">{children}</div>;
}
function MenuItem({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className="w-full text-left p-[10px_12px] rounded-[12px] hover:bg-[#F0F1EB] text-[14px]/[normal] text-[#242A27] font-[Inter,system-ui,sans-serif] font-medium">{children}</button>;
}
