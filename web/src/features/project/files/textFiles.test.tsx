// textFiles.test.tsx
// The files of text opened or inserted (ADR 149, point 4, C1): a table written as text, tab-separated (.tsv) or the Unicode text of Excel (.txt, UTF-16), opened as a CSV; a table and a Mermaid read by one function, in the encoding of the language of the interface or the one chosen, refused with the message of the opening when their bytes are not of it; a CSV and a Mermaid of today opened as the 3.5 opened them; a .pmap kept UTF-8 only, whatever the language.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_LANGUAGE, i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { EncodingError } from '../../../shared/text/decodeText.ts';
import { OPENED_FILES, pmapOfFile } from './fileConversion.ts';
import { mermaidToPmap } from './mermaidImport.ts';
import { OpenPmapDialog } from './OpenPmapDialog.tsx';
import { tableToPmap } from './tableImport.ts';
import { csvRows } from './tableRead.ts';

const t: Translate = (key, options) => i18next.t(key, options);

/** Bytes made of texts written in UTF-8 and of bytes given as numbers. */
const bytesOf = (...parts: (string | readonly number[])[]): Uint8Array<ArrayBuffer> =>
  new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? [...new TextEncoder().encode(part)] : [...part])));

/** The bytes of a text in UTF-16 little-endian, its mark first: the Unicode text of Excel. */
const unicodeText = (text: string): Uint8Array<ArrayBuffer> =>
  new Uint8Array([0xff, 0xfe, ...Array.from({ length: text.length }, (_, index) => text.charCodeAt(index)).flatMap((unit) => [unit & 0xff, unit >> 8])]);

/** The bytes of a French text in Windows-1252, as Excel writes a CSV in Western Europe: its letters are those of Latin-1. */
const western = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(Array.from(text, (char) => char.charCodeAt(0)));

/** `受付`, `確認` and `窓口` in Shift_JIS, as a Japanese Windows writes them. */
const RECEIVE = [0x8e, 0xf3, 0x95, 0x74];
const CHECK = [0x8a, 0x6d, 0x94, 0x46];
const COUNTER = [0x91, 0x8b, 0x8c, 0xfb];

/** The labels of the steps of the text of a .pmap. */
const stepsOf = (pmap: string | null): string[] => (JSON.parse(pmap ?? '{}') as { map?: { steps: { label: string }[] } }).map?.steps.map((step) => step.label) ?? [];

/** The text the opening of a process shows, once a file is chosen. */
async function opened(file: File): Promise<string> {
  render(<KeyboardProvider><OpenPmapDialog onClose={vi.fn()} /></KeyboardProvider>);
  await userEvent.setup({ applyAccept: false }).upload(screen.getByTestId('open-pmap-file'), file);
  await waitFor(() => {
    expect(screen.getByText(file.name)).toBeInTheDocument();
  });
  return screen.getByTestId<HTMLTextAreaElement>('open-pmap-content').value;
}

/** How the 3.5 read the text of a CSV (`decodeCsv` of tableRead.ts, 3.5.0), the reference of a file of today. */
function readBy35(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

beforeEach(async () => {
  await i18next.changeLanguage(DEFAULT_LANGUAGE);
});

describe('a file of text opened (ADR 149, point 4)', () => {
  it('a text file and a tab-separated file open as a CSV', async () => {
    expect(OPENED_FILES.split(',')).toEqual(expect.arrayContaining(['.csv', '.tsv', '.txt']));
    // The Unicode text of Excel: UTF-16 with its mark, tabulations, Japanese and Chinese cells.
    const excel = new File([unicodeText('ID\tStep\tLane\tNext\r\n1\t受付\t窓口\t2\r\n2\t审核\t窗口\t\r\n')], 'inventaire.txt', { type: 'text/plain' });
    expect(stepsOf(await opened(excel))).toEqual(['受付', '审核']);
    const tabulated = new File([bytesOf('ID\tÉtape\tCouloir\tSuivant\n1\tSaisir\tDemandeur\t2\n2\tValider\tManager\t\n')], 'achats.tsv');
    expect(stepsOf(await pmapOfFile(tabulated, t))).toEqual(['Saisir', 'Valider']);
  });

  it('a table in the encoding of the interface language opens, and bytes it does not read are refused with the message of the opening', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    const table = bytesOf('ID,Step,Lane,Next\r\n1,', RECEIVE, ',', COUNTER, ',2\r\n2,', CHECK, ',', COUNTER, ',\r\n');
    expect(stepsOf(await pmapOfFile(new File([table], 'shift-jis.csv'), t))).toEqual(['受付', '確認']);
    // A Shift_JIS file cut in the middle of a character: refused, the encoding that did not read it kept for the list of the dialog.
    const refusal = pmapOfFile(new File([table.subarray(0, table.length - 6)], 'cut.csv'), t);
    await expect(refusal).rejects.toMatchObject({ key: 'files.unreadable', cause: expect.any(EncodingError) as unknown });
    await expect(refusal.catch((failure: unknown) => ((failure as Error).cause as EncodingError).encoding)).resolves.toBe('shift_jis');
  });

  it('a Mermaid goes through the same function', async () => {
    const diagram = bytesOf('flowchart LR\n  A[', RECEIVE, '] --> B[', CHECK, ']\n');
    // Under a French interface, the encoding of the language reads it, nothing guessed; the encoding chosen in the list reads it right.
    // (Node reads the bytes 0x80 to 0x9F of Windows-1252 as controls, where a browser follows the standard: the reading is the decoder's.)
    expect(await pmapOfFile(new File([diagram], 'flux.mmd'), t)).toBe(mermaidToPmap(new TextDecoder('windows-1252').decode(diagram), false, 'flux', t));
    expect(stepsOf(await pmapOfFile(new File([diagram], 'flux.mmd'), t, undefined, 'shift_jis'))).toEqual(['受付', '確認']);
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    expect(stepsOf(await pmapOfFile(new File([diagram], 'flux.mmd'), t))).toEqual(['受付', '確認']);
  });

  it('a CSV and a Mermaid of today open under the French and English interfaces as the 3.5 opened them', async () => {
    await loadLanguage('en');
    const mark = String.fromCharCode(0xfeff);
    const tables = [
      bytesOf('ID;Étape;Couloir;Suivant\n1;Saisir la demande;Demandeur;2\n2;Valider;Manager;\n'),
      bytesOf(mark, 'ID;Étape;Couloir;Durée\r\n1;Contrôler;Équipe;12'),
      western('ID;Étape;Couloir;Suivant\n1;Vérifier la pièce;Équipe;2\n2;Clôturer;Équipe;\n'),
    ];
    const diagrams = [bytesOf('flowchart LR\n  A([Demande]) --> B[Vérifier]\n'), bytesOf(mark, 'graph TD\n  A --> B{Décision}\n')];
    for (const language of [DEFAULT_LANGUAGE, 'en']) {
      await i18next.changeLanguage(language);
      for (const bytes of tables) {
        expect(await pmapOfFile(new File([bytes], 'tableau.csv'), t)).toBe(tableToPmap([{ name: 'tableau', rows: csvRows(readBy35(bytes)) }], 'tableau', t));
      }
      for (const bytes of diagrams) {
        const file = new File([bytes], 'flux.mmd');
        expect(await pmapOfFile(file, t)).toBe(mermaidToPmap(await file.text(), false, 'flux', t));
      }
    }
  });

  it('a .pmap stays UTF-8 only', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    // A .pmap written in Shift_JIS, under an interface whose encoding is Shift_JIS: read as UTF-8, as its format sets it, never decoded otherwise.
    const pmap = bytesOf('{"format":"pmap","version":"1.1","project":{"code":"VIS","name":"', RECEIVE, '"},"maps":[]}');
    const file = new File([pmap], 'visites.pmap', { type: 'application/json' });
    expect(await pmapOfFile(file, t)).toBeNull();
    const shown = await opened(file);
    expect([shown, shown.includes('受付'), shown.includes(String.fromCharCode(0xfffd))]).toEqual([new TextDecoder().decode(pmap), false, true]);
  });
});
