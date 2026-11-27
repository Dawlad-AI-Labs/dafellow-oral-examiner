// Real devices for the pre-join screens: camera preview, mic level, device lists.
import { useEffect, useRef, useState } from 'react';
import { meter } from '../engine/voice/media';

export type Devices = { mics: MediaDeviceInfo[]; speakers: MediaDeviceInfo[]; cameras: MediaDeviceInfo[] };

export function useDevices(stream?: MediaStream): Devices {
  const [d, setD] = useState<Devices>({ mics: [], speakers: [], cameras: [] });
  useEffect(() => {
    const read = async () => {
      const all = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []) ?? [];
      setD({ mics: all.filter((x) => x.kind === 'audioinput'), speakers: all.filter((x) => x.kind === 'audiooutput'), cameras: all.filter((x) => x.kind === 'videoinput') });
    };
    void read();
    navigator.mediaDevices?.addEventListener?.('devicechange', read);
    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', read);
  }, [stream]); // labels only appear after permission: read again when a stream arrives
  return d;
}

/** A device's label without the browser's "(Built-in)" noise; falls back to a plain default. */
export const deviceName = (d: MediaDeviceInfo | undefined, fallback: string) => (d?.label ? d.label.replace(/\s*\([^)]*\)\s*$/, '').replace(/^Default - /, '') : fallback);

/** Camera and microphone for a preview. `on` false releases them. */
export function usePreview(opts: { camera: boolean; mic: boolean; cameraId?: string; micId?: string }) {
  const [stream, setStream] = useState<MediaStream>();
  const [error, setError] = useState<string>();
  const [level, setLevel] = useState(0);
  useEffect(() => {
    let alive = true, s: MediaStream | undefined, stopMeter = () => {};
    if (!opts.camera && !opts.mic) { setStream(undefined); return; }
    navigator.mediaDevices?.getUserMedia({
      video: opts.camera ? { deviceId: opts.cameraId ? { exact: opts.cameraId } : undefined, width: 1280, height: 720 } : false,
      audio: opts.mic ? { deviceId: opts.micId ? { exact: opts.micId } : undefined, echoCancellation: true } : false,
    }).then((got) => {
      if (!alive) { got.getTracks().forEach((t) => t.stop()); return; }
      s = got; setStream(got); setError(undefined);
      if (opts.mic && got.getAudioTracks().length) stopMeter = meter(got, setLevel);
    }).catch((e: DOMException) => setError(e?.name === 'NotAllowedError' ? 'Camera or microphone is blocked. Allow them in the address bar.' : 'No camera or microphone was found.'));
    return () => { alive = false; stopMeter(); s?.getTracks().forEach((t) => t.stop()); };
  }, [opts.camera, opts.mic, opts.cameraId, opts.micId]);
  return { stream, error, level };
}

/** A mirrored live video that fills its box (object-cover). */
export function CameraVideo({ stream, className = '' }: { stream?: MediaStream; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream ?? null; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted className={`absolute inset-0 w-full h-full object-cover [transform:scaleX(-1)] ${className}`} />;
}

/** The waveform pill's bars, driven by a 0–1 level. Heights follow a resting shape, scaled by the level. */
export function levelBars(level: number, base: number[]) {
  return base.map((h, i) => Math.max(3, Math.round(h * (0.35 + Math.min(1, level * 1.6) * (0.65 + 0.35 * Math.sin(i * 1.7 + Date.now() / 140))))));
}
