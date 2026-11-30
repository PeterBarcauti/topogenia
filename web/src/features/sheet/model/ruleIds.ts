// ruleIds.ts
// The numbers of the rules a sheet cites (contract A, section 5.1): one to 40 characters of a closed set, compared exactly, 50 at most, none twice; a fault names the number and its character and never takes it away, the sheet then saved with its valid numbers alone; what a typing ends, and the rules of the rule set proposed for what is typed.

import { isApiError } from '../../../api/errors.ts';
import type { RuleStatus } from '../../rules/model/rulesTypes.ts';

/** The numbers a sheet cites at most, as the host keeps them. */
export const RULES_MAX = 50;

/** The characters of a number at most. */
export const RULE_ID_MAX = 40;

/** The proposals shown under the field at most. */
const PROPOSALS_MAX = 8;

const ALLOWED = /^[A-Za-z0-9._-]$/;

/** A rule of the rule set as the sheet shows it: its number, its title in the language shown, its state. */
export interface KnownRule {
  readonly id: string;
  readonly title: string;
  readonly status: RuleStatus;
  /** The language of the title, for the browser and a screen reader; none for a title without a known language. */
  readonly language?: string;
}

/** What the sheet knows of a number: its rule in the rule set, or nothing for a rule to define. */
export type RuleLookup = (id: string) => KnownRule | undefined;

/** A fault of the numbers cited; `at` is the place of the number in the list, the second writing for a number cited twice. */
export type RuleIdFault =
  | { readonly kind: 'character'; readonly id: string; readonly at: number; readonly character: string }
  | { readonly kind: 'length'; readonly id: string; readonly at: number; readonly max: number }
  | { readonly kind: 'twice'; readonly id: string; readonly at: number }
  | { readonly kind: 'max'; readonly max: number };

/** A character as a fault names it: itself when it can be seen, its code point (U+0020) for a space, a control or a mark that cannot. */
export function characterName(character: string): string {
  if (!/^[\p{Z}\p{C}]$/u.test(character)) return character;
  return `U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`;
}

/** The fault of the form of one number, if any: its first character out of the set, else its length. */
function formFault(id: string, at: number): RuleIdFault | null {
  const character = Array.from(id).find((part) => !ALLOWED.test(part));
  if (character !== undefined) return { kind: 'character', id, at, character: characterName(character) };
  return id.length > RULE_ID_MAX ? { kind: 'length', id, at, max: RULE_ID_MAX } : null;
}

/** Every fault of the numbers cited, in their order, the list itself untouched: a number cited twice said once, at its second writing. */
export function ruleIdFaults(ids: readonly string[]): RuleIdFault[] {
  const faults: RuleIdFault[] = [];
  const seen = new Set<string>();
  const twice = new Set<string>();
  ids.forEach((id, at) => {
    const fault = formFault(id, at);
    if (fault !== null) faults.push(fault);
    if (seen.has(id) && !twice.has(id)) {
      twice.add(id);
      faults.push({ kind: 'twice', id, at });
    }
    seen.add(id);
  });
  if (ids.length > RULES_MAX) faults.push({ kind: 'max', max: RULES_MAX });
  return faults;
}

/** Whether the sheet holds a fault the host would refuse (VALEUR_INVALIDE): the list sent is then {@link savableRuleIds}. */
export const hasRuleFaults = (ids: readonly string[]): boolean => ruleIdFaults(ids).length > 0;

/** The numbers of a list the host would keep: those of a valid form, in their order, a number cited twice once, fifty at most. */
export function savableRuleIds(ids: readonly string[]): string[] {
  return [...new Set(ids.filter((id) => formFault(id, 0) === null))].slice(0, RULES_MAX);
}

/** The numbers of a list left out of what is saved while a fault stays: a fault of form, or past fifty. */
export function unsavedRuleIds(ids: readonly string[]): string[] {
  const kept = new Set(savableRuleIds(ids));
  return [...new Set(ids.filter((id) => !kept.has(id)))];
}

/** Whether the host refused the sheet for its rules (VALEUR_INVALIDE on the field « rules »): said under the field. */
export const isRulesRefusal = (failure: unknown): boolean => isApiError(failure, 'VALEUR_INVALIDE') && failure.details.field === 'rules';

/** What a typing gives: the numbers it ends, before its last comma, semicolon or line break, and what is still being typed after it. */
export function typedRuleIds(text: string): { readonly ended: readonly string[]; readonly typing: string } {
  const parts = text.split(/[,;\n]/);
  return { ended: parts.slice(0, -1).map((part) => part.trim()).filter((part) => part !== ''), typing: parts.at(-1) ?? '' };
}

/**
 * The rules proposed for what is typed: the numbers that start with it, then the titles that hold it, whatever the case;
 * those cited aside, the retired ones after all the others (cross review 2, R2-10).
 */
export function proposedRules(rules: readonly KnownRule[], typing: string, cited: readonly string[]): KnownRule[] {
  const text = typing.trim().toLocaleLowerCase();
  if (text === '') return [];
  const open = rules.filter((rule) => !cited.includes(rule.id));
  const byNumber = open.filter((rule) => rule.id.toLocaleLowerCase().startsWith(text));
  const byTitle = open.filter((rule) => !byNumber.includes(rule) && rule.title.toLocaleLowerCase().includes(text));
  const found = [...byNumber, ...byTitle];
  return [...found.filter((rule) => rule.status !== 'retired'), ...found.filter((rule) => rule.status === 'retired')].slice(0, PROPOSALS_MAX);
}
