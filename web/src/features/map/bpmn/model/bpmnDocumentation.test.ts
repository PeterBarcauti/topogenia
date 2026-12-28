// bpmnDocumentation.test.ts
// The documentation of a step in its BPMN diagram: the bounds of the duration agree with the number before the word « minutes » (F-205); the rules the sheet applies, each with its title as the host gives it, a number without a rule said rule to define (lot 4, C2).

import { i18next, loadLanguage, type Translate } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapDocument } from '../../../../shared/pmap.ts';
import { bpmnOf } from './bpmnCompile.ts';
import { projectDocumentation } from './bpmnDocumentation.ts';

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

/** The title of the documentation of the collaboration, in a language: the name of the project and its code. */
async function headingOf(language: string, code: string | undefined): Promise<string> {
  await loadLanguage(language);
  await i18next.changeLanguage(language);
  const document: PmapDocument = { format: PMAP_FORMAT, version: '1.5', project: { code, name: 'Clôture mensuelle', language: 'fr' }, map: { lanes: [], steps: [], flows: [] } };
  return projectDocumentation(document, { mapTitle: 'Clôture', classification: null, language, summary: null }, t).split('\n')[0] ?? '';
}

describe('the title of the documentation of the collaboration (task 2.22, reprise b)', () => {
  it('gives the code of the project between parentheses in French, as the 3.5 wrote it, and the name alone without a code', async () => {
    expect([await headingOf('fr', 'CLO'), await headingOf('fr', undefined)]).toEqual(['# Clôture mensuelle (CLO)', '# Clôture mensuelle']);
  });

  it('gives it between full-width parentheses without a space in Japanese, in the English form in Chinese', async () => {
    expect([await headingOf('ja', 'CLO'), await headingOf('ja', undefined), await headingOf('zh', 'CLO')]).toEqual(['# Clôture mensuelle（CLO）', '# Clôture mensuelle', '# Clôture mensuelle (CLO)']);
    await i18next.changeLanguage('fr');
  });
});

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
      .toContain('Applied rules: ASSUR-7 (rule to define); PRET-001 Prêt d’une œuvre');
    // Without the rule set read, no number has a rule: each is said to define, never left out.
    expect(linesOf(await documentationOf('fr', { rules: ['PRET-001'] }))).toContain('Règles appliquées : PRET-001 (règle à définir)');
  });

  it('a sheet without rule writes no line', async () => {
    expect(await documentationOf('fr', { purpose: 'Prêter', rules: [] }, titleOf)).not.toMatch(/Règles appliquées/);
    expect(await documentationOf('fr', { purpose: 'Prêter' }, titleOf)).not.toMatch(/Règles appliquées/);
  });
});

/** Two steps: the second uses the output of the first, receives a paper with its wait, has its roles, its bounds and two outputs; a pain point is raised on the first. */
const joined: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'CLO', name: 'Clôture', language: 'fr', workday_hours: 7 },
  map: {
    lanes: [{ id: 'CLO-C01', name: 'Comptable' }, { id: 'CLO-C02', name: 'Contrôleur' }, { id: 'CLO-C03', name: 'Direction' }],
    steps: [
      { id: 'CLO-E001', lane: 'CLO-C01', label: 'Extraire la balance', column: 0, sheet: { outputs: [{ id: 'CLO-E001-S1', name: 'Balance', medium: 'spreadsheet' }] } },
      {
        id: 'CLO-E002', lane: 'CLO-C02', label: 'Contrôler', column: 1, raci: { 'CLO-C01': 'C', 'CLO-C03': 'A' },
        sheet: {
          duration_minutes: 15, duration_min_minutes: 10, duration_max_minutes: 25, rules: ['PRET-001', 'ASSUR-7'],
          inputs: [{ id: 'CLO-E002-E1', name: 'Relevé', medium: 'paper', wait_hours: 4 }],
          uses: [{
            document: 'CLO-E001-S1', wait_hours: 2, percent_complete_accurate: 80, pain_point: 'Balance incomplète', pain_point_code: 'CLO-I001', pain_point_status: 'in_progress',
            lost_hours_per_month: 3, action: 'Automatiser', owner: 'Comptable', due_date: '2026-12-15',
          }],
          outputs: [{ id: 'CLO-E002-S1', name: 'Rapport', medium: 'email' }, { id: 'CLO-E002-S2', name: 'Écarts' }],
        },
      },
    ],
    flows: [{ source: 'CLO-E001', target: 'CLO-E002' }],
  },
};

/** The documentation of each step of the map of two steps, in a language. */
async function joinedDocumentation(language: string): Promise<string[]> {
  await loadLanguage(language);
  await i18next.changeLanguage(language);
  const options = { language, withSubProcesses: true, withDetails: true, mapTitle: 'Clôture', classification: null, summary: null, exporterVersion: '3.3.0', t,
    ruleTitle: (id: string) => (id === 'PRET-001' ? 'Prêt d’une œuvre' : null) };
  return bpmnOf(joined, options).process.nodes.map((node) => node.documentation);
}

describe('the punctuation that joins the parts of the documentation (task 2.22)', () => {
  it('in French, as the 3.5 wrote it: a list by commas, members by semicolons, a precision between parentheses', async () => {
    expect(await joinedDocumentation('fr')).toEqual([
      [
        '**CLO-E001** Extraire la balance', 'Réalise : Comptable', 'Sorties : Balance (Tableur)',
        'Irritant CLO-I001 : « Balance » : Balance incomplète ; 3 h perdues par mois ; en cours ; Action : Automatiser ; Responsable : Comptable ; Échéance : 2026-12-15',
      ].join('\n'),
      [
        '**CLO-E002** Contrôler', 'Réalise : Contrôleur ; Consulté : Comptable ; Approuve : Direction', 'Durée par exécution : 15 minutes, 10 à 25 minutes',
        'Règles appliquées : PRET-001 Prêt d’une œuvre ; ASSUR-7 (règle à définir)',
        'Entrées : Relevé (Papier, attente de 4 h) ; Balance (de CLO-E001, attente de 2 h, utilisable tel quel à 80 %)', 'Sorties : Rapport (Courriel) ; Écarts',
      ].join('\n'),
    ]);
  });

  it('in Japanese, by the full-width signs without a space: the ideographic comma, the full-width semicolon and parentheses', async () => {
    expect(await joinedDocumentation('ja')).toEqual([
      [
        '**CLO-E001** Extraire la balance', '実行者：Comptable', 'アウトプット：Balance（表計算）',
        '問題点 CLO-I001：「Balance」：Balance incomplète；月 3 時間の損失；対応中；対策：Automatiser；担当者：Comptable；期限：2026-12-15',
      ].join('\n'),
      [
        '**CLO-E002** Contrôler', '実行者：Contrôleur；相談先：Comptable；承認者：Direction', '1 回あたりの作業時間：15 分、10～25 分',
        '適用するルール：PRET-001 Prêt d’une œuvre；ASSUR-7（未定義のルール）',
        'インプット：Relevé（紙、4 時間の待ち）；Balance（CLO-E001 から、2 時間の待ち、そのまま使える割合 80%）', 'アウトプット：Rapport（メール）；Écarts',
      ].join('\n'),
    ]);
  });
});

describe('the tool and the nature of a line of the procedure, by the language of the texts (task 2.22, reprise c)', () => {
  /** A step whose procedure has a line with its tool and its nature, and a line with its tool alone. */
  const withProcedure: PmapDocument = {
    format: PMAP_FORMAT, version: '1.5', project: { code: 'CLO', name: 'Clôture', language: 'fr' },
    map: {
      lanes: [{ id: 'CLO-C01', name: 'Comptable' }],
      steps: [{ id: 'CLO-E001', lane: 'CLO-C01', label: 'Extraire la balance', column: 0, sheet: { procedure: [{ text: 'Ouvrir Calc', tool: 'Calc', nature: 'check' }, { text: 'Exporter', tool: 'Excel' }] } }],
      flows: [],
    },
  };

  /** The numbered lines of the procedure in the documentation of the step, in a language. */
  async function linesIn(language: string): Promise<string[]> {
    await loadLanguage(language);
    await i18next.changeLanguage(language);
    const options = { language, withSubProcesses: true, withDetails: true, mapTitle: 'Clôture', classification: null, summary: null, exporterVersion: '3.3.0', t };
    return (bpmnOf(withProcedure, options).process.nodes[0]?.documentation ?? '').split('\n').filter((line) => /^\d+\. /.test(line));
  }

  it('a middle dot between spaces in French, as the 3.5 wrote it', async () => {
    expect(await linesIn('fr')).toEqual(['1. Ouvrir Calc [Calc · Contrôler]', '2. Exporter [Excel]']);
  });

  it('the Japanese middle dot without a space in Japanese', async () => {
    expect(await linesIn('ja')).toEqual(['1. Ouvrir Calc [Calc・確認]', '2. Exporter [Excel]']);
    await i18next.changeLanguage('fr');
  });
});
