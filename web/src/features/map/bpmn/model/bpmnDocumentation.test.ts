// bpmnDocumentation.test.ts
// The documentation of a step in its BPMN diagram: the bounds of the duration agree with the number before the word « minutes » (F-205); the rules the sheet applies, each with its title as the host gives it, a number without a rule said rule to define (lot 4, C2).

import { i18next, loadLanguage, type Translate } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapDocument } from '../../../../shared/pmap.ts';
import { bpmnOf } from './bpmnCompile.ts';

const t: Translate = (key, options) => i18next.t(key, options);

/** The documentation of the one step of a small map once its sheet is the one given, in a language. */
async function documentationOf(language: string, sheet: object, ruleTitle?: (id: string) => string | null): Promise<string> {
  await loadLanguage(language);
  await i18next.changeLanguage(language);
  const document: PmapDocument = {
    format: PMAP_FORMAT, version: '1.5', project: { code: 'CLO', name: 'Clôture', language: 'fr', workday_hours: 7 },
    map: { lanes: [{ id: 'CLO-C01', name: 'Comptable' }], steps: [{ id: 'CLO-E002', lane: 'CLO-C01', label: 'Extraire la balance', column: 1, sheet }], flows: [] },
  };
  const options = { language, withSubProcesses: true, withDetails: true, mapTitle: 'Clôture', classification: 'Interne', summary: null, exporterVersion: '3.3.0', t, ruleTitle };
  const node = bpmnOf(document, options).process.nodes.find((candidate) => candidate.stepId === 'CLO-E002');
  return node?.documentation ?? '';
}

describe('the documentation of a step in the BPMN diagram', () => {
  it('writes « au moins 1 minute », « au plus 1 minute », « 0.5 à 1 minute », « 1 à 2 minutes »', async () => {
    expect(await documentationOf('fr', { duration_min_minutes: 1 })).toMatch(/au moins 1 minute$/m);
    expect(await documentationOf('fr', { duration_max_minutes: 1 })).toMatch(/au plus 1 minute$/m);
    expect(await documentationOf('fr', { duration_min_minutes: 0.5, duration_max_minutes: 1 })).toMatch(/0\.5 à 1 minute$/m);
    expect(await documentationOf('fr', { duration_min_minutes: 1, duration_max_minutes: 2 })).toMatch(/1 à 2 minutes$/m);
  });

  it('writes « at least 1 minute » and « 1 to 2 minutes » in English', async () => {
    expect(await documentationOf('en', { duration_min_minutes: 1 })).toMatch(/at least 1 minute$/m);
    expect(await documentationOf('en', { duration_min_minutes: 1, duration_max_minutes: 2 })).toMatch(/1 to 2 minutes$/m);
  });
});

describe('the rules a step applies in the BPMN diagram (lot 4, C2)', () => {
  const titles: Readonly<Record<string, string>> = { 'PRET-001': 'Prêt d’une œuvre', 'pret-002': 'Ancien retour' };
  const titleOf = (id: string): string | null => titles[id] ?? null;
  const linesOf = (text: string): string[] => text.split(/\r?\n/);

  it('the documentation of a task lists its rules with their titles', async () => {
    expect(linesOf(await documentationOf('fr', { rules: ['PRET-001', 'pret-002'] }, titleOf)))
      .toContain('Règles appliquées : PRET-001 Prêt d’une œuvre ; pret-002 Ancien retour');
  });

  it('an unknown number is said rule to define', async () => {
    expect(linesOf(await documentationOf('fr', { rules: ['PRET-001', 'ASSUR-7'] }, titleOf)))
      .toContain('Règles appliquées : PRET-001 Prêt d’une œuvre ; ASSUR-7 (règle à définir)');
    expect(linesOf(await documentationOf('en', { rules: ['ASSUR-7', 'PRET-001'] }, titleOf)))
      .toContain('Applied rules: ASSUR-7 (rule to define) ; PRET-001 Prêt d’une œuvre');
    // Without the rule set read, no number has a rule: each is said to define, never left out.
    expect(linesOf(await documentationOf('fr', { rules: ['PRET-001'] }))).toContain('Règles appliquées : PRET-001 (règle à définir)');
  });

  it('a sheet without rule writes no line', async () => {
    expect(await documentationOf('fr', { purpose: 'Prêter', rules: [] }, titleOf)).not.toMatch(/Règles appliquées/);
    expect(await documentationOf('fr', { purpose: 'Prêter' }, titleOf)).not.toMatch(/Règles appliquées/);
  });
});
