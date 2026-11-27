// Pieces every professor-side window shares: a slim rail, a three-step label, and a plain "Mark" glyph.
import type { ReactNode } from 'react';
import { go } from '../../router';

/** A plain glyph for the examiner's badge. `fill` is the colour; size comes from the wrapper classes. */
export function Mark({ className, fill = '#1A1916' }: { className: string; fill?: string }) {
  return (
    <div className={className}>
      <svg viewBox="0 0 24 24" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" className="box-border [flex:1_1_0] h-full overflow-visible">
        <circle cx="12" cy="12" r="9" fill="none" stroke={fill} strokeWidth="3" />
        <circle cx="12" cy="12" r="3" fill={fill} />
      </svg>
    </div>
  );
}

/** A 20-unit Material-style icon (viewBox 51.43 -908.57 857.14 857.14). */
export function Icon({ d, fill, className }: { d: string; fill: string; className: string }) {
  return (
    <svg viewBox="51.43 -908.57 857.14 857.14" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className={className}>
      <path d={d} fill={fill} />
    </svg>
  );
}

export const ICONS = {
  home: 'M306-116q-59 0-101-42t-41-101v-255q0-32 14-61t39-49l173-140q20-16 43-24t47-8 47 8 43 24l173 140q26 20 40 49t13 61v255q0 60-42 101t-101 42z m0-52h43v-178q0-40 28-68t68-28h69q40 0 68 28t28 68v178h43q38 0 65-26t26-65v-255q0-21-8-39t-25-31l-174-139q-12-10-27-16t-30-5-30 5q-15 6-27 16l-173 139q-17 13-25 31t-9 39v255q0 38 26 64t64 27z m95 0h157v-178q0-19-12-31t-31-13h-70q-18 0-31 13t-13 31z',
  plus: 'M454-454h-168q-11 0-19-7t-7-19 7-18q8-8 19-8h168v-168q0-11 7-19t19-7 18 7q8 8 8 19v168h168q11 0 19 7t7 19-7 18q-8 8-19 8h-168v168q0 11-7 19t-19 7-18-7q-8-8-8-19z',
  help: 'M453-116q-70 0-131-26t-108-72q-45-46-72-108t-26-131v-54q0-70 26-132t72-107 108-72 131-26h55q70 0 132 26t107 72 72 107 26 132v54q0 70-26 131t-72 108q-46 45-107 72t-132 26z m0-52h55q118 0 202-83t83-202v-54q0-118-83-202t-202-83h-55q-118 0-202 83t-83 202v54q0 118 83 202t202 83z m27-117q-16 0-26-10t-11-27 11-27q10-10 26-10t27 10 11 27-11 27-27 10z m2-364q-22 0-40 10t-31 26q-7 8-15 12t-16 0q-11-4-14-15t4-20q18-28 48-43t68-15q46 0 79 27t33 72q0 27-13 51t-35 42q-17 14-31 31t-15 37q0 10-8 17t-17 7q-11 0-18-6t-7-18q1-29 19-53t39-45q15-13 25-29t11-34q0-25-16-40t-50-14z',
  check: 'M389-354l306-306q7-8 18-8t19 8 8 18-8 19l-320 320q-10 10-22 10t-23-10l-138-138q-8-8-9-18t8-19 19-8 18 8z',
  arrowRight: 'M648-454h-410q-11 0-19-7t-7-19 7-18q8-8 19-8h410l-187-187q-8-8-8-18t8-19 19-8 18 8l227 228q5 5 8 10t2 12-2 12q-3 6-7 10l-228 228q-8 8-18 8t-18-9-8-19 8-18z',
  chevronDown: 'M458-369l-186-186q-8-8-8-18t9-19 19-8 18 8l170 171 171-171q8-8 18-8t19 9 9 19-9 18l-186 185q-4 5-10 7t-12 2-12-2-10-7z',
};


/** The slim left rail of the professor-side windows: a home button back to the launcher. */
export function Rail() {
  return (
    <div className="box-border w-[60px] shrink-0 h-full flex flex-col gap-[6px] p-[14px_0px] justify-start items-center">
      <div role="button" tabIndex={0} aria-label="Back to the launcher" title="Back to the launcher" onClick={() => go('/')} onKeyDown={(e) => e.key === 'Enter' && go('/')} className="box-border w-[60px] h-[44px] shrink-0 flex flex-row gap-0 justify-center items-center cursor-pointer">
        <div className="box-border w-[40px] shrink-0 h-[40px] flex flex-row gap-0 justify-center items-center bg-[#FEFDFA] rounded-[13px]">
          <Icon d={ICONS.home} fill="#1A1916" className="box-border w-[20px] shrink-0 h-[20px] overflow-visible" />
        </div>
      </div>
    </div>
  );
}

const STEP_NAMES = ['Teach', 'Try it', 'Review'] as const;

/** The 1–3 stepper: teach the examiner, sit the exam, review the evidence. Steps before `current` show a tick. */
export function Steps({ current }: { current: number }) {
  const items: ReactNode[] = [];
  STEP_NAMES.forEach((name, i) => {
    const n = i + 1, done = n < current, here = n === current;
    if (i > 0) items.push(<div key={`j${n}`} className={`box-border w-[20px] shrink-0 h-[2px] flex flex-row gap-0 justify-start items-start ${n <= current ? 'bg-[#8C867C]' : 'bg-[#D2CDC2]'} rounded-[1px]`} />);
    items.push(
      <div key={name} className="box-border w-fit shrink-0 h-fit flex flex-row gap-[7px] justify-start items-center">
        <div className={`box-border w-[20px] shrink-0 h-[20px] flex flex-row gap-0 justify-center items-center ${done || here ? 'bg-[#1A1916]' : 'bg-[#EFEDE6]'} rounded-[10px]`}>
          {done ? <Icon d={ICONS.check} fill="#FAF9F5" className="box-border w-[12px] shrink-0 h-[12px] overflow-visible" />
            : <div className={`text-[11px]/[normal] box-border ${here ? 'text-[#FAF9F5]' : 'text-[#6F695F]'} font-[Inter,system-ui,sans-serif] font-semibold text-left [white-space:nowrap]`}>{n}</div>}
        </div>
        <div className={`text-[13px]/[normal] box-border ${done || here ? 'text-[#1A1916]' : 'text-[#6F695F]'} font-[Inter,system-ui,sans-serif] ${here ? 'font-semibold' : 'font-medium'} text-left [white-space:nowrap]`}>{name}</div>
      </div>,
    );
  });
  return <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-[8px] justify-start items-center">{items}</div>;
}

export function ResearchPreview() {
  return (
    <div className="box-border [flex:1_1_0] h-fit flex flex-row gap-[8px] justify-end items-center">
      <div className="box-border w-fit shrink-0 h-fit flex flex-row gap-0 p-[5px_11px] justify-start items-start bg-[#EFEDE6] rounded-[999px]">
        <div className="text-[12px]/[normal] box-border text-[#4D4943] font-[Inter,system-ui,sans-serif] font-medium text-left [white-space:nowrap]">Experimental reference implementation</div>
      </div>
    </div>
  );
}
