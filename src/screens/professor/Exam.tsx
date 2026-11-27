// The professor sits the exam as a student would: the document with the examiner's ink, the shared board, the question
// list, captions. Route #/prof/exam.
// Live: the professor sits their own
// exam as a student; the examiner presents their deck, the pen director circles and numbers what it talks about,
// the board opens when an assumption changes, and both can draw.
import { useEffect, useState, type ReactNode } from 'react';
import { call, formatClockPadded, useCall } from '../../engine/call';
import { app, updateDraft, useApp } from '../../engine/app';
import { endCall, examinerStop, setMuted } from '../../engine/session';
import { planQuestions } from '../../engine/evaluate';
import { activityDoc } from '../../engine/docs';
import { DeckStage } from '../../ui/DeckStage';
import { Board } from '../../ui/Board';
import { CameraVideo, usePreview } from '../../ui/media';
import { lightInk } from '../../ui/ink-theme';
import { trialProfessor } from '../../fixtures';
import { go } from '../../router';
import { useCallRuntime, useTick } from '../useCallRuntime';
import { Mark, Rail, ResearchPreview, Steps } from './chrome';
import { EXAM, BOARD_TOOLS } from './exam-icons';

const VB = '51.43 -908.57 857.14 857.14';
const I = ({ d, fill, cls }: { d: string; fill: string; cls: string }) => (
  <svg viewBox={VB} preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className={`box-border ${cls} overflow-visible`}><path d={d} fill={fill} /></svg>
);
const MarkSvg = ({ fill }: { fill: string }) => <Mark className="box-border w-[14px] shrink-0 h-[12px] flex flex-row gap-0 justify-start items-start" fill={fill} />;
const POINTER = 'M1 1 L1 18 L5.5 13.5 L9 21 L12 19.6 L8.6 12.4 L15 12.4 Z';

/** The live cursor label. */
export function ExaminerCursor() {
  return (
    <div className="box-border w-[110px] h-[44px] relative">
      <svg viewBox="0 0 16 22" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="box-border w-[16px] h-[22px] absolute left-0 top-0 overflow-visible [z-index:0]">
        <path d={POINTER} fill="#1A1916" />
        <path d={POINTER} fill="none" stroke="#FEFDFA" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="box-border w-fit h-fit absolute left-[14px] top-[18px] flex flex-row gap-[5px] p-[4px_9px_4px_7px] justify-start items-center bg-[#1A1916] rounded-[999px] [z-index:1]">
        <div className="box-border w-[12px] shrink-0 h-[11px] flex flex-row gap-0 justify-start items-start"><MarkSvg fill="#FAF9F5" /></div>
        <div className="text-[11.5px]/[normal] box-border text-[#FAF9F5] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Examiner</div>
      </div>
    </div>
  );
}

/** A round call control from EXAM: dark when on, light when off . */
function Round({ name, on, d, onClick, title, slash }: { name: string; on: boolean; d: string; onClick?: () => void; title: string; slash?: boolean }) {
  return (
    <button type="button" title={title} aria-pressed={on} onClick={onClick} className={`box-border w-[46px] shrink-0 h-[46px] flex flex-row gap-0 justify-center items-center ${on ? 'bg-[#1A1916]' : 'bg-[#EFEDE6]'} rounded-[23px] relative`}>
      <I d={d} fill={on ? '#FAF9F5' : '#1A1916'} cls="w-[20px] shrink-0 h-[20px]" />
      {slash && <span className="absolute w-[24px] h-[2px] bg-[#1A1916] rotate-45 rounded-[1px]" />}
    </button>
  );
}

/** E9's floating board tools, also used over a slide while drawing. */
function Tools({ surface }: { surface: 'deck' | 'board' }) {
  const pen = useCall((s) => s.pen);
  const tools: { key: string; active: boolean; title: string; onClick: () => void; disabled?: boolean }[] = [
    { key: 'point', title: 'Point', active: pen === 'pointer' || pen === 'off', onClick: () => call.set({ pen: 'pointer' }) },
    { key: 'pen', title: 'Pen', active: pen === 'pen', onClick: () => call.set({ pen: 'pen' }) },
    { key: 'highlighter', title: 'Highlighter', active: pen === 'highlighter', onClick: () => call.set({ pen: 'highlighter' }) },
    { key: 'arrow', title: 'Back to the slides', active: false, onClick: () => call.set({ surface: 'deck', pen: 'off' }), disabled: surface === 'deck' },
    { key: 'text', title: 'Type', active: pen === 'text', onClick: () => call.set({ pen: 'text' }), disabled: surface === 'board' },
    { key: 'clear', title: 'Remove your marks here', active: false, onClick: () => call.set((s) => ({ marks: s.marks.filter((m) => !(m.author !== 'examiner' && m.surface === (surface === 'board' ? 'board' : `deck:${s.page}`))) })) },
  ];
  return (
    <div className="box-border w-fit h-fit [filter:drop-shadow(0px_4px_8px_#1A191619)] absolute left-1/2 -translate-x-1/2 top-[14px] flex flex-row gap-[2px] p-[5px] justify-start items-center bg-[#FEFDFA] rounded-[999px] [z-index:83]">
      {tools.map((t, i) => (
        <button type="button" key={t.key} title={t.title} disabled={t.disabled} onClick={t.onClick} className={`box-border w-[36px] shrink-0 h-[36px] flex flex-row gap-0 justify-center items-center ${t.active ? 'bg-[#1A1916]' : 'bg-[#00000000]'} rounded-[18px] ${t.disabled ? 'opacity-40' : ''}`}>
          <I d={BOARD_TOOLS[i]} fill={t.active ? '#FAF9F5' : '#4D4943'} cls="w-[17px] shrink-0 h-[17px]" />
        </button>
      ))}
      <div className="box-border w-[1px] shrink-0 h-[20px] flex flex-row gap-0 justify-start items-start bg-[#E7E3DA]" />
      <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-0 p-[0px_10px_0px_8px] justify-start items-start">
        <div className="text-[12.5px]/[normal] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">{surface === 'board' ? 'Shared board' : 'Your deck'}</div>
      </div>
    </div>
  );
}

function Voice({ live }: { live: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => { if (!live) return; const t = setInterval(() => tick((n) => n + 1), 120); return () => clearInterval(t); }, [live]);
  const base = [6, 12, 18, 10, 14, 8];
  return (
    <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[3px] justify-start items-center relative [z-index:1]">
      {base.map((h, i) => <div key={i} className="box-border w-[3px] shrink-0 flex flex-row gap-0 justify-start items-start bg-[#1A1916] rounded-[2px]" style={{ height: live ? Math.max(4, Math.round(h * (0.45 + 0.55 * Math.abs(Math.sin(Date.now() / 160 + i * 1.3))))) : Math.max(3, Math.round(h * 0.3)) }} />)}
    </div>
  );
}

export default function Exam() {
  const draft = useApp((s) => s.draft);
  const [ready, setReady] = useState(draft.questions.length > 0);
  useEffect(() => {
    if (ready) return;
    (async () => { const doc = await activityDoc(app.get().draft); updateDraft({ questions: await planQuestions(app.get().draft, doc) }); setReady(true); })();
  }, [ready]);
  if (!ready) return <ExamFrame preparing />;
  return <ExamLive />;
}

function ExamLive() {
  const draft = useApp((s) => s.draft);
  const { doc } = useCallRuntime({ mode: 'exam', activity: draft, who: { ...trialProfessor, role: 'trial' }, onEnd: () => go('/prof/review') });
  return <ExamFrame doc={doc} />;
}

function ExamFrame({ doc, preparing = false }: { doc?: Awaited<ReturnType<typeof activityDoc>>; preparing?: boolean }) {
  const draft = useApp((s) => s.draft);
  const clock = useTick();
  const status = useCall((s) => s.status);
  const error = useCall((s) => s.error);
  const examiner = useCall((s) => s.examiner);
  const muted = useCall((s) => s.muted);
  const captionsOn = useCall((s) => s.captionsOn);
  const captions = useCall((s) => s.captions);
  const questions = useCall((s) => s.questions);
  const page = useCall((s) => s.page);
  const surface = useCall((s) => s.surface);
  const pen = useCall((s) => s.pen);
  const [camera, setCamera] = useState(true);
  const [moment, setMoment] = useState(false);
  const [showQuestions, setShowQuestions] = useState(true);
  const { stream } = usePreview({ camera, mic: false });

  const qList = questions;
  const currentQ = qList.findIndex((q) => q.status === 'current');
  const onBoard = surface === 'board';
  const lastExaminer = [...captions].reverse().find((c) => c.who === 'examiner' && c.text.trim());
  const lastParticipant = [...captions].reverse().find((c) => c.who !== 'examiner' && c.text.trim());
  const participantNewer = lastParticipant && (!lastExaminer || lastParticipant.at >= lastExaminer.at);
  const youSaid = participantNewer || captions.indexOf(lastParticipant!) === captions.length - 2 ? lastParticipant?.text.trim() : undefined;
  const now = preparing ? 'Getting your questions ready…' : status === 'connecting' || status === 'idle' ? 'The examiner is joining…' : status === 'error' || status === 'reconnecting' ? (error ?? 'The connection dropped. Reconnecting…') : lastExaminer?.text.trim() ?? '';
  const leave = async () => { await endCall('finished'); go('/prof/review'); };

  return (
    <div id="screen" className="box-border w-screen h-screen shrink-0 [box-shadow:0px_30px_70px_#1A19162E] flex flex-row gap-[10px] p-[10px_10px_10px_0px] justify-start items-start bg-[#F2F0EA] rounded-[18px] overflow-hidden">
      <Rail />
      <div className="box-border [flex:1_1_0] h-full flex flex-row gap-[10px] justify-start items-start min-w-0">
        <div className="box-border [flex:1_1_0] h-full flex flex-col gap-0 justify-start items-start bg-[#FEFDFA] rounded-[22px] overflow-hidden min-w-0">
          <div className="box-border w-full h-[60px] shrink-0 flex flex-row gap-[10px] p-[0px_20px] justify-start items-center">
            <div className="box-border [flex:1_1_0] h-fit flex flex-row gap-[10px] justify-start items-center">
              <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[7px] p-[6px_12px_6px_10px] justify-start items-center bg-[#EFEDE6] rounded-[999px]">
                <I d={EXAM.time} fill="#1A1916" cls="w-[15px] shrink-0 h-[15px]" />
                <div className="text-[12.5px]/[normal] box-border text-[#1A1916] font-['JetBrains_Mono',system-ui,sans-serif] font-medium text-left [white-space:nowrap]">{formatClockPadded(clock)}</div>
              </div>
              <div className="text-[14px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Trial · {draft.title}</div>
            </div>
            <Steps current={2} />
            <ResearchPreview />
          </div>
          <div className="box-border w-full [flex:1_1_0] flex flex-row gap-[14px] p-[0px_20px] justify-start items-start min-h-0">
            <div className="box-border [flex:1_1_0] h-full flex flex-col gap-[12px] justify-start items-start min-w-0">
              {onBoard ? (
                <div className="box-border w-full [flex:1_1_0] flex flex-col gap-[14px] p-[12px] justify-center items-center bg-[#EFEDE6] rounded-[28px] overflow-hidden min-h-0">
                  {<Board theme={lightInk} author="professor" cursorLabel={<ExaminerCursor />} toolbar={<Tools surface="board" />} />}
                </div>
              ) : (
                <div className="box-border w-full [flex:1_1_0] flex flex-col gap-[14px] justify-center items-center bg-[#EFEDE6] rounded-[28px] overflow-hidden relative min-h-0">
                  <div className="box-border w-fit h-fit absolute left-[16px] top-[16px] flex flex-row gap-[7px] p-[6px_12px_6px_10px] justify-start items-center bg-[#FEFDFA] rounded-[999px] [z-index:0]">
                    <I d={EXAM.presenting} fill="#1A1916" cls="w-[15px] shrink-0 h-[15px]" />
                    <div className="text-[13px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">
                      {doc ? `Your deck · slide ${page} of ${doc.pages.length}` : draft.brings.kind === 'talk' ? 'Just talking' : 'Your deck'}
                    </div>
                  </div>
                  {doc ? (
                    <div className="box-border w-full h-full p-[64px_40px_40px_40px] [z-index:1]">
                      <DeckStage doc={doc} theme={lightInk} author="professor" slideClass="[filter:drop-shadow(0px_8px_15px_#1A191614)] bg-[#FFFFFF] rounded-[14px] overflow-hidden" cursorLabel={<ExaminerCursor />} />
                    </div>
                  ) : null}
                  {pen !== 'off' && doc && <Tools surface="deck" />}
                </div>
              )}
              <div className="box-border w-full h-fit shrink-0 flex flex-col gap-[6px] p-[14px_20px] justify-start items-start bg-[#FAF9F5] rounded-[22px]">
                {captionsOn && youSaid && (
                  <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] justify-start items-center">
                    <div className="text-[12.5px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">You</div>
                    <div className="text-[13.5px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap] overflow-hidden text-ellipsis min-w-0">{youSaid}</div>
                  </div>
                )}
                <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[8px] justify-start items-center">
                  <div className="box-border w-[16px] shrink-0 h-[14px] flex flex-row gap-0 justify-start items-start"><MarkSvg fill="#1A1916" /></div>
                  <div className="text-[12.5px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Examiner</div>
                </div>
                <div className="text-[22px]/[29px] box-border w-full text-[#1A1916] font-[Newsreader,system-ui,sans-serif] font-normal text-left line-clamp-2 min-h-[29px]">{captionsOn ? now : ''}</div>
              </div>
            </div>
            <div className="box-border w-[290px] shrink-0 h-full flex flex-col gap-[10px] justify-start items-start">
              <div className="box-border w-full h-[168px] shrink-0 flex flex-col gap-[10px] justify-center items-center bg-[#EFEDE6] rounded-[22px] relative">
                <div className="box-border w-[96px] h-[96px] shrink-0 relative [z-index:0]">
                  <div className={`box-border w-[96px] h-[96px] absolute left-0 top-0 bg-[#1A191612] rounded-[50%] [z-index:0] ${examiner === 'speaking' ? 'animate-pulse' : ''}`} />
                  <div className="box-border w-[70px] h-[70px] absolute left-[13px] top-[13px] bg-[#FEFDFA] rounded-[50%] [z-index:1]" />
                  <div className="box-border w-[38px] h-[34px] absolute left-[29px] top-[31px] flex flex-row gap-0 justify-start items-start [z-index:2]"><MarkSvg fill="#1A1916" /></div>
                </div>
                <Voice live={examiner === 'speaking'} />
                <div className="box-border w-fit h-fit absolute left-[12px] top-[12px] flex flex-row gap-[6px] p-[4px_10px_4px_8px] justify-start items-center bg-[#FEFDFA] rounded-[999px] [z-index:2]">
                  <div className="box-border w-[14px] shrink-0 h-[12px] flex flex-row gap-0 justify-start items-start"><MarkSvg fill="#1A1916" /></div>
                  <div className="text-[12px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Examiner</div>
                </div>
              </div>
              <div className={`box-border w-full h-[168px] shrink-0 flex flex-col gap-0 p-[12px] justify-end items-start bg-[#1A1916] bg-no-repeat bg-cover bg-center rounded-[22px] overflow-hidden relative`}>
                {camera && <CameraVideo stream={stream} />}
                <div className="box-border w-fit h-fit shrink-0 flex flex-row gap-[6px] p-[4px_10px_4px_8px] justify-start items-center bg-[#FEFDFA] rounded-[999px] relative">
                  <I d={EXAM.youMic} fill="#1A1916" cls="w-[13px] shrink-0 h-[13px]" />
                  <div className="text-[12px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">You</div>
                </div>
              </div>
              {showQuestions && (
                <div className="box-border w-full [flex:1_1_0] flex flex-col gap-[2px] p-[14px_12px] justify-start items-start bg-[#FAF9F5] rounded-[22px] min-h-0 overflow-y-auto">
                  <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] p-[0px_6px_8px_6px] justify-start items-center">
                    <I d={EXAM.questionsHead} fill="#4D4943" cls="w-[16px] shrink-0 h-[16px]" />
                    <div className="text-[13px]/[normal] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">The questions</div>
                    <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
                    <div className="text-[12px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">{Math.max(1, currentQ + 1)} of {qList.length}</div>
                  </div>
                  {qList.map((q, i) => (
                    <div key={i} className={`box-border w-full h-fit shrink-0 flex flex-row gap-[9px] p-[8px] justify-start items-center ${q.status === 'current' ? 'bg-[#FEFDFA]' : ''} rounded-[12px]`}>
                      <I d={q.status === 'done' ? EXAM.qDone : q.status === 'current' ? EXAM.qCurrent : EXAM.qTodo} fill={q.status === 'todo' ? '#8C867C' : '#1A1916'} cls="w-[16px] shrink-0 h-[16px]" />
                      <div className={`text-[13.5px]/[normal] box-border ${q.status === 'done' ? 'text-[#6F695F] font-normal' : q.status === 'current' ? 'text-[#1A1916] font-semibold' : 'text-[#1A1916] font-normal'} font-[Inter,system-ui,sans-serif] text-left [white-space:nowrap] overflow-hidden text-ellipsis min-w-0`}>{q.title}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="box-border w-full h-[76px] shrink-0 flex flex-row gap-[10px] p-[0px_20px] justify-start items-center">
            <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[7px] p-[10px_14px] justify-start items-center bg-[#EFEDE6] rounded-[999px]">
              <I d={EXAM.question} fill="#4D4943" cls="w-[16px] shrink-0 h-[16px]" />
              <div className="text-[13.5px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">Question {Math.max(1, currentQ + 1)} of {qList.length}</div>
            </div>
            <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
            <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[10px] justify-start items-center">
              <Round name="Mic" title={muted ? 'Unmute' : 'Mute'} on={!muted} slash={muted} d={EXAM.mic} onClick={() => setMuted(!muted)} />
              <Round name="Camera" title="Camera" on={camera} slash={!camera} d={EXAM.camera} onClick={() => setCamera(!camera)} />
              <Round name="Draw" title="Draw" on={pen !== 'off'} d={EXAM.draw} onClick={() => call.set({ pen: pen === 'off' ? 'pen' : 'off' })} />
              <Round name="One moment" title="One moment: the examiner waits while you think" on={moment} d={EXAM.moment} onClick={() => { setMoment(!moment); if (!moment) examinerStop(); }} />
              <Round name="Captions" title="Captions" on={false} slash={!captionsOn} d={EXAM.cc} onClick={() => call.set({ captionsOn: !captionsOn })} />
              <button type="button" onClick={() => void leave()} className="box-border w-fit shrink-0 h-[46px] flex flex-row gap-[8px] p-[0px_18px] justify-start items-center bg-[#F6E3E0] rounded-[999px]">
                <I d={EXAM.leave} fill="#B4432A" cls="w-[17px] shrink-0 h-[17px]" />
                <div className="text-[14px]/[normal] box-border text-[#B4432A] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">Leave</div>
              </button>
            </div>
            <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
            <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[8px] justify-start items-center">
              <Round name="Questions" title="The questions" on={showQuestions} d={EXAM.panelQuestions} onClick={() => setShowQuestions(!showQuestions)} />
              <Round name="People" title="People" on={false} d={EXAM.people} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
