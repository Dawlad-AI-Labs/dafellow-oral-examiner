// Review the trial: the recording with its moments on the timeline, the stage replaying the call at the playhead
// (the real slide and ink, or the board), and the evaluation as suggestions the professor agrees with or changes.
// Every suggestion links to timestamped evidence. Nothing counts until Approve. Route #/prof/review.
import { useEffect, useRef, useState } from 'react';
import { go } from '../../router';
import { app, useApp, saveAttempt, updateDraft } from '../../engine/app';
import { activityDoc } from '../../engine/docs';
import { evaluateAttempt } from '../../engine/evaluate';
import { recordingUrl } from '../../engine/recorder';
import { call, formatClockPadded } from '../../engine/call';
import { emptyBoard } from '../../engine/board';
import type { Doc } from '../../engine/document';
import type { Attempt, CriterionVerdict, Evaluation } from '../../engine/records';
import { DeckStage } from '../../ui/DeckStage';
import { Board } from '../../ui/Board';
import { lightInk } from '../../ui/ink-theme';
import { course } from '../../fixtures';
import { Rail, Steps, ResearchPreview, Mark, Icon } from './chrome';

/** Icon paths. */
const P = {
  back: 'M312-454l187 187q8 8 8 18t-8 19-19 8-18-8l-227-228q-5-5-8-10t-2-12 2-12q3-6 7-10l228-228q8-8 19-8t18 8 8 18-8 19l-187 187h410q11 0 19 7t7 19-7 18q-8 8-19 8z',
  play: 'M334-239v-482q0-8 4-13t10-10 13-3 13 5l360 240q6 4 9 10t3 12-3 12-9 10l-360 240q-6 4-13 5t-13-3-10-10-4-13z',
  quote: 'M116-430q0-36 10-66t30-58l103-153q16-25 43-39t56-14q15 0 29 5t28 10q22 13 28 37t-8 45l-74 109q35 19 56 51t21 73q0 72-45 118t-116 46-116-46-45-118z m396 0q0-36 10-66t30-58l103-153q17-25 43-39t57-14q15 0 29 5t28 10q21 13 28 37t-8 45l-74 109q35 19 55 51t21 73q0 72-45 118t-116 46-116-46-45-118z m-126 0q0-32-20-54t-50-32q-14-3-19-16t3-23l93-137q1-1 1-3t-2-3q-23-13-49-8t-41 28l-103 150q-16 23-23 46t-8 52q0 48 31 80t78 32 78-32 31-80z m396 0q0-32-20-54t-50-32q-14-3-19-15t3-24l94-137q1-1 0-3t-2-3q-23-13-49-8t-40 28l-103 150q-17 23-24 46t-8 52q0 48 31 80t78 32 78-32 31-80z',
  warning: 'M275-154q-55 0-84-4t-45-15q-17-13-28-30t-12-39q-2-18 10-47t38-76l206-372q28-50 45-75t35-33 40-9 40 9q18 8 35 33t45 75l206 372q27 48 38 76t10 47q-1 21-12 39t-28 30-45 15-84 4z m0-52h410q41 0 65 1t35-9q7-6 12-14t6-18q2-14-9-36t-33-58l-207-372q-21-37-31-59t-25-29q-9-4-18-4t-18 4q-14 7-25 29t-31 59l-207 372q-21 37-33 58t-9 36q1 11 6 18t12 14q11 9 35 9t65-1z m179-223v-167q0-10 8-18t18-8 18 8 8 18v167q0 11-8 19t-18 7-18-7q-8-8-8-19z m26 156q-16 0-27-12t-12-27 12-27q11-12 27-12t27 12 12 27-12 27q-11 12-27 12z',
  pen: 'M204-158h-9q-13 0-23-9t-9-23v-9q0-60 22-113t63-95l334-339-26-27q-6-6-14-9t-16-4-16 4q-8 3-15 10l-143 143q-8 7-18 7t-18-8-8-18 8-19l143-141q14-15 31-22t36-8 35 8q18 7 32 22l29 29q13-9 28-13t31-4q49 0 82 33t33 81q0 23-9 44t-24 37l-352 358q-43 41-96 63t-111 22z m250-383l89 89 183-185q9-9 13-21t5-24q0-27-18-45t-45-18q-12 0-24 5t-20 13z m-238 330q44-2 86-20t72-49l134-135-90-90-133 136q-32 31-49 71t-20 87z',
  playOutline: 'M386-288l288-192-288-192z m-52 49v-482q0-8 4-13t10-10 13-3 13 5l360 240q6 4 9 10t3 12-3 12-9 10l-360 240q-6 4-13 5t-13-3-10-10-4-13z',
  fx: 'M239-154q-34 0-58-24t-25-55q0-19 11-32t29-13q16 0 26 10t10 25q0 9-4 18t-12 15q4 2 8 4t11 1q18 1 28-13t17-44l62-300h-62q-11 0-19-8t-7-18 7-18q8-8 19-8h72l21-101q8-44 32-67t57-24 58 24q25 23 25 54 0 20-11 33t-29 13q-16 0-26-10t-10-24q0-9 4-18t12-15q-3-3-8-5t-12-1q-16-1-26 12t-15 38l-19 91h131q11 0 19 8t7 18-6 17-16 8h-18l74 90 75-90h-19q-10-1-16-8t-6-17 8-18 18-8h120q11 0 19 8t7 18-7 18q-8 8-19 8h-37l-109 130 109 130h37q11 0 19 8t7 18-7 18q-8 8-19 8h-120q-11 0-18-8t-8-18 6-17 16-8h19l-75-90-74 90h18q10 1 16 8t6 17-7 18-19 8h-120q-11 0-18-8t-8-18 8-18q7-8 18-8h39l107-130-107-130h-61l-64 314q-9 45-34 70t-57 24z',
  help: 'M453-116q-70 0-131-26t-108-72q-45-46-72-108t-26-131v-54q0-70 26-132t72-107 108-72 131-26h55q70 0 132 26t107 72 72 107 26 132v54q0 70-26 131t-72 108q-46 45-107 72t-132 26z m0-52h55q118 0 202-83t83-202v-54q0-118-83-202t-202-83h-55q-118 0-202 83t-83 202v54q0 118 83 202t202 83z m27-117q-16 0-26-10t-11-27 11-27q10-10 26-10t27 10 11 27-11 27-27 10z m2-364q-22 0-40 10t-31 26q-7 8-15 12t-16 0q-11-4-14-15t4-20q18-28 48-43t68-15q46 0 79 27t33 72q0 27-13 51t-35 42q-17 14-31 31t-15 37q0 10-8 17t-17 7q-11 0-18-6t-7-18q1-29 19-53t39-45q15-13 25-29t11-34q0-25-16-40t-50-14z',
  person: 'M141-116q-10 0-17-7t-8-19v-37q0-62 19-96t54-55q30-18 71-29t87-32q15-7 24-18t9-24q0-6-2-12t-6-10q-21-25-34-55t-13-69v-100q0-69 45-117t110-48 109 48 45 117v100q0 39-13 70t-35 55q-3 4-5 10t-1 11q0 13 9 24t25 18q47 20 87 32t70 30q33 22 53 55t20 95v37q0 11-7 19t-19 7-18-7q-8-8-8-19v-37q0-43-12-67t-37-38q-29-17-67-28t-82-32q-31-13-49-37t-17-52q0-16 4-31t15-27q15-17 25-39t10-48v-101q0-47-30-80t-72-33-73 33-30 80v101q0 26 10 48t25 38q10 13 15 28t5 31q0 27-17 52t-48 38q-44 19-83 30t-67 28q-25 14-37 38t-12 68v37q0 11-8 19t-19 7z',
  clock: 'M506-506v-188q0-11-7-19t-19-7-18 7q-8 8-8 19v197q0 7 3 13t7 10l139 139q8 8 18 8t19-9 9-19-9-18z m-26 390q-75 0-141-28t-116-79q-50-49-79-116t-28-141q0-76 28-142t79-116q49-49 116-78t141-28q76 0 142 29t116 77q49 50 77 116t29 142-28 141q-29 67-78 116t-116 79q-66 28-142 28z m0-52q130 0 221-92t91-220q0-130-91-221t-221-91-220 91q-92 91-92 221t92 220q91 92 220 92z',
  checklist: 'M237-311l152-152q8-8 18-9t19 8 8 19-8 19l-166 166q-9 10-22 10t-23-10l-81-82q-9-8-8-18t8-18 18-8 19 9z m1-297l151-151q8-8 18-9t19 8 8 19-8 19l-166 165q-9 10-22 10t-23-10l-81-82q-9-8-8-18t9-18 18-9 19 9z m316 302q-11 0-18-7t-8-18 8-19q7-8 18-8h264q11 0 19 8t7 18-7 19q-8 7-19 7z m0-296q-11 0-18-8t-8-18 8-19q7-7 18-7h264q11 0 19 7t7 18-7 19q-8 8-19 8z',
  chevronDown: 'M458-369l-186-186q-8-8-8-18t9-19 19-8 18 8l170 171 171-171q8-8 18-8t19 9 9 19-9 18l-186 185q-4 5-10 7t-12 2-12-2-10-7z',
  checkCircle: 'M480-116q-75 0-141-28t-116-79-79-116-28-141 28-142q29-65 79-115t116-79 141-28q50 0 98 13t90 40q11 6 13 16t-5 20-18 11-20-5q-36-21-76-32t-82-11q-130 0-221 91t-91 221 91 221 221 91 221-91 91-221q0-14-1-30t-4-30q-2-11 3-20t16-11 20 4 11 18q3 16 5 34t2 35q0 75-28 141t-79 116-115 79q-66 28-142 28z m-55-280l364-363q8-9 18-9t19 9 9 18-9 19l-379 379q-10 10-23 10t-22-10l-106-106q-8-8-8-19t8-19 19-9 19 9z',
  check: 'M389-354l306-306q7-8 18-8t19 8 8 18-8 19l-320 320q-10 10-22 10t-23-10l-138-138q-8-8-9-18t8-19 19-8 18 8z',
  chevronRight: 'M536-480l-171-171q-8-8-9-18t9-19 19-9 18 9l186 186q4 4 7 10t2 12-2 12q-3 6-7 10l-186 186q-8 8-18 8t-18-9-9-19 9-18z',
  note: 'M400-164q-11 0-19-8t-7-18v-10q0-38 15-74t41-61l228-228q24-25 58-24t57 24 23 58q0 33-23 57l-229 229q-27 26-62 41t-73 14z m28-54q23-2 43-11t36-27l229-229q8-9 8-21t-8-20-21-8-20 8l-229 227q-17 17-26 38t-12 43z m-238-248q-11 0-19-7t-7-19 7-18q8-8 19-8h207q11 0 19 7t8 19-8 18q-7 8-18 8z m0-139q-11 0-19-7t-7-19 7-18q8-8 19-8h346q11 0 19 7t8 19-8 18q-7 8-18 8z m0-139q-11 0-19-7t-7-19 7-18q8-8 19-8h346q11 0 19 7t8 19-8 18q-7 8-18 8z',
  download: 'M458-354l-101-101q-9-8-9-18t8-19 19-8 18 8l61 61v-339q0-11 7-19t19-7 18 7q8 8 8 19v339l61-60q8-8 18-8t19 8 8 19q-1 9-9 17l-101 101q-5 5-10 7t-12 3-12-3q-6-2-10-7z m167 190h-290q-69 0-120-47t-51-116v-24q0-11 7-18t19-8 18 8q8 7 8 18v24q0 47 35 79t84 32h290q49 0 84-32t35-79v-24q0-11 8-18t18-8 19 8q7 7 7 18v24q0 69-51 116t-120 47z',
};
/** Composed (no frame shows the player playing): two bars in the play icon's box. */
const PAUSE = 'M352-240q-17 0-28.5-11.5t-11.5-28.5v-400q0-17 11.5-28.5t28.5-11.5h40q17 0 28.5 11.5t11.5 28.5v400q0 17-11.5 28.5t-28.5 11.5z M568-240q-17 0-28.5-11.5t-11.5-28.5v-400q0-17 11.5-28.5t28.5-11.5h40q17 0 28.5 11.5t11.5 28.5v400q0 17-11.5 28.5t-28.5 11.5z';

type Level = CriterionVerdict['level'];
type Moment = Evaluation['moments'][number];
type Decision = NonNullable<CriterionVerdict['decision']>;

const LEVEL_NAME: Record<Level, string> = { independent: 'Shows it', partial: 'Partly', not_shown: 'Not shown' };
const LEVELS: Level[] = ['independent', 'partial', 'not_shown'];

/** The timeline rail is 560px (narrower only if the track is); moments and the played bar are placed on it. */
const onRail = (f: number) => `calc(min(560px, 100%) * ${Math.max(0, Math.min(1, f)).toFixed(5)})`;

const amberKind = (k: Moment['kind']) => k === 'unclear' || k === 'audio';
/** Each moment's icon: speech, warning, pen, fx, question. */
const momentIcon = (k: Moment['kind']): [string, string] => {
  switch (k) {
    case 'said': return [P.quote, '#4D4943'];
    case 'unclear': case 'audio': return [P.warning, '#9A6A1E'];
    case 'spotted': case 'drew': return [P.pen, '#4D4943'];
    case 'independent': return [P.fx, '#4D4943'];
    default: return [P.help, '#4D4943']; // stuck, prompted, hint
  }
};

const lengthText = (ms: number) => {
  const s = Math.round(ms / 1000), m = Math.floor(s / 60), r = s % 60;
  return m ? (r ? `${m} min ${r} s` : `${m} min`) : `${r} s`;
};
const notSure = (why?: string) => `Not sure: ${(why ?? 'the evidence is thin. Worth a listen before you decide.').replace(/^\s*not sure[:,.]?\s*/i, '')}`;

/** The slide the call opened on. The ledger logs only moves, so: where the first ink went before the first move, else the plan's first slide. */
function openingPage(a: Attempt | undefined, planned: number): number {
  if (!a) return planned;
  const firstMove = a.ledger.find((l) => l.kind === 'slide' || l.kind === 'board')?.t ?? Infinity;
  const logged = Number(a.ledger.find((l) => l.kind === 'mark' && l.t < firstMove && Number(l.data?.page) > 0)?.data?.page);
  if (logged > 0) return logged;
  const ink = [...a.marks].sort((x, y) => x.at - y.at).find((m) => m.surface.startsWith('deck:') && m.at < firstMove);
  return (ink && Number(ink.surface.slice(5))) || planned;
}

/** The call as it stood at `t`: the slide on stage (or the board), from the ledger's slide and board moves. */
function stageAt(a: Attempt | undefined, t: number, firstPage: number): { surface: 'deck' | 'board'; page: number } {
  let surface: 'deck' | 'board' = 'deck', page = firstPage;
  for (const l of a?.ledger ?? []) {
    if (l.t > t) break;
    if (l.kind === 'slide') { surface = 'deck'; const p = Number(l.data?.page); if (p > 0) page = p; }
    else if (l.kind === 'board') surface = 'board';
  }
  return { surface, page };
}

/** One evaluation per attempt, even if the screen remounts while the model is reading. */
const evaluating = new Map<string, Promise<void>>();
function evaluateOnce(a: Attempt): Promise<void> {
  let p = evaluating.get(a.id);
  if (!p) {
    p = evaluateAttempt(app.get().draft, a)
      .then((evaluation) => { saveAttempt({ ...(app.get().attempts.find((x) => x.id === a.id) ?? a), evaluation }); })
      .finally(() => { evaluating.delete(a.id); });
    evaluating.set(a.id, p);
  }
  return p;
}

/** A level chip: "Shows it" (check), or the amber "Not sure". Partly / Not shown are composed from "Shows it". */
function LevelChip({ level, unsure }: { level: Level; unsure: boolean }) {
  if (unsure) return (
    <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[5px] p-[4px_10px_4px_8px] justify-start items-center bg-[#F6EBD8] rounded-[999px]">
      <Icon d={P.help} fill="#9A6A1E" className="box-border w-[13px] shrink-0 h-[13px] overflow-visible" />
      <div className="text-[12px]/[normal] box-border text-[#9A6A1E] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
        Not sure
      </div>
    </div>
  );
  const shows = level === 'independent';
  return (
    <div className={`box-border w-fit shrink-0 h-fit flex flex-row gap-[5px] ${shows ? 'p-[4px_10px_4px_8px]' : 'p-[4px_10px]'} justify-start items-center bg-[#EFEDE6] rounded-[999px]`}>
      {shows && <Icon d={P.checkCircle} fill="#1A1916" className="box-border w-[13px] shrink-0 h-[13px] overflow-visible" />}
      <div className="text-[12px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
        {LEVEL_NAME[level]}
      </div>
    </div>
  );
}

/** A segment of the Agree / Change control: dark with a tick when on. */
function Seg({ name, on, onClick }: { name: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={on ? 'box-border w-fit shrink-0 h-fit flex flex-row gap-[5px] p-[5px_12px] justify-start items-center bg-[#1A1916] rounded-[999px] cursor-pointer' : 'box-border w-fit shrink-0 h-fit flex flex-row gap-[5px] p-[5px_12px] justify-start items-center rounded-[999px] cursor-pointer'}>
      {on && <Icon d={P.check} fill="#FAF9F5" className="box-border w-[13px] shrink-0 h-[13px] overflow-visible" />}
      <div className={`text-[12.5px]/[normal] box-border ${on ? 'text-[#FAF9F5]' : 'text-[#4D4943]'} font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]`}>
        {name}
      </div>
    </button>
  );
}

/** One criterion. Open: its evidence and your call. Closed: the others. */
function Criterion({ c, open, onToggle, onSeek, onDecide }: { c: CriterionVerdict; open: boolean; onToggle: () => void; onSeek: (t: number) => void; onDecide: (d: Decision) => void }) {
  const [picking, setPicking] = useState(false);
  const d = c.decision;
  const changed = d?.agreed === false;
  const changing = picking || changed;
  const level: Level = changed && d?.level ? d.level : c.level;
  const unsure = !c.sure && !d;
  return (
    <div className={open ? 'box-border w-full h-fit shrink-0 flex flex-col gap-[6px] p-[10px_12px_12px_12px] justify-start items-start bg-[#FEFDFA] rounded-[16px]' : 'box-border w-full h-fit shrink-0 flex flex-col gap-[6px] p-[10px_12px] justify-start items-start rounded-[16px]'}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="box-border w-full h-fit shrink-0 flex flex-row gap-[9px] justify-start items-center cursor-pointer">
        <Icon d={open ? P.chevronDown : P.chevronRight} fill="#6F695F" className="box-border w-[15px] shrink-0 h-[15px] overflow-visible" />
        <div title={c.label} className="text-[14px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap] min-w-0 overflow-hidden text-ellipsis">
          {c.label}
        </div>
        <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
        <LevelChip level={level} unsure={unsure} />
      </button>
      {open && c.evidence.map((e, i) => {
        const clock = formatClockPadded(e.t);
        return (
          <div key={i} className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[3px_0px_3px_24px] justify-start items-center">
            <button type="button" onClick={() => onSeek(e.t)} className="box-border w-fit shrink-0 h-fit flex flex-row gap-[4px] p-[2px_8px] justify-start items-center bg-[#EFEDE6] rounded-[999px] cursor-pointer">
              <Icon d={P.playOutline} fill="#4D4943" className="box-border w-[11px] shrink-0 h-[11px] overflow-visible" />
              <div className="text-[11.5px]/[normal] box-border text-[#4D4943] font-['JetBrains_Mono',system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                {clock}
              </div>
            </button>
            <div title={e.quote ? `${e.text}\n“${e.quote}”` : e.text} className="text-[13.5px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap] min-w-0 overflow-hidden text-ellipsis">
              {e.text}
            </div>
          </div>
        );
      })}
      {open && (
        <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] p-[6px_0px_0px_24px] justify-start items-center">
          <div className="text-[12.5px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
            Your call
          </div>
          <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
          <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[2px] p-[3px] justify-start items-start bg-[#EFEDE6] rounded-[999px]">
            <Seg name="Agree" on={!changing && (d?.agreed === true || (!d && c.sure))} onClick={() => { setPicking(false); onDecide({ agreed: true }); }} />
            <Seg name="Change" on={changing} onClick={() => setPicking(true)} />
          </div>
        </div>
      )}
      {open && changing && (
        // Composed: Change opens the three levels in the same segmented style.
        <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] p-[6px_0px_0px_24px] justify-start items-center">
          <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />
          <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[2px] p-[3px] justify-start items-start bg-[#EFEDE6] rounded-[999px]">
            {LEVELS.map((l) => <Seg key={l} name={LEVEL_NAME[l]} on={changed && d?.level === l} onClick={() => onDecide({ agreed: false, level: l })} />)}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Review() {
  const draft = useApp((s) => s.draft);
  const trial = useApp((s) => s.attempts.find((a) => a.activityId === s.draft.id && a.who.role === 'trial'));
  const attempts = useApp((s) => s.attempts);
  // Arriving straight from the exam, the call is still being saved (endCall stores the recording first, then
  // the attempt from the call store). Until it lands, show nothing older and leave the call store alone.
  const [waited, setWaited] = useState(false);
  useEffect(() => { const id = setTimeout(() => setWaited(true), 8000); return () => clearTimeout(id); }, []);
  const ending = call.get();
  const saving = !waited && ending.mode === 'exam' && !!ending.startedAt && !attempts.some((a) => a.startedAt === ending.startedAt);
  const attempt = saving ? undefined : trial;
  const evaluation = attempt?.evaluation;
  const duration = Math.max(1, attempt?.durationMs ?? attempt?.ledger.at(-1)?.t ?? 1);
  const [t, setT] = useState(0);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const [evalError, setEvalError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [doc, setDoc] = useState<Doc>();
  const [url, setUrl] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const shown = useRef('');

  // A different trial starts at the beginning.
  const attemptId = attempt?.id;
  useEffect(() => { setT(0); setOpen({}); setNoteOpen(false); }, [attemptId]);

  // The deck the trial was sat on.
  useEffect(() => {
    let alive = true;
    void activityDoc(app.get().draft).then((d) => { if (alive) setDoc(d); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // The recording, from this device.
  useEffect(() => {
    setUrl(undefined); setPlaying(false);
    if (!attempt?.recordingId) return;
    let alive = true, made: string | undefined;
    void recordingUrl(attempt.recordingId).then((u) => { if (alive) { made = u; setUrl(u); } else if (u) URL.revokeObjectURL(u); });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [attempt?.recordingId]);

  // A trial without an evaluation gets one: a real reasoning call, then saved with the attempt.
  const hasEval = !!attempt?.evaluation;
  useEffect(() => {
    if (!attempt || hasEval) return;
    let alive = true;
    setEvalError(undefined);
    evaluateOnce(attempt).catch((e: unknown) => { if (alive) setEvalError((e as Error)?.message || 'The model did not answer.'); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt?.id, hasEval, retry]);

  // The stage replays the call at the playhead: the call store is free after the call.
  const firstPage = openingPage(attempt, draft.questions[0]?.page ?? 1);
  const stage = stageAt(attempt, t, firstPage);
  useEffect(() => {
    if (saving) return;
    const marks = attempt ? attempt.marks.filter((m) => m.at <= t) : [];
    const key = `${attempt?.id}|${marks.length}|${stage.surface}|${stage.page}`;
    if (key === shown.current) return;
    shown.current = key;
    call.set({ status: 'ended', pen: 'off', cursor: undefined, marks, page: stage.page, surface: stage.surface, board: attempt?.board ?? emptyBoard() });
  }, [saving, attempt, t, stage.surface, stage.page]);

  // While playing, the playhead follows the audio.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const el = audio.current;
      if (el) setT(Math.min(duration, Math.round(el.currentTime * 10) * 100));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration]);

  const seek = (ms: number) => {
    const to = Math.max(0, Math.min(duration, ms));
    setT(to);
    if (audio.current && url) audio.current.currentTime = to / 1000;
  };
  const togglePlay = () => {
    const el = audio.current;
    if (!el || !url) return;
    if (!el.paused) { el.pause(); setPlaying(false); return; }
    el.currentTime = (t >= duration - 300 ? 0 : t) / 1000;
    void el.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
  };

  const patchEval = (fn: (e: Evaluation) => Evaluation) => {
    const a = attempt && app.get().attempts.find((x) => x.id === attempt.id);
    if (a?.evaluation) saveAttempt({ ...a, evaluation: fn(a.evaluation) });
  };
  const decide = (outcomeId: string, decision: Decision) => patchEval((e) => ({ ...e, criteria: e.criteria.map((c) => (c.outcomeId === outcomeId ? { ...c, decision } : c)) }));

  const approve = () => {
    if (!evaluation) return;
    patchEval((e) => ({ ...e, approved: true }));
    updateDraft({ status: 'trialled' });
    go('/');
  };
  const downloadPacket = () => {
    if (!attempt) return;
    const a = app.get().attempts.find((x) => x.id === attempt.id) ?? attempt;
    const packet = {
      course: { code: course.code, title: course.title, term: course.term },
      exam: { id: draft.id, title: draft.title, defend: draft.defend, criteria: draft.outcomes.filter((o) => o.chosen).map((o) => ({ id: o.id, label: o.label })), questions: draft.questions },
      attempt: { ...a, evaluation: undefined },
      evaluation: a.evaluation ?? null,
    };
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(packet, null, 2)], { type: 'application/json' }));
    const day = new Date(a.startedAt || Date.now());
    link.download = `review-packet-${course.code.replace(/\s+/g, '').toLowerCase()}-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  };

  const moments = evaluation ? [...evaluation.moments].sort((a, b) => a.t - b.t) : [];
  let selected = -1;
  moments.forEach((m, i) => { if (m.t <= t + 250) selected = i; });
  const played = onRail(t / duration);
  const leftOf = (m: Moment) => onRail(m.t / duration);
  const markerColor = (m: Moment, i: number) => (amberKind(m.kind) ? '#9A6A1E' : i === selected ? '#1A1916' : '#6F695F');
  const pending = saving || (!!attempt && !evaluation && !evalError);
  const canPlay = !!url;
  const doubts = evaluation?.criteria.filter((c) => !c.sure) ?? [];
  const isOpen = (c: CriterionVerdict, i: number) => open[c.outcomeId] ?? i === 0;
  const scrub = (e: React.PointerEvent) => {
    const r = rail.current?.getBoundingClientRect();
    if (r?.width) seek(((e.clientX - r.left) / r.width) * duration);
  };

  return (
    <div id="screen" className="box-border w-screen h-screen shrink-0 [box-shadow:0px_30px_70px_#1A19162E] flex flex-row gap-[10px] p-[10px_10px_10px_0px] justify-start items-start bg-[#F2F0EA] rounded-[18px] overflow-hidden">
      <Rail />
      <div className="box-border [flex:1_1_0] h-full flex flex-row gap-[10px] justify-start items-start">
        <div className="box-border [flex:1_1_0] h-full flex flex-col gap-0 justify-start items-start bg-[#FEFDFA] rounded-[22px] overflow-hidden">
          <div className="box-border w-full h-[60px] shrink-0 flex flex-row gap-[10px] p-[0px_24px] justify-start items-center">
            <div className="box-border [flex:1_1_0] h-fit flex flex-row gap-[10px] justify-start items-center">
              <button type="button" onClick={() => go('/')} className="box-border w-fit shrink-0 h-fit flex flex-row gap-[6px] p-[7px_14px_7px_10px] justify-start items-center bg-[#EFEDE6] rounded-[999px] cursor-pointer">
                <Icon d={P.back} fill="#4D4943" className="box-border w-[15px] shrink-0 h-[15px] overflow-visible" />
                <div className="text-[13px]/[normal] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">
                  Back
                </div>
              </button>
              <div className="text-[13px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                {`Oral exam for ${course.code}`}
              </div>
            </div>
            <Steps current={3} />
            <ResearchPreview />
          </div>
          <div className="box-border w-full [flex:1_1_0] flex flex-row gap-[20px] p-[4px_24px_24px_24px] justify-start items-start min-h-0">
            <div className="box-border [flex:1_1_0] h-full flex flex-col gap-[12px] justify-start items-start min-w-0">
              <div className="box-border w-full h-[390px] shrink-0 flex flex-col gap-0 justify-center items-center bg-[#EFEDE6] rounded-[26px] overflow-hidden relative">
                <div className="box-border w-[520px] h-[292px] shrink-0 [box-shadow:0px_6px_24px_#1A191614] bg-[#FFFFFF] rounded-[12px] relative [z-index:0]">
                  {stage.surface === 'board' ? (
                    <div className="absolute inset-0 flex flex-col rounded-[12px] overflow-hidden">
                      <Board theme={lightInk} author="professor" cursorLabel={null} />
                    </div>
                  ) : doc && attempt ? (
                    <DeckStage doc={doc} theme={lightInk} author="professor" cursorLabel={null} slideClass="rounded-[12px] overflow-hidden" />
                  ) : null}
                </div>
                <div className="box-border w-fit h-fit absolute left-[24px] top-[24px] flex flex-row gap-[7px] p-[7px_12px_7px_10px] justify-start items-center bg-[#FEFDFA] rounded-[999px] [z-index:1]">
                  <Mark className="box-border w-[14px] shrink-0 h-[12px] flex flex-row gap-0 justify-start items-start" />
                  <div className="text-[12.5px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">
                    {`Examiner and you · ${formatClockPadded(t)}`}
                  </div>
                </div>
              </div>
              <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[12px] p-[2px_4px] justify-start items-center">
                <button type="button" onClick={togglePlay} disabled={!canPlay} aria-label={playing ? 'Pause' : 'Play'} className={`box-border w-[40px] shrink-0 h-[40px] flex flex-row gap-0 justify-center items-center bg-[#1A1916] rounded-[20px] cursor-pointer${canPlay ? '' : ' opacity-40'}`}>
                  <Icon d={playing ? PAUSE : P.play} fill="#FAF9F5" className="box-border w-[18px] shrink-0 h-[18px] overflow-visible" />
                </button>
                <div role="slider" tabIndex={0} aria-label="Recording" aria-valuemin={0} aria-valuemax={Math.round(duration / 1000)} aria-valuenow={Math.round(t / 1000)} aria-valuetext={formatClockPadded(t)}
                  onPointerDown={scrub}
                  onKeyDown={(e) => { if (e.key === 'ArrowRight') seek(t + 5000); if (e.key === 'ArrowLeft') seek(t - 5000); }}
                  className="box-border [flex:1_1_0] h-[24px] relative cursor-pointer">
                  <div ref={rail} className="box-border w-[560px] h-[4px] absolute left-0 top-[10px] bg-[#D2CDC2] rounded-[2px] [z-index:0] max-w-full" />
                  <div className="box-border w-[370px] h-[4px] absolute left-0 top-[10px] bg-[#1A1916] rounded-[2px] [z-index:1]" style={{ width: played }} />
                  {moments.map((m, i) => (
                    <div key={i} title={`${formatClockPadded(m.t)} · ${m.text}`}
                      onPointerDown={(e) => { e.stopPropagation(); seek(m.t); }}
                      className="box-border w-[3px] h-[16px] absolute top-[4px] rounded-[2px]"
                      style={{ left: leftOf(m), background: markerColor(m, i), zIndex: i + 2 }} />
                  ))}
                </div>
                <div className="text-[12.5px]/[normal] box-border text-[#6F695F] font-['JetBrains_Mono',system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                  {`${formatClockPadded(t)} / ${formatClockPadded(duration)}`}
                </div>
                {url && <audio ref={audio} src={url} preload="auto" onEnded={() => { setPlaying(false); setT(duration); }} onPause={() => setPlaying(false)} />}
              </div>
              <div className="box-border w-full h-fit shrink-0 flex flex-col gap-[2px] justify-start items-start min-h-0 overflow-y-auto" style={{ flexShrink: 1 }}>
                {moments.map((m, i) => {
                  const clock = formatClockPadded(m.t);
                  const here = i === selected;
                  const [d, fill] = momentIcon(m.kind);
                  return (
                    <button type="button" key={i} onClick={() => seek(m.t)} className={here ? 'box-border w-full h-fit shrink-0 flex flex-row gap-[12px] p-[9px_12px] justify-start items-center bg-[#EFEDE6] rounded-[14px] cursor-pointer' : 'box-border w-full h-fit shrink-0 flex flex-row gap-[12px] p-[9px_12px] justify-start items-center rounded-[14px] cursor-pointer'}>
                      <div className="text-[12.5px]/[normal] box-border text-[#6F695F] font-['JetBrains_Mono',system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                        {clock}
                      </div>
                      <Icon d={d} fill={fill} className="box-border w-[16px] shrink-0 h-[16px] overflow-visible" />
                      <div className={`text-[14px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] ${here ? 'font-medium' : 'font-normal'} text-left [white-space:nowrap] min-w-0 overflow-hidden text-ellipsis`}>
                        {m.text}
                      </div>
                      {here && <div className="box-border [flex:1_1_0] h-[1px] flex flex-row gap-0 justify-start items-start" />}
                      {here && <Icon d={P.playOutline} fill="#4D4943" className="box-border w-[15px] shrink-0 h-[15px] overflow-visible" />}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="box-border w-[450px] shrink-0 h-full flex flex-col gap-[4px] p-[20px] justify-start items-start bg-[#FAF9F5] rounded-[24px] overflow-hidden">
              <div className="text-[28px]/[normal] box-border text-[#1A1916] font-[Newsreader,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                Your trial
              </div>
              {!attempt && !saving ? (
                <>
                  <div className="box-border w-full h-fit shrink-0 flex flex-col gap-0 p-[6px_0px_14px_0px] justify-start items-start">
                    <div className="text-[13.5px]/[20px] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-normal text-left">
                      Sit it first. The recording and what the examiner noted will be here, for you to agree with or change.
                    </div>
                  </div>
                  <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] justify-start items-center">
                    <button type="button" onClick={() => go('/prof/exam')} className="box-border w-fit shrink-0 h-fit flex flex-row gap-[8px] p-[11px_18px] justify-start items-center bg-[#1A1916] rounded-[999px] cursor-pointer">
                      <Icon d={P.play} fill="#FAF9F5" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible" />
                      <div className="text-[14px]/[normal] box-border text-[#FAF9F5] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
                        Sit it first
                      </div>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="box-border w-full h-fit shrink-0 flex flex-col gap-0 p-[6px_0px_10px_0px] justify-start items-start">
                    <Prop icon={P.person} name="Who" value="You, as a student" />
                    {attempt && <Prop icon={P.clock} name="Length" value={lengthText(duration)} />}
                    {evaluation && <Prop icon={P.checklist} name="Questions" value={`${evaluation.questionsAsked} asked, ${evaluation.hints} ${evaluation.hints === 1 ? 'hint' : 'hints'} given`} />}
                  </div>
                  <div className="box-border w-full flex flex-col gap-[4px] justify-start items-start min-h-0 overflow-y-auto">
                    {pending && (
                      // Composed: the model is reading the call. The feedback row's style.
                      <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[9px] p-[10px_12px] justify-start items-center">
                        <Mark className="box-border w-[16px] shrink-0 h-[14px] flex flex-row gap-0 justify-start items-start" fill="#6F695F" />
                        <div className="text-[13.5px]/[normal] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                          Reading your trial…
                        </div>
                      </div>
                    )}
                    {evalError && !evaluation && (
                      // Composed: the "Not sure" callout, for a failed reading.
                      <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[12px_14px] justify-start items-start bg-[#F6EBD8] rounded-[16px]">
                        <Icon d={P.warning} fill="#9A6A1E" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible" />
                        <div className="text-[13px]/[18px] box-border [flex:1_1_0] text-[#4D4943] font-[Inter,system-ui,sans-serif] font-normal text-left">
                          {`Couldn’t read your trial: ${evalError} `}
                          <button type="button" onClick={() => setRetry((n) => n + 1)} className="text-[13px]/[18px] text-[#1A1916] font-semibold cursor-pointer">Try again</button>
                        </div>
                      </div>
                    )}
                    {evaluation?.criteria.map((c, i) => (
                      <Criterion key={c.outcomeId} c={c} open={isOpen(c, i)} onToggle={() => setOpen((o) => ({ ...o, [c.outcomeId]: !isOpen(c, i) }))} onSeek={seek} onDecide={(d) => decide(c.outcomeId, d)} />
                    ))}
                    {doubts.map((c) => (
                      <div key={c.outcomeId} className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[12px_14px] justify-start items-start bg-[#F6EBD8] rounded-[16px]">
                        <Icon d={P.warning} fill="#9A6A1E" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible" />
                        <div className="text-[13px]/[18px] box-border [flex:1_1_0] text-[#4D4943] font-[Inter,system-ui,sans-serif] font-normal text-left">
                          {notSure(c.notSureWhy)}
                        </div>
                      </div>
                    ))}
                    {evaluation && (
                      <button type="button" onClick={() => { if (!noteOpen) setNote(evaluation.feedback); setNoteOpen((o) => !o); }} aria-expanded={noteOpen} className="box-border w-full h-fit shrink-0 flex flex-row gap-[9px] p-[10px_12px] justify-start items-center cursor-pointer">
                        <Icon d={P.note} fill="#6F695F" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible" />
                        <div className="text-[13.5px]/[normal] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                          Add a note for the student
                        </div>
                        <Icon d={P.chevronDown} fill="#6F695F" className="box-border w-[14px] shrink-0 h-[14px] overflow-visible" />
                      </button>
                    )}
                    {evaluation && noteOpen && (
                      // Composed: the note, in the open fold's card. Saved when you leave the field.
                      <textarea aria-label="Note for the student" rows={4} value={note}
                        onChange={(e) => setNote(e.target.value)}
                        onBlur={() => { if (note !== evaluation.feedback) patchEval((e) => ({ ...e, feedback: note })); }}
                        className="box-border w-full h-fit shrink-0 p-[10px_12px] bg-[#FEFDFA] rounded-[16px] text-[13.5px]/[20px] text-[#1A1916] font-[Inter,system-ui,sans-serif] font-normal text-left border-0 outline-none resize-none" />
                    )}
                  </div>
                  <div className="box-border w-[1px] [flex:1_1_0] flex flex-row gap-0 justify-start items-start" />
                  <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[8px] justify-start items-center">
                    <button type="button" onClick={approve} disabled={!evaluation} className={`box-border w-fit shrink-0 h-fit flex flex-row gap-[8px] p-[11px_18px] justify-start items-center bg-[#1A1916] rounded-[999px] cursor-pointer${evaluation ? '' : ' opacity-40'}`}>
                      <Icon d={P.check} fill="#FAF9F5" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible" />
                      <div className="text-[14px]/[normal] box-border text-[#FAF9F5] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
                        Approve
                      </div>
                    </button>
                    <button type="button" onClick={downloadPacket} disabled={!attempt} className={`box-border w-fit shrink-0 h-fit flex flex-row gap-[8px] p-[11px_16px] justify-start items-center bg-[#EFEDE6] rounded-[999px] cursor-pointer${attempt ? '' : ' opacity-40'}`}>
                      <Icon d={P.download} fill="#4D4943" className="box-border w-[16px] shrink-0 h-[16px] overflow-visible" />
                      <div className="text-[14px]/[normal] box-border text-[#1A1916] font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]">
                        Review packet
                      </div>
                    </button>
                  </div>
                  <div className="text-[12.5px]/[normal] box-border text-[#6F695F] font-[Inter,system-ui,sans-serif] font-normal text-left [white-space:nowrap]">
                    Nothing counts until you approve it.
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A property row: icon, key, value. */
function Prop({ icon, name, value }: { icon: string; name: string; value: string }) {
  return (
    <div className="box-border w-full h-fit shrink-0 flex flex-row gap-[10px] p-[5px_0px] justify-start items-center">
      <Icon d={icon} fill="#6F695F" className="box-border w-[15px] shrink-0 h-[15px] overflow-visible" />
      <div className="box-border w-[92px] shrink-0 h-fit flex flex-row gap-0 justify-start items-start">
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
