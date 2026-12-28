// useOpenSource.ts
// The file a dialog of the opening or of the insertion keeps while its text is not edited by hand (plan III.C, C1 and C2): its encoding, read automatically or chosen in the list « Codage »; the language its headers name, preselected and said, or chosen, or fixed by the host map of an insertion; the conversion read again on a change of either, the language of the content written in what is converted; a language declared by the file shown and fixed, none shown for a .pmap that declares none; a file chosen or forgotten replacing the file kept at once; once the file is forgotten, a language chosen written alone in the text.

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import extract from 'virtual:language-data';
import { useConfiguredLanguages } from '../../../app/profile/ProfileProvider.tsx';
import { i18next, type Translate } from '../../../shared/i18n/i18n.ts';
import { languageKey } from '../../../shared/i18n/languageData.ts';
import { decodeText, EncodingError, UTF8 } from '../../../shared/text/decodeText.ts';
import { conversionMessage, pmapOfFile } from './fileConversion.ts';
import { cleanContent } from './pmapText.ts';
import { plainText } from './tableImport.ts';
import { tableLanguageOf, type Recognition } from './tableLanguage.ts';
import { csvRows, workbookSheets, type TableSheet } from './tableRead.ts';

/** The files whose text is decoded (ADR 149, point 4), whose encoding the list offers: a table written as text, a Mermaid. */
const DECODED = /\.(csv|tsv|txt|mmd|md)$/i;

/** The tables, whose headers name a language (plan C2): a workbook, a table written as text. */
const TABLES = /\.(xlsx|csv|tsv|txt)$/i;

/** The images of the export, whose copy is a .pmap: read as it is, its language its own (2.16). */
const COPIES = /\.svg$/i;

/** A file kept by a dialog, with what its reading found and what the person chose. */
export interface KeptSource {
  readonly file: File;
  /** The encoding the automatic reading takes, or is refused in; null for a file whose text is not decoded. */
  readonly auto: string | null;
  /** The encoding chosen in the list; none for the automatic reading. */
  readonly encoding: string | undefined;
  /** What the headers of a table say of its language, at the reading of the file and at a change of encoding only; null for another file. */
  readonly recognition: Recognition | null;
  /** The language chosen in the list; none for the preselection. */
  readonly chosen: string | undefined;
  /** The language the content is read in and declared in. */
  readonly language: string;
  /** The languages of the configuration its recognition was read with: once the profile arrives, a recognition read without them is read again. */
  readonly configured: readonly string[] | undefined;
}

/** What a reading gives a dialog: the file, the text to show (empty on a refusal), the refusal, the file kept (none for a file read as it is, a .pmap). */
export interface SourceRead {
  readonly file: File;
  readonly text: string;
  readonly refusal: string | null;
  readonly kept: KeptSource | null;
}

/** What a dialog asks of a reading: the letters of RACI of its map; at an insertion, the origin language of its host map, never chosen. */
export interface SourceOptions {
  readonly raciLetters?: string | undefined;
  readonly fixed?: string | undefined;
}

/** The choices a reading is made with, and what an earlier reading of the same file found, which a change of language does not compute again. */
interface Choice {
  readonly encoding?: string | undefined;
  readonly chosen?: string | undefined;
  readonly found?: Found;
}

type Found = Pick<KeptSource, 'auto' | 'recognition' | 'configured'>;

interface Context extends SourceOptions {
  readonly t: Translate;
  readonly configured: readonly string[] | undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The document a text holds, as the host reads it (its Markdown block and its mark dropped); null for a text that is no object of JSON. */
export function documentOf(text: string): Record<string, unknown> | null {
  try {
    const document: unknown = JSON.parse(cleanContent(text));
    return isRecord(document) ? document : null;
  } catch {
    return null;
  }
}

/** The language a document declares (`project.language`); null when it declares none. */
const declaredLanguage = (document: Record<string, unknown> | null): string | null => {
  const language = document !== null && isRecord(document.project) ? document.project.language : undefined;
  return typeof language === 'string' ? language : null;
};

/** The text of a document whose project declares a language, written as a conversion writes it; null for a text without a project. */
export function withLanguage(text: string, language: string): string | null {
  const document = documentOf(text);
  if (document === null || !isRecord(document.project)) return null;
  return `${JSON.stringify({ ...document, project: { ...document.project, language } }, null, 2)}\n`;
}

/** The languages a list offers: those of the configuration, else those of the extract (a dialog rendered without the provider). */
export const offeredLanguages = (configured: readonly string[] | undefined): readonly string[] => configured ?? Object.keys(extract);

/** The encoding the automatic reading of a file takes, or is refused in; null for a file whose text is not decoded (.pmap, workbook, image). */
async function autoEncoding(file: File): Promise<string | null> {
  if (!DECODED.test(file.name)) return null;
  try {
    return decodeText(await file.arrayBuffer(), i18next.language).encoding;
  } catch (failure) {
    if (failure instanceof EncodingError) return failure.encoding;
    throw failure;
  }
}

/** What the headers of a table say of its language, its cells read in the encoding chosen as the conversion reads them (`tableToPmap`); null for another file. */
async function recognitionOf(file: File, encoding: string | undefined, context: Context): Promise<Recognition | null> {
  if (!TABLES.test(file.name)) return null;
  const bytes = await file.arrayBuffer();
  const sheets: TableSheet[] = /\.xlsx$/i.test(file.name) ? await workbookSheets(bytes) : [{ name: file.name, rows: csvRows(decodeText(bytes, i18next.language, { chosen: encoding }).text) }];
  const plain = sheets.map((sheet) => ({ name: sheet.name, rows: sheet.rows.map((cells) => cells.map(plainText)) }));
  return tableLanguageOf(plain, context.t, { interface: i18next.language, configured: context.configured }).recognition;
}

/** What a reading finds before it converts: the automatic encoding, the recognition (none at an insertion); nothing of what fails, which the conversion says. */
async function foundOf(file: File, choice: Choice, context: Context): Promise<Found> {
  if (choice.found !== undefined) return choice.found;
  const auto = await autoEncoding(file).catch(() => null);
  const recognition = context.fixed === undefined ? await recognitionOf(file, choice.encoding, context).catch(() => null) : null;
  return { auto, recognition, configured: context.configured };
}

/**
 * A file read in an encoding and a language: converted to the text of a `.pmap` (a table, a Mermaid), the language of its
 * content written in it; read as it is, nothing kept, when it is a .pmap, a package, the copy of a .pmap an image carries,
 * or a text converted that declares its language already, as a file that declares it keeps it (2.16); on a refusal, an
 * empty text and its message, the file kept so that another encoding or another language reads it again.
 */
async function readSource(file: File, choice: Choice, context: Context): Promise<SourceRead> {
  const found = await foundOf(file, choice, context);
  const language = context.fixed ?? choice.chosen ?? found.recognition?.preselected ?? languageKey(i18next.language);
  const kept = COPIES.test(file.name) ? null : { file, ...found, encoding: choice.encoding, chosen: choice.chosen, language };
  try {
    const converted = await pmapOfFile(file, context.t, context.raciLetters, choice.encoding, { chosen: language, configured: context.configured });
    if (converted === null) return { file, text: await file.text(), refusal: null, kept: null };
    if (kept === null || declaredLanguage(documentOf(converted)) !== null) return { file, text: converted, refusal: null, kept: null };
    return { file, text: withLanguage(converted, language) ?? converted, refusal: null, kept };
  } catch (failure) {
    return { file, text: '', refusal: conversionMessage(failure, context.t) ?? context.t('files.unreadable'), kept };
  }
}

/** Whether the list « Codage » is shown: for a file of text kept whose automatic reading is not UTF-8, a refusal included. */
export const encodingOffered = (kept: KeptSource | null): kept is KeptSource => kept !== null && kept.auto !== null && kept.auto !== UTF8;

/** The list of the language of the content: the language shown, whether the file declares it (fixed), the key of what it says of it. */
export interface LanguageView {
  readonly value: string;
  readonly locked: boolean;
  readonly mention: string | null;
}

/** What the dialog says of the preselection, while it is the language shown: a mixed table, a tie or a language not configured, the headers that named it. */
function mentionOf({ recognition, language }: KeptSource): string | null {
  if (recognition === null || language !== recognition.preselected) return null;
  if (recognition.mixed) return 'files.language.mixed';
  if (recognition.check) return 'files.language.check';
  return recognition.recognised === null ? null : 'files.language.recognized';
}

/**
 * The language of the content of a text (plan C2): declared by the file (another language than the one the dialog wrote),
 * shown and fixed; the one of the file kept, preselected or chosen; the one the dialog wrote, once the file is forgotten.
 * None for a text that declares none without a file kept: the host gives a .pmap without language the default language
 * of the installation, which the page does not know (r1, major 1), and nothing is written in it.
 */
export function languageView(kept: KeptSource | null, document: Record<string, unknown> | null, written: string | null): LanguageView | null {
  const declared = declaredLanguage(document);
  if (declared !== null && declared !== written) return { value: declared, locked: true, mention: 'files.language.declared' };
  if (kept !== null) return { value: kept.language, locked: false, mention: mentionOf(kept) };
  return declared === null ? null : { value: declared, locked: false, mention: null };
}

/** Whether the recognition of the file kept is to be read again in the order of the configuration arrived since, no language chosen by hand. */
const outdated = (kept: KeptSource | null, configured: readonly string[] | undefined): boolean =>
  kept !== null && kept.chosen === undefined && kept.recognition !== null && kept.configured !== configured;

/**
 * The file a dialog keeps: read when chosen, read again in the encoding or the language chosen, forgotten at a hand edit
 * of the text, read again once the profile gives the order of the configuration. A file chosen or forgotten replaces the
 * file kept at once, before the next render (r1): no choice made meanwhile reads the one before again. Each reading is
 * given to `show`, the last one asked alone: a reading overtaken by another is dropped.
 */
export function useOpenSource(options: SourceOptions, show: (read: SourceRead) => void) {
  const { t } = useTranslation();
  const configured = useConfiguredLanguages();
  const [kept, setKept] = useState<KeptSource | null>(null);
  const turn = useRef(0);
  const now = useRef<KeptSource | null>(null);
  const context: Context = { ...options, t, configured };
  const keep = (source: KeptSource | null) => {
    now.current = source;
    setKept(source);
  };
  const deliver = (reading: Promise<SourceRead>) => {
    turn.current += 1;
    const mine = turn.current;
    void reading.then((read) => {
      if (mine !== turn.current) return;
      keep(read.kept);
      show(read);
    });
  };
  const stale = outdated(kept, configured);
  const replay = useEffectEvent(() => {
    const source = now.current;
    if (source !== null && outdated(source, configured)) deliver(readSource(source.file, { encoding: source.encoding }, context));
  });
  useEffect(() => {
    if (stale) replay();
  }, [stale, configured]);
  return {
    kept,
    configured,
    read: (file: File) => {
      keep(null);
      deliver(readSource(file, {}, context));
    },
    // A change of encoding reads the headers again: a language chosen by hand on headers read wrong is dropped (r1, audit).
    chooseEncoding: (encoding: string | undefined) => {
      const source = now.current;
      if (source !== null) deliver(readSource(source.file, { encoding }, context));
    },
    /** True when a file kept is read again in the language chosen; false when none is kept, the language then the dialog's to write. */
    chooseLanguage: (chosen: string): boolean => {
      const source = now.current;
      if (source === null) return false;
      deliver(readSource(source.file, { encoding: source.encoding, chosen, found: source }, context));
      return true;
    },
    forget: () => {
      turn.current += 1;
      keep(null);
    },
  };
}
