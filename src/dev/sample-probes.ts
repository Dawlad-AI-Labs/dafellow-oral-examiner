// Targets the examiner might name on the synthetic sample deck (public/samples/northwind-deck.pdf), with what each
// should resolve to. Shared by the /dev/doc page, the offline probe (tools/probe-offline.mjs) and the tests, so
// "does the target resolver still find the number on the page?" has one definition. `expect` is a substring of the
// text the resolver returns; `page` is where it should land.
import type { Target } from '../engine/targets.ts';

export type SampleProbe = { name: string; target: Target; currentPage: number; page: number; expect: string };

export const SAMPLE_PROBES: SampleProbe[] = [
  { name: 'a figure inside a block', target: { text: '$5.48', page: 4 }, currentPage: 4, page: 4, expect: '$5.48' },
  { name: 'a phrase', target: { text: 'Green coffee' }, currentPage: 4, page: 4, expect: 'Green coffee' },
  { name: 'a table row across columns', target: { text: 'Shipping -$4.20' }, currentPage: 4, page: 4, expect: 'Shipping' },
  { name: 'a number found on another page', target: { text: '6%' }, currentPage: 1, page: 5, expect: '6%' },
  { name: 'a quote inside a longer block', target: { text: '2.9% plus 30 cents', page: 3 }, currentPage: 3, page: 3, expect: '2.9% plus 30 cents' },
  { name: 'a block id', target: { ref: '4.1' }, currentPage: 4, page: 4, expect: 'What is left per bag' },
  { name: 'the answer at the end of a chain', target: { text: '2,400' }, currentPage: 7, page: 7, expect: '2,400' },
  { name: 'the changed assumption', target: { text: '$4.68' }, currentPage: 8, page: 8, expect: '$4.68' },
];
