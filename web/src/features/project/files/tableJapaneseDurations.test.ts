// tableJapaneseDurations.test.ts
// The three Japanese duration headers at the form of the glossary (line 30): 作業時間, and the round trip with the forms of the 3.5.0 kept as aliases.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { sampleMap, sheetOf, streamOf } from '../../../test/maps.ts';
import { buildMapWorkbook, workbookSheets as exportSheets } from '../../map/export/workbook.ts';
import { tableToPmap } from './tableImport.ts';
import { workbookSheets as readSheets, type TableSheet } from './tableRead.ts';

const ORACLE = join(import.meta.dirname, '../../../test/oracle/headers-3.5.0.json');
const NEW = { duration: '1 回あたりの作業時間', duration_min: '最短の作業時間', duration_max: '最長の作業時間' } as const;
const OLD = { duration: '1 回あたりの所要時間', duration_min: '最短の所要時間', duration_max: '最長の所要時間' } as const;

const translateOf = async (language: string): Promise<Translate> => {
  await loadLanguage(language);
  return (key, options) => i18next.getFixedT(language)(key, options);
};

/** The sample map with a step carrying its work, its two bounds and its lead time. */
function streamedMap() {
  const stream = (id: string, overrides: Partial<Schema<'StepStream'>>): Schema<'StepStream'> => ({
    step_id: id, throughput: null, entry: null, entry_volume: null, inflows: [], opened_by: null, executions: null, basis: 'none', work_minutes: null,
    work_origin: 'none', lead_hours: null, lead_origin: 'none', expected_lead_hours: null, work_per_case_minutes: null, charge_hours: null, fte: null,
    human: true, from_draft: false, ...overrides,
  });
  const map = sampleMap({
    value_stream: streamOf({
      steps: {
        s1: stream('s1', { throughput: 120, entry: 'entered', entry_volume: 120 }),
        s2: stream('s2', { throughput: 141.5, executions: 141.5, basis: 'per_case', work_minutes: 20, work_origin: 'sheet', lead_hours: 14, lead_origin: 'sheet', work_per_case_minutes: 20 }),
        s3: stream('s3', { throughput: 141.5, executions: 141.5, basis: 'default_per_case', work_minutes: 10, work_origin: 'sheet', lead_hours: 10, lead_origin: 'duration' }),
        s4: stream('s4', { throughput: 120 }),
      },
    }),
  });
  const bounds = { duration_min_minutes: 10, duration_max_minutes: 35 };
  return { ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, sheet: sheetOf({ ...step.sheet, ...bounds }) } : step)) };
}

/** The figures of the checked step, read from a table by the import in the reading language. */
function figuresOf(sheet: TableSheet, t: Translate, language: string) {
  const file = JSON.parse(tableToPmap([sheet], 'Probe', t, 'ASCI', { interface: language })) as { map: { steps: { label: string; sheet?: Record<string, unknown> }[] } };
  return file.map.steps.find((step) => step.label === 'Vérifier la demande')?.sheet;
}

describe('the Japanese duration headers (lot 2, glossary line 30)', () => {
  it('the three texts of the sheet are written 作業時間, the video keeps its estimated duration', async () => {
    const t = await translateOf('ja');
    expect(t('sheet.duration')).toBe(NEW.duration);
    expect(t('sheet.duration_min')).toBe(NEW.duration_min);
    expect(t('sheet.duration_max')).toBe(NEW.duration_max);
    expect(t('video.estimated_duration', { duration: '3' })).toContain('推定所要時間');
  });

  it('a workbook exported in Japanese writes the new headers and is read again, the three durations and the lead time kept', async () => {
    const t = await translateOf('ja');
    await i18next.changeLanguage('ja');
    const blob = await buildMapWorkbook(exportSheets(streamedMap(), 'ja', t, true), { title: 'Visits', classification: 'Internal' }, { header: null, letters: {} });
    await i18next.changeLanguage('fr');
    const bytes = Buffer.from(await blob.arrayBuffer());
    const sheets = await readSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    const stream = sheets[3] as TableSheet;
    const header = stream.rows[0] ?? [];
    expect(header).toEqual(expect.arrayContaining([NEW.duration_min, NEW.duration_max]));
    expect(header).not.toContain(OLD.duration_min);
    expect(header).not.toContain(OLD.duration_max);
    const expected = { duration_minutes: 20, duration_min_minutes: 10, duration_max_minutes: 35, lead_time: { value: 14, unit: 'hour' } };
    expect(figuresOf(stream, t, 'ja')).toEqual(expected);
    // The same file opened from an interface in another language: the language of the file is voted.
    expect(figuresOf(stream, await translateOf('fr'), 'fr')).toEqual(expected);
  });

  it('a table headed with the forms of the 3.5.0 is still read, in Japanese', async () => {
    const frozen = (JSON.parse(readFileSync(ORACLE, 'utf8')) as { headers: Record<string, Record<string, string>> }).headers.ja ?? {};
    expect(frozen['sheet.duration']).toBe(OLD.duration);
    expect(frozen['sheet.duration_min']).toBe(OLD.duration_min);
    expect(frozen['sheet.duration_max']).toBe(OLD.duration_max);
    const old: TableSheet = {
      name: 'Steps', rows: [['Code', 'Name', OLD.duration, OLD.duration_min, OLD.duration_max], ['E1', 'Vérifier la demande', '20', '10', '35'], ['E2', 'Beta', '', '', '']],
    };
    const expected = { duration_minutes: 20, duration_min_minutes: 10, duration_max_minutes: 35 };
    expect(figuresOf(old, await translateOf('ja'), 'ja')).toEqual(expected);
  });
});
