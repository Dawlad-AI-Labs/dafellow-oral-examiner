// Browser side of the document engine: loads a PDF with pdf.js, renders pages to canvas, makes thumbnails.
// The text map and target resolution live in targets.ts (pure) and pdfmap.ts (pdf.js to blocks).
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { mapPdf } from './pdfmap.ts';
import type { DocData } from './targets.ts';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export { resolveTarget, documentMap, pageText, union, asTarget } from './targets.ts';
export type { Block, PageInfo, Target, Resolved, DocData } from './targets.ts';
export type Doc = DocData & { pdf: pdfjs.PDFDocumentProxy };

const cache = new Map<string, Promise<Doc>>();

export function loadDocument(source: { url?: string; data?: ArrayBuffer; id: string; name: string }): Promise<Doc> {
  const hit = cache.get(source.id);
  if (hit) return hit;
  const promise = (async () => {
    const task = pdfjs.getDocument(source.data ? { data: new Uint8Array(source.data) } : { url: source.url! });
    const pdf = await task.promise;
    return { id: source.id, name: source.name, pages: await mapPdf(pdf), pdf };
  })();
  cache.set(source.id, promise);
  promise.catch(() => cache.delete(source.id));
  return promise;
}

/** Render a page to a canvas at the given CSS width. Cancels a previous render on the same canvas. */
const running = new WeakMap<HTMLCanvasElement, pdfjs.RenderTask>();
export async function renderPage(doc: Doc, n: number, canvas: HTMLCanvasElement, cssWidth: number) {
  const page = await doc.pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const scale = (cssWidth / base.width) * dpr;
  const vp = page.getViewport({ scale });
  running.get(canvas)?.cancel();
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${(cssWidth * base.height) / base.width}px`;
  const task = page.render({ canvas, viewport: vp });
  running.set(canvas, task);
  try { await task.promise; } catch (e) { if ((e as Error)?.name !== 'RenderingCancelledException') throw e; }
}

/** A small image of a page, for the thumbnail rail. */
const thumbs = new Map<string, Promise<string>>();
export function pageThumb(doc: Doc, n: number, width = 128): Promise<string> {
  const key = `${doc.id}:${n}:${width}`;
  if (!thumbs.has(key)) {
    thumbs.set(key, (async () => {
      const c = document.createElement('canvas');
      await renderPage(doc, n, c, width);
      return c.toDataURL('image/png');
    })());
  }
  return thumbs.get(key)!;
}
