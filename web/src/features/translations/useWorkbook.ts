// useWorkbook.ts
// The three steps of the workbook of the translations: download the part of the project chosen with the glossary saved first, copy the instruction, bring it back and keep its report (annex B 5; lot 13, cadrage 6.2).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, type Schema } from '../../api/client.ts';
import { isApiError } from '../../api/errors.ts';
import { download, exportFileName } from '../../shared/download.ts';
import { messageOf } from '../../shared/i18n/errorMessage.ts';
import type { Translate } from '../../shared/i18n/i18n.ts';
import { readableBack, WORKBOOK_BOUNDS } from '../project/files/tableRead.ts';
import { linesByReason, type ReasonLines } from './model/report.ts';
import { buildWorkbook, instructionOf, instructionText } from './model/workbook.ts';
import { readWorkbook, WorkbookError, type ScopeCode, type WorkbookRows } from './model/workbookReader.ts';
import { commentsIn, contentOf, ROWS_MAX, type ContentCode, type TextsToTranslate } from './model/workbookRows.ts';
import type { Glossary, Status } from './useGlossary.ts';

export interface ImportReported {
  readonly written: number;
  /** The translations retained already written so (F-143): with `written`, the translations retained (ND.03). */
  readonly unchanged: number;
  /** The translations the workbook gave and brought back as they were: not sent. */
  readonly untouched: number;
  /** The translations « to review » brought back as they were, that the host confirmed. */
  readonly confirmed: number;
  readonly groups: readonly ReasonLines[];
  /** The original of each line, where the workbook tells it. */
  readonly originals: ReadonlyMap<number, string>;
}

/** A line of a workbook the host refused: its message, which names the line, its original, and whether it is a name of tool. */
export interface RowFault {
  readonly line: number;
  readonly message: string;
  readonly original: string | undefined;
  readonly tool: boolean;
}

/** What the workbook to download holds. */
export interface DownloadChoice {
  readonly scope: ScopeCode;
  readonly content: ContentCode;
}

export interface WorkbookSteps {
  readonly busy: boolean;
  readonly report: ImportReported | null;
  /** The lines of a workbook the host refused (A-2.14-22). */
  readonly rowErrors: readonly RowFault[];
  readonly downloadWorkbook: (choice: DownloadChoice) => Promise<void>;
  readonly copyInstruction: (choice: DownloadChoice) => void;
  readonly importWorkbook: (file: File) => Promise<void>;
}

export interface WorkbookOptions {
  readonly project: { readonly id: string; readonly code: string };
  /** The columns of the workbook: the language of origin and the languages chosen (ADR 083). */
  readonly languages: readonly string[];
  readonly glossary: Glossary;
  readonly onStatus: (status: Status | null) => void;
  readonly onImported: () => void;
}

/** The lines a refusal names, each with its message (TRADUCTIONS_INVALIDES, 1.x: `erreurs[].message`) and what the workbook says of it. */
function rowErrorsOf(failure: unknown, { rows, originals }: Pick<WorkbookRows, 'rows' | 'originals'>): RowFault[] {
  if (!isApiError(failure) || !Array.isArray(failure.details.errors)) return [];
  const tools = new Set(rows.filter((row) => row.type === 'tool').map((row) => row.line));
  return failure.details.errors.flatMap((error: unknown) => {
    if (typeof error !== 'object' || error === null || !('message' in error)) return [];
    const line = 'line' in error ? Number(error.line) : 0;
    return [{ line, message: String(error.message), original: originals.get(line), tool: tools.has(line) && 'code' in error && error.code === 'VALEUR_INVALIDE' }];
  });
}

/** The report of an import: what the host answers, with what the workbook kept for itself; a translation « to review » is confirmed unless its line was left aside. */
function reportOf(reply: Schema<'TranslationImportReply'>, read: WorkbookRows): ImportReported {
  const aside = new Set(reply.ignored.map((row) => row.line));
  return {
    written: reply.written, unchanged: reply.unchanged, untouched: read.untouched, confirmed: read.confirmed.filter((line) => !aside.has(line)).length,
    groups: linesByReason(reply.ignored, read.unknownKeys), originals: read.originals,
  };
}

export function useWorkbook({ project, languages, glossary, onStatus, onImported }: WorkbookOptions): WorkbookSteps {
  const { t } = useTranslation();
  const translate: Translate = (key, options) => t(key, options);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<ImportReported | null>(null);
  const [rowErrors, setRowErrors] = useState<readonly RowFault[]>([]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    onStatus(null);
    try {
      await work();
    } catch (failure) {
      onStatus({ kind: 'error', text: failure instanceof WorkbookError ? t(`translations.errors.${failure.code}`) : messageOf(failure) });
    } finally {
      setBusy(false);
    }
  };
  const listOf = (scope: ScopeCode): Promise<TextsToTranslate> =>
    api.get('/api/projects/{id}/translations', { path: { id: project.id }, query: { scope, languages: languages.join(',') } });
  /** The workbook of a list, null when it could not be brought back: too many rows for the host, or too large to be read again here. */
  const workbookOf = async (list: TextsToTranslate, content: ContentCode, count: number): Promise<Blob | null> => {
    if (count > ROWS_MAX) return null;
    // The place of a comment is read among the texts of the whole project, which a scope may leave out: only then are they asked.
    const whole = list.scope === 'all' || commentsIn(list) === 0 || list.texts.length === 0 ? list : await listOf('all');
    const book = await buildWorkbook(list, glossary.wanted, translate, { content, whole });
    return readableBack(await book.arrayBuffer()) ? book : null;
  };
  /** B-5-06: the texts of the scope read from the host, cut to the part chosen, the workbook built here with the glossary saved first (B-5-13, B-5-14). */
  const downloadWorkbook = ({ scope, content }: DownloadChoice) => run(async () => {
    if (!(await glossary.save())) return;
    const list = contentOf(await listOf(scope), content);
    // The comments of presentation are texts to translate like the others (ADR 099 revised): alone, they still make a workbook.
    const count = list.texts.length + commentsIn(list);
    if (count === 0) {
      onStatus({ kind: 'info', text: t('translations.nothing') });
      return;
    }
    const book = await workbookOf(list, content, count);
    if (book === null) {
      onStatus({ kind: 'error', text: t('translations.too_large') });
      return;
    }
    download(book, exportFileName(project.code, t('translations.file_name'), '.xlsx'));
    onStatus({ kind: 'success', text: t('translations.downloaded', { count }) });
  });
  /** B-5-16 to B-5-24: the workbook checked and read here, sent in one pass, the report kept and the map read again. */
  const importWorkbook = (file: File) => run(async () => {
    setReport(null);
    setRowErrors([]);
    // Beyond the bound of a file opened, a workbook is said too large before it is read whole in the page (CYB-01).
    if (file.size > WORKBOOK_BOUNDS.bytes) {
      onStatus({ kind: 'error', text: t('files.open_too_large', { max: WORKBOOK_BOUNDS.bytes / (1024 * 1024) }) });
      return;
    }
    const read = await readWorkbook(await file.arrayBuffer(), project.id);
    try {
      setReport(reportOf(await api.put('/api/projects/{id}/translations', { path: { id: project.id }, body: { scope: read.scope, rows: [...read.rows] } }), read));
    } catch (failure) {
      setRowErrors(rowErrorsOf(failure, read));
      throw failure;
    }
    onImported();
  });
  /** B-5-15: the instruction, with the glossary of the field, in the clipboard. */
  const copyInstruction = (choice: DownloadChoice) => {
    void navigator.clipboard.writeText(instructionText(instructionOf(languages, glossary.wanted, translate, choice), translate)).then(() => {
      onStatus({ kind: 'info', text: t('translations.instruction_copied') });
    }, (failure: unknown) => {
      onStatus({ kind: 'error', text: messageOf(failure) });
    });
  };
  return { busy, report, rowErrors, downloadWorkbook, copyInstruction, importWorkbook };
}
