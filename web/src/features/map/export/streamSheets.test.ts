// streamSheets.test.ts
// The value stream in the workbook (spec 14.9): its two sheets with the layer on only, a row a step with content in the reading order, its figures in numbers at full precision with their origins, the bounds of the duration of its sheet as the viewer sees them (F-111), the totals and the settings, the completeness check; the numbers read back as numbers, the bounds read back by the import of a table.

import ExcelJS from 'exceljs';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { sampleMap, sheetOf, streamOf } from '../../../test/maps.ts';
import { tableToPmap } from '../../project/files/tableImport.ts';
import { french as t } from '../../../test/translations.ts';
import { buildMapWorkbook, workbookSheets } from './workbook.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const stepStream = (id: string, overrides: Partial<Schema<'StepStream'>> = {}): Schema<'StepStream'> => ({
  step_id: id, throughput: null, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: null, basis: 'none', work_minutes: null,
  work_origin: 'none', lead_hours: null, lead_origin: 'none', expected_lead_hours: null, work_per_case_minutes: null, charge_hours: null, fte: null,
  human: true, from_draft: false, ...overrides,
});

/** The sample map with the figures of the claims: s2 checked in 20 minutes, the decision s3 a draft without a lead time. */
const streamed = () => sampleMap({
  value_stream: streamOf({
    steps: {
      s1: stepStream('s1', { throughput: 120, entry: 'entered', entry_volume: 120 }),
      s2: stepStream('s2', { throughput: 141.17647058823528, executions: 141.17647058823528, basis: 'per_case', work_minutes: 20, work_origin: 'sheet', lead_hours: 14,
        lead_origin: 'sheet', work_per_case_minutes: 20, charge_hours: 47.05882352941176, fte: 0.31027 }),
      s3: stepStream('s3', { throughput: 141.17647058823528, executions: 141.17647058823528, basis: 'default_per_case', work_minutes: 10, work_origin: 'sheet',
        lead_hours: 10, lead_origin: 'duration', from_draft: true }),
      s4: stepStream('s4', { throughput: 120 }),
    },
    issues: [{ code: 'VALEUR_BROUILLON', severity: 'warning', map_id: 'm', step_id: 's3', lane_id: null }],
    totals: {
      entry_volume: 120, expected_lead_hours: 63.7, work_per_case_minutes: 52.9, charge_hours: 105.88, charge_complete: false, fte: 0.698, rolled_complete_accurate: 0.85,
      rated_receptions: 1, receptions: 2, lost_hours_per_month: 4, open_pain_points: 1, steps_with_content: 2, steps_quantified: 2,
    },
  }),
  stream_subjects: { s3: { code: 'VIS-E003', label: 'Conforme ?', source_language: 'fr', map_id: 'm' } },
});

describe('the sheets of the value stream (spec 14.9)', () => {
  it('come after the three of the map with the layer on only', () => {
    expect(workbookSheets(streamed(), 'fr', t).map((sheet) => sheet.name)).toEqual(['Étapes', 'Liens', 'Matrice RACI']);
    expect(workbookSheets(streamed(), 'fr', t, true).map((sheet) => sheet.name)).toEqual(['Étapes', 'Liens', 'Matrice RACI', 'Flux de valeur', 'Bilan', 'Où agir']);
  });

  it('« Flux de valeur »: a row a step with content in the reading order, numbers at full precision, origins and the state of the sheet', () => {
    const sheet = workbookSheets(streamed(), 'fr', t, true)[3];
    expect(sheet?.headers.slice(0, 5)).toEqual(['Code', 'Étape', 'Couloir', 'Débit (dossiers par mois)', 'Exécutions par mois']);
    expect(sheet?.rows).toEqual([
      ['VIS-E002', 'Vérifier la demande', 'Commercial', 141.17647058823528, 141.17647058823528, 'une par dossier', 20, 'fiche', '', '', 14, 'fiche', 20, 47.05882352941176,
        0.31027, 'à remplir', ''],
      ['VIS-E003', 'Conforme ?', 'Commercial', 141.17647058823528, 141.17647058823528, 'une par dossier, faute de fréquence', 10, 'fiche', '', '', 10, 'durée, faute de délai', '',
        '', '', 'à remplir', 'Oui'],
    ]);
  });

  it('« Bilan »: each total with its unit, a total that lacks a value said a minimum, the settings, then the check naming its object', () => {
    const rows = workbookSheets(streamed(), 'fr', t, true)[4]?.rows ?? [];
    expect(rows.find((row) => row[0] === 'Charge')).toEqual(['Charge', 105.88, 'heures par mois · minimum, une valeur manque']);
    expect(rows.find((row) => row[0] === '%C&A cumulé')).toEqual(['%C&A cumulé', 0.85, '1 réceptions renseignées sur 2']);
    expect(rows.find((row) => row[0] === 'Heures par ETP et par mois')).toEqual(['Heures par ETP et par mois', 151.67, 'heures']);
    // The object, then the short label of the panel (spec 3.0 section 15.4).
    expect(rows.at(-1)).toEqual(['Contrôle : Avertissement', 'VALEUR_BROUILLON', 'VIS-E003 Conforme ? : Fiche non validée']);
  });

  it('« Bilan »: the subject of a check is named in the language shown, as in the PDF (task 2.24)', () => {
    const map = streamed();
    const translated = {
      ...map, steps: map.steps.map((step) => (step.id === 's3' ? { ...step, label: '受注確認', source_language: 'ja', translations: { en: 'Check the request' } } : step)),
      stream_subjects: { s3: { code: 'VIS-E003', label: '受注確認', source_language: 'ja', map_id: 'm' } },
    };
    expect(workbookSheets(translated, 'en', t, true)[4]?.rows.at(-1)?.[2]).toBe('VIS-E003 Check the request : Fiche non validée');
    expect(workbookSheets(translated, 'ja', t, true)[4]?.rows.at(-1)?.[2]).toBe('VIS-E003 受注確認 : Fiche non validée');
  });

  it('« Bilan »: the handoffs of the core, their count by case an empty cell when unknown (plan 3.1)', () => {
    const map = streamed();
    const withHandoffs = { ...map, value_stream: { ...map.value_stream, handoffs: { flows: ['f3'], detailed_steps: { s2: 2 }, count: 3, per_case: 1.75 } } };
    const rows = workbookSheets(withHandoffs, 'fr', t, true)[4]?.rows ?? [];
    expect(rows.find((row) => row[0] === 'Relais')).toEqual(['Relais', 3, 'flèches où le dossier change de mains, détails compris']);
    expect(rows.find((row) => row[0] === 'Relais par dossier')).toEqual(['Relais par dossier', 1.75, 'relais par dossier']);
    const unknown = workbookSheets(streamed(), 'fr', t, true)[4]?.rows ?? [];
    expect(unknown.find((row) => row[0] === 'Relais par dossier')).toEqual(['Relais par dossier', '', 'relais par dossier']);
  });

  it('« Bilan »: the share of the value added, the work classified and the breaks of medium (Makigami M1, M3)', () => {
    const map = streamed();
    const valued = {
      ...map, value_stream: {
        ...map.value_stream,
        value_classes: { ...map.value_stream.value_classes, value_added_share: 0.75, coverage: 0.5 },
        media_breaks: { ...map.value_stream.media_breaks, count: 2 },
      },
    };
    const rows = workbookSheets(valued, 'fr', t, true)[4]?.rows ?? [];
    expect(rows.find((row) => row[0] === 'Part de valeur ajoutée')).toEqual(['Part de valeur ajoutée', 0.75, 'part du travail classé']);
    expect(rows.find((row) => row[0] === 'Travail classé')).toEqual(['Travail classé', 0.5, 'part du travail par dossier']);
    expect(rows.find((row) => row[0] === 'Ruptures de support')).toEqual(['Ruptures de support', 2, 'étapes où le support change']);
  });

  it('writes the figures as numbers in the file, an unknown one as an empty cell', async () => {
    const blob = await buildMapWorkbook(workbookSheets(streamed(), 'fr', t, true), { title: 'Visites', classification: 'Interne' }, { header: null, letters: {} });
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await blob.arrayBuffer());
    const sheet = book.getWorksheet('Flux de valeur');
    expect([sheet?.getCell('D2').value, sheet?.getCell('O2').value, sheet?.getCell('O3').value]).toEqual([141.17647058823528, 0.31027, null]);
  });
});

describe('the analysis in the workbook (plan 3.1)', () => {
  it('« Bilan »: the lead time in work, wait after a handoff and other wait, and the lead times entered; « Où agir »: a row a place (plan 3.1)', () => {
    const map = streamed();
    const analysed = {
      ...map, value_stream: {
        ...map.value_stream,
        analysis: {
          lead: { work_hours: 3, waste_work_hours: 0.5, handoff_wait_hours: 15.4, other_wait_hours: 5.6 }, leads_entered: 1,
          places: [{ step_id: 's2', lost_hours: 13.5, visits: 1.2, lost_per_case: 16.2, after_handoff: false, handoffs: 0, media_breaks: 0, waste: true,
            usable_as_is: 0.5, open_pain_points: 0 }],
        },
      },
    };
    const sheets = workbookSheets(analysed, 'fr', t, true);
    const rows = sheets[4]?.rows ?? [];
    expect(rows.find((row) => row[0] === 'Travail dans le délai moyen')).toEqual(['Travail dans le délai moyen', 3.5, 'heures ouvrées']);
    expect(rows.find((row) => row[0] === 'Attente après un relais')).toEqual(['Attente après un relais', 15.4, 'heures ouvrées']);
    expect(rows.find((row) => row[0] === 'Autre attente')).toEqual(['Autre attente', 5.6, 'heures ouvrées']);
    expect(rows.find((row) => row[0] === 'Délais saisis')).toEqual(['Délais saisis', 1, 'sur 2 étapes avec contenu']);
    expect(sheets[5]?.headers).toEqual(['Code', 'Étape', 'Temps perdu par passage (h ouvrées)', 'Passages par dossier', 'Temps perdu par dossier (h ouvrées)', 'Causes']);
    expect(sheets[5]?.rows.map((row) => row.map((cell) => (typeof cell === 'string' ? cell.replace(/[\u00a0\u202f]/g, ' ') : cell)))).toEqual([
      ['VIS-E002', 'Vérifier la demande', 13.5, 1.2, 16.2, 'Gaspillage · Utilisable tel quel : 50 % · 1,2 fois par dossier'],
    ]);
    // Without the parts, their cells stay empty.
    expect((workbookSheets(streamed(), 'fr', t, true)[4]?.rows ?? []).find((row) => row[0] === 'Autre attente')).toEqual(['Autre attente', '', 'heures ouvrées']);
  });
});

/** The sample map as the host gives it to a viewer: s2 with the summary of its sheet carrying the bounds that viewer may see. */
const withBounds = (summary: Partial<Schema<'SheetSummary'>>) => {
  const map = streamed();
  return { ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, sheet: sheetOf({ ...step.sheet, ...summary }) } : step)) };
};

const boundsOf = (map: ReturnType<typeof streamed>, translate: Translate = t) => {
  const sheet = workbookSheets(map, 'fr', translate, true)[3];
  const column = (key: string) => sheet?.headers.indexOf(translate(key)) ?? -1;
  return sheet?.rows.map((row) => [row[0], row[column('sheet.duration_min')], row[column('sheet.duration_max')]]);
};

describe('the bounds of the duration of a sheet in « Flux de valeur » (F-111)', () => {
  it('two columns after the work, headed as the sheet names them, each bound a number at full precision, a bound unknown empty', () => {
    const sheet = workbookSheets(withBounds({ duration_min_minutes: 12.5, duration_max_minutes: null }), 'fr', t, true)[3];
    expect(sheet?.headers.slice(6, 10)).toEqual(['Travail par exécution (min)', 'Origine du travail', 'Durée la plus courte', 'Durée la plus longue']);
    expect(sheet?.headers).toHaveLength(sheet?.widths.length ?? 0);
    expect(sheet?.rows.map((row) => row.slice(8, 10))).toEqual([[12.5, ''], ['', '']]);
  });

  it('a facilitator or a contributor who sees the draft: the bounds the host gives from the draft, never hidden again by the interface', () => {
    // The host applies the rule of the reading of the sheets (SheetVisibility): who sees the draft gets its bounds in the summary.
    expect(boundsOf(withBounds({ status: 'draft', duration_min_minutes: 10, duration_max_minutes: 35 }))).toEqual([['VIS-E002', 10, 35], ['VIS-E003', '', '']]);
  });

  it('a reader: the summary of a draft without a version carries no bound, the cells stay empty, never filled from the duration', () => {
    expect(boundsOf(withBounds({ status: 'draft', duration_minutes: 20 }))).toEqual([['VIS-E002', '', ''], ['VIS-E003', '', '']]);
    // A sheet validated before: the reader gets the bounds of that version, which the host gave.
    expect(boundsOf(withBounds({ status: 'needs_review', duration_min_minutes: 15, duration_max_minutes: 30 }))).toEqual([['VIS-E002', 15, 30], ['VIS-E003', '', '']]);
  });

  it('read back by the import of a table in French and in English: the work and its two bounds come back on their step', async () => {
    for (const language of ['fr', 'en']) {
      await i18next.changeLanguage(language);
      const translate: Translate = (key, options) => i18next.getFixedT(language)(key, options);
      const sheet = workbookSheets(withBounds({ duration_min_minutes: 10, duration_max_minutes: 35 }), language, translate, true)[3];
      const rows = sheet === undefined ? [] : [sheet.headers, ...sheet.rows.map((row) => row.map(String))];
      const file = JSON.parse(tableToPmap([{ name: sheet?.name ?? '', rows }], 'Visites', translate)) as { map: { steps: { label: string; sheet?: Record<string, unknown> }[] } };
      // The label in the language of the export, as the map shows it.
      const checked = file.map.steps.find((step) => step.label === (language === 'fr' ? 'Vérifier la demande' : 'Check the request'));
      expect({ language, sheet: checked?.sheet }).toEqual({ language, sheet: expect.objectContaining({ duration_minutes: 20, duration_min_minutes: 10, duration_max_minutes: 35 }) as unknown });
    }
  });
});

describe('the units of the main path in « Bilan », by the language of the texts (task 2.22, reprise c)', () => {
  /** The map of the claims with its main path: its lead time complete, its work a minimum. */
  const withPath = () => {
    const map = streamed();
    const path = { steps: ['s2', 's3'], segments: [], lead_hours: 24, lead_complete: true, work_minutes: 30, work_complete: false, work_ratio: 0.1 };
    return { ...map, value_stream: { ...map.value_stream, main_path: path } };
  };
  const units = (translate: Translate) => (workbookSheets(withPath(), 'fr', translate, true)[4]?.rows ?? []).slice(1, 3).map((row) => row[2]);

  it('a middle dot between spaces in French, as the 3.5 wrote it', () => {
    expect(units(t)).toEqual(['heures ouvrées · complet', 'minutes · minimum, une valeur manque']);
  });

  it('the Japanese middle dot without a space in Japanese, the English form in English', async () => {
    await loadLanguage('ja');
    expect(units(i18next.getFixedT('ja'))).toEqual(['就業時間・完全', '分・下限（未入力の値あり）']);
    expect(units(i18next.getFixedT('en'))).toEqual(['working hours · complete', 'minutes · minimum, a value is missing']);
  });
});

describe('the charge in « Bilan » and the causes in « Où agir », by the language of the texts (task 2.22, reprise c)', () => {
  it('join their facts by the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    const ja = i18next.getFixedT('ja');
    const charge = (workbookSheets(streamed(), 'ja', ja, true)[4]?.rows ?? []).find((row) => row[1] === 105.88);
    expect(charge?.[2]).toBe('時間／月・下限（未入力の値あり）');
    const map = streamed();
    const place = { step_id: 's2', lost_hours: 13.5, visits: 1.2, lost_per_case: 16.2, after_handoff: false, handoffs: 0, media_breaks: 0, waste: true, usable_as_is: 0.5, open_pain_points: 0 };
    const analysed = { ...map, value_stream: { ...map.value_stream, analysis: { lead: { work_hours: 3, waste_work_hours: 0.5, handoff_wait_hours: 15.4, other_wait_hours: 5.6 }, leads_entered: 1, places: [place] } } };
    expect(workbookSheets(analysed, 'ja', ja, true)[5]?.rows.map((row) => row[5])).toEqual(['ムダ・そのまま使える割合：50%・1 件あたり 1.2 回']);
  });
});

