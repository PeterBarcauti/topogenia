// rulesAnnex.test.ts
// The annex of the PDF of the project (lot 4, C3): the rules cited once each in the order of their numbers, as the host gives them in the language of the PDF; a number without a rule is a rule to define; no rule cited, no annex.

import { i18next } from '../../../../shared/i18n/i18n.ts';
import type { RulesView } from '../../../rules/model/rulesTypes.ts';
import { citedRuleIds, rulesAnnexBlocks } from './rulesAnnex.ts';
import type { Block } from './sheetBlocks.ts';

const t = i18next.getFixedT('fr');
const summary = (blocks: readonly Block[]) => blocks.map((block) => [block.kind, block.label ?? '', block.text]);

const VIEW: RulesView = {
  project_version: 4, language: 'fr',
  rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'fr', count: 2 },
  rules: [
    {
      id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Un constat avant.\nUn constat après.' },
      example: { language: 'en', text: 'One report before, one after.' }, source_version: 2, approved_by: 'Conservation', approved_on: '2026-11-25', updated_on: '2026-11-26',
      url: 'https://localhost/regles/PRET-001', steps: [],
    },
    {
      id: 'pret-002', status: 'retired', title: { language: 'fr', text: 'Ancien retour' }, text: { language: 'und', text: '<b>Remplacée</b>' },
      example: null, source_version: null, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [],
    },
  ],
  unknown: [], retired_still_cited: ['pret-002'],
};

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the annex of the rules cited', () => {
  it('the annex lists the rules cited once each in the order of the numbers', () => {
    const cited = citedRuleIds([{ rules: ['pret-002', 'PRET-001'] }, {}, { rules: ['PRET-001', 'ASSUR-7'] }]);
    expect(cited).toEqual(['ASSUR-7', 'PRET-001', 'pret-002']);
    expect(rulesAnnexBlocks(cited, VIEW, t, 'fr').filter((block) => block.kind === 'heading').map((block) => block.text))
      .toEqual(['ASSUR-7', 'PRET-001 Prêt d’une œuvre', 'pret-002 Ancien retour']);
  });

  it('the texts of the annex are those the host gives for the language of the PDF, written as they are', () => {
    expect(summary(rulesAnnexBlocks(['PRET-001', 'pret-002'], VIEW, t, 'fr'))).toEqual([
      ['heading', '', 'PRET-001 Prêt d’une œuvre'],
      ['note', '', 'Approuvée · Version 2 · Approuvée par Conservation le 25/11/2026 · Modifiée le 26/11/2026'],
      ['text', '', 'Un constat avant.\nUn constat après.'],
      ['fact', 'Exemple', 'One report before, one after.'],
      ['fact', 'Adresse', 'https://localhost/regles/PRET-001'],
      ['heading', '', 'pret-002 Ancien retour'],
      ['note', '', 'Retirée'],
      ['text', '', '<b>Remplacée</b>'],
    ]);
  });

  it('an unknown number is a rule to define in the annex', () => {
    expect(summary(rulesAnnexBlocks(['ASSUR-7'], VIEW, t, 'fr'))).toEqual([['heading', '', 'ASSUR-7'], ['note', '', 'Règle à définir']]);
    // The rule set not read: every number cited is a rule to define, none left out.
    expect(summary(rulesAnnexBlocks(['PRET-001'], null, t, 'fr'))).toEqual([['heading', '', 'PRET-001'], ['note', '', 'Règle à définir']]);
  });

  it('no rule cited, no annex', () => {
    expect(citedRuleIds([{}, { rules: [] }])).toEqual([]);
    expect(rulesAnnexBlocks([], VIEW, t, 'fr')).toEqual([]);
  });
});
