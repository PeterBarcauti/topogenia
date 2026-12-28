// download.ts
// Files given to the browser to save: the name of an exported file by the rule of the host (ExportFileName.cs, ADR 148 point 5, held equal by web/src/test/oracle/file-names.json), which keeps the writing of a name, and the download itself (A-1.2-16).

import { isForbiddenCharacter, isHiddenCharacter, isRefusedName } from './fileNames.ts';
import { REPLACED } from './text/fold.ts';

const SHORT_NAME_MAX = 30;

/** The media type of an Excel workbook (`.xlsx`), built in the browser and read back. */
export const WORKBOOK_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** The separators that give one dash: the space, the dash, the underscore, the middle dot of the kana and the ideographic space, each in its two widths. */
const SEPARATORS: ReadonlySet<number> = new Set([0x20, 0x2d, 0x5f, 0x30fb, 0x3000, 0xff0d, 0xff3f, 0xff65]);

/** The voicing marks of half width, which Unicode files among the letters: a cut never falls before them. */
const HALF_WIDTH_VOICING: ReadonlySet<number> = new Set([0xff9e, 0xff9f]);

const MARK = /^\p{M}$/u;
const LETTER_OR_DIGIT = /^[\p{L}\p{Nd}\p{Nl}]$/u;
const ASCII_LETTER_OR_DIGIT = /^[A-Za-z0-9]$/;
const LATIN_SPELLING = /^[A-Za-z]+$/;

/** What a character gives to the short name, and whether it is kept as typed (a mark that follows it is then kept). */
interface Part {
  readonly text: string;
  readonly typed: boolean;
}

const DROPPED: Part = { text: '', typed: false };

/**
 * A letter, a decimal digit or a letter-number kept as typed: one without a decomposition of compatibility of its own
 * (an exponent, an ordinal, a ligature, a roman numeral, a micro sign keep the rule of 3.5 and are dropped), the forms of
 * full and half width aside (their width is kept), and no modifier letter of the Latin alphabet (U+02B0 to U+02FF).
 */
function keptAsTyped(character: string, decomposed: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  const width = code >= 0xff00 && code <= 0xffef;
  return LETTER_OR_DIGIT.test(character) && !(code >= 0x02b0 && code <= 0x02ff) && (width || character.normalize('NFKD') === decomposed);
}

/**
 * One character of a name recomposed: invisible, it is dropped; a separator gives a dash; a mark is kept only after a
 * character kept as typed; a letter whose decomposition starts with a letter of the table of the fold or of the Latin
 * alphabet gives that letter, spelled with the alphabet (the rule of 3.5); any other letter or digit is kept as typed.
 */
function partOf(character: string, afterTyped: boolean): Part {
  const code = character.codePointAt(0) ?? 0;
  if (isHiddenCharacter(character)) return { text: '', typed: afterTyped };
  if (SEPARATORS.has(code)) return { text: '-', typed: false };
  if (MARK.test(character)) return afterTyped ? { text: character, typed: true } : DROPPED;
  const decomposed = character.normalize('NFD');
  const first = String.fromCodePoint(decomposed.codePointAt(0) ?? 0);
  const spelled = REPLACED.get(first.codePointAt(0) ?? 0);
  if (spelled !== undefined && LATIN_SPELLING.test(spelled)) return { text: spelled, typed: false };
  if (ASCII_LETTER_OR_DIGIT.test(first)) return { text: first, typed: false };
  return keptAsTyped(character, decomposed) ? { text: character, typed: true } : DROPPED;
}

/** Whether a cut before this character would part it from the character before it: a mark, a half-width voicing mark. */
const bound = (character: string | undefined): boolean =>
  character !== undefined && (MARK.test(character) || HALF_WIDTH_VOICING.has(character.codePointAt(0) ?? 0));

/** A short name of more than thirty whole characters cut at thirty, never before a character bound to the one before it, never ending with a dash. */
function cut(short: string): string {
  const characters = Array.from(short);
  if (characters.length <= SHORT_NAME_MAX) return short;
  let end = SHORT_NAME_MAX;
  while (end > 0 && bound(characters[end])) end -= 1;
  return characters.slice(0, end).join('').replace(/-+$/, '');
}

/** The short name of a label: recomposed, read character by character, the dashes run together and cut at its edges, cut at thirty, recomposed. */
function shortLabel(label: string): string {
  let kept = '';
  let afterTyped = false;
  for (const character of label.normalize('NFC')) {
    const part = partOf(character, afterTyped);
    kept += part.text;
    afterTyped = part.typed;
  }
  return cut(kept.replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '')).normalize('NFC');
}

/** The code without what Windows forbids or does not show, and the short name of the label, joined by an underscore; no final dot nor space. */
function baseName(code: string, label: string): string {
  const cleaned = Array.from(code).filter((character) => !isHiddenCharacter(character) && !isForbiddenCharacter(character)).join('');
  const short = shortLabel(label);
  return (short === '' ? cleaned : `${cleaned}_${short}`).replace(/[.\p{Zs}]+$/u, '');
}

/**
 * A name Windows would still refuse once its forbidden signs and its final dots and spaces are gone, which is a device of
 * Windows (a reserved code alone, `CON`), gets an underscore before it, as the browser names such a download.
 */
const outOfRefusal = (name: string): string => (isRefusedName(name) ? `_${name}` : name);

/**
 * The code and the short name of a label, as the host names its exported files (`ExportFileName.ShortName`): the name
 * keeps its writing (letters and decimal digits of every script, a kana and its mark), the Latin letters lose their
 * accents and the ligatures are written out as in 3.5, spaces, dashes, underscores and the middle dot of the kana give one
 * dash, 30 whole characters at most never ending with a dash; the code alone for an empty short name, never a device of
 * Windows.
 */
export function shortName(code: string, label: string): string {
  return outOfRefusal(baseName(code, label));
}

/** The name of an exported file: `CODE_Short-name_yyyy-mm-dd.ext`, the UTC day as the host writes it (D08). */
export function exportFileName(code: string, label: string, extension: string, at: Date = new Date()): string {
  return outOfRefusal(`${baseName(code, label)}_${at.toISOString().slice(0, 10)}${extension}`);
}

/** Gives a file to the browser to save under a name. */
export function download(content: Blob, name: string): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 10_000);
}
