// Shared wording for the deck the exam uses .
import type { Activity } from '../../engine/records';
import { sampleDeck } from '../../fixtures';

/** What students bring, in plain words. */
export function deckLabel(a: Activity) {
  if (a.brings.kind === 'talk') return 'Nothing, they just talk';
  if (a.brings.sample || !a.brings.documentId) return sampleDeck.label;
  return (a.brings.documentName ?? 'Their deck').replace(/\.pdf$/i, '');
}

/** A short deck fact ("Northwind Roasters · 8 slides"); nothing for a spoken exam. */
export function deckFact(a: Activity, pagesKnown?: number) {
  if (a.brings.kind === 'talk') return '';
  const name = a.brings.sample || !a.brings.documentId ? sampleDeck.name.split(' · ')[0] : (a.brings.documentName ?? 'Their deck').replace(/\.pdf$/i, '');
  const pages = a.brings.pages ?? pagesKnown;
  return pages ? `${name} · ${pages} slides` : name;
}
