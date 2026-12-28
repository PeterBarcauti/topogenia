// rules.ts
// The small rules of the screen of the rule set, without React: the search on the number and the title, the numbers a removal turns into rules to define, the notes said under a preview, the address that may be a link.

import type { Translate } from '../../../shared/i18n/i18n.ts';
import type { Rule, RulesPreview } from './rulesTypes.ts';

/** The rules whose number or title shown holds the text searched, whatever the case, in the order given; all of them for an empty search. */
export function matchingRules(rules: readonly Rule[], search: string): readonly Rule[] {
  const wanted = search.trim().toLowerCase();
  if (wanted === '') return rules;
  return rules.filter((rule) => rule.id.toLowerCase().includes(wanted) || rule.title.text.toLowerCase().includes(wanted));
}

/** The numbers a removal of the rule set turns into « Rule to define »: the rules a step cites (contract A, section 4). */
export function citedRuleCount(rules: readonly Rule[]): number {
  return rules.filter((rule) => rule.steps.length > 0).length;
}

/** A note said under the counts of a preview. */
export type PreviewNote =
  | { readonly kind: 'nothing' }
  | { readonly kind: 'unchanged' }
  | { readonly kind: 'removes_all' }
  | { readonly kind: 'language'; readonly before: string | null; readonly after: string | null };

/**
 * The notes of a preview (lot 1, 4.05 and 4.06): a file without a rule takes every rule away when a rule set is in
 * place, and changes nothing at all when none is (the load writes neither a rule set nor a date); a file with rules
 * whose five lists are empty changes nothing but the date of the load; two default languages that differ make the
 * rules written without a language look modified. No rule before (the first load) or none after (every rule taken
 * away): no rule can look modified, the language is not said.
 */
export function previewNotes(preview: RulesPreview): readonly PreviewNote[] {
  const notes: PreviewNote[] = [];
  const lists = [preview.added, preview.modified, preview.removed, preview.removed_still_cited, preview.retired_still_cited];
  if (preview.count === 0) notes.push({ kind: preview.current_count > 0 ? 'removes_all' : 'nothing' });
  else if (lists.every((list) => list.length === 0)) notes.push({ kind: 'unchanged' });
  const before = preview.default_language_before;
  const after = preview.default_language_after;
  if (preview.current_count > 0 && preview.count > 0 && before !== after) notes.push({ kind: 'language', before, after });
  return notes;
}

/** The sentence of a note, in the language of the interface; a default language absent is said by a word, never by a blank. */
export function noteText(note: PreviewNote, t: Translate): string {
  if (note.kind !== 'language') return t(`rules.${note.kind}`);
  const none = t('rules.language_none');
  return t('rules.language_changed', { before: note.before ?? none, after: note.after ?? none });
}

/** Whether an address may be a link: it starts with the prefix of HTTPS, as written (contract A, section 1), at the time it is shown. */
export function isSecureAddress(url: string): boolean {
  return /^https:\/\//.test(url);
}
