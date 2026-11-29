import { exactSpan } from './targets.ts';
// Speech-synced ink: numbered underlines after the first stay hidden until the examiner says them (their number,
// their ordinal, a figure or a key word from the target), with a deadline as the fallback. Pure, so it can be tested.
export type Reveal = { id: string; keys: string[]; deadline: number };

export const numberWords = ['one', 'two', 'three', 'four', 'five'];
export const ordinalWords = ['first', 'second', 'third', 'fourth', 'fifth'];

/** The words that reveal the i-th (0-based) underline: its number, its ordinal, its figures, its longest word. */
export function revealKeys(i: number, text: string): string[] {
  const digits = text.normalize('NFKC').replace(/[‐-―−]/g, '-').replace(/([+-])[$£€](?=\d)/g, '$1').match(/[+-]?\d+(?:[.,]\d+)*/g) ?? [];
  const word = (text.normalize('NFKC').toLowerCase().match(/[\p{L}]+/gu) ?? []).sort((a, b) => b.length - a.length)[0];
  return [numberWords[i], ordinalWords[i], ...digits, word].filter(Boolean) as string[];
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The key is said as a whole word or number: "one" in "money" or "5" in "50" does not count. */
export const saysWord = (said: string, key: string) => !!key && new RegExp(`(^|[^\\p{L}\\p{N}])${esc(key)}(?![\\p{L}\\p{N}]|[.,]\\d)`, 'u').test(said);

/** Remove and return the ids of reveals that are due: their deadline passed, or the examiner's words so far mention a key. */
export function takeDueReveals(pending: Reveal[], spoken: string, now: number): string[] {
  const said = spoken.toLowerCase();
  const due: string[] = [];
  for (let i = pending.length - 1; i >= 0; i--) {
    const r = pending[i];
    if (now >= r.deadline || r.keys.some((k) => exactSpan(said, k) >= 0)) { due.push(r.id); pending.splice(i, 1); }
  }
  return due;
}
