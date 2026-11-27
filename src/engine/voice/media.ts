/** The microphone, with the browser's echo cancellation on (the examiner's voice must not be heard as the student). */
export async function microphone(deviceId?: string): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser cannot use a microphone here. Open the page on localhost or https.');
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: { deviceId: deviceId ? { exact: deviceId } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    const name = (e as DOMException)?.name;
    if (name === 'NotAllowedError') throw new Error('The microphone is blocked. Allow it in the browser’s address bar, then try again.');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new Error('No microphone was found. Plug one in or pick another.');
    throw e;
  }
}

/** A 0–1 loudness meter, about 20 times a second. Returns a stop function. */
export function meter(stream: MediaStream, on: (level: number) => void): () => void {
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(stream);
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  src.connect(an);
  const buf = new Uint8Array(an.fftSize);
  let raf = 0, last = 0;
  const tick = (t: number) => {
    raf = requestAnimationFrame(tick);
    if (t - last < 50) return;
    last = t;
    an.getByteTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += ((v - 128) / 128) ** 2;
    on(Math.min(1, Math.sqrt(sum / buf.length) * 4));
  };
  raf = requestAnimationFrame(tick);
  return () => { cancelAnimationFrame(raf); src.disconnect(); if (ctx.state !== 'closed') void ctx.close().catch(() => {}); };
}

/** Wait for the offer to carry its network addresses (one-shot SDP exchange), but never more than 8 s. */
export const iceGathered = (peer: RTCPeerConnection) => new Promise<void>((resolve) => {
  if (peer.iceGatheringState === 'complete') return resolve();
  const done = () => { clearTimeout(timer); peer.removeEventListener('icegatheringstatechange', check); resolve(); };
  const check = () => { if (peer.iceGatheringState === 'complete') done(); };
  const timer = setTimeout(done, 8000);
  peer.addEventListener('icegatheringstatechange', check);
});

export const text = (v: unknown) => (typeof v === 'string' ? v : '');
export const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
