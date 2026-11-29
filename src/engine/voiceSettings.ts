// The voice settings the examiner sends to Phonic for one call, and how plain choices (time to think, small
// acknowledgements, background sound, pace) map to Phonic's fields. Defaults are hand-tuned values from the
// original prototype: speed 1.2, office room tone at 10 %, backchannel 0.15, natural ending + choose-not-to-respond.
// Only the Phonic voice uses this; OpenAI voices take their settings on the server (server/openai.mjs).
export type Think = 'short' | 'medium' | 'long' | 'longest';
export type Ack = 'none' | 'few' | 'some' | 'often';
export type Ambience = 'off' | 'quiet' | 'office' | 'cafe';
export type ModeVoice = { think: Think; ack: Ack; background: Ambience };

export type PhonicEngine = {
  /** A Phonic voice id (see GET /api/phonic/voices). */
  voiceId: string;
  model: 'phonic-1' | 'phonic-0.5';
  intelligence: 'standard' | 'high';
  /** audio_speed at "Natural"; "A little slower" and "Slower" scale it down. */
  baseSpeed: number;
  /** Room-tone volume when a mode's background is on (0 to 1; 0.1 = 10 %). */
  backgroundLevel: number;
  /** Backchannel aggressiveness for Few / Some / Often. */
  backchannel: { few: number; some: number; often: number };
  minWordsToInterrupt: number;
  /** "Are you still there?" after this many silent seconds, outside counted exams; null = never. */
  noInputPokeSec: number | null;
  vad: { threshold: number | null; minSilenceMs: number | null; minSpeechMs: number | null; prebufferMs: number | null };
  /** Phonic built-in tools: end a conversation naturally (teaching call only), stay silent while someone thinks. */
  builtIns: { naturalEnding: boolean; chooseNotToRespond: boolean; respondAfterSec: number | null };
  keywords: string[];
  pronunciation: { word: string; pronunciation: string }[];
  redaction: boolean;
  /** Delete transcripts and audio in Phonic after this many hours; null keeps them. */
  retentionHours: number | null;
};

export type VoiceSettings = {
  pace: 'slower' | 'little-slower' | 'natural';
  practice: ModeVoice;
  counted: ModeVoice;
  engine: PhonicEngine;
};

export const DEFAULT_ENGINE: PhonicEngine = {
  voiceId: 'sabrina',
  model: 'phonic-1',
  intelligence: 'standard',
  baseSpeed: 1.2,
  backgroundLevel: 0.1,
  backchannel: { few: 0.08, some: 0.15, often: 0.3 },
  minWordsToInterrupt: 1,
  noInputPokeSec: 45,
  vad: { threshold: null, minSilenceMs: null, minSpeechMs: null, prebufferMs: null },
  builtIns: { naturalEnding: true, chooseNotToRespond: true, respondAfterSec: null },
  keywords: [],
  pronunciation: [],
  redaction: false,
  retentionHours: null,
};

export const DEFAULT_VOICE: VoiceSettings = {
  pace: 'natural',
  practice: { think: 'medium', ack: 'some', background: 'off' },
  counted: { think: 'long', ack: 'few', background: 'off' },
  engine: DEFAULT_ENGINE,
};

/** The settings in force: the defaults, with any overrides a developer saved in this browser
 * (localStorage "examiner.voiceSettings", the same shape as DEFAULT_VOICE, partial is fine). */
export function voiceSettings(): VoiceSettings {
  let v: Partial<VoiceSettings> | undefined;
  try { v = JSON.parse(localStorage.getItem('examiner.voiceSettings') ?? 'null') ?? undefined; } catch { /* storage blocked or bad JSON */ }
  return v ? { ...DEFAULT_VOICE, ...v, engine: { ...DEFAULT_ENGINE, ...v.engine, vad: { ...DEFAULT_ENGINE.vad, ...v.engine?.vad }, builtIns: { ...DEFAULT_ENGINE.builtIns, ...v.engine?.builtIns }, backchannel: { ...DEFAULT_ENGINE.backchannel, ...v.engine?.backchannel } } } : DEFAULT_VOICE;
}

// ---- The words on screen ----

export const THINK: Record<Think, { label: string; phonic: string }> = {
  short: { label: 'Short', phonic: 'standard' },
  medium: { label: 'Medium', phonic: 'relaxed' },
  long: { label: 'Long', phonic: 'patient' },
  longest: { label: 'Longest', phonic: 'very_patient' },
};
export const ACK: Record<Ack, string> = { none: 'None', few: 'Few', some: 'Some', often: 'Often' };
export const AMBIENCE: Record<Ambience, { label: string; noise: 'office' | 'coffee-shop' | null; scale: number }> = {
  off: { label: 'Off', noise: null, scale: 0 },
  quiet: { label: 'Quiet room', noise: 'office', scale: 0.5 },
  office: { label: 'Office', noise: 'office', scale: 1 },
  cafe: { label: 'Café', noise: 'coffee-shop', scale: 1 },
};
/** Phonic accepts speeds in steps of 0.1, so each pace is a step below the base speed. */
export const PACE: Record<VoiceSettings['pace'], { label: string; steps: number }> = {
  slower: { label: 'Slower', steps: 2 },
  'little-slower': { label: 'A little slower', steps: 1 },
  natural: { label: 'Natural', steps: 0 },
};
export const paceSpeed = (base: number, pace: VoiceSettings['pace']) => Math.max(0.5, Math.round((base - PACE[pace].steps * 0.1) * 10) / 10);

/** meeting: the teaching call; practice: an exam that does not count; counted: an exam that counts (no room tone, no "are you still there"). */
export type Situation = 'meeting' | 'practice' | 'counted';

/** The Phonic config fields for one call, from the settings and the situation. */
export function phonicProfile(situation: Situation): Record<string, unknown> {
  const v = voiceSettings();
  const e = v.engine;
  const m = situation === 'counted' ? v.counted : v.practice;
  const pace = v.pace;
  const amb = situation === 'counted' ? AMBIENCE.off : AMBIENCE[m.background];
  const builtIns: unknown[] = [];
  if (e.builtIns.chooseNotToRespond) builtIns.push(e.builtIns.respondAfterSec ? { type: 'built_in', name: 'choose_not_to_respond', tool_config: { respond_after_sec: e.builtIns.respondAfterSec } } : 'choose_not_to_respond');
  // Ending on its own is right for a meeting; an exam ends when the examiner has covered the plan (end_exam).
  if (e.builtIns.naturalEnding && situation === 'meeting') builtIns.push('natural_conversation_ending');
  return {
    voice_id: e.voiceId,
    model: e.model,
    intelligence_level: e.intelligence,
    audio_speed: paceSpeed(e.baseSpeed, pace),
    turn_taking: THINK[m.think].phonic,
    enable_assistant_backchannel: m.ack !== 'none',
    ...(m.ack !== 'none' ? { assistant_backchannel_aggressiveness: e.backchannel[m.ack] } : {}),
    background_noise: amb.noise,
    background_noise_level: amb.noise ? Math.round(e.backgroundLevel * amb.scale * 100) / 100 : 0,
    min_words_to_interrupt: e.minWordsToInterrupt,
    // Counted exams never ask "are you still there?": silence is thinking time.
    no_input_poke_sec: situation === 'counted' ? null : e.noInputPokeSec,
    ...(e.vad.threshold != null ? { vad_threshold: e.vad.threshold } : {}),
    ...(e.vad.minSilenceMs != null ? { vad_min_silence_duration_ms: e.vad.minSilenceMs } : {}),
    ...(e.vad.minSpeechMs != null ? { vad_min_speech_duration_ms: e.vad.minSpeechMs } : {}),
    ...(e.vad.prebufferMs != null ? { vad_prebuffer_duration_ms: e.vad.prebufferMs } : {}),
    ...(e.pronunciation.length ? { pronunciation_dictionary: e.pronunciation } : {}),
    enable_redaction: e.redaction,
    ...(e.retentionHours != null ? { data_retention_policy: { zero_data_retention: false, transcripts: { delete_after_hours: e.retentionHours }, audio_recordings: { delete_after_hours: e.retentionHours } } } : {}),
    __builtInTools: builtIns,
    __keywords: e.keywords,
  };
}

