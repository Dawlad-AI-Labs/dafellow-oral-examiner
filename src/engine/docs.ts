// Which document an activity uses: the sample deck, or a PDF the professor uploaded (kept in IndexedDB).
import { loadDocument, type Doc } from './document';
import { getUpload, putUpload, app, updateDraft } from './app';
import type { Activity } from './records';
import { sampleDeck } from '../fixtures';
import { uid } from './store';

export async function activityDoc(a: Activity): Promise<Doc | undefined> {
  if (a.brings.kind === 'talk') return undefined;
  if (a.brings.sample || !a.brings.documentId) return loadDocument({ id: 'sample', url: sampleDeck.url, name: sampleDeck.name });
  const data = await getUpload(a.brings.documentId);
  if (!data) return loadDocument({ id: 'sample', url: sampleDeck.url, name: sampleDeck.name });
  return loadDocument({ id: a.brings.documentId, data, name: a.brings.documentName ?? 'Uploaded deck.pdf' });
}

/** The professor uploads a student's deck (PDF). Returns the page count. */
export async function uploadDeck(file: File): Promise<number> {
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) throw new Error('Upload a PDF. Export slides as PDF first.');
  const data = await file.arrayBuffer();
  const id = uid('doc-');
  await putUpload(id, data.slice(0));
  const doc = await loadDocument({ id, data, name: file.name });
  app.set((s) => ({ uploads: [...s.uploads, { id, name: file.name, pages: doc.pages.length }] }));
  updateDraft((d) => ({ brings: { ...d.brings, documentId: id, documentName: file.name, pages: doc.pages.length, sample: false } }));
  return doc.pages.length;
}

/** Use the sample deck. */
export async function useSampleDeck(): Promise<number> {
  const doc = await loadDocument({ id: 'sample', url: sampleDeck.url, name: sampleDeck.name });
  updateDraft((d) => ({ brings: { ...d.brings, documentId: undefined, documentName: sampleDeck.name, pages: doc.pages.length, sample: true } }));
  return doc.pages.length;
}
