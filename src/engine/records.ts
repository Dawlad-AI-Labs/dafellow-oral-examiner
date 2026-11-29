// The records the engine keeps. Course, appointment and activity are separate and linked:
// an activity never redefines the course or the examiner. See docs/ARCHITECTURE.md.

export type Person = { name: string; short: string; initials: string };

export type Course = { id: string; code: string; title: string; term: string };

/** What the examiner is, for this course: who directs it and what it may do. */
export type Appointment = {
  id: string;
  courseId: string;
  examinerName: string; // shown on tiles and captions, e.g. "Examiner"
  directedBy: Person;
  mayGrade: false; // the examiner never gives marks; the professor decides afterwards
};

export type ActivityKind = 'defence' | 'tutorial' | 'practice' | 'reflection' | 'critique';
export type BringKind = 'slides' | 'pdf' | 'document' | 'image' | 'talk';

/** One line in the professor's notes. `at` is ms into the meeting when it was said (the ▷ 02:10 chip).
 * source: professor (their words), examiner (the examiner's own suggestion), default (house style), document (read in a file, `ref` says where).
 * removedAt: struck through with Undo until the page is left. */
export type Note = { id: string; text: string; at?: number; source: 'professor' | 'examiner' | 'default' | 'document'; ref?: string; removedAt?: number; meetingId?: string };

/** What students should show. `source` is where it came from (an outline outcome, a handout, the examiner's suggestion, the professor). */
export type Outcome = {
  id: string; label: string; short: string; chosen: boolean; custom?: boolean;
  source?: { kind: 'outline' | 'handout' | 'suggestion' | 'professor'; label: string };
  points?: number;
  /** A tiny picture of where it shows in the sample (the "20%" circle), as text for the thumbnail. */
  sampleRef?: { page: number; text: string };
  /** The plan's table: how the examiner gets at it, and what counts. */
  how?: string;
  counts?: string;
};

/** A question the examiner plans to cover. The wording adapts in the call; this is the intent. */
/** `protect`: words or figures on the student's document that the student must find unaided for this question. While the
 * question is current, no mark from the voice or the pen may land on them (tools.ts onSlide). */
export type Question = { id: string; title: string; intent: string; outcomeId?: string; page?: number; protect?: string[] };

/** The reusable anatomy of any activity (purpose, starting work, interaction, contribution, evidence, outcome). */
export type Activity = {
  id: string;
  kind: ActivityKind;
  courseId: string;
  appointmentId: string;
  owner: Person;
  title: string; // "Defend your investor deck"
  defend: string; // one plain sentence
  example?: string; // the example they started from
  outcomes: Outcome[]; // what a good answer shows
  brings: { kind: BringKind; documentId?: string; documentName?: string; pages?: number; sample?: boolean };
  lengthMin: number;
  points?: number;
  tries: number;
  howToAsk: Note[];
  leaveAlone: Note[];
  examples: Note[];
  noteForYou: Note[];
  questions: Question[];
  madeFrom?: { callMs: number; recordingId?: string };
  schedule?: { opens: string; closes: string; extraTime: string[]; tries?: 'unlimited' | number };
  status: 'draft' | 'understood' | 'trialled' | 'published';
  updatedAt: number;
  // ---- Optional fields the examiner can use ----
  /** practice: no mark, feedback only. graded: counts toward a grade. */
  counts?: 'practice' | 'graded';
  /** Short name on chips: "Investor pitch · practice". */
  label?: string;
  /** One sentence on why students do this. */
  why?: string;
  /** What to listen for, and how much to help (free-text notes, like howToAsk). */
  listenFor?: Note[];
  help?: Note[];
  /** Who moves the pages of the shared document: the student only, or either of you (default). */
  studentMovesPages?: boolean;
  /** The page the shared document opens on (1 by default). */
  startPage?: number;
};

// ---- What happens in a call ----

export type Author = 'examiner' | 'student' | 'professor';

/** A point on a page, in that page's own units (pdf.js viewport at scale 1). */
export type Box = { x: number; y: number; w: number; h: number };

export type MarkKind = 'circle' | 'underline' | 'box' | 'highlight' | 'arrow' | 'note' | 'stroke' | 'pointer';

export type Mark = {
  id: string;
  author: Author;
  kind: MarkKind;
  surface: string; // 'deck:<page>' or 'board'
  box?: Box; // target box for circle/underline/box/highlight
  points?: [number, number, number?][]; // freehand stroke points (with pressure)
  from?: [number, number];
  to?: [number, number];
  text?: string; // note text or the target's text
  number?: number; // numbered underline
  at: number; // ms since the call started
  revealAt?: number; // for speech-synced reveal; undefined = shown
  seed: number; // keeps hand-drawn shapes stable across renders
};

export type LedgerKind =
  | 'said' // examiner speech (final)
  | 'heard' // participant speech (final)
  | 'mark'
  | 'question'
  | 'moment'
  | 'slide'
  | 'board'
  | 'pause'
  | 'resume'
  | 'hand'
  | 'event'
  | 'error';

export type LedgerEntry = { t: number; kind: LedgerKind; who?: Author; text: string; data?: Record<string, unknown> };

export type MomentKind = 'independent' | 'prompted' | 'hint' | 'stuck' | 'unclear' | 'spotted' | 'audio';

export type CriterionVerdict = {
  outcomeId: string;
  label: string;
  level: 'independent' | 'partial' | 'not_shown';
  sure: boolean;
  notSureWhy?: string;
  evidence: { t: number; text: string; quote?: string }[];
  decision?: { agreed: boolean; level?: CriterionVerdict['level']; note?: string };
};

export type Evaluation = {
  criteria: CriterionVerdict[];
  moments: { t: number; kind: MomentKind | 'said' | 'drew'; text: string }[];
  questionsAsked: number;
  hints: number;
  feedback: string;
  approved?: boolean;
};

export type Attempt = {
  id: string;
  activityId: string;
  who: Person & { role: 'student' | 'trial' };
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  ledger: LedgerEntry[];
  marks: Mark[];
  board?: import('./board').BoardState;
  recordingId?: string;
  evaluation?: Evaluation;
};
