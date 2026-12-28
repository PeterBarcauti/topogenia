// ruleIds.test.ts
// The numbers of the rules a sheet cites (contract A, section 5.1): their form, compared exactly; a character out of the set named, the number kept as typed; a number cited twice or a 51st refused, never dropped; what a typing ends, at the separators an input method types too; a number typed in full width cited in ASCII (decision 152, amendment 1); the proposals of the rule set.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { characterName, citedRuleId, hasRuleFaults, proposedRules, ruleIdFaults, RULES_MAX, savableRuleIds, type KnownRule, typedRuleIds, unsavedRuleIds } from './ruleIds.ts';

/** A browser set to Turkish: every locale lower-casing is asked in that language, as the browser would. */
function inTurkishBrowser(): void {
  const original: unknown = Reflect.get(String.prototype, 'toLocaleLowerCase');
  vi.spyOn(String.prototype, 'toLocaleLowerCase').mockImplementation(function (this: string) {
    return String(Reflect.apply(original as () => string, this, ['tr']));
  });
}

const ids = (count: number): string[] => Array.from({ length: count }, (_, index) => `PRET-${String(index + 1).padStart(3, '0')}`);

describe('the form of a number', () => {
  it('a number is compared exactly, PRET-001 and pret-001 are two', () => {
    expect(ruleIdFaults(['PRET-001', 'pret-001'])).toEqual([]);
    expect(ruleIdFaults(['PRET-001', 'PRET-001'])).toEqual([{ kind: 'twice', id: 'PRET-001', at: 1 }]);
    expect(ruleIdFaults(['A.b_c-9', 'x'.repeat(40)])).toEqual([]);
  });

  it('a character out of the set is named and the number is kept as typed', () => {
    const cited = ['PRÉT-001', 'PRET 2', 'OK-1'];
    expect(ruleIdFaults(cited)).toEqual([
      { kind: 'character', id: 'PRÉT-001', at: 0, character: 'É' },
      { kind: 'character', id: 'PRET 2', at: 1, character: 'U+0020' },
    ]);
    expect(cited).toEqual(['PRÉT-001', 'PRET 2', 'OK-1']);
  });

  it('a character that cannot be seen is named by its code, one outside the first plane whole', () => {
    expect(characterName('é')).toBe('é');
    expect(characterName('\t')).toBe('U+0009');
    expect(characterName('​')).toBe('U+200B');
    expect(characterName('\u{1F600}')).toBe('\u{1F600}');
    expect(ruleIdFaults(['A\u{1F600}'])).toEqual([{ kind: 'character', id: 'A\u{1F600}', at: 0, character: '\u{1F600}' }]);
  });

  it('a number of more than 40 characters is refused, kept whole', () => {
    const long = 'x'.repeat(41);
    expect(ruleIdFaults([long])).toEqual([{ kind: 'length', id: long, at: 0, max: 40 }]);
  });

  it('a number cited twice is refused, never dropped', () => {
    const cited = ['PRET-001', 'ASSUR-7', 'PRET-001', 'PRET-001'];
    expect(ruleIdFaults(cited)).toEqual([{ kind: 'twice', id: 'PRET-001', at: 2 }]);
    expect(cited).toHaveLength(4);
    expect(hasRuleFaults(cited)).toBe(true);
  });

  it('51 numbers are refused', () => {
    expect(RULES_MAX).toBe(50);
    expect(ruleIdFaults(ids(50))).toEqual([]);
    expect(hasRuleFaults(ids(50))).toBe(false);
    expect(ruleIdFaults(ids(51))).toEqual([{ kind: 'max', max: 50 }]);
    expect(hasRuleFaults(ids(51))).toBe(true);
  });
});

describe('the numbers typed', () => {
  it('are ended by a comma, a semicolon or a line break, the spaces around them taken off', () => {
    expect(typedRuleIds('PRET-001, ASSUR')).toEqual({ ended: ['PRET-001'], typing: ' ASSUR' });
    expect(typedRuleIds('A;B\n')).toEqual({ ended: ['A', 'B'], typing: '' });
    expect(typedRuleIds(' , ,')).toEqual({ ended: [], typing: '' });
    expect(typedRuleIds('PRÉT 1,')).toEqual({ ended: ['PRÉT 1'], typing: '' });
  });

  it('typed rule numbers are ended by the full width and ideographic commas too', () => {
    // Japanese: the ideographic comma, the full width comma and semicolon, the half width ideographic comma.
    expect(typedRuleIds('PRET-001、ASSUR-7，B-2；C-3､ D')).toEqual({ ended: ['PRET-001', 'ASSUR-7', 'B-2', 'C-3'], typing: ' D' });
    // Chinese: the full width comma of a pinyin input method.
    expect(typedRuleIds('CN-1，CN-2，')).toEqual({ ended: ['CN-1', 'CN-2'], typing: '' });
    // The middle dot ends nothing: it stays in the number, for its fault to name it.
    expect(typedRuleIds('A・B､')).toEqual({ ended: ['A・B'], typing: '' });
  });
});

describe('the numbers typed in full width (decision 152, amendment 1)', () => {
  it('a number typed in full width is cited in ASCII, its case kept, and any other sign stays for its fault to name', () => {
    // A Japanese or a Chinese input method in full width: letters, digits, the dot, the underscore, the hyphen it types.
    const typed = ['ＰＲＩＭ－１', 'ｒｇ＿０１．２', 'ｐｒｉｍ－１', 'ＲＧー０１', 'ＰＲＩＭ＃１', 'ＲＧ\u3000０１'];
    const cited = typed.map(citedRuleId);
    expect(cited).toEqual(['PRIM-1', 'rg_01.2', 'prim-1', 'RGー01', 'PRIM＃1', 'RG\u300001']);
    expect(ruleIdFaults(cited)).toEqual([
      { kind: 'character', id: 'RGー01', at: 3, character: 'ー' },
      { kind: 'character', id: 'PRIM＃1', at: 4, character: '＃' },
      { kind: 'character', id: 'RG\u300001', at: 5, character: 'U+3000' },
    ]);
    // Cited by a separator, a number is folded; what is still typed stays as written.
    expect(typedRuleIds(' ＰＲＩＭ－１ 、ｒｇ＿０')).toEqual({ ended: ['PRIM-1'], typing: 'ｒｇ＿０' });
    // French and English unchanged.
    expect(['PRET-001', ' A.b_c-9 ', 'PRÉT 1', 'pret-001'].map(citedRuleId)).toEqual(['PRET-001', 'A.b_c-9', 'PRÉT 1', 'pret-001']);
  });

  it('the numbers proposed are found by a typing in full width, the titles by the typing as written', () => {
    const rules: readonly KnownRule[] = [
      { id: 'PRIM-1', title: 'Contrôle', status: 'approved' },
      { id: 'SEC-2', title: 'ＩＤとパスワードの管理', status: 'approved' },
      { id: 'SEC-3', title: '密码更改', status: 'approved' },
    ];
    const found = (typing: string) => proposedRules(rules, typing, []).map((rule) => rule.id);
    expect([found('ｐｒｉｍ'), found('ＰＲＩＭ－１'), found('ｓｅｃ－')]).toEqual([['PRIM-1'], ['PRIM-1'], ['SEC-2', 'SEC-3']]);
    // Japanese and Chinese titles, a title in full width letters found by them.
    expect([found('パスワード'), found('ＩＤ'), found('密码')]).toEqual([['SEC-2'], ['SEC-2'], ['SEC-3']]);
  });
});

describe('the proposals of the rule set', () => {
  const RULES: readonly KnownRule[] = [
    { id: 'PRET-001', title: 'Prêt d’une œuvre', status: 'approved' },
    { id: 'PRET-002', title: 'Retour d’une œuvre', status: 'proposed' },
    { id: 'ASSUR-1', title: 'Assurance du prêt', status: 'retired' },
    { id: 'CONGES-1', title: 'Congé posé', status: 'approved' },
  ];

  it('are the numbers that start with the text, then the titles that hold it, whatever the case, those cited aside', () => {
    expect(proposedRules(RULES, 'pret', []).map((rule) => rule.id)).toEqual(['PRET-001', 'PRET-002']);
    expect(proposedRules(RULES, 'pret', ['PRET-001']).map((rule) => rule.id)).toEqual(['PRET-002']);
    expect(proposedRules(RULES, 'ŒUVRE', []).map((rule) => rule.id)).toEqual(['PRET-001', 'PRET-002']);
    expect(proposedRules(RULES, 'PRÊT', []).map((rule) => rule.id)).toEqual(['PRET-001', 'ASSUR-1']);
    expect(proposedRules(RULES, 'c', []).map((rule) => rule.id)).toEqual(['CONGES-1', 'ASSUR-1']);
  });

  it('are none while nothing is typed, and eight at most', () => {
    expect(proposedRules(RULES, '  ', [])).toEqual([]);
    const many = ids(12).map((id): KnownRule => ({ id, title: id, status: 'approved' }));
    expect(proposedRules(many, 'PRET', [])).toHaveLength(8);
  });
});

describe('the numbers a sheet with a fault is saved with (cross review 2, R2-9)', () => {
  it('keeps the valid numbers in their order, a number cited twice once, fifty at most', () => {
    expect(savableRuleIds(['PRET-001', 'ASSUR 7', 'prêt', 'PRET-001', 'B-2'])).toEqual(['PRET-001', 'B-2']);
    expect(savableRuleIds(['A'.repeat(41), 'OK-1'])).toEqual(['OK-1']);
    const many = Array.from({ length: 52 }, (_, index) => `R-${String(index)}`);
    expect(savableRuleIds(many)).toEqual(many.slice(0, 50));
  });

  it('names the numbers left out: a fault of form, past fifty; never a number kept', () => {
    expect(unsavedRuleIds(['PRET-001', 'ASSUR 7', 'PRET-001'])).toEqual(['ASSUR 7']);
    expect(unsavedRuleIds(Array.from({ length: 51 }, (_, index) => `R-${String(index)}`))).toEqual(['R-50']);
    expect(unsavedRuleIds(['PRET-001'])).toEqual([]);
  });
});

describe('the proposals in a Turkish browser (F-284)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('in a Turkish browser, pri finds PRIM-1 by number and by title', () => {
    const rules: readonly KnownRule[] = [
      { id: 'PRIM-1', title: 'Contrôle', status: 'approved' },
      { id: 'QUAL-2', title: 'PRIME de qualité', status: 'approved' },
    ];
    inTurkishBrowser();
    expect(proposedRules(rules, 'pri', []).map((rule) => rule.id)).toEqual(['PRIM-1', 'QUAL-2']);
    expect(proposedRules(rules, 'PRI', []).map((rule) => rule.id)).toEqual(['PRIM-1', 'QUAL-2']);
  });
});
