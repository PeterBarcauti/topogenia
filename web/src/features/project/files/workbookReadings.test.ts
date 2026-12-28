// workbookReadings.test.ts
// The reference of the reading of the workbooks before the 3.6 lot 2: the 36 workbooks the export writes (eighteen languages, RACI and RASCI) reopened under the eighteen interfaces, 648 readings, written once by ORACLE_WRITE=1 and compared after.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Schema } from '../../../api/client.ts';
import { BUNDLED_LANGUAGES, i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { laneOf, mapOf, sheetOf, stepOf, streamOf } from '../../../test/maps.ts';
import { buildMapWorkbook, workbookSheets as exportSheets } from '../../map/export/workbook.ts';
import { tableToPmap } from './tableImport.ts';
import { workbookSheets as readSheets, type TableSheet } from './tableRead.ts';

const READINGS_FILE = join(import.meta.dirname, '../../../test/oracle/workbook-readings.json');

/** The two settings of the letters of a map: the workbook is written and read with each. */
const SETTINGS = [{ name: 'RACI', letters: 'ACI' }, { name: 'RASCI', letters: 'ASCI' }] as const;

/** What one reading keeps: the whole table read, the table of the value stream read alone, each as what the import made of it. */
interface Reading {
  readonly lanes: string;
  readonly steps: number;
  readonly flows: number;
  readonly roles: string;
  readonly durations: string;
  readonly refusal: string;
  readonly sha: string;
}

const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

const translateOf = async (language: string): Promise<Translate> => {
  await loadLanguage(language);
  return (key, options) => i18next.getFixedT(language)(key, options);
};

/** A map of two lanes and five steps, the work, its two bounds and the lead time of a step, the roles of the letters of the setting. */
function mapWith(letters: string): Schema<'MapView'> {
  const stream = (id: string, overrides: Partial<Schema<'StepStream'>>): Schema<'StepStream'> => ({
    step_id: id, throughput: null, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: null, basis: 'none', work_minutes: null,
    work_origin: 'none', lead_hours: null, lead_origin: 'none', expected_lead_hours: null, work_per_case_minutes: null, charge_hours: null, fte: null,
    human: true, from_draft: false, ...overrides,
  });
  const map = mapOf({
    lanes: [laneOf('l1', 0, { name: 'Commercial', translations: { en: 'Sales' } }), laneOf('l2', 1, { name: 'Comptabilité', type: 'department' })],
    steps: [
      stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue' }),
      stepOf('s2', 'l1', 1, { label: 'Vérifier la demande', translations: { en: 'Check the request' }, sheet: sheetOf({ duration_minutes: 20, duration_min_minutes: 10, duration_max_minutes: 35 }) }),
      stepOf('s3', 'l2', 2, { label: 'Valider', sheet: sheetOf({ duration_minutes: 45 }) }),
      stepOf('s4', 'l2', 3, { type: 'end', label: 'Facture émise' }),
    ],
    flows: [
      { id: 'f1', source_step_id: 's1', target_step_id: 's2', label: null, documents: [], version: 1, translations: {} },
      { id: 'f2', source_step_id: 's2', target_step_id: 's3', label: 'oui', documents: [], version: 1, translations: { en: 'yes' } },
      { id: 'f3', source_step_id: 's3', target_step_id: 's4', label: null, documents: [], version: 1, translations: {} },
    ],
    raci_letters: letters,
    raci: [
      { step_id: 's2', lane_id: 'l2', role: 'A' }, { step_id: 's2', lane_id: 'l2', role: 'C' }, { step_id: 's3', lane_id: 'l1', role: 'I' },
      ...(letters.includes('S') ? [{ step_id: 's3', lane_id: 'l1', role: 'S' as const }] : []),
    ],
    value_stream: streamOf({
      steps: {
        s2: stream('s2', { throughput: 141.5, executions: 141.5, basis: 'per_case', work_minutes: 20, work_origin: 'sheet', lead_hours: 14, lead_origin: 'sheet', work_per_case_minutes: 20 }),
        s3: stream('s3', { throughput: 141.5, executions: 141.5, basis: 'per_case', work_minutes: 45, work_origin: 'sheet', lead_hours: 2, lead_origin: 'sheet', work_per_case_minutes: 45 }),
      },
    }),
  });
  return map;
}

/** The text of an import, or the refusal it gave. */
function imported(sheets: readonly TableSheet[], t: Translate, letters: string): { map: ReadMap | null; refusal: string } {
  try {
    return { map: (JSON.parse(tableToPmap(sheets, 'Reading', t, letters)) as { map: ReadMap }).map, refusal: '' };
  } catch (error) {
    return { map: null, refusal: error instanceof Error ? error.message : String(error) };
  }
}

interface ReadMap {
  readonly lanes: { name: string }[];
  readonly steps: { label: string; raci?: Record<string, string>; sheet?: Record<string, unknown> }[];
  readonly flows: unknown[];
}

/** One reading of a workbook under an interface: the table whole, and the sheet of the value stream alone for the durations. */
function readingOf(sheets: readonly TableSheet[], t: Translate, letters: string): Reading {
  const whole = imported(sheets, t, letters);
  const stream = imported(sheets.slice(3, 4), t, letters);
  const durations = (stream.map?.steps ?? []).map((step) => `${step.label}=${JSON.stringify(step.sheet ?? {})}`).join(';');
  return {
    lanes: (whole.map?.lanes ?? []).map((lane) => lane.name).join(';'),
    steps: whole.map?.steps.length ?? 0,
    flows: whole.map?.flows.length ?? 0,
    roles: (whole.map?.steps ?? []).map((step) => JSON.stringify(step.raci ?? {})).join(';'),
    durations,
    refusal: [whole.refusal, stream.refusal].join('|'),
    sha: sha(JSON.stringify([whole.map, stream.map])),
  };
}

/** The 648 readings, by workbook (`language setting`) then by interface, of the workbooks the export writes now. */
async function readings(): Promise<Record<string, Record<string, Reading>>> {
  const translates = new Map(await Promise.all(BUNDLED_LANGUAGES.map(async (language) => [language, await translateOf(language)] as const)));
  const out: Record<string, Record<string, Reading>> = {};
  for (const language of BUNDLED_LANGUAGES) {
    await i18next.changeLanguage(language);
    for (const setting of SETTINGS) {
      const blob = await buildMapWorkbook(exportSheets(mapWith(setting.letters), language, translates.get(language) as Translate, true), { title: 'Visits', classification: 'Internal' }, { header: null, letters: {} });
      const bytes = Buffer.from(await blob.arrayBuffer());
      const sheets = await readSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
      out[`${language} ${setting.name}`] = Object.fromEntries(BUNDLED_LANGUAGES.map((reader) => [reader, readingOf(sheets, translates.get(reader) as Translate, setting.letters)]));
    }
  }
  await i18next.changeLanguage('fr');
  return out;
}

beforeAll(async () => {
  if (process.env.ORACLE_WRITE !== '1') return;
  const reference = {
    description: 'The 36 workbooks of the export (eighteen languages, RACI and RASCI) reopened under the eighteen interfaces: 648 readings of the import; frozen, never rewritten but by ORACLE_WRITE=1 on the sources before the lot 2 of the 3.6.',
    languages: BUNDLED_LANGUAGES, readings: await readings(),
  };
  writeFileSync(READINGS_FILE, `${JSON.stringify(reference, null, 2)}\n`);
});

describe('the workbooks of the export before the lot 2 of the 3.6', () => {
  it('the 36 exported workbooks keep their 648 readings under the eighteen interfaces', async () => {
    expect(existsSync(READINGS_FILE)).toBe(true);
    const reference = JSON.parse(readFileSync(READINGS_FILE, 'utf8')) as { languages: string[]; readings: Record<string, Record<string, Reading>> };
    expect(reference.languages).toEqual([...BUNDLED_LANGUAGES]);
    expect(Object.keys(reference.readings)).toHaveLength(36);
    expect(Object.values(reference.readings).flatMap((row) => Object.keys(row))).toHaveLength(648);
    expect(await readings()).toEqual(reference.readings);
  });
});
