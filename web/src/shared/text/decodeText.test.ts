// decodeText.test.ts
// The text of a file received (ADR 149, point 4, C1), proven on a family of encodings: a mark of the order of bytes, UTF-16 in both orders read strictly, UTF-8 when the bytes are, else the encoding of the language of the interface written under locale.encoding (the Western languages, Japanese, Chinese); a language without a file reads UTF-8 only; an encoding chosen; each encoding of the extract a name the decoder accepts; a file of today read under the French and English interfaces exactly as the 3.5 read it.

import { BUNDLED_LANGUAGES, DEFAULT_LANGUAGE } from '../i18n/i18n.ts';
import { languageValue } from '../i18n/languageData.ts';
import { decodeText, EncodingError, languageEncoding } from './decodeText.ts';

/** An extract of the languages as the plugin gives it: two Western languages, two of a double-byte encoding, one that writes none. */
const SAMPLE = {
  fr: { locale: { encoding: 'windows-1252' } },
  en: { locale: { encoding: 'windows-1252' } },
  ja: { locale: { encoding: 'shift_jis' } },
  zh: { locale: { encoding: 'gb18030' } },
  eo: { locale: { encoding: 'none' } },
};

/** The bytes of a text in UTF-8. */
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

/** The bytes of a text in UTF-16, in one order, its mark first. */
function utf16(text: string, order: 'le' | 'be'): Uint8Array {
  const units = [0xfeff, ...Array.from({ length: text.length }, (_, index) => text.charCodeAt(index))];
  return new Uint8Array(units.flatMap((unit) => (order === 'le' ? [unit & 0xff, unit >> 8] : [unit >> 8, unit & 0xff])));
}

/** `受付,確認` in Shift_JIS, as a Japanese Windows writes a CSV. */
const SHIFT_JIS = new Uint8Array([0x8e, 0xf3, 0x95, 0x74, 0x2c, 0x8a, 0x6d, 0x94, 0x46]);
/** `受理,审核` in GB18030, as a Chinese Windows writes a CSV. */
const GB18030 = new Uint8Array([0xca, 0xdc, 0xc0, 0xed, 0x2c, 0xc9, 0xf3, 0xba, 0xcb]);
/** `Étape;Durée` in Windows-1252, as Excel writes a CSV in Western Europe. */
const WINDOWS_1252 = new Uint8Array([0xc9, 0x74, 0x61, 0x70, 0x65, 0x3b, 0x44, 0x75, 0x72, 0xe9, 0x65]);

const read = (bytes: Uint8Array, language: string, chosen?: string) => decodeText(bytes, language, { chosen, data: SAMPLE });

/** The refusal of bytes: the encoding that did not read them, or null when they were read. */
function refusal(bytes: Uint8Array, language: string, chosen?: string): string | null {
  try {
    read(bytes, language, chosen);
    return null;
  } catch (failure) {
    if (failure instanceof EncodingError) return failure.encoding;
    throw failure;
  }
}

describe('the text of a file received (ADR 149, point 4)', () => {
  it('a UTF-8 mark is removed and the text read as today', () => {
    for (const language of ['fr', 'ja', 'zh', 'fy']) {
      expect(read(utf8('\uFEFFÉtape;Couloir'), language)).toEqual({ text: 'Étape;Couloir', encoding: 'utf-8' });
      expect(read(utf8('\uFEFF受付\t確認'), language)).toEqual({ text: '受付\t確認', encoding: 'utf-8' });
    }
    // The text of today: what the browser reads of a UTF-8 file (`File.text()`), the mark of the 3.5 left out of a CSV.
    for (const text of ['flowchart LR\n  A[受理] --> B[审核]', '\uFEFFÉtape', '', 'a\r\nb']) expect(read(utf8(text), 'fr').text).toBe(new TextDecoder().decode(utf8(text)));
  });

  it('UTF-16 with its mark is read in both orders, strictly: a truncated file is refused', () => {
    const text = 'ID\tÉtape\n1\t受付\n2\t审核\n3\t𠮷';
    for (const order of ['le', 'be'] as const) {
      // Whatever the language of the interface, the mark says the encoding: the text of Excel saved as Unicode.
      for (const language of ['fr', 'ja', 'zh', 'fy']) expect(read(utf16(text, order), language)).toEqual({ text, encoding: `utf-16${order}` });
      const bytes = utf16(text, order);
      // A byte missing at the end, or half of a pair of surrogates: refused, never read with a character of replacement.
      expect([refusal(bytes.subarray(0, bytes.length - 1), 'ja'), refusal(bytes.subarray(0, bytes.length - 2), 'fr')]).toEqual([`utf-16${order}`, `utf-16${order}`]);
    }
  });

  it('valid UTF-8 bytes are read as UTF-8', () => {
    // Bytes that the encoding of a language would also read: UTF-8 first, whatever the language.
    for (const language of ['fr', 'en', 'ja', 'zh', 'ja-JP', 'eo', 'fy']) {
      expect(read(utf8('受付,確認'), language)).toEqual({ text: '受付,確認', encoding: 'utf-8' });
      expect(read(utf8('Étape;Durée'), language)).toEqual({ text: 'Étape;Durée', encoding: 'utf-8' });
    }
  });

  it('other bytes are read in the encoding of the interface language', () => {
    expect([read(SHIFT_JIS, 'ja'), read(SHIFT_JIS, 'ja-JP'), read(GB18030, 'zh'), read(GB18030, 'zh-CN')]).toEqual([
      { text: '受付,確認', encoding: 'shift_jis' }, { text: '受付,確認', encoding: 'shift_jis' },
      { text: '受理,审核', encoding: 'gb18030' }, { text: '受理,审核', encoding: 'gb18030' },
    ]);
    expect([read(WINDOWS_1252, 'fr'), read(WINDOWS_1252, 'EN')]).toEqual([{ text: 'Étape;Durée', encoding: 'windows-1252' }, { text: 'Étape;Durée', encoding: 'windows-1252' }]);
    // Nothing is guessed: Japanese bytes under a French interface are read in its encoding, as Excel presets the one of the system.
    expect(read(SHIFT_JIS, 'fr').encoding).toBe('windows-1252');
    // Bytes the encoding of the language does not read are refused: a truncated Shift_JIS file.
    expect(refusal(SHIFT_JIS.subarray(0, SHIFT_JIS.length - 1), 'ja')).toBe('shift_jis');
  });

  it('a language without a file reads UTF-8 only', () => {
    // A language of the configuration without a file of texts, and one that writes none: no encoding supposed.
    for (const language of ['fy', 'eo']) {
      expect(languageEncoding(language, SAMPLE)).toBeNull();
      expect(read(utf8('Étape'), language)).toEqual({ text: 'Étape', encoding: 'utf-8' });
      expect([refusal(WINDOWS_1252, language), refusal(SHIFT_JIS, language)]).toEqual(['utf-8', 'utf-8']);
    }
    expect([languageEncoding('fy'), decodeText(utf8('Étape'), 'fy').encoding]).toEqual([null, 'utf-8']);
  });

  it('an encoding chosen reads the bytes in it, strictly, whatever the language and the bytes', () => {
    expect([read(SHIFT_JIS, 'fr', 'shift_jis'), read(GB18030, 'ja', 'gb18030'), read(utf8('ü'), 'ja', 'windows-1252')]).toEqual([
      { text: '受付,確認', encoding: 'shift_jis' }, { text: '受理,审核', encoding: 'gb18030' }, { text: 'Ã¼', encoding: 'windows-1252' },
    ]);
    expect([refusal(WINDOWS_1252, 'fr', 'utf-8'), refusal(utf16('a', 'le').subarray(0, 3), 'fr', 'utf-16le')]).toEqual(['utf-8', 'utf-16le']);
  });
});

/** What is wrong with an encoding written under locale: a name the decoder refuses, or not the name it gives (a list would show one encoding twice). */
function encodingFault(name: string): string | null {
  try {
    const given = new TextDecoder(name).encoding;
    return given === name ? null : `${name} is written ${given} by the decoder`;
  } catch {
    return `${name} is not an encoding of the decoder`;
  }
}

describe('the encoding of each language, a property of its file (ADR 134, 149)', () => {
  it('each encoding of the extract is a name TextDecoder accepts', () => {
    // The detector, proven: a list, a label of the decoder that is not its name, a name it does not know; the forms admitted.
    expect(['shift_jis|gb18030', 'latin1', 'Shift_JIS', 'utf-7', 'windows-1252', 'shift_jis', 'gb18030', 'utf-16le'].map((name) => encodingFault(name) === null))
      .toEqual([false, false, false, false, true, true, true, true]);
    // The default language writes its encoding; every encoding written is one the decoder reads, under its own name.
    expect(languageEncoding(DEFAULT_LANGUAGE)).not.toBeNull();
    const written = BUNDLED_LANGUAGES.map((language) => languageValue(language, 'locale.encoding')).filter((value): value is string => value !== null && value !== 'none');
    expect(written.map(encodingFault).filter((fault) => fault !== null)).toEqual([]);
  });
});

/** How the 3.5 read the text of a CSV (`decodeCsv` of tableRead.ts, 3.5.0): the reference of a file of today. */
function readBy35(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Bytes drawn by a fixed sequence, the same at each run: every byte value, in any order. */
function drawnBytes(count: number): Uint8Array[] {
  // A xorshift of 32 bits: whole numbers only, the same sequence on every computer.
  let state = 20_261_218;
  const next = (): number => {
    state = (state ^ (state << 13)) >>> 0;
    state = (state ^ (state >>> 17)) >>> 0;
    state = (state ^ (state << 5)) >>> 0;
    return state;
  };
  return Array.from({ length: count }, () => new Uint8Array(Array.from({ length: next() % 48 }, () => next() % 256)));
}

/** A mark of UTF-16 at the start of the bytes. */
const markedUtf16 = (bytes: Uint8Array): boolean => (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);

describe('the files of today under the French and English interfaces (sorties de référence)', () => {
  it('a UTF-8 or Windows-1252 file of today is read exactly as the 3.5 read it', () => {
    const files = [
      utf8(''), utf8('ID;Étape;Couloir\r\n1;Saisir;Demandeur'), utf8('\uFEFFÉtape;Couloir'), utf8('\uFEFF\uFEFFÉtape'), utf8('Code\tStep\n受付\t审核\n𠮷'),
      WINDOWS_1252, new Uint8Array(Array.from({ length: 256 }, (_, byte) => byte)), new Uint8Array([0xef, 0xbb, 0xbf, 0xc9, 0x74, 0x61, 0x70, 0x65]),
      ...drawnBytes(3_000),
    ].filter((bytes) => !markedUtf16(bytes));
    for (const language of [DEFAULT_LANGUAGE, 'en']) {
      expect(files.filter((bytes) => decodeText(bytes, language).text !== readBy35(bytes))).toEqual([]);
    }
    // The one change, wanted: a file that opens with a mark of UTF-16 was read by the 3.5 as Windows-1252 and lost its text.
    const unicode = utf16('ID\tÉtape', 'le');
    expect([readBy35(unicode).slice(0, 4), decodeText(unicode, DEFAULT_LANGUAGE).text]).toEqual(['ÿþI\u0000', 'ID\tÉtape']);
  });
});
