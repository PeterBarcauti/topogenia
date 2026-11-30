// presenterRules.ts
// Pure selectors for the rules cited by the presented step on the presentation stage (lot 8, P-regles2, contrat-api-A.md section 1): reuses `Rule`, `RuleStep` and `RulesView` from `features/rules/model/rulesTypes.ts` without duplicating any contract type or network helper (`readRules` lives in `features/rules/rulesApi.ts`).

import type { Rule, RuleStep, RulesView } from '../../rules/model/rulesTypes.ts';

export type CitedPresenterRule =
  | { readonly kind: 'known'; readonly id: string; readonly rule: Rule }
  | { readonly kind: 'unknown'; readonly id: string };

function citesStep(steps: readonly RuleStep[], step: { readonly id: string; readonly code: string }, matchByCode: boolean): boolean {
  return steps.some((item) => (matchByCode ? item.code === step.code : item.step_id === step.id));
}

/** Lists the known and unknown rules cited by `step` according to the server's role-filtered `RulesView` (never re-filtering drafts on screen). */
export function citedRulesForStep(
  view: RulesView | null,
  step: { readonly id: string; readonly code: string } | null,
  matchByCode: boolean,
): CitedPresenterRule[] {
  if (view === null || step === null) return [];
  const known: CitedPresenterRule[] = view.rules
    .filter((rule) => citesStep(rule.steps, step, matchByCode))
    .map((rule) => ({ kind: 'known', id: rule.id, rule }));
  const unknown: CitedPresenterRule[] = view.unknown
    .filter((entry) => citesStep(entry.steps, step, matchByCode))
    .map((entry) => ({ kind: 'unknown', id: entry.id }));
  return [...known, ...unknown];
}
