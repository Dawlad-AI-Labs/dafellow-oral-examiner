// What the examiner can do on screen, as tools. The model decides WHAT to show; this file decides HOW:
// it resolves targets against the document's text map, places ink, and logs every act to the ledger
// (an examiner circle before the student found it counts as help; see note_moment).
import { addMark, call, callGeneration, invalidateScreenWork, callTime, getStageDoc, log, resume } from './call';
import { resolveTarget, pageText, asTarget, type Target } from './document';
import { isProtected } from './penPlan';
import { revealKeys, takeDueReveals, type Reveal } from './reveals';
import { addNote, app, updateDraft, type NoteSection } from './app';
import { boardText, layoutBoard, findPlaced, emptyBoard, type BoardState, type Tone } from './board';
import { placeNote } from './ink';
import { uid } from './store';
import type { Mark, MomentKind } from './records';
import { lookAtInk } from './look';

export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> };

const target = { type: 'string', description: 'What to mark: its exact words as printed on the page (a number, a short phrase, a label) or a block id from the document map (e.g. "9.18"; join several with "+").' };
const page = { type: 'integer', description: 'Page number, if not the one on screen.' };
const tone = { type: 'string', enum: ['plain', 'warm', 'cool', 'good', 'grey'] };

export const examTools: ToolSpec[] = [
  { name: 'show_slide', description: 'Put a slide of their document on screen for both of you. Do this before talking about something on another slide.', parameters: { type: 'object', properties: { page: { type: 'integer' } }, required: ['page'] } },
  { name: 'point_at', description: 'Move your pointer to something on the page, without drawing, so they can find it.', parameters: { type: 'object', properties: { target, page }, required: ['target'] } },
  { name: 'circle', description: 'Circle one number or short phrase on the page by hand (never a whole sentence), optionally with a short handwritten note beside it (at most 4 words). Use right before you ask about it.', parameters: { type: 'object', properties: { target, page, note: { type: 'string' } }, required: ['target'] } },
  { name: 'underline', description: 'Underline several things on the page, one after another while you talk through them. Set numbered true to put 1, 2, 3 beside them in the order you will mention them.', parameters: { type: 'object', properties: { items: { type: 'array', items: target, minItems: 1, maxItems: 5 }, numbered: { type: 'boolean' }, page }, required: ['items'] } },
  { name: 'highlight', description: 'Run a highlighter over a line on the page.', parameters: { type: 'object', properties: { target, page }, required: ['target'] } },
  { name: 'write_note', description: 'Write a short handwritten note on the page near something (at most 5 words).', parameters: { type: 'object', properties: { text: { type: 'string' }, near: target, page }, required: ['text'] } },
  { name: 'clear_my_ink', description: 'Remove your own marks from the slide on screen (never the student’s).', parameters: { type: 'object', properties: {} } },
  {
    name: 'board',
    description: 'Open the shared board and draw a small worked picture together: a title, bars that compare splits, lines of working, and a flow of boxes with arrows. Send only the parts that change; set reset to start a fresh board. The layout is automatic.',
    parameters: {
      type: 'object',
      properties: {
        reset: { type: 'boolean' },
        title: { type: 'string', description: 'The question you are working on together.' },
        subtitle: { type: 'string', description: 'What changed, if you changed an assumption.' },
        bars: { type: 'array', maxItems: 3, items: { type: 'object', properties: { label: { type: 'string' }, segments: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' }, tone }, required: ['label', 'value'] } } }, required: ['label', 'segments'] } },
        math: { type: 'array', maxItems: 4, items: { type: 'string' }, description: 'Lines of working the student has already said; never the answer they are about to give.' },
        flow: { type: 'array', maxItems: 4, items: { type: 'object', properties: { text: { type: 'string' }, tone }, required: ['text'] } },
        circle: { type: 'string', description: 'Words of a board item to circle.' },
        note: { type: 'object', properties: { text: { type: 'string' }, near: { type: 'string' } }, required: ['text'] },
      },
    },
  },
  { name: 'back_to_slides', description: 'Close the board and go back to their slides.', parameters: { type: 'object', properties: { page } } },
  { name: 'set_question', description: 'Move the visible question list: mark the question you are now asking as current (1-based), or one as done when it has been answered.', parameters: { type: 'object', properties: { index: { type: 'integer' }, status: { type: 'string', enum: ['current', 'done'] } }, required: ['index', 'status'] } },
  { name: 'note_moment', description: 'Quietly note evidence for the professor: what they did on their own (independent), after a prompt (prompted), a hint you gave (hint), where they got stuck (stuck), something unclear such as a dropped sentence (unclear), or something they spotted before you pointed at it (spotted). One short sentence, in plain words.', parameters: { type: 'object', properties: { kind: { type: 'string', enum: ['independent', 'prompted', 'hint', 'stuck', 'unclear', 'spotted'] }, outcome: { type: 'string', description: 'Which "good answer shows" item it bears on.' }, text: { type: 'string' } }, required: ['kind', 'text'] } },
  { name: 'look_at_their_ink', description: 'Read what they have just written or drawn on the page or board. Use when they say they wrote something, or point at their drawing.', parameters: { type: 'object', properties: {} } },
  { name: 'end_exam', description: 'End the exam when every question has been covered or time is up, after you have thanked them.', parameters: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] } },
];

export const teachTools: ToolSpec[] = [
  { name: 'set_exam', description: 'Set the exam’s basics on the notes page when the professor says them.', parameters: { type: 'object', properties: { title: { type: 'string' }, brings: { type: 'string', description: 'What students bring' }, length_min: { type: 'integer' } } } },
  { name: 'should_show', description: 'Record what a good answer shows (the professor’s criteria), in a few words each. Replaces the list.', parameters: { type: 'object', properties: { items: { type: 'array', items: { type: 'string' }, maxItems: 6 } }, required: ['items'] } },
  { name: 'add_note', description: 'Write one short line on the exam notes page, in the professor’s own words where possible. Sections: how_to_ask (how you should question), leave_alone (what not to penalise or probe), examples (questions or answers they gave you as examples), note_for_you (what to note for them afterwards).', parameters: { type: 'object', properties: { section: { type: 'string', enum: ['how_to_ask', 'leave_alone', 'examples', 'note_for_you'] }, text: { type: 'string' } }, required: ['section', 'text'] } },
  { name: 'remove_note', description: 'Remove a line the professor takes back or corrects.', parameters: { type: 'object', properties: { section: { type: 'string', enum: ['how_to_ask', 'leave_alone', 'examples', 'note_for_you'] }, text: { type: 'string' } }, required: ['section', 'text'] } },
  { name: 'point_at', description: 'Point at something on the deck while you talk about it.', parameters: { type: 'object', properties: { target, page }, required: ['target'] } },
  { name: 'circle', description: 'Circle something on the deck to show the professor what you would ask about.', parameters: { type: 'object', properties: { target, page, note: { type: 'string' } }, required: ['target'] } },
];

const SECTION: Record<string, NoteSection> = { how_to_ask: 'howToAsk', leave_alone: 'leaveAlone', examples: 'examples', note_for_you: 'noteForYou' };


/** Pending speech-synced reveals: the mark appears when the examiner says its words (or a number), or by its deadline. */
export const reveals: Reveal[] = [];

/** Set from the activity: the student moves the pages. Then no mark, from the voice or the pen, may turn the page. */
let pageLocked = false;
export const setStudentMovesPages = (on: boolean) => { pageLocked = on; };
export const studentMovesPages = () => pageLocked;

function onSlide(t: Target) {
  const doc = getStageDoc();
  if (!doc) return { error: 'No document is on screen.' } as const;
  const s = call.get();
  // Enforced here, where the page actually changes, so no caller can get round it.
  const r = resolveTarget(doc, t, s.page, pageLocked && s.surface === 'deck' ? { onlyPage: s.page } : {});
  if ('error' in r) return r;
  // Enforced here too, for the same reason: what the current question asks the student to find stays unmarked.
  const current = s.questions.find((q) => q.status === 'current');
  if (isProtected(r.text, current?.protect)) return { error: `“${r.text}” is what the student is asked to find for the current question; leave it unmarked.` } as const;
  if (s.surface !== 'deck' || s.page !== r.page) {
    call.set({ surface: 'deck', page: r.page });
    log('slide', `Slide ${r.page}`, 'examiner', { page: r.page });
  }
  return { ...r, doc };
}

function setCursor(surface: string, x: number, y: number) {
  call.set({ cursor: { surface, x, y, at: Date.now() } });
}

function drawBoard(args: Record<string, unknown>): BoardState {
  const prev = args.reset ? emptyBoard() : call.get().board;
  const next: BoardState = { ...prev, updatedAt: Date.now() };
  if (typeof args.title === 'string') next.title = args.title;
  if (typeof args.subtitle === 'string') next.subtitle = args.subtitle;
  if (Array.isArray(args.bars)) next.bars = (args.bars as BoardState['bars']).map((r) => ({ label: String(r.label), segments: (r.segments ?? []).map((s) => ({ label: String(s.label), value: Number(s.value) || 0, tone: s.tone as Tone })) }));
  if (Array.isArray(args.math)) next.math = (args.math as unknown[]).map(String);
  if (Array.isArray(args.flow)) next.flow = (args.flow as { text: string; tone?: Tone }[]).map((s) => ({ text: String(s.text), tone: s.tone }));
  if (typeof args.circle === 'string' && args.circle.trim()) next.circled = [...next.circled.filter((c) => c !== args.circle), args.circle];
  const note = args.note as { text?: string; near?: string } | undefined;
  if (note?.text) next.notes = [...next.notes, { text: note.text, near: note.near, author: 'examiner' }];
  return next;
}

/** When the voice last used a screen tool itself (the pen helper keeps out of the way for a while). */
let voiceActed = 0;
export const voiceActedAt = () => voiceActed;
export function resetScreenTools() { voiceActed = 0; reveals.length = 0; }
const SCREEN = new Set(['show_page', 'show_slide', 'point_at', 'circle', 'highlight', 'underline', 'write_note', 'clear_my_marks', 'clear_my_ink', 'board', 'back_to_page', 'back_to_slides']);
/** The voice's own tool calls come through here (the pen helper calls runTool directly). */
export function runVoiceTool(name: string, raw: unknown) { if (SCREEN.has(name)) { invalidateScreenWork(); voiceActed = Date.now(); } return runTool(name, raw); }

/** True while a tool is changing the screen, so a move the examiner made is not taken for the participant's. */
let acting = 0;
export const examinerActing = () => acting > 0;

export async function runTool(name: string, raw: unknown): Promise<Record<string, unknown>> {
  if (revealGeneration !== callGeneration()) { reveals.length = 0; revealGeneration = callGeneration(); }
  acting++;
  try { return await runToolInner(name, raw); } finally { acting--; }
}

async function runToolInner(name: string, raw: unknown): Promise<Record<string, unknown>> {
  let args: Record<string, unknown> = {};
  try { args = typeof raw === 'string' ? (raw ? JSON.parse(raw) : {}) : ((raw as Record<string, unknown>) ?? {}); } catch { return { status: 'refused', reason: 'Arguments were not valid JSON.' }; }
  const s = call.get();
  const examiner = 'examiner' as const;
  switch (name) {
    case 'show_page':
    case 'show_slide': {
      const doc = getStageDoc();
      const n = Number(args.page);
      if (!doc || !(n >= 1 && n <= doc.pages.length)) return { status: 'refused', reason: doc ? `The document has ${doc.pages.length} pages.` : 'Nothing is shared on screen.' };
      if (pageLocked && n !== s.page) return { status: 'refused', reason: 'The participant controls the page.' };
      call.set({ surface: 'deck', page: n });
      log('slide', `Slide ${n}`, examiner, { page: n });
      return { status: 'done', on_screen: pageText(doc, n) };
    }
    case 'point_at': {
      const r = onSlide(asTarget(args.target, args.page));
      if ('error' in r) return { status: 'refused', reason: r.error };
      setCursor(`deck:${r.page}`, r.box.x + r.box.w * 0.85, r.box.y + r.box.h * 0.9);
      return { status: 'done', pointing_at: r.text };
    }
    case 'circle':
    case 'highlight': {
      if (s.surface === 'board' && name === 'circle') return runTool('board', { circle: args.target, note: args.note ? { text: args.note, near: args.target } : undefined });
      const r = onSlide(asTarget(args.target, args.page));
      if ('error' in r) return { status: 'refused', reason: r.error };
      const surface = `deck:${r.page}`;
      addMark({ author: examiner, kind: name === 'circle' ? 'circle' : 'highlight', surface, box: r.box, text: r.text });
      setCursor(surface, r.box.x + r.box.w * 0.7, r.box.y + r.box.h * 1.15);
      if (typeof args.note === 'string' && args.note.trim()) {
        const pageInfo = r.doc.pages[r.page - 1];
        const place = placeNote(r.box, pageInfo, args.note.length * 26);
        addMark({ author: examiner, kind: 'note', surface, box: { x: place.x, y: place.y, w: args.note.length * 26, h: 64 }, text: args.note.trim(), from: place.from, to: place.to });
      }
      log('mark', `${name === 'circle' ? 'Circled' : 'Highlighted'} “${r.text}”${args.note ? ` and wrote “${args.note}”` : ''}`, examiner, { page: r.page, refs: r.refs });
      return { status: 'done', marked: r.text };
    }
    case 'underline': {
      const items = Array.isArray(args.items) ? args.items : [];
      const numbered = args.numbered !== false && items.length > 1;
      const done: string[] = [];
      const now = Date.now();
      let i = 0;
      const seen = new Set<string>();
      for (const item of items.slice(0, 5)) {
        const r = onSlide(asTarget(item, args.page));
        if ('error' in r) continue; // skip what is not on the slide; draw the rest
        const key = JSON.stringify([r.page, r.box]);
        if (seen.has(key)) continue;
        seen.add(key);
        const mark = addMark({ author: examiner, kind: 'underline', surface: `deck:${r.page}`, box: r.box, text: r.text, number: numbered ? i + 1 : undefined, revealAt: i === 0 ? undefined : now + 900 * i + 600 });
        if (i > 0) {
          reveals.push({ id: mark.id, keys: revealKeys(i, r.text), deadline: now + 900 * i + 600 });
        }
        done.push(r.text);
        i++;
      }
      if (!done.length) return { status: 'refused', reason: 'None of those are on the page. Use the exact words as printed.' };
      log('mark', `Underlined ${done.map((d, k) => (numbered ? `${k + 1}. ` : '') + `“${d}”`).join(', ')}`, examiner);
      return { status: 'done', underlined: done, note: numbered ? 'Mention them in this order; each appears as you get to it.' : undefined };
    }
    case 'write_note': {
      const text = String(args.text ?? '').trim();
      if (!text) return { status: 'refused', reason: 'Empty note.' };
      if (s.surface === 'board') return runTool('board', { note: { text, near: args.near } });
      const doc = getStageDoc();
      if (!doc) return { status: 'refused', reason: 'No document is on screen.' };
      const r = args.near ? onSlide(asTarget(args.near, args.page)) : null;
      const p = doc.pages[(r && !('error' in r) ? r.page : s.page) - 1];
      const anchor = r && !('error' in r) ? r.box : { x: p.width * 0.62, y: p.height * 0.2, w: 10, h: 40 };
      const place = placeNote(anchor, p, text.length * 26);
      addMark({ author: examiner, kind: 'note', surface: `deck:${p.n}`, box: { x: place.x, y: place.y, w: text.length * 26, h: 64 }, text, from: r && !('error' in r) ? place.from : undefined, to: r && !('error' in r) ? place.to : undefined });
      log('mark', `Wrote “${text}”`, examiner);
      return { status: 'done' };
    }
    case 'clear_my_marks':
    case 'clear_my_ink': {
      const surface = s.surface === 'board' ? 'board' : `deck:${s.page}`;
      call.set((c) => ({ marks: c.marks.filter((m) => !(m.author === 'examiner' && m.surface === surface)), cursor: undefined }));
      return { status: 'done', now: 'Your marks on this page are gone and your pointer is hidden.' };
    }
    case 'board': {
      const next = drawBoard(args);
      call.set({ board: next, surface: 'board' });
      const { items } = layoutBoard(next);
      const circled = typeof args.circle === 'string' ? findPlaced(items, args.circle) : undefined;
      if (circled) setCursor('board', circled.x + circled.w * 0.8, circled.y + circled.h + 8);
      log('board', boardText(next), examiner, { board: next });
      return { status: 'done', board_now: boardText(next), ...(typeof args.circle === 'string' && !circled ? { warning: `Nothing on the board matches “${args.circle}”.` } : {}) };
    }
    case 'back_to_page':
    case 'back_to_slides': {
      const n = Number(args.page) || s.page || 1;
      if (pageLocked && n !== s.page) return { status: 'refused', reason: 'The participant controls the page.' };
      call.set({ surface: 'deck', page: n });
      log('slide', `Back to slide ${n}`, examiner, { page: n });
      return { status: 'done' };
    }
    case 'set_question': {
      const idx = Number(args.index) - 1;
      if (!(idx >= 0 && idx < s.questions.length)) return { status: 'refused', reason: `There are ${s.questions.length} questions.` };
      const status = args.status === 'done' ? 'done' : 'current';
      call.set((c) => ({ questions: c.questions.map((q, i) => (i === idx ? { ...q, status } : status === 'current' && q.status === 'current' ? { ...q, status: 'done' } : q)) }));
      log('question', `${status === 'current' ? 'Asking' : 'Covered'}: ${s.questions[idx].title}`, examiner, { index: idx + 1, status });
      return { status: 'done' };
    }
    case 'note_moment': {
      const kind = String(args.kind) as MomentKind;
      log('moment', String(args.text ?? ''), examiner, { kind, outcome: args.outcome });
      return { status: 'done' };
    }
    case 'look_at_their_ink': {
      const seen = await lookAtInk();
      call.set({ unseenInk: 0 });
      return { status: 'done', they_wrote: seen };
    }
    case 'end_exam': {
      invalidateScreenWork(); resetScreenTools(); call.set({ status: 'ended' });
      log('event', `The examiner ended the exam: ${String(args.summary ?? '')}`, examiner);
      window.dispatchEvent(new CustomEvent('examiner:end', { detail: { summary: args.summary } }));
      return { status: 'done' };
    }
    // ---- teaching ----
    case 'set_exam': {
      const patch: Record<string, unknown> = {};
      if (typeof args.title === 'string') patch.title = args.title;
      if (typeof args.length_min === 'number') patch.lengthMin = args.length_min;
      if (typeof args.brings === 'string') patch.brings = { ...app.get().draft.brings, documentName: args.brings };
      updateDraft(patch);
      return { status: 'done' };
    }
    case 'should_show': {
      const items = (Array.isArray(args.items) ? args.items : []).map(String).filter(Boolean);
      updateDraft((a) => {
        const known = a.outcomes.map((o) => ({ ...o, chosen: false }));
        for (const text of items) {
          const k = text.toLowerCase();
          const hit = known.find((o) => o.short.toLowerCase() === k || o.label.toLowerCase().includes(k) || k.includes(o.short.toLowerCase()));
          if (hit) hit.chosen = true; else known.push({ id: uid('o'), label: text, short: text, chosen: true, custom: true });
        }
        return { outcomes: known };
      });
      return { status: 'done' };
    }
    case 'add_note': {
      const section = SECTION[String(args.section)];
      const text = String(args.text ?? '').trim();
      if (!section || !text) return { status: 'refused', reason: 'Name a section and a line.' };
      addNote(section, { id: uid('n'), text, at: callTime(), source: 'professor' });
      return { status: 'done' };
    }
    case 'remove_note': {
      const section = SECTION[String(args.section)];
      const text = String(args.text ?? '').toLowerCase();
      if (!section) return { status: 'refused', reason: 'Unknown section.' };
      updateDraft((a) => ({ [section]: a[section].filter((n) => !n.text.toLowerCase().includes(text)) }));
      return { status: 'done' };
    }
  }
  return { status: 'refused', reason: `No tool called ${name}.` };
}

/** Called with each piece of the examiner's speech: reveals pending marks it mentions, and any past their deadline. */
export function syncReveals(spoken: string) {
  if (revealGeneration !== callGeneration()) { reveals.length = 0; revealGeneration = callGeneration(); }
  if (call.get().status !== 'live' || call.get().pausedSince) return;
  for (const id of takeDueReveals(reveals, spoken, Date.now())) {
    call.set((c) => ({ marks: c.marks.map((m: Mark) => (m.id === id ? { ...m, revealAt: undefined, at: callTime() } : m)) }));
  }
}
let revealGeneration = callGeneration();
call.subscribe(() => {
  const next = callGeneration();
  if (call.get().status === 'idle') voiceActed = 0;
  if (next !== revealGeneration) { reveals.length = 0; revealGeneration = next; }
});
setInterval(() => { if (reveals.length) syncReveals(''); }, 250);

export { resume };
