import type { Instructions } from '../instructions';
import type { ToolSpec } from '../tools';

export type VoiceEvent =
  | { type: 'started' }
  | { type: 'state'; state: 'listening' | 'thinking' | 'speaking' }
  | { type: 'said'; text: string; final: boolean; replace?: boolean } // the examiner's words; replace: the final text is the whole utterance (it was cut off)
  | { type: 'heard'; text: string; final: boolean } // the participant's words
  | { type: 'level'; level: number }
  | { type: 'dropped'; why: string }
  | { type: 'error'; message: string }
  | { type: 'trace'; kind: string; data?: unknown }
  | { type: 'ended' }; // the voice itself ended the conversation

export type VoiceStart = {
  instructions: Instructions;
  tools: ToolSpec[];
  onEvent: (e: VoiceEvent) => void;
  onTool: (name: string, args: unknown) => Promise<Record<string, unknown>>;
  micDeviceId?: string;
  /** Use this stream instead of the microphone (the synthetic student, src/dev/studentSim.ts). */
  inputStream?: MediaStream;
  /** Lines the voice is told before anything else (what is on screen, a recap after a reconnect). */
  history: string[];
  greet: boolean;
};

export interface VoiceSession {
  stop(): void;
  setMuted(muted: boolean): void;
  /** Quiet background the voice should know, not react to (the slide text after a change). */
  context(text: string): void;
  /** Something that just happened, to respond to naturally: "[Event] They moved to slide 4." */
  event(text: string): void;
  /** A direct instruction, e.g. stop talking now. */
  directive(text: string): void;
  /** Ask for a reply now, guided by this instruction (Phonic only; others fall back to event). */
  reply?(text: string): void;
  /** Typed words from the participant. */
  type(text: string): void;
  /** The microphone and the examiner's voice, for the recording. */
  streams(): { mic?: MediaStream; remote?: MediaStream };
}
