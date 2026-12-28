// legacyHeaders.test.ts
// The headers of the workbooks of the 3.5.0 stay readable: the twenty texts the import of a table reads as headers, in the eighteen languages as the 3.5.0 wrote them, and a Japanese workbook of the value stream frozen from the 3.5.0.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Schema } from '../../../api/client.ts';
import { BUNDLED_LANGUAGES, i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { sampleMap, sheetOf, streamOf } from '../../../test/maps.ts';
import { buildMapWorkbook, workbookSheets as exportSheets } from '../../map/export/workbook.ts';
import { tableToPmap } from './tableImport.ts';
import { workbookSheets as readSheets, type TableSheet } from './tableRead.ts';

const SRC = join(import.meta.dirname, '../../..');
const LOCALES = join(SRC, 'shared/i18n/locales');
const ORACLE = join(SRC, 'test/oracle');
const HEADERS_FILE = join(ORACLE, 'headers-3.5.0.json');
const WORKBOOK_FILE = join(ORACLE, 'value-stream-ja-3.5.0.xlsx');

/**
 * What the frozen files are made from, as the 3.5.0 had it: the Japanese file of texts and the code of the export (its
 * production sources, in the order of their paths), checked once, when the files are written (`ORACLE_WRITE=1`).
 */
const FINGERPRINTS = {
  japanese: '165f75bf42131ea35c128b6556e981329082a9990e72450849d1c411fcefafa2',
  export: 'ed17ec1f5fa3ee3a0cdc94ef6ed300172eac3348de2ff69d943ffa046d4198db',
} as const;

/** What the import reads each of the twenty texts as, and how the reading is probed. */
type Role = 'id' | 'label' | 'type' | 'lane' | 'next' | 'work' | 'workMin' | 'workMax' | 'time' | 'A' | 'S' | 'C' | 'I' | 'from' | 'to' | 'linkLabel';

const KEY_ROLES: Readonly<Record<string, Role>> = {
  'raci.column_code': 'id', 'raci.column_step': 'label', 'export.type': 'type', 'raci.names.R': 'lane', 'raci.names.A': 'A', 'raci.names.S': 'S', 'raci.names.C': 'C',
  'raci.names.I': 'I', 'files.insert_lane': 'lane', 'export.stream.lane': 'lane', 'export.next': 'next', 'sheet.duration': 'work', 'sheet.duration_min': 'workMin',
  'sheet.duration_max': 'workMax', 'export.stream.work': 'work', 'sheet.lead_time': 'time', 'export.stream.lead': 'time', 'export.from': 'from', 'export.to': 'to',
  'export.label': 'linkLabel',
};
const KEYS = Object.keys(KEY_ROLES);

interface Legacy {
  readonly description: string;
  readonly source: { readonly version: string; readonly japanese: string; readonly export: string; readonly locales: Record<string, string> };
  readonly keys: readonly string[];
  readonly headers: Record<string, Record<string, string>>;
}

const sha = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

/** The fingerprint of the production sources of the export. */
function exportFingerprint(): string {
  const dir = join(SRC, 'features/map/export');
  const files = filesUnder(dir).map((path) => relative(dir, path).split(sep).join('/')).filter((path) => path.endsWith('.ts') && !path.endsWith('.test.ts')).sort();
  const hash = createHash('sha256');
  for (const name of files) hash.update(`${name}\0${readFileSync(join(dir, name), 'utf8')}\0`);
  return hash.digest('hex');
}

/** A text by its key in a parsed file of texts; undefined when a part of the path is missing. */
const textAt = (tree: unknown, key: string): string | undefined => {
  const found = key.split('.').reduce<unknown>((node, part) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined), tree);
  return typeof found === 'string' ? found : undefined;
};

const parsed = (language: string): unknown => JSON.parse(readFileSync(join(LOCALES, `${language}.json`), 'utf8'));

/** The sample map with the figures of a step checked: its work, its two bounds and its lead time (the sample of the export tests of the value stream). */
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

const translateOf = async (language: string): Promise<Translate> => {
  await loadLanguage(language);
  return (key, options) => i18next.getFixedT(language)(key, options);
};

/** The headers of the 3.5.0 of each language as its file gave them then, the French text where the language had none (the fallback of the interface). */
function legacyHeaders(): Legacy['headers'] {
  const french = parsed('fr');
  return Object.fromEntries(BUNDLED_LANGUAGES.map((language) => {
    const tree = parsed(language);
    return [language, Object.fromEntries(KEYS.map((key) => [key, textAt(tree, key) ?? textAt(french, key) ?? '']))];
  }));
}

beforeAll(async () => {
  if (process.env.ORACLE_WRITE !== '1') return;
  // Written once, from what the 3.5.0 had: any other source refuses, nothing is written.
  expect(sha(readFileSync(join(LOCALES, 'ja.json')))).toBe(FINGERPRINTS.japanese);
  expect(exportFingerprint()).toBe(FINGERPRINTS.export);
  const locales = Object.fromEntries(BUNDLED_LANGUAGES.map((language) => [language, sha(readFileSync(join(LOCALES, `${language}.json`)))]));
  const legacy: Legacy = {
    description: 'The twenty texts the import of a table reads as headers (tableImport.ts), in the eighteen files of texts of the 3.5.0; frozen, never rewritten but by ORACLE_WRITE=1 on the sources of the 3.5.0.',
    source: { version: '3.5.0', ...FINGERPRINTS, locales }, keys: KEYS, headers: legacyHeaders(),
  };
  writeFileSync(HEADERS_FILE, `${JSON.stringify(legacy, null, 2)}\n`);
  const t = await translateOf('ja');
  await i18next.changeLanguage('ja');
  const blob = await buildMapWorkbook(exportSheets(streamedMap(), 'ja', t, true), { title: 'Visits', classification: 'Internal' }, { header: null, letters: {} });
  writeFileSync(WORKBOOK_FILE, Buffer.from(await blob.arrayBuffer()));
  await i18next.changeLanguage('fr');
});

const legacy = (): Legacy => JSON.parse(readFileSync(HEADERS_FILE, 'utf8')) as Legacy;

/** A table of two steps, `E1` then `E2`, with the columns `Code` and `Name` that every language reads, and the extra columns given. */
const table = (extra: readonly (readonly [string, string, string])[]): TableSheet => ({
  name: 'Steps', rows: [['Code', 'Name', ...extra.map(([header]) => header)], ['E1', 'Alpha', ...extra.map(([, first]) => first)], ['E2', 'Beta', ...extra.map(([, , second]) => second)]],
});

type Probe = { readonly steps: { id: string; label: string; type?: string; raci?: Record<string, string>; sheet?: Record<string, unknown> }[]; readonly lanes: { name: string }[];
  readonly flows: { source: string; target: string; label?: string }[] };

/**
 * The text of the import, read back, for a header under test placed with the current reading `t`; a table the import refuses is a failure of the probe.
 * The table is read in the layers of its language, as the dialog of opening does (`pmapOfFile`): a header of the 3.5.0 whose text was retouched is an alias there.
 */
function readIn(sheets: readonly TableSheet[], t: Translate, language: string): Probe {
  const file = JSON.parse(tableToPmap(sheets, 'Probe', t, 'ASCI', { interface: language })) as { map: Probe };
  return file.map;
}

/** Whether the header of the 3.5.0, alone among the headers now written, is read as `role` by the import in `t`. */
function readAs(role: Role, header: string, t: Translate, language: string): boolean {
  const read = (sheets: readonly TableSheet[], reading: Translate): Probe => readIn(sheets, reading, language);
  try {
    const first = (probe: Probe) => probe.steps[0];
    switch (role) {
      case 'id': return read([{ name: 'Steps', rows: [[header, 'Name', 'Next'], ['E1', 'Alpha', 'E2'], ['E2', 'Beta', '']] }], t).flows.length === 1;
      case 'label': return first(read([{ name: 'Steps', rows: [['Code', header], ['E1', 'Alpha']] }], t))?.label === 'Alpha';
      case 'type': return first(read([table([[header, 'wait', '']])], t))?.type === 'wait';
      case 'lane': return read([table([[header, 'Zone', '']])], t).lanes.some((lane) => lane.name === 'Zone');
      case 'next': return read([table([[header, 'E2', '']])], t).flows.length === 1;
      case 'work': return first(read([table([[header, '20', '']])], t))?.sheet?.duration_minutes === 20;
      case 'workMin': return first(read([table([[header, '10', '']])], t))?.sheet?.duration_min_minutes === 10;
      case 'workMax': return first(read([table([[header, '35', '']])], t))?.sheet?.duration_max_minutes === 35;
      case 'time': return JSON.stringify(first(read([table([[header, '14', '']])], t))?.sheet?.lead_time) === JSON.stringify({ value: 14, unit: 'hour' });
      case 'A': case 'S': case 'C': case 'I': return Object.values(first(read([table([[header, 'Zone', '']])], t))?.raci ?? {}).join('') === role;
      default: return linkRead(role, header, t, language);
    }
  } catch {
    return false;
  }
}

/** The sheet of links: the header under test among the two others as the language writes them now; the flow with its label must come out. */
function linkRead(role: Role, header: string, t: Translate, language: string): boolean {
  const heads = { from: t('export.from'), to: t('export.to'), linkLabel: t('export.label'), [role]: header };
  const links: TableSheet = { name: 'Links', rows: [[heads.from, 'Name', heads.to, 'Name', heads.linkLabel], ['E1', '', 'E2', '', 'yes']] };
  const flows = readIn([table([]), links], t, language).flows;
  return flows.length === 1 && flows[0]?.label === 'yes';
}

/** The headers of the 3.5.0 a language no longer reads as the role they had, by language and key. */
function unreadHeaders(headers: Legacy['headers'], translates: ReadonlyMap<string, Translate>): string[] {
  return [...translates].flatMap(([language, t]) => KEYS.filter((key) => !readAs(KEY_ROLES[key] as Role, headers[language]?.[key] ?? '', t, language)).map((key) => `${language} ${key}`));
}

describe('the headers of the 3.5.0 (task 4.6)', () => {
  it('every header of the 3.5.0 is read as the same role in its language', async () => {
    const frozen = legacy();
    expect(frozen.keys).toEqual(KEYS);
    expect(Object.keys(frozen.headers).sort()).toEqual([...BUNDLED_LANGUAGES].sort());
    for (const language of BUNDLED_LANGUAGES) expect(KEYS.every((key) => (frozen.headers[language]?.[key] ?? '') !== ''), language).toBe(true);
    const translates = new Map(await Promise.all(BUNDLED_LANGUAGES.map(async (language) => [language, await translateOf(language)] as const)));
    expect(unreadHeaders(frozen.headers, translates)).toEqual([]);
  });

  it('a header retouched without its alias is no longer read: the proof the check can fail', async () => {
    const frozen = legacy();
    // A writing that no generic name of the import covers: the bound of a duration in Chinese, retouched in the reading language without an alias (Japanese has its alias since the lot 2: it stays read).
    const retouched = async (language: string): Promise<Translate> => {
      const t = await translateOf(language);
      return (key, options) => (key === 'sheet.duration_min' ? `${t(key, options)} (retouched)` : t(key, options));
    };
    const translates = new Map(await Promise.all(['ja', 'zh'].map(async (language) => [language, await retouched(language)] as const)));
    expect(unreadHeaders(frozen.headers, translates)).toEqual(['zh sheet.duration_min']);
  });

  it('the value stream sheet of a Japanese workbook of the 3.5.0, read alone, keeps its work time, its two bounds and its lead time', async () => {
    expect(existsSync(WORKBOOK_FILE)).toBe(true);
    const bytes = readFileSync(WORKBOOK_FILE);
    const sheets = await readSheets(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    expect(sheets).toHaveLength(6);
    // The whole workbook stops at its first sheet, which carries no duration; the sheet of the value stream is read alone (plan 3.6, III.E point 6).
    const t = await translateOf('ja');
    const file = JSON.parse(tableToPmap([sheets[3] as TableSheet], 'Probe', t, 'ASCI', { interface: 'ja' })) as { map: { steps: { label: string; sheet?: Record<string, unknown> }[] } };
    const checked = file.map.steps.find((step) => step.label === 'Vérifier la demande');
    expect(checked?.sheet).toEqual({ duration_minutes: 20, duration_min_minutes: 10, duration_max_minutes: 35, lead_time: { value: 14, unit: 'hour' } });
  });
});
