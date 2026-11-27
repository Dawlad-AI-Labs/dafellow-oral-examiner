// The call recording: the participant's microphone and the examiner's voice, mixed into one track.
// It pauses while the call clock is paused, so a second of audio is a second of call time and
// ledger timestamps line up with the player. Kept on this device (IndexedDB) for the professor's review.
import { getUpload, putUpload } from './app';

let ctx: AudioContext | undefined;
let dest: MediaStreamAudioDestinationNode | undefined;
let recorder: MediaRecorder | undefined;
let chunks: Blob[] = [];
const sources: MediaStreamAudioSourceNode[] = [];

export function recordStart() {
  recordDiscard();
  try {
    ctx = new AudioContext();
    dest = ctx.createMediaStreamDestination();
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(dest.stream, type ? { mimeType: type } : undefined);
    chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.start(1000);
  } catch (e) { console.warn('recording unavailable', e); recordDiscard(); }
}

/** Add a stream to the mix (the mic, the examiner's voice; again after a reconnect). */
export function recordAdd(stream: MediaStream | undefined) {
  if (!ctx || !dest || !stream?.getAudioTracks().length) return;
  const src = ctx.createMediaStreamSource(stream);
  src.connect(dest);
  sources.push(src);
}

export const recordPause = () => { if (recorder?.state === 'recording') recorder.pause(); };
export const recordResume = () => { if (recorder?.state === 'paused') recorder.resume(); };

/** Stop and keep the recording under `id`. Resolves with the id, or undefined if nothing was recorded. */
export function recordSave(id: string): Promise<string | undefined> {
  const r = recorder;
  if (!r || r.state === 'inactive') { recordDiscard(); return Promise.resolve(undefined); }
  return new Promise((resolve) => {
    r.onstop = async () => {
      const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
      recordDiscard();
      if (blob.size < 2000) return resolve(undefined);
      await putUpload(id, await blob.arrayBuffer());
      localStorage.setItem(`examiner.rec.${id}`, blob.type);
      resolve(id);
    };
    r.stop();
  });
}

export function recordDiscard() {
  sources.splice(0).forEach((s) => { try { s.disconnect(); } catch { /* gone */ } });
  if (recorder && recorder.state !== 'inactive') { recorder.onstop = null; try { recorder.stop(); } catch { /* stopped */ } }
  recorder = undefined;
  if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  ctx = undefined; dest = undefined; chunks = [];
}

/** A playable URL for a saved recording, or undefined. Revoke it when done. */
export async function recordingUrl(id: string): Promise<string | undefined> {
  const data = await getUpload(id).catch(() => undefined);
  if (!data) return undefined;
  return URL.createObjectURL(new Blob([data], { type: localStorage.getItem(`examiner.rec.${id}`) ?? 'audio/webm' }));
}
