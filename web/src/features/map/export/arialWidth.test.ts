// arialWidth.test.ts
// The widths of Arial and the Office measure (decision 148, point 3): a wide character of the one table of the lines is one em, and 1.15 em in the measure for Word and PowerPoint only; a half-width character half an em, never one; the French and English widths unchanged.

import { isWide } from '../../../shared/text/lineBreak.ts';
import { arialMeasure, graphemes, officeMeasure } from './arialWidth.ts';

const font = { size: 1000, weight: 400 };

/** The code points of a block, as characters. */
const block = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, index) => String.fromCodePoint(from + index));

/** The half-width forms of the block of the forms of half and full width: the katakana, the hangul and the signs. */
const HALF = [...block(0xff61, 0xffdc), ...block(0xffe8, 0xffee)];

describe('the widths of Arial for the characters of the wide writings', () => {
  it('a wide character beyond the base plane counts one em', () => {
    const outside = ['\u{20000}', '\u{2A6DF}', '\u{30000}', '\u{3FFFD}', '\u{20BB7}'];
    expect(outside.map((character) => arialMeasure(character, font))).toEqual([1000, 1000, 1000, 1000, 1000]);
    expect(arialMeasure('\u{20BB7}\u{FE00}', font)).toBe(1000);
    expect(arialMeasure('\u{20BB7}野家', font)).toBe(3000);
  });

  it('a half-width katakana (ﾌﾟﾛｾｽ) counts half an em in the Office measure, never one', () => {
    const word = 'ﾌﾟﾛｾｽ';
    expect(graphemes(word)).toHaveLength(4);
    expect(arialMeasure(word, font)).toBe(2500);
    expect(officeMeasure(word, font)).toBe(2500);
    // Every half-width form of the block, alone and with its sound mark: the table of the lines says which are wide.
    expect(HALF.filter((character) => isWide(character))).toEqual([]);
    expect(HALF.map((character) => arialMeasure(character, font))).toEqual(HALF.map(() => 500));
    expect(HALF.map((character) => officeMeasure(character, font))).toEqual(HALF.map(() => 500));
  });

  it('reads the one table of the lines: wide where it says wide, over the whole block of the full-width forms', () => {
    const forms = block(0xff00, 0xffef).filter((character) => isWide(character));
    expect(forms.length).toBeGreaterThan(90);
    expect(forms.map((character) => arialMeasure(character, font))).toEqual(forms.map(() => 1000));
    // The full-width forms the table leaves out are not counted a whole em: the line stops at U+FF60 and resumes at U+FFE0.
    expect(arialMeasure('\u{FFE8}', font)).toBe(500);
    expect(arialMeasure('\u{FF5F}', font)).toBe(1000);
  });

  it('leaves the widths of the Latin text as they were', () => {
    expect([arialMeasure('il', font), arialMeasure('WM', font), arialMeasure('é', font) === arialMeasure('e', font), arialMeasure('n', { size: 1000, weight: 700 })]).toEqual([444, 1777, true, 611]);
    expect(arialMeasure('发票', { size: 13, weight: 400 })).toBe(26);
  });
});

describe('the Office measure', () => {
  it('a wide character counts 1.15 em in the Office measure, and only there', () => {
    expect([arialMeasure('あ', font), officeMeasure('あ', font)]).toEqual([1000, 1150]);
    expect([arialMeasure('発票', font), officeMeasure('発票', font)]).toEqual([2000, 2300]);
    expect([arialMeasure('\u{20BB7}', font), officeMeasure('\u{20BB7}', font)]).toEqual([1000, 1150]);
    expect(officeMeasure('あ', { size: 13, weight: 600 })).toBeCloseTo(14.95, 10);
    // Any other character, in either weight, is the width of Arial: the Latin text of a French or English label does not change.
    for (const text of ['Valider la demande', 'Facture émise', 'ﾌﾟﾛｾｽ', 'Привет', '12 %', 'WWW MMM']) {
      expect([text, officeMeasure(text, font), officeMeasure(text, { size: 13, weight: 700 })]).toEqual([text, arialMeasure(text, font), arialMeasure(text, { size: 13, weight: 700 })]);
    }
  });

  it('counts a wide character among Latin ones at 1.15 em and the rest at their own width', () => {
    expect(officeMeasure('Aあ', font) - arialMeasure('Aあ', font)).toBeCloseTo(150, 10);
    expect(officeMeasure('あいうえお', font) - arialMeasure('あいうえお', font)).toBeCloseTo(750, 10);
  });
});
