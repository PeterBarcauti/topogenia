// fullWidth.test.ts
// The fold of the full width forms, written once for the interface (decision 153, point 2; cadrage of lot 1, question J): the full width form of a character the caller keeps becomes that ASCII character, every other character stays as typed, whatever the pattern; never a fold of compatibility.

import { foldFullWidth } from './fullWidth.ts';

/** The pattern of a project code: the Latin letters. */
const LETTERS = /[A-Za-z]/;

/** A pattern that keeps every character: what it does not fold, no pattern folds. */
const EVERY = /[\s\S]/;

/** The characters of a range of code points, as a text. */
const range = (first: number, last: number): string => Array.from({ length: last - first + 1 }, (_, index) => String.fromCodePoint(first + index)).join('');

describe('the fold of the full width forms (decision 153, point 2)', () => {
  it('the full width form of a character the caller keeps becomes ASCII, every other character stays', () => {
    expect(foldFullWidth('Ｋａｉｚｅｎ', LETTERS)).toBe('Kaizen');
    expect(foldFullWidth('ｋａｉｚｅｎｎ', LETTERS)).toBe('kaizenn');
    expect(foldFullWidth('２０２６', LETTERS)).toBe('２０２６');
    expect(foldFullWidth('ＰＲＩＭ－１', /[A-Za-z0-9-]/)).toBe('PRIM-1');
    expect(foldFullWidth('ＰＲＩＭ＃１', /[A-Za-z0-9-]/)).toBe('PRIM＃1');
    // Kana, ideographs, hangul, a circled letter, half width katakana, the prolonged sound mark, the ideographic comma and space: no pattern folds them.
    const others = 'ⒶⒷⒸ ｶｲｾﾞﾝ ー 、 　 かいぜん 改善 개선';
    for (const pattern of [LETTERS, EVERY]) expect([pattern.source, foldFullWidth(others, pattern)]).toEqual([pattern.source, others]);
  });

  it('the forms U+FF01 to U+FF5E fold to U+0021 to U+007E, and the characters at their edges stay', () => {
    expect(foldFullWidth(range(0xff01, 0xff5e), EVERY)).toBe(range(0x21, 0x7e));
    const edges = String.fromCodePoint(0xff00, 0xff5f, 0xff60, 0x3000, 0x20);
    expect(foldFullWidth(edges, EVERY)).toBe(edges);
  });

  it('a pattern with the flag g or y answers the same for each character', () => {
    expect(foldFullWidth('ＡＡＡＡ', /[A-Z]/g)).toBe('AAAA');
    expect(foldFullWidth('ＡＡＡＡ', /[A-Z]/y)).toBe('AAAA');
  });
});
