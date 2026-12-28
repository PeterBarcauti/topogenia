// rules.test.ts
// The small functions of the rule set: the search on the number and the title, the numbers a removal turns into rules to define, the notes of a preview (nothing changes, the default language, every rule taken away).

import { i18next } from '../../../shared/i18n/i18n.ts';
import { citedRuleCount, isSecureAddress, matchingRules, noteText, previewNotes } from './rules.ts';
import type { Rule, RulesPreview } from './rulesTypes.ts';

const ruleOf = (id: string, title: string, steps = 0): Rule => ({
  id, status: 'approved', title: { language: 'fr', text: title }, text: { language: 'fr', text: 'Texte' }, example: null, source_version: null,
  approved_by: null, approved_on: null, updated_on: null, url: null,
  steps: Array.from({ length: steps }, (_, index) => ({ step_id: `s${String(index)}`, map_id: 'm1', code: `MUS-E00${String(index)}`, label: 'Étape' })),
});

const previewOf = (change: Partial<RulesPreview> = {}): RulesPreview => ({
  count: 3, current_count: 3, added: [], modified: [], removed: [], removed_still_cited: [], retired_still_cited: [],
  default_language_before: 'fr', default_language_after: 'fr', generated_at: null, ...change,
});

const RULES = [ruleOf('PRET-001', 'Prêt d’une œuvre'), ruleOf('PRET-002', 'Retour d’une œuvre'), ruleOf('ASSUR-7', 'Assurance du prêt')];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the search of the panel', () => {
  it('the search filters on the number and the title whatever the case', () => {
    expect(matchingRules(RULES, 'pret-00').map((rule) => rule.id)).toEqual(['PRET-001', 'PRET-002']);
    expect(matchingRules(RULES, 'RETOUR').map((rule) => rule.id)).toEqual(['PRET-002']);
    expect(matchingRules(RULES, '  prêt ').map((rule) => rule.id)).toEqual(['PRET-001', 'ASSUR-7']);
    expect(matchingRules(RULES, '')).toEqual(RULES);
    expect(matchingRules(RULES, 'rien de tel')).toEqual([]);
  });
});

describe('the removal of the rule set', () => {
  it('the removal counts the rules cited by a step', () => {
    expect(citedRuleCount([ruleOf('A', 'a', 2), ruleOf('B', 'b'), ruleOf('C', 'c', 1)])).toBe(2);
    expect(citedRuleCount([])).toBe(0);
  });
});

describe('the notes of a preview', () => {
  const texts = (preview: RulesPreview) => previewNotes(preview).map((note) => noteText(note, i18next.t.bind(i18next)));

  it('a preview with five empty lists says nothing changes but the date', () => {
    expect(texts(previewOf())).toEqual(['Rien ne change, sauf la date du chargement.']);
    expect(texts(previewOf({ modified: ['PRET-001'] }))).toEqual([]);
    expect(texts(previewOf({ retired_still_cited: ['pret-002'] }))).toEqual([]);
  });

  it('a preview whose default language changes says why the rules look modified', () => {
    expect(texts(previewOf({ default_language_after: 'en', modified: ['PRET-001'] })))
      .toEqual(['La langue par défaut change (fr → en) : les règles écrites sans langue paraissent modifiées.']);
  });

  it('the first load says no change of the default language', () => {
    expect(texts(previewOf({ current_count: 0, default_language_before: null, default_language_after: 'en', added: ['PRET-001'] }))).toEqual([]);
  });

  it('a rule set without a default language before says so by words, never by a blank', () => {
    expect(texts(previewOf({ default_language_before: null, default_language_after: 'en', modified: ['PRET-001'] })))
      .toEqual(['La langue par défaut change (aucune → en) : les règles écrites sans langue paraissent modifiées.']);
  });

  it('a file without a default language after says so by words, and an empty file says nothing of the language', () => {
    expect(texts(previewOf({ default_language_after: null, modified: ['PRET-001'] })))
      .toEqual(['La langue par défaut change (fr → aucune) : les règles écrites sans langue paraissent modifiées.']);
    expect(texts(previewOf({ count: 0, default_language_after: null, removed: ['A', 'B', 'C'] }))).toEqual(['Ce fichier supprime toutes les règles.']);
  });

  it('two default languages equal say nothing of the language', () => {
    expect(previewNotes(previewOf({ added: ['PRET-004'] }))).toEqual([]);
    expect(previewNotes(previewOf({ default_language_before: null, default_language_after: null, added: ['PRET-004'] }))).toEqual([]);
  });

  it('an empty file says it takes every rule away', () => {
    expect(texts(previewOf({ count: 0, default_language_after: null, removed: ['ASSUR-7', 'PRET-001', 'PRET-002'] })))
      .toEqual(['Ce fichier supprime toutes les règles.']);
  });

  it('an empty file with no rule set in place changes nothing', () => {
    // The load writes neither a rule set nor a date: not even the date of the load changes.
    expect(texts(previewOf({ count: 0, current_count: 0, default_language_before: null, default_language_after: null })))
      .toEqual(['Rien ne change.']);
  });

  it('an empty file over a rule set still removes every rule', () => {
    expect(texts(previewOf({ count: 0, current_count: 2, removed: ['A', 'B'] }))).toEqual(['Ce fichier supprime toutes les règles.']);
  });
  it('the notes are said in the language of the interface', async () => {
    await i18next.changeLanguage('en');
    expect(texts(previewOf())).toEqual(['Nothing changes except the load date.']);
    expect(texts(previewOf({ count: 0, current_count: 0, default_language_before: null, default_language_after: null }))).toEqual(['Nothing changes.']);
    expect(texts(previewOf({ default_language_before: null, default_language_after: 'fr', modified: ['A'] })))
      .toEqual(['The default language changes (none → fr): rules written without a language appear modified.']);
  });
});

describe('the address of a rule', () => {
  it('is secure only when it starts with the prefix of HTTPS, as written', () => {
    expect(['https://localhost/a', 'http://localhost/a', 'HTTPS://localhost/a', ' https://localhost/a', 'javascript:alert(1)', 'https:localhost', '']
      .map(isSecureAddress)).toEqual([true, false, false, false, false, false, false]);
  });
});
