// After the call: the plan (before) and the evaluation (after). Both are suggestions for the professor;
// nothing counts until they approve it. The prompts and mappings are in evaluationInput.ts.
import { api } from './look';
import type { Doc } from './document';
import type { Activity, Attempt, Evaluation, Question } from './records';
import { slogTo } from './sessionlog';
import { helper } from './engineConfig';
import { PLAN_INSTRUCTIONS, PLAN_SCHEMA, EVALUATION_INSTRUCTIONS, EVALUATION_SCHEMA, buildPlanInput, buildEvaluationInput, toQuestions, toEvaluation, type EvaluationJson } from './evaluationInput';

/** The points the examiner might cover in one conversation, from the criteria and the document. Ideas for the
 * voice, not a script. On failure there are simply no points: the examiner works from the criteria. */
export async function planQuestions(a: Activity, doc?: Doc): Promise<Question[]> {
  try {
    const { json } = await api<{ json: { points: { title: string; intent: string; outcomeId: string; page: number | null }[] } }>('/api/respond', {
      instructions: PLAN_INSTRUCTIONS, input: buildPlanInput(a, doc), schema: PLAN_SCHEMA, effort: 'low',
    });
    return toQuestions(json);
  } catch (e) {
    console.warn('planning points failed; the examiner works from the criteria', e);
    return [];
  }
}

export async function evaluateAttempt(a: Activity, at: Attempt, opts: { model?: string; effort?: string; log?: boolean } = {}): Promise<Evaluation> {
  const { json } = await api<{ json: EvaluationJson }>('/api/respond', {
    instructions: EVALUATION_INSTRUCTIONS, input: buildEvaluationInput(a, at), schema: EVALUATION_SCHEMA,
    effort: opts.effort ?? helper('marker').effort, model: opts.model ?? helper('marker').model,
  });
  if (opts.log !== false) slogTo(at.id, 'evaluation', { result: json });
  return toEvaluation(json, a);
}
