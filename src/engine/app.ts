// Durable demo state: the activity being set up, the one the student call sits, and the attempts.
// Kept in localStorage (uploaded PDFs in IndexedDB); a real deployment would keep these in a backend.
import { createStore, useSlice } from './store';
import type { Activity, Attempt, Note } from './records';
import { blankActivity, publishedDefault } from '../fixtures';
import { slogTo } from './sessionlog';

type AppState = {
  draft: Activity; // the professor's activity, as edited on the launcher and by teaching
  published: Activity; // what the student call sits
  attempts: Attempt[];
  uploads: { id: string; name: string; pages?: number }[]; // uploaded PDFs kept in IndexedDB
  /** Which voice adapter runs the call. 'realtime' and 'live' need OPENAI_API_KEY; 'phonic' needs PHONIC_API_KEY. */
  voice: 'phonic' | 'live' | 'realtime';
};

export const app = createStore<AppState>(
  { draft: blankActivity(), published: publishedDefault(), attempts: [], uploads: [], voice: 'realtime' },
  'oral-examiner-v1',
);

export const useApp = <R,>(select: (s: AppState) => R) => useSlice(app, select);

export function updateDraft(patch: Partial<Activity> | ((a: Activity) => Partial<Activity>)) {
  app.set((s) => {
    const next = typeof patch === 'function' ? patch(s.draft) : patch;
    return { draft: { ...s.draft, ...next, updatedAt: Date.now() } };
  });
}

export type NoteSection = 'howToAsk' | 'leaveAlone' | 'examples' | 'noteForYou';

export function addNote(section: NoteSection, note: Note) {
  updateDraft((a) => ({ [section]: [...a[section].filter((n) => n.text.toLowerCase() !== note.text.toLowerCase()), note] } as Partial<Activity>));
}

export function saveAttempt(attempt: Attempt) {
  if (attempt.evaluation?.approved || attempt.evaluation?.criteria.some((c) => c.decision)) slogTo(attempt.id, 'review', { approved: !!attempt.evaluation?.approved, decisions: attempt.evaluation?.criteria.map((c) => ({ outcome: c.outcomeId, suggested: c.level, decision: c.decision ?? null })), feedback: attempt.evaluation?.feedback });
  app.set((s) => ({ attempts: [attempt, ...s.attempts.filter((a) => a.id !== attempt.id)].slice(0, 20) }));
}

export function resetDemo() {
  app.set({ draft: blankActivity(), published: publishedDefault(), attempts: [] });
}

// ---- Uploaded documents live in IndexedDB (too large for localStorage). ----
const DB = 'oral-examiner-docs';
const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open(DB, 1);
  req.onupgradeneeded = () => req.result.createObjectStore('docs');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
export async function putUpload(id: string, data: ArrayBuffer) {
  const db = await open();
  await new Promise<void>((resolve, reject) => { const tx = db.transaction('docs', 'readwrite'); tx.objectStore('docs').put(data, id); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
}
export async function getUpload(id: string): Promise<ArrayBuffer | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => { const req = db.transaction('docs').objectStore('docs').get(id); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}
