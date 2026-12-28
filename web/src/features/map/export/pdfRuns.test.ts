// pdfRuns.test.ts
// The runs of a line of a PDF (ADR 154, points 2 and 3): Inter for a line it carries whole and for every letter it carries, a reduced font for what Inter lacks, a common character by the character of another script after it, read one by one, a number glued behind a word by the letter after it; the five cases of a line drawn whole; the language before the coverage, its fallback and its regional tag; the order of the candidates; the faces a list of texts asks; the meaning of each value of locale.pdf_fonts.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fontCoverage from 'virtual:font-coverage';
import english from '../../../shared/i18n/fragments/36-lot3-t5.en.json';
import french from '../../../shared/i18n/fragments/36-lot3-t5.fr.json';
import japanese from '../../../shared/i18n/fragments/36-lot3-t5.ja.json';
import { fontSetOf } from './pdf.ts';
import { facesAsked, runsOf, type PdfFontSet } from './pdfRuns.ts';

const I18N = join(import.meta.dirname, '..', '..', '..', 'shared', 'i18n');

/** The reduced font the Japanese texts may be written in, named by its fragment, never written here. */
const REDUCED = japanese.locale.pdf_fonts;

/** The languages of the tests: the three fragments of the task, Chinese as its file will say it. */
const DATA = { fr: french, en: english, ja: japanese, zh: { locale: { pdf_fonts: 'none' } } };

/** Inter and the reduced fonts of the build, by the tables the build serves. */
const FONTS = fontSetOf(fontCoverage);

/** A run of Inter, a run of the reduced font. */
const inter = (text: string) => ({ font: null, text });
const reduced = (text: string) => ({ font: REDUCED, text });

/** The runs of a line in a language of the tests. */
const runs = (text: string, language: string | undefined = 'ja') => runsOf(text, language, FONTS, DATA);

describe('the runs of a line (ADR 154, point 3)', () => {
  it('a line Inter carries whole is one run in Inter', () => {
    for (const line of ['VIS - Clôture mensuelle', 'Ελληνικά · Українська', '≥ 3 h → 5\u00A0%', '¥3,400']) expect(runs(line, 'fr')).toEqual([inter(line)]);
    expect(runs('Étape 3', 'ja')).toEqual([inter('Étape 3')]);
  });

  it('a letter Inter carries takes Inter even when the reduced font carries the whole line', () => {
    const carries = FONTS.reduced[REDUCED];
    expect(Array.from('Clôture 東京ERP登録').every((character) => carries?.(character) === true)).toBe(true);
    expect(runs('Clôture 東京', 'fr')).toEqual([inter('Clôture'), reduced(' 東京')]);
    expect(runs('ERP登録', 'ja')).toEqual([inter('ERP'), reduced('登録')]);
    expect(runs('Étape : 受注・出荷', 'fr')).toEqual([inter('Étape'), reduced(' : 受注・出荷')]);
  });

  it('an all-Japanese line, a date included, is one run in the reduced font', () => {
    for (const line of ['日付：2026年12月18日', '業務プロセス：受注・出荷', '次回の確認は3日後です。', '受付時間：9時～17時', '−3 日', '￥45,000']) expect(runs(line)).toEqual([reduced(line)]);
  });

  it('a Common or Inherited character Inter carries, a space, at the head of a line or after a space, takes, one by one, the font of the next character of another script if that font carries it, at the end of the line the font of the run under way if it carries it, else the first candidate that carries it; glued to a letter, the font of that letter', () => {
    // Inter carries the Latin letters, the digits, the space, the stop, the hyphen and U+200C (Inherited); the font k the kana, the digits, the space, the stop and U+200C, never the hyphen.
    const fonts: PdfFontSet = { inter: (character) => /^[A-Za-z0-9 .\u200C-]$/u.test(character), reduced: { k: (character) => /^[\p{Script=Hiragana}0-9 .\u200C]$/u.test(character) } };
    const data = { xx: { locale: { pdf_fonts: 'k' } } };
    const k = (text: string) => ({ font: 'k', text });
    const lines = (text: string) => runsOf(text, 'xx', fonts, data);
    expect(lines('ab 1か')).toEqual([inter('ab'), k(' 1か')]);
    // The space goes to the kana after it, the hyphen, which k lacks, to the first candidate: read one character at a time, never as one stretch.
    expect(lines('ab -.か')).toEqual([inter('ab'), k(' '), inter('-'), k('.か')]);
    expect(lines('か 1.')).toEqual([k('か 1.')]);
    expect(lines('か -')).toEqual([k('か '), inter('-')]);
    expect(lines('か\u200Cき')).toEqual([k('か\u200Cき')]);
    // Amended on 20/12/2026: an Inherited character takes the script of the letter before it, and now its font.
    expect(lines('ab\u200Cか')).toEqual([inter('ab\u200C'), k('か')]);
    expect(lines('ab1.か')).toEqual([inter('ab1.'), k('か')]);
    expect(lines('1 2.')).toEqual([inter('1 2.')]);
  });

  it('≥ 3 日 makes two runs, ≥ in Inter and the rest in the reduced font, read on the two tables', () => {
    expect([FONTS.inter('≥'), FONTS.reduced[REDUCED]?.('≥'), Array.from(' 3日').every((character) => FONTS.reduced[REDUCED]?.(character) === true)]).toEqual([true, false, true]);
    expect(runs('≥ 3 日')).toEqual([inter('≥'), reduced(' 3 日')]);
  });

  it('東京 ≥ makes two runs, ≥ in Inter', () => {
    expect(runs('東京 ≥')).toEqual([reduced('東京 '), inter('≥')]);
  });

  it('a line of Common characters alone, one of which Inter lacks, is one run in the reduced font: 3～6, −￥45,000', () => {
    expect([FONTS.inter('～'), FONTS.inter('￥'), FONTS.inter('−')]).toEqual([false, false, true]);
    expect(runs('3～6')).toEqual([reduced('3～6')]);
    expect(runs('−￥45,000')).toEqual([reduced('−￥45,000')]);
  });
});

/** The languages of the tests, Chinese allowed the reduced font: the rule reads classes and fonts, never a language. */
const CHINESE_WITH_FONT = { ...DATA, zh: { locale: { pdf_fonts: REDUCED } } };

describe('a common character glued to a letter, a unit of signs alone (ADR 154, amendment of 20/12/2026)', () => {
  it('a code glued to its letters stays whole in Inter: a sign right after a letter, or after a sign that took the font of the letter, takes that font when it carries it', () => {
    expect(runs('VIS-E001 受注確認')).toEqual([inter('VIS-E001'), reduced(' 受注確認')]);
    expect(runs('KYUKA-E004 申請を承認')).toEqual([inter('KYUKA-E004'), reduced(' 申請を承認')]);
    expect(runs('UTF-8 で保存')).toEqual([inter('UTF-8'), reduced(' で保存')]);
    expect(runs('a1b2 東京')).toEqual([inter('a1b2'), reduced(' 東京')]);
    expect(runs('VIS-E001受注確認')).toEqual([inter('VIS-E001'), reduced('受注確認')]);
    expect(runsOf('VIS-E001 業務流程', 'zh', FONTS, CHINESE_WITH_FONT)).toEqual([inter('VIS-E001'), reduced(' 業務流程')]);
  });

  it('full-width brackets and punctuation stay in the reduced font, the code between them in Inter', () => {
    expect(runs('ステップ（A1）の承認')).toEqual([reduced('ステップ（'), inter('A1'), reduced('）の承認')]);
    expect(runs('「VIS-E001」を確認')).toEqual([reduced('「'), inter('VIS-E001'), reduced('」を確認')]);
  });

  it('an opening bracket or quotation mark Inter carries, and a straight quotation mark, neither opening nor closing, go with what follows them, never with the letter before them', () => {
    expect(runs('ERP(受注)')).toEqual([inter('ERP'), reduced('(受注)')]);
    expect(runs('ステップ(A1)の承認')).toEqual([reduced('ステップ'), inter('(A1)'), reduced('の承認')]);
    expect(runs('ERP\u201C受注\u201D')).toEqual([inter('ERP'), reduced('\u201C受注\u201D')]);
    expect(runs('ERP"受注"')).toEqual([inter('ERP'), reduced('"受注"')]);
    expect(runs('受注"VIS"')).toEqual([reduced('受注'), inter('"VIS"')]);
  });

  it('a unit without a space made of Common or Inherited characters alone, one of which Inter lacks, is written whole in the first candidate that carries it whole', () => {
    for (const line of ['9:00～17:00', '3,000～5,000', '(3～6)']) expect(runs(line)).toEqual([reduced(line)]);
    expect(runs('Durée : 3～6 jours', 'fr')).toEqual([inter('Durée : '), reduced('3～6'), inter(' jours')]);
    expect(runsOf('9:00～17:00', 'zh', FONTS, CHINESE_WITH_FONT)).toEqual([reduced('9:00～17:00')]);
    // A unit no candidate carries whole is read one character at a time.
    expect(runs('≥～')).toEqual([inter('≥'), reduced('～')]);
  });

  it('a sign after a space, at the head of a line or after a sign that did not take the font of a letter looks forward as before', () => {
    expect(runs('≥3日')).toEqual([inter('≥'), reduced('3日')]);
    expect(runs('−3日')).toEqual([reduced('−3日')]);
    expect(runs('001受注')).toEqual([reduced('001受注')]);
    expect(runs('受注 VIS-E001')).toEqual([reduced('受注'), inter(' VIS-E001')]);
  });
});

describe('a number glued behind a word goes with the letter after it (ADR 154, amendment of 20/12/2026, r2)', () => {
  it('a number right before a letter Inter lacks takes the font of that letter, glued behind a word of two letters or more, its inner signs and its head sign or currency with it', () => {
    expect(runs('ERP2026年')).toEqual([inter('ERP'), reduced('2026年')]);
    expect(runs('ERP3件')).toEqual([inter('ERP'), reduced('3件')]);
    expect(runs('ERP45,000円')).toEqual([inter('ERP'), reduced('45,000円')]);
    expect(runs('ERP2026/12/18日')).toEqual([inter('ERP'), reduced('2026/12/18日')]);
    expect(runs('ERP−3件')).toEqual([inter('ERP'), reduced('−3件')]);
    expect(runs('ERP$300件')).toEqual([inter('ERP'), reduced('$300件')]);
    expect(runs('（ERP2026年）')).toEqual([reduced('（'), inter('ERP'), reduced('2026年）')]);
    expect(runs('受注ERP2026年')).toEqual([reduced('受注'), inter('ERP'), reduced('2026年')]);
    expect(runsOf('ERP2026年', 'zh', FONTS, CHINESE_WITH_FONT)).toEqual([inter('ERP'), reduced('2026年')]);
    // Glued or spaced, a number before a letter Inter lacks reads the same.
    expect([runs('ISO9001認証'), runs('ISO 9001認証')]).toEqual([[inter('ISO'), reduced('9001認証')], [inter('ISO'), reduced(' 9001認証')]]);
  });

  it('a number behind a single letter, or in a stretch with a sign or a digit before it, is part of a code and stays with it; so does a number before a punctuation mark', () => {
    expect(runs('A4サイズ')).toEqual([inter('A4'), reduced('サイズ')]);
    expect(runs('F1キー')).toEqual([inter('F1'), reduced('キー')]);
    expect(runs('E12の担当')).toEqual([inter('E12'), reduced('の担当')]);
    expect(runs('CONGES-E001の承認')).toEqual([inter('CONGES-E001'), reduced('の承認')]);
    expect(runs('VIS-EX001受注')).toEqual([inter('VIS-EX001'), reduced('受注')]);
    expect(runs('UTF-8で保存')).toEqual([inter('UTF-8'), reduced('で保存')]);
    expect(runsOf('A4紙', 'zh', FONTS, CHINESE_WITH_FONT)).toEqual([inter('A4'), reduced('紙')]);
    expect(runs('ヘルプ（F1）')).toEqual([reduced('ヘルプ（'), inter('F1'), reduced('）')]);
    expect(runs('eu-central-1、us-east-1')).toEqual([inter('eu-central-1'), reduced('、'), inter('us-east-1')]);
    expect(runs('MP4（H.264）')).toEqual([inter('MP4'), reduced('（'), inter('H.264'), reduced('）')]);
    expect(runs('KPI50％')).toEqual([inter('KPI50'), reduced('％')]);
  });

  it('the common cases keep a number with its counter: 50％, 50%, 45,000円, 2026/12/18, ERP 2026年12月18日, 第3回, 3日間', () => {
    for (const line of ['50％', '45,000円', '第3回', '3日間']) expect(runs(line)).toEqual([reduced(line)]);
    for (const line of ['50%', '2026/12/18']) expect(runs(line)).toEqual([inter(line)]);
    expect(runs('ERP 2026年12月18日')).toEqual([inter('ERP'), reduced(' 2026年12月18日')]);
  });

  it('the rule reads classes and fonts, never a language: on two made-up fonts, a number goes with the letter after it only when that font carries it whole', () => {
    // Inter carries the Latin letters, the digits, the space and the stop; the font k the kana and the digits; the font h the kana alone.
    const fonts: PdfFontSet = { inter: (character) => /^[A-Za-z0-9 .]$/u.test(character), reduced: { k: (character) => /^[\p{Script=Hiragana}0-9]$/u.test(character), h: (character) => /^\p{Script=Hiragana}$/u.test(character) } };
    const data = { xx: { locale: { pdf_fonts: 'k' } }, yy: { locale: { pdf_fonts: 'h' } } };
    const k = (text: string) => ({ font: 'k', text });
    expect(runsOf('ab12か', 'xx', fonts, data)).toEqual([inter('ab'), k('12か')]);
    expect(runsOf('a12か', 'xx', fonts, data)).toEqual([inter('a12'), k('か')]);
    expect(runsOf('ab12.か', 'xx', fonts, data)).toEqual([inter('ab12.'), k('か')]);
    expect(runsOf('ab12か', 'yy', fonts, data)).toEqual([inter('ab12'), { font: 'h', text: 'か' }]);
  });
});

/** A font set whose Inter claims every character: what draws a line then is the guard alone. */
const ANY: PdfFontSet = { inter: () => true, reduced: {} };

describe('the five cases of a line drawn whole (ADR 154, point 3, step 3; ADR 148, point 4)', () => {
  it('a line with a character no font carries is drawn whole', () => {
    expect([FONTS.inter('\u22EF'), FONTS.reduced[REDUCED]?.('\u22EF')]).toEqual([false, false]);
    expect(runs('確認 \u22EF 3 時間')).toBeNull();
    expect(runs('Durée \u22EF 3 h', 'fr')).toBeNull();
  });

  it('a line in hangul is drawn whole', () => {
    expect(runs('업무 절차')).toBeNull();
    expect(runs('Étape 업무', 'fr')).toBeNull();
  });

  it('a combining mark left after recomposition draws its line', () => {
    expect(runs('受注\u0332出荷')).toBeNull();
    expect(runsOf('Ver\u0336ifier', 'ja', ANY, DATA)).toBeNull();
  });

  it('a tab draws its line whole', () => {
    expect(runs('受注\t出荷')).toBeNull();
    expect(runsOf('A\tB', 'ja', ANY, DATA)).toBeNull();
  });

  it('a control character draws its line whole', () => {
    expect(runs('受注\u0007出荷')).toBeNull();
    expect(runsOf('Généré\u0007 par', 'ja', ANY, DATA)).toBeNull();
  });

  it('a character beyond the basic plane draws its line whole, read by code point and never by UTF-16 unit', () => {
    expect(runs('受注\u{20B9F}出荷')).toBeNull();
    // A font that carries each of its two halves would write them if the line were read by units.
    expect(runsOf('受注\u{20B9F}', 'ja', ANY, DATA)).toBeNull();
    expect(runsOf('受注', 'ja', ANY, DATA)).toEqual([inter('受注')]);
  });
});

describe('the language before the coverage (ADR 154, point 2)', () => {
  it('a language whose pdf_fonts is none writes with Inter alone and draws the rest, even when the reduced font carries the line', () => {
    expect(Array.from('東京').every((character) => FONTS.reduced[REDUCED]?.(character) === true)).toBe(true);
    expect(runs('東京', 'zh')).toBeNull();
    expect(runs('Clôture 東京', 'zh')).toBeNull();
    expect(runs('Clôture', 'zh')).toEqual([inter('Clôture')]);
  });

  it('a language without a file writes a Latin line in Inter and draws a Japanese line', () => {
    for (const language of ['fy', '', '  ', undefined]) {
      expect(runsOf('Clôture mensuelle', language, FONTS, DATA)).toEqual([inter('Clôture mensuelle')]);
      expect(runsOf('業務プロセス', language, FONTS, DATA)).toBeNull();
    }
  });

  it('a regional tag reads its language: ja-JP writes in the reduced font, zh-CN draws', () => {
    expect(runs('業務プロセス', 'ja-JP')).toEqual([reduced('業務プロセス')]);
    expect(runs('業務プロセス', 'JA')).toEqual([reduced('業務プロセス')]);
    expect(runs('業務流程', 'zh-CN')).toBeNull();
  });

  it('the candidates follow the order of locale.pdf_fonts, never that of the build list nor of the keys of the table', () => {
    // Two fonts that carry the same star; the build lists a before b.
    const fonts: PdfFontSet = { inter: (character) => /^[A-Za-z ]$/u.test(character), reduced: { a: (character) => character === '\u2606', b: (character) => character === '\u2606' } };
    const data = { xx: { locale: { pdf_fonts: 'b|a' } }, yy: { locale: { pdf_fonts: 'a|b' } }, zz: { locale: { pdf_fonts: 'c|b' } } };
    expect(runsOf('Note \u2606', 'xx', fonts, data)).toEqual([inter('Note '), { font: 'b', text: '\u2606' }]);
    expect(runsOf('Note \u2606', 'yy', fonts, data)).toEqual([inter('Note '), { font: 'a', text: '\u2606' }]);
    // A font the build does not have is no candidate.
    expect(runsOf('\u2606', 'zz', fonts, data)).toEqual([{ font: 'b', text: '\u2606' }]);
  });
});

describe('the faces a document asks (ADR 154, point 4)', () => {
  it('the faces a list of texts asks are those of their runs, weight by weight', () => {
    const latin = [{ text: 'VIS - Clôture', face: 'bold', language: 'fr' }, { text: '≥ 3 h', face: 'regular', language: 'ja' }] as const;
    expect(facesAsked(latin, FONTS, DATA)).toEqual([]);
    // A Japanese name in the body of a French text asks the regular face alone; a Chinese title none.
    expect(facesAsked([...latin, { text: 'Clôture 東京', face: 'regular', language: 'fr' }, { text: '東京', face: 'bold', language: 'zh' }], FONTS, DATA)).toEqual([{ font: REDUCED, face: 'regular' }]);
    const both = [{ text: '業務プロセス', face: 'bold', language: 'ja' }, { text: '≥ 3 日', face: 'regular', language: 'ja' }, { text: '受注', face: 'bold', language: 'ja' }] as const;
    expect(facesAsked(both, FONTS, DATA)).toEqual([{ font: REDUCED, face: 'regular' }, { font: REDUCED, face: 'bold' }]);
    // A line drawn whole asks nothing.
    expect(facesAsked([{ text: '受注 \u22EF', face: 'bold', language: 'ja' }], FONTS, DATA)).toEqual([]);
  });
});

/** The values of locale.pdf_fonts in a tree of texts, or none when it does not carry the key. */
const pdfFontsOf = (texts: { locale?: { pdf_fonts?: unknown } }): unknown => texts.locale?.pdf_fonts;

describe('the meaning of locale.pdf_fonts (ADR 154, point 2)', () => {
  it('every value of locale.pdf_fonts present names reduced fonts of the build other than Inter, or is none alone', () => {
    const fragments = readdirSync(join(I18N, 'fragments')).filter((name) => name.startsWith('36-lot3-t5.')).sort();
    expect(fragments).toEqual(['36-lot3-t5.en.json', '36-lot3-t5.fr.json', '36-lot3-t5.ja.json']);
    const files = [...fragments.map((name) => join(I18N, 'fragments', name)), ...readdirSync(join(I18N, 'locales')).filter((name) => name.endsWith('.json')).map((name) => join(I18N, 'locales', name))];
    const values = files.flatMap((file) => {
      const value = pdfFontsOf(JSON.parse(readFileSync(file, 'utf8')) as { locale?: { pdf_fonts?: unknown } });
      return value === undefined ? [] : [[file, value] as const];
    });
    expect(values.length).toBeGreaterThanOrEqual(3);
    const reducedFonts = Object.keys(fontCoverage).filter((font) => font !== 'inter');
    const meaningless = values.filter(([, value]) => typeof value !== 'string' || (value !== 'none' && !value.split('|').every((font) => reducedFonts.includes(font))));
    expect(meaningless).toEqual([]);
    expect([french.locale.pdf_fonts, english.locale.pdf_fonts, japanese.locale.pdf_fonts]).toEqual([REDUCED, REDUCED, REDUCED]);
    expect(reducedFonts).toContain(REDUCED);
  });
});
