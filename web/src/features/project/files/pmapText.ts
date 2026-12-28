// pmapText.ts
// The text of a .pmap opened by hand: what a copy from a conversation adds around it, and the code and name it proposes (annex B 1.6); what a field of project code keeps of what is typed (decision 153).

import { foldFullWidth } from '../../../shared/text/fullWidth.ts';
import { pastedObject } from './pastedJson.ts';

/** A project code: 3 to 6 capital letters (A-1.2-09). */
export const PROJECT_CODE = /^[A-Z]{3,6}$/;

/** The letters of a project code, 6 at most (A-1.2-09). */
export const CODE_LETTERS_MAX = 6;

/** The only characters whose full width forms a code folds: the Latin letters (decision 153, point 2). */
const LATIN_LETTER = /[A-Za-z]/;

/**
 * The letters A to Z a text gives a project code: its full width Latin letters folded, then in capitals, then A to Z
 * alone (B-1.4-02; decision 153, point 2). No fold of compatibility: a circled letter or a kana gives nothing.
 */
export const codeLetters = (typed: string): string => foldFullWidth(typed, LATIN_LETTER).toUpperCase().replace(/[^A-Z]/g, '');

/** What a field of project code keeps of what is typed: its letters A to Z, 6 at most (B-1.4-02). */
export const typedCode = (typed: string): string => codeLetters(typed).slice(0, CODE_LETTERS_MAX);

/** Whether a text that begins by a Markdown block of code holds several: the host would keep the marks between them. */
const severalBlocks = (clean: string): boolean => clean.startsWith('```') && clean.split('```').length > 3;

/** Whether a text, its blanks dropped, is one the host reads itself: a JSON value, or one Markdown block of code around one. */
const readByHost = (clean: string): boolean => /^(?:[{[]|```)/.test(clean) && !severalBlocks(clean);

/**
 * Drops a byte order mark and a Markdown block of code around the content, as the host does (B-1.6-06, B-1.6-07). The
 * mark U+FEFF is a blank for `trim`, which drops it with the spaces. A conversation often writes a sentence before the
 * block, or several blocks: the content is then the object the text holds, when it holds a whole one and no other file (task 13.30).
 */
export function cleanContent(text: string): string {
  let clean = text.trim();
  const pasted = readByHost(clean) ? null : pastedObject(clean);
  // Of several files none is taken: the first one alone would be opened, the person believing it is another.
  if (pasted !== null && pasted.json !== null && !pasted.several) return pasted.json;
  if (clean.startsWith('```')) {
    const end = clean.indexOf('\n');
    clean = end < 0 ? '' : clean.slice(end + 1);
    const close = clean.lastIndexOf('```');
    if (close >= 0) clean = clean.slice(0, close);
    clean = clean.trim();
  }
  return clean;
}

/**
 * Whether a text the page takes the file out of holds several files. A text the host reads itself is left to the host,
 * which refuses what follows its first file.
 */
export function holdsSeveralFiles(text: string): boolean {
  const clean = text.trim();
  if (readByHost(clean)) return false;
  const pasted = pastedObject(clean);
  return pasted.json !== null && pasted.several;
}

/**
 * The content sent to the host: the text as it is when the host reads it itself, so that the host stays the one that
 * cleans it; the object found after a sentence otherwise, which the host would refuse for its first words (task 13.30).
 */
export const sentContent = (text: string): string => (readByHost(text.trim()) ? text : cleanContent(text));

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The code and name of the project written in the file, to fill the dialog; empty when unreadable or invalid (B-1.6-08). */
export function headerOf(text: string): { readonly code: string; readonly name: string } {
  try {
    const document: unknown = JSON.parse(cleanContent(text));
    const project = isRecord(document) && isRecord(document.project) ? document.project : {};
    const code = typeof project.code === 'string' && PROJECT_CODE.test(project.code) ? project.code : '';
    const name = typeof project.name === 'string' ? project.name.trim() : '';
    return { code, name };
  } catch {
    return { code: '', name: '' };
  }
}
