// decodeText.ts
// The text of a file received (ADR 149, point 4, C1), one function for every file of text but the .pmap: a mark of UTF-16 read strictly in its order, then UTF-8 when the bytes are, else the encoding the language of the interface writes under locale.encoding, by the decoder of the browser; a language without a file reads UTF-8 only; an encoding chosen reads the bytes in it; bytes their encoding does not read are refused, never read with a character of replacement, nothing guessed.

import extract from 'virtual:language-data';
import { languageValue } from '../i18n/languageData.ts';

/** The text of a file and the encoding it was read in, by the name the decoder of the browser gives it (`utf-8`, `shift_jis`). */
export interface DecodedText {
  readonly text: string;
  readonly encoding: string;
}

/** Bytes their encoding does not read: the file is refused with its message, and the list of the encodings offered (ADR 149, point 4). */
export class EncodingError extends Error {
  constructor(readonly encoding: string, options?: ErrorOptions) {
    super(`The bytes are not ${encoding}.`, options);
  }
}

/** The encoding of every file without another, and of a language that writes none. */
export const UTF8 = 'utf-8';

/** The two orders of UTF-16, each with its mark: the Unicode text of Windows and of Excel. */
export const UTF16 = [{ encoding: 'utf-16le', mark: [0xff, 0xfe] }, { encoding: 'utf-16be', mark: [0xfe, 0xff] }] as const;

/** The absence of a property of a language (ADR 134, point 4). */
const NONE = 'none';

/** A mark of the order of bytes left at the start of a text, a second one or one its decoder keeps: never a character of the text. */
const MARK = /^\uFEFF/;

/** The bytes read strictly in an encoding, its mark left out; EncodingError when they are not of it. */
function strictly(bytes: Uint8Array, encoding: string): DecodedText {
  const decoder = new TextDecoder(encoding, { fatal: true });
  try {
    return { text: decoder.decode(bytes).replace(MARK, ''), encoding: decoder.encoding };
  } catch (failure) {
    throw new EncodingError(decoder.encoding, { cause: failure });
  }
}

/** The encoding a language writes under locale.encoding; null for a language without a file, or one that writes none: UTF-8 only (ADR 134, point 5). */
export function languageEncoding(language: string, data: typeof extract = extract): string | null {
  const value = languageValue(language, 'locale.encoding', data);
  return value === null || value === NONE ? null : value;
}

/** How a text is read: the encoding chosen in a list, else found; the extract of the languages, given by the tests. */
export interface DecodeOptions {
  readonly chosen?: string | undefined;
  readonly data?: typeof extract;
}

/**
 * The text of the bytes of a file, for a language of the interface. The encoding chosen, when there is one, reads them;
 * else a mark of UTF-16 says its order; else UTF-8 when the bytes are, its mark left out; else the encoding of the
 * language. EncodingError when that encoding does not read them, or when the language has none.
 */
export function decodeText(input: ArrayBuffer | Uint8Array, language: string, { chosen, data = extract }: DecodeOptions = {}): DecodedText {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (chosen !== undefined) return strictly(bytes, chosen);
  const marked = UTF16.find(({ mark }) => mark.every((byte, index) => bytes[index] === byte));
  if (marked !== undefined) return strictly(bytes, marked.encoding);
  try {
    return strictly(bytes, UTF8);
  } catch (failure) {
    const encoding = languageEncoding(language, data);
    if (encoding === null) throw failure;
    return strictly(bytes, encoding);
  }
}
