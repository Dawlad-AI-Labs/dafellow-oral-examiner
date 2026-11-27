// Shared by the offline tests and tools/probe-offline.mjs: the sample deck's text map built with pdf.js in Node.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { mapPdf } from '../src/engine/pdfmap.ts';
import type { DocData } from '../src/engine/targets.ts';

export const SAMPLE_PDF = fileURLToPath(new URL('../public/samples/northwind-deck.pdf', import.meta.url));

export async function loadPdfData(path: string, name = 'deck.pdf'): Promise<DocData> {
  const data = new Uint8Array(readFileSync(path));
  const pdf = await pdfjs.getDocument({ data, useSystemFonts: false, verbosity: 0 }).promise;
  return { id: name, name, pages: await mapPdf(pdf as never) };
}

let cached: Promise<DocData> | undefined;
export const sampleDoc = () => (cached ??= loadPdfData(SAMPLE_PDF, 'Northwind Roasters · unit economics.pdf'));
