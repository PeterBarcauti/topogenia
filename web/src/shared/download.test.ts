// download.test.ts
// The name of an exported file follows the rule of the host (A-1.2-16, ADR 148 point 5), held equal by the table of cases they share (web/src/test/oracle/file-names.json), the names of French and English projects as the rule of 3.5 gave them; the file is given to the browser.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { captureDownloads } from '../test/downloads.ts';
import { download, exportFileName, shortName } from './download.ts';
import { isDeviceName, isHiddenCharacter, isRefusedName } from './fileNames.ts';
import { PACKAGE_EXTENSION } from './i18n/i18n.ts';

interface NameCase {
  readonly name: string;
  readonly code: string;
  readonly label: string;
  readonly short: string;
}

interface WindowsCase {
  readonly name: string;
  readonly text: string;
  readonly refused: boolean;
  readonly hidden: boolean;
}

const table = JSON.parse(readFileSync(join(import.meta.dirname, '../test/oracle/file-names.json'), 'utf8')) as {
  readonly cases: readonly NameCase[];
  readonly unchanged: readonly { readonly label: string; readonly short: string }[];
  readonly windows: readonly WindowsCase[];
};

const caseNamed = (name: string): NameCase => {
  const found = table.cases.find((entry) => entry.name === name);
  if (found === undefined) throw new Error(`no case ${name} in the shared table`);
  return found;
};

/** The short name of 3.5, word for word (download.ts before lot 2): the reference of the names of French and English projects. */
function shortNameOf35(code: string, label: string): string {
  const ligatures: Readonly<Record<string, string>> = { 'œ': 'oe', 'Œ': 'OE', 'æ': 'ae', 'Æ': 'AE', 'ß': 'ss' };
  let kept = '';
  for (const char of label.normalize('NFD')) {
    if (/\p{Mn}/u.test(char)) continue;
    if (/[A-Za-z0-9]/.test(char)) kept += char;
    else if (char === ' ' || char === '-' || char === '_') kept += '-';
    else kept += ligatures[char] ?? '';
  }
  let short = kept.replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
  if (short.length > 30) short = short.slice(0, 30).replace(/-+$/, '');
  return short === '' ? code : `${code}_${short}`;
}

/** The texts of every language file, its leaves read whole. */
const LOCALES = join(import.meta.dirname, 'i18n/locales');
const leaves = (node: unknown): string[] => (typeof node === 'string' ? [node]
  : typeof node === 'object' && node !== null ? Object.values(node).flatMap(leaves) : []);
const localeTexts = readdirSync(LOCALES).filter((file) => file.endsWith('.json'))
  .flatMap((file) => leaves(JSON.parse(readFileSync(join(LOCALES, file), 'utf8'))));

/** A text written in the Latin script alone, without a Latin letter the decomposition leaves whole beyond the ligatures of 3.5 (ø, ł, đ, ı, ẞ change on purpose). */
const latinOf35 = (text: string): boolean => /\p{L}/u.test(text)
  && Array.from(text).every((char) => !/\p{L}/u.test(char) || /\p{Script=Latin}/u.test(char)) && !/[øØłŁđĐıẞ]/u.test(text);

describe('the name of an exported file (A-1.2-16, B-1.6-24, ADR 148 point 5)', () => {
  it('the table holds the cases the decision names', () => {
    const labels = new Set(table.cases.map((entry) => entry.label));
    for (const label of ['が', 'プロセス', 'Işık', 'Øre', 'm²', '受注・出荷', 'ﾌﾟﾛｾｽ', 'Заявка на отпуск', '휴가 신청']) expect(labels).toContain(label);
    expect(table.cases.some((entry) => entry.code === 'CON' && !/\p{L}/u.test(entry.label))).toBe(true);
    expect(table.cases.some((entry) => Array.from(entry.label).some((char) => (char.codePointAt(0) ?? 0) > 0xffff))).toBe(true);
    expect(table.cases.filter((entry) => entry.name.endsWith('typed decomposed'))).toHaveLength(4);
    expect(table.unchanged.length).toBeGreaterThanOrEqual(50);
  });

  it.each(table.cases.map((entry) => [entry.name, entry] as const))('the interface and the host give the same name to each case of the shared table: %s', (_name, entry) => {
    expect(shortName(entry.code, entry.label)).toBe(entry.short);
  });

  it('a name typed decomposed gives the name of its composed form', () => {
    const decomposed = table.cases.filter((entry) => entry.name.endsWith('typed decomposed'));
    for (const entry of decomposed) {
      expect(entry.label).not.toBe(entry.label.normalize('NFC'));
      expect(shortName(entry.code, entry.label)).toBe(shortName(entry.code, entry.label.normalize('NFC')));
    }
  });

  it('the cut at thirty counts whole characters and never falls before a mark, on a dash or before a half-width voicing mark', () => {
    const beyond = caseNamed('the cut counts whole characters');
    expect(Array.from(shortName(beyond.code, beyond.label).slice(beyond.code.length + 1))).toHaveLength(30);
    for (const name of ['the cut never falls before a combining mark', 'the cut never falls before a half-width voicing mark', 'the cut never falls on a dash']) {
      const entry = caseNamed(name);
      const short = shortName(entry.code, entry.label).slice(entry.code.length + 1);
      expect(Array.from(short)).toHaveLength(29);
      expect(entry.label.startsWith(short)).toBe(true);
    }
    expect(shortName('CONGES', 'Demande de congés annuels - suite')).toBe('CONGES_Demande-de-conges-annuels-suit');
    expect(shortName('CONGES', `${'a'.repeat(29)} b`)).toBe(`CONGES_${'a'.repeat(29)}`);
  });

  it('a reserved code is never proposed alone', () => {
    for (const code of ['CON', 'PRN', 'AUX', 'NUL']) {
      for (const label of ['!!!', '', '²']) {
        const name = shortName(code, label);
        expect(name).not.toBe(code);
        expect(isRefusedName(`${name}${PACKAGE_EXTENSION}`)).toBe(false);
      }
    }
    expect(shortName('CON', '!!!')).toBe('_CON');
    expect(shortName('CON', 'Accueil')).toBe('CON_Accueil');
    expect(exportFileName('CON', '!!!', '.pmap', new Date('2026-10-25T10:00:00Z'))).toBe('CON_2026-10-25.pmap');
  });

  it('the name of a French or English project of before does not change by one character: the list of the table and every Latin text of the language files', () => {
    for (const { label, short } of table.unchanged) {
      expect(shortNameOf35('ESSAI', label)).toBe(short);
      expect(shortName('ESSAI', label)).toBe(short);
    }
    const latin = localeTexts.filter(latinOf35);
    expect(latin.length).toBeGreaterThan(20_000);
    expect(latin.filter((text) => shortName('ESSAI', text) !== shortNameOf35('ESSAI', text))).toEqual([]);
  });

  it.each(table.windows.map((entry) => [entry.name, entry] as const))('the copy of the rules of Windows answers as the host for each name of the table: %s', (_name, entry) => {
    expect(isRefusedName(entry.text)).toBe(entry.refused);
    expect(Array.from(entry.text).some(isHiddenCharacter)).toBe(entry.hidden);
  });

  it('the devices of Windows are named whatever their case and their extension, the ports with a digit or an exponent', () => {
    for (const name of ['CON', 'con.txt', 'Aux.tar.gz', 'NUL ', 'COM1', 'lpt9.pdf', 'COM¹', 'CONIN$', 'conout$']) expect(isDeviceName(name)).toBe(true);
    for (const name of ['CONGES', 'COM10', 'console.txt', '_CON', 'CON_2026-10-25.pmap', 'COM']) expect(isDeviceName(name)).toBe(false);
  });

  it('ends with the UTC day and the extension', () => {
    expect(exportFileName('CONGES', 'Demande de congés', PACKAGE_EXTENSION, new Date('2026-10-25T23:59:00Z'))).toBe(`CONGES_Demande-de-conges_2026-10-25${PACKAGE_EXTENSION}`);
    expect(exportFileName('VIS', 'Visites', '.pmap', new Date('2026-01-02T00:30:00+02:00'))).toBe('VIS_Visites_2026-01-01.pmap');
    expect(exportFileName('ESSAI', '受注・出荷', '.pmap', new Date('2026-10-25T10:00:00Z'))).toBe('ESSAI_受注-出荷_2026-10-25.pmap');
  });
});

describe('the download', () => {
  it('gives the file to the browser under its name, leaves no link in the page, then frees it', () => {
    vi.useFakeTimers();
    const capture = captureDownloads();
    try {
      const file = new Blob(['{}']);
      download(file, 'VIS_Visites_2026-10-28.pmap');
      expect(capture.files).toEqual([{ name: 'VIS_Visites_2026-10-28.pmap', content: file }]);
      expect(document.querySelector('a')).toBeNull();
      expect(capture.revoked).toEqual([]);
      vi.advanceTimersByTime(10_000);
      expect(capture.revoked).toEqual(['blob:fake/1']);
    } finally {
      capture.restore();
    }
  });
});

afterEach(() => {
  vi.useRealTimers();
});
