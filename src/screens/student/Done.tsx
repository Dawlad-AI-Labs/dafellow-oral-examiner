// Shown after a student call ends. The attempt (ledger, ink, board, recording) is already saved on this device.
import { useApp } from '../../engine/app';
import { go } from '../../router';

export default function Done() {
  const published = useApp((s) => s.published);
  const attempts = useApp((s) => s.attempts);
  const last = attempts.find((a) => a.activityId === published.id);
  const first = last?.who.name.split(' ')[0] ?? 'there';
  return (
    <div id="screen" className="w-screen h-screen flex items-center justify-center bg-[#FAF9F5] font-[Inter,system-ui,sans-serif] text-[#1A1916]">
      <div className="max-w-[460px] flex flex-col gap-[14px]">
        <div className="text-[36px]/[1.15] font-[Newsreader,system-ui,serif]">You’re done, {first}.</div>
        <div className="text-[15px]/[23px] text-[#4D4943]">
          What you said and drew is saved on this device as it was. Nothing is marked: a person reads the evidence and decides.
          {last ? ` The call lasted ${Math.round((last.durationMs ?? 0) / 1000)} seconds and has ${last.ledger.length} ledger entries.` : ''}
        </div>
        <div className="flex flex-row gap-[10px] pt-[8px]">
          <button type="button" onClick={() => go('/prof/review')} className="px-[22px] py-[11px] rounded-full bg-[#1A1916] text-[#FAF9F5] text-[14px] font-semibold">Review it as the professor</button>
          <button type="button" onClick={() => go('/')} className="px-[22px] py-[11px] rounded-full bg-[#EFEDE6] text-[14px] font-semibold">Back to the launcher</button>
        </div>
      </div>
    </div>
  );
}
