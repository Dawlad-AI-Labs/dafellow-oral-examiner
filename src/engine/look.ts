// Vision only when needed: when the student has drawn or written, the stage is captured as one image
// and a reasoning model reads it. The voice never streams video frames.
import { call, getStageDoc } from './call';
import { pageText } from './document';
import { boardText } from './board';

let capture: (() => Promise<string | undefined>) | undefined;
/** The stage registers how to capture itself (slide + ink, or the board) as a PNG data URL. */
export const registerCapture = (fn: typeof capture) => { capture = fn; };

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json as T;
}

export async function lookAtInk(): Promise<string> {
  const s = call.get();
  const theirs = s.marks.filter((m) => m.author !== 'examiner');
  if (!theirs.length) return 'They have not written or drawn anything yet.';
  const image = await capture?.().catch(() => undefined);
  const doc = getStageDoc();
  const context = s.surface === 'board' ? `The shared board holds:\n${boardText(s.board)}` : doc ? `Slide ${s.page} reads:\n${pageText(doc, s.page)}` : '';
  if (!image) return `They made ${theirs.length} marks; the picture could not be captured.`;
  const { text } = await api<{ text: string }>('/api/respond', {
    instructions: 'You read a student’s handwriting and drawings on a slide or whiteboard during an oral exam. Ink in red or blue is the student’s; dark or green ink is the examiner’s. Say exactly what the student wrote (numbers and symbols as written) and what they circled or pointed to, relative to the printed content. Two or three plain sentences. Do not judge whether it is right.',
    input: [{ role: 'user', content: [{ type: 'input_text', text: context }, { type: 'input_image', image_url: image, detail: 'high' }] }],
    effort: 'low',
  });
  return text.trim();
}
