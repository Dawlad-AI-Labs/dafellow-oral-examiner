// Starts and stops a live call for a screen, and keeps a 1-second tick for the clock.
import { useEffect, useState } from 'react';
import { call, callTime, useCall } from '../engine/call';
import { startCall, endCall } from '../engine/session';
import { activityDoc } from '../engine/docs';
import type { Doc } from '../engine/document';
import type { Activity, Person } from '../engine/records';
import { simPersona, startStudentSim } from '../dev/studentSim';

export const savedDevices = (): { micId?: string; cameraId?: string } => {
  try { return JSON.parse(sessionStorage.getItem('examiner.devices') ?? '{}'); } catch { return {}; }
};

export function useCallRuntime(o: { mode: 'exam' | 'teach'; activity: Activity; who: Person & { role: 'student' | 'trial' }; onEnd?: () => void }) {
  const [doc, setDoc] = useState<Doc>();
  useEffect(() => {
    let gone = false;
    (async () => {
      const d = o.mode === 'teach' && o.activity.brings.kind === 'talk' ? undefined : await activityDoc(o.activity).catch(() => undefined);
      if (gone) return;
      setDoc(d);
      // `?sim=<persona>` swaps the microphone for a synthetic student (see src/dev/studentSim.ts).
      const persona = simPersona();
      const inputStream = persona ? await startStudentSim(persona) : undefined;
      await startCall({ mode: o.mode, activity: o.activity, who: o.who, doc: d, micDeviceId: savedDevices().micId, custom: inputStream ? { inputStream } : undefined });
    })();
    const onEnd = () => { setTimeout(async () => { await endCall('finished'); o.onEnd?.(); }, 4500); };
    window.addEventListener('examiner:end', onEnd);
    return () => { gone = true; window.removeEventListener('examiner:end', onEnd); void endCall('left'); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { doc };
}

/** Re-render every second while mounted; returns the call clock in ms. */
export function useTick(): number {
  const [, setN] = useState(0);
  useCall((s) => s.status);
  useEffect(() => { const t = setInterval(() => setN((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  return callTime(call.get());
}
