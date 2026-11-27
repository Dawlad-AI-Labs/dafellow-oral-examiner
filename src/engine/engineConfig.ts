// The helper models that sit beside the voice: the pen director and note-taker ("notes"), and the marker that
// drafts the evaluation. Each has a reasoning effort and says in which situations it runs. The model itself is
// chosen on the server (EXAMINER_REASONING_MODEL in .env.local), so a page never names a provider.
export type HelperId = 'notes' | 'marker';
export type Situation = 'meetings' | 'practice' | 'counted';
export type Effort = 'none' | 'low' | 'medium';

type Helper = { id: HelperId; job: string; effort: Effort; when: Situation[]; enabled: boolean };

export const HELPERS: Helper[] = [
  { id: 'notes', job: 'Pen director and note-taker: what is on screen, the question list, the notes page', effort: 'none', when: ['meetings', 'practice', 'counted'], enabled: true },
  { id: 'marker', job: 'Drafts the evidence-linked evaluation after the call', effort: 'low', when: ['practice', 'counted'], enabled: true },
];

/** What a helper should run with right now: whether it runs in this situation and its reasoning effort.
 * `model` is left undefined so the server's default applies; pass one in an API call to override it. */
export function helper(id: HelperId, situation?: Situation): { on: boolean; model: string | undefined; effort: Effort } {
  const h = HELPERS.find((x) => x.id === id)!;
  return { on: h.enabled && (!situation || h.when.includes(situation)), model: undefined, effort: h.effort };
}
