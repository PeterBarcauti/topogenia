// rulesTypes.ts
// The shapes of the API of the business rules (contract A of lot 2), named once for the screens: the three replies of the generated contract and the parts read in them, and the faults of a file refused, which the contract carries in the details of its refusal.

import type { Schema } from '../../../api/client.ts';

/** `GET /api/projects/{id}/rules`: the rule set of the project as the person may see it. */
export type RulesView = Schema<'RulesView'>;

/** `POST /api/projects/{id}/rules/preview`: what a load would write; the lists are in ordinal order. */
export type RulesPreview = Schema<'RulesPreview'>;

/** `PUT` and `DELETE /api/projects/{id}/rules`: the counts of the change and the rule set read again. */
export type RulesReply = Schema<'RulesReply'>;

/** A rule of the rule set; the days are `yyyy-mm-dd`, the fields left out by the source are null. */
export type Rule = Schema<'RuleView'>;

/** The state of a rule, as the source writes it. */
export type RuleStatus = Schema<'RuleStatus'>;

/** A text to show, chosen by the host; `language` is the code the source wrote, `und` for a text without a known language. */
export type RuleText = Schema<'RuleTextEntry'>;

/** A living step that cites a rule, as the host shows it to this person (code with the prefix of the project, label in the language asked). */
export type RuleStep = Schema<'RuleStepView'>;

/** The head of the rule set loaded; `generated_at` is kept as the source wrote it. */
export type RuleSetHead = Schema<'RuleSetView'>;

/** A fault of a file refused (`FICHIER_INVALIDE`, `details.errors`, contract A section 6): its place, its code and its sentence, with what helps to sort. */
export interface RuleFault {
  readonly path: string;
  readonly code: string;
  readonly message: string;
  readonly reason?: string;
  readonly id?: string;
  readonly max?: number;
  readonly line?: number;
  readonly column?: number;
  readonly expected?: string;
}
