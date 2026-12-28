// lineBreak.test.ts
// The one rule of the lines (decision 147), proven in Japanese and in Chinese and on the writings it names: the classes read from their data file, never a language; the signs that never start or end a line, even cut by force at the width of one character; the doubled signs never parted, a run of them whole even cut by force; a number and its sign, a Latin code, never cut beside its hyphen; a counter that may start a line; a closing bracket measured half wide, its grapheme read whole; a Latin word cut only alone; graphemes counted; the ellipsis held in the BPMN view and the SVG, a French label abridged as in 3.5; Thai and Lao by the words of the segmenter, Korean by its syllables; the one table of the wide characters; the classes checked on their sources and on the screen, ten texts of public Japanese documents, French and English lines unchanged by the signs taken from the sources.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { render } from '@testing-library/react';
import { Lines } from '../../features/map/bpmn/view/BpmnShapes.tsx';
import { clamped } from '../../features/map/export/svgDraw.ts';
import { estimateMeasure, wrapLines } from '../../features/map/model/textSize.ts';
import classes from './lineBreak.classes.json';
import { abridge, breakLines, graphemesOf, holds, isWide, joinPieces, piecesOf } from './lineBreak.ts';

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const count = (text: string): number => Array.from(segmenter.segment(text)).length;

/** Ten pixels a character as a reader sees it (a grapheme): widths computed by hand. */
const ten = (text: string): number => count(text) * 10;

/** Ten pixels a code point: a measure that sees a mark apart from its letter. */
const points = (text: string): number => Array.from(text).length * 10;

/** Ten pixels a wide character, five another: a Latin code beside Japanese or Chinese. */
const mixed = (text: string): number => Array.from(segmenter.segment(text)).reduce((sum, { segment }) => sum + (/^[\u{2E80}-\u{9FFF}\u{FF00}-\u{FF60}]/u.test(segment) ? 10 : 5), 0);

/** The lines of a text without spaces at a width, nothing lost. */
function cut(text: string, width: number, measure = ten): string[] {
  const lines = breakLines(text, width, measure);
  expect(lines.join('')).toBe(text);
  return lines;
}

/** The abridgement of the SVG in 3.5 (`clamped` before decision 147), a code point at a time: the reference of the French outputs. */
function clampedOf35(line: string, width: number, measure: (text: string) => number): string {
  let last = `${line}…`;
  while (last.length > 1 && measure(last) > width) last = `${last.slice(0, -1).replace(/[\s\S]$/u, '').trimEnd()}…`;
  return last;
}

/** A Japanese and a Chinese head and tail around the sign proven. */
const AROUND = [['あいう', 'えおかき'], ['我们今', '天开会议']] as const;

describe('the classes of the rule, a file of data (decision 147)', () => {
  it('every sign that never starts a line, or never ends one, is held so, in Japanese and in Chinese', () => {
    // Beyond the list of the decision: the small katakana of the extension, the ASCII closing brackets, the hyphen-minus (UAX #14, LB21).
    const added = [...Array.from({ length: 16 }, (_, index) => String.fromCodePoint(0x31f0 + index)), ']', '}', '-'];
    expect(added.filter((sign) => !classes.noStart.includes(sign))).toEqual([]);
    for (const [head, tail] of AROUND) {
      for (const sign of graphemesOf(classes.noStart)) {
        const lines = cut(`${head}${sign}${tail}`, 30);
        expect([sign, lines.length > 1, lines.slice(1).some((line) => line.startsWith(sign))]).toEqual([sign, true, false]);
      }
      for (const sign of graphemesOf(classes.noEnd)) {
        const lines = cut(`${head}${sign}${tail}`, 40);
        expect([sign, lines.length > 1, lines.slice(0, -1).some((line) => line.endsWith(sign))]).toEqual([sign, true, false]);
      }
    }
  });

  it('every pair of a doubled group, every sign bound to its number and every sign inside a number holds whole', () => {
    for (const [head, tail] of AROUND) {
      const whole = [
        ...classes.doubled.flatMap((group) => graphemesOf(group).flatMap((first) => graphemesOf(group).map((second) => `${first}${second}`))),
        ...graphemesOf(classes.prefix).map((sign) => `${sign}１２`),
        ...graphemesOf(classes.suffix).map((sign) => `１２${sign}`),
        ...graphemesOf(classes.insideNumber).map((sign) => `１${sign}５`),
      ];
      for (const unit of whole) {
        const lines = cut(`${head}${unit}${tail}`, 40);
        expect([unit, lines.length > 1, lines.some((line) => line.includes(unit))]).toEqual([unit, true, true]);
      }
    }
  });

  it('the module reads its classes from the data file and writes none of them itself', () => {
    const source = readFileSync(join(import.meta.dirname, 'lineBreak.ts'), 'utf8');
    const signs = [classes.noStart, classes.noEnd, ...classes.doubled, classes.prefix, classes.suffix, classes.insideNumber, classes.closingHalfWide, classes.codeHyphen].join('');
    expect([...new Set(Array.from(signs))].filter((sign) => sign > '\u007F' && source.includes(sign))).toEqual([]);
    expect(source).toMatch(/from '\.\/lineBreak\.classes\.json'/);
  });
});

describe('where a line of Japanese or Chinese breaks (decision 147)', () => {
  it('a closing mark, a small kana of full or half width, the prolonged sound mark, the middle dot and the iteration marks never start a line', () => {
    // The case of the witness: the small tsu would open the second line, the letter before it comes down with it.
    expect(cut('あいうえおッか', 50)).toEqual(['あいうえ', 'おッか']);
    for (const [head, marks, tail] of [['あいうえお', 'ッょｯｧーｰ・･々ゝヽ」）』。、｡｣', 'かき'], ['我们今天开', '，。）》」』、”', '会议']] as const) {
      for (const mark of Array.from(marks)) {
        const lines = cut(`${head}${mark}${tail}`, 50);
        expect([mark, lines.length > 1, lines.slice(1).some((line) => line.startsWith(mark))]).toEqual([mark, true, false]);
      }
    }
  });

  it('an exclamation or question mark, a colon, a semicolon, a Japanese hyphen or tilde and an ellipsis, even alone, never start a line', () => {
    for (const [head, marks, tail] of [['あいうえお', '！？：；‐゠〜～…‥‼⁉', 'かき'], ['我们今天开', '！？：；…～', '会议']] as const) {
      for (const mark of Array.from(marks)) {
        const lines = cut(`${head}${mark}${tail}`, 50);
        expect([mark, lines.length > 1, lines.slice(1).some((line) => line.startsWith(mark))]).toEqual([mark, true, false]);
      }
    }
  });

  it('a line never starts with a hyphen-minus, beside a kana or a letter', () => {
    expect(cut('あいうえお-かき', 50)).toEqual(['あいうえ', 'お-かき']);
    expect(cut('我们今天开-会议', 50)).toEqual(['我们今天', '开-会议']);
    expect(cut('대한민국의-수도', 50)).toEqual(['대한민국', '의-수도']);
    expect(breakLines('あいうえおE-1', 60, mixed)).toEqual(['あいうえお', 'E-1']);
  });

  it('an opening bracket never ends a line', () => {
    for (const [head, marks, tail] of [['あいうえ', '「（『【〔《｢〈', 'おかき'], ['我们今天', '“《（【', '开会议']] as const) {
      for (const mark of Array.from(marks)) {
        const lines = cut(`${head}${mark}${tail}`, 50);
        expect([mark, lines]).toEqual([mark, [head, `${mark}${tail}`]]);
      }
    }
  });

  it('doubled marks, a horizontal bar pair, a number with its prefix or suffix sign and a Latin code are never split, not even after a hyphen', () => {
    const whole = ['――', '……', '‥‥', '〳〵', '\u{2014}\u{2014}', '￥１２０', '１００％', '$100', '25℃', '３．５'];
    for (const [head, tail] of [['あいうえお', 'です'], ['我们今天开', '会议']] as const) {
      for (const unit of whole) {
        const lines = cut(`${head}${unit}${tail}`, 60);
        expect([unit, lines.length, lines.some((line) => line.includes(unit))]).toEqual([unit, 2, true]);
      }
    }
    // An ellipsis never starts a line: the letter before it comes down with the pair.
    expect(cut('あいうえお……です', 60)).toEqual(['あいうえ', 'お……です']);
    expect(cut('あいうえお――です', 60)).toEqual(['あいうえお', '――です']);
    expect(breakLines('あいうえおKYUKA-E001を', 80, mixed)).toEqual(['あいうえお', 'KYUKA-E001を']);
    expect(breakLines('我们今天开ABC-1234会议', 80, mixed)).toEqual(['我们今天开', 'ABC-1234会议']);
  });

  it('a counter after a number may start the next line, as on screen', () => {
    expect(cut('あいうえお１２件です', 70)).toEqual(['あいうえお１２', '件です']);
    expect(cut('我们今天开12个人', 70)).toEqual(['我们今天开12', '个人']);
  });

  it('a full-width closing bracket at the end of a line is measured half wide, never a full stop nor a comma', () => {
    expect(cut('あいう」えお', 35)).toEqual(['あいう」', 'えお']);
    expect(cut('（我们开会）好的', 55)).toEqual(['（我们开会）', '好的']);
    expect(cut('あいう。えお', 35)).toEqual(['あい', 'う。え', 'お']);
    expect(cut('我们开会，好的', 45)).toEqual(['我们开', '会，好的']);
    expect([holds('あいう」', 35, ten), holds('我们开）', 35, ten), holds('あいう。', 35, ten), holds('我们开，', 35, ten)]).toEqual([true, true, false, false]);
    // The last grapheme is read whole: a closing bracket followed by a variation selector is still measured half wide.
    expect([holds('あいう」\u{FE00}', 35, ten), holds('我们开）\u{FE00}', 35, ten)]).toEqual([true, true]);
  });
});

describe('a piece wider than an empty line, cut by force (decision 147)', () => {
  it('even cut by force at the width of one character, a sign that never starts a line keeps the character before it, and an opening bracket the one after it', () => {
    // The witnesses of the second reader: the line passes the width rather than open on the sign.
    expect(cut('あいうえおッか', 10)).toEqual(['あ', 'い', 'う', 'え', 'おッ', 'か']);
    expect(cut('あ。い', 10)).toEqual(['あ。', 'い']);
    expect(cut('我们，好', 10)).toEqual(['我', '们，', '好']);
    expect(cut('あ（い', 10)).toEqual(['あ', '（い']);
    expect(cut('我“们', 10)).toEqual(['我', '“们']);
    for (const [head, tail] of AROUND) {
      for (const sign of graphemesOf(classes.noStart)) {
        expect([sign, cut(`${head}${sign}${tail}`, 10).slice(1).some((line) => line.startsWith(sign))]).toEqual([sign, false]);
      }
      for (const sign of graphemesOf(classes.noEnd)) {
        expect([sign, cut(`${head}${sign}${tail}`, 10).slice(0, -1).some((line) => line.endsWith(sign))]).toEqual([sign, false]);
      }
    }
  });

  it('a Latin code wider than a line is cut by force, never beside its hyphen, alone or beside Japanese or Chinese', () => {
    expect(classes.codeHyphen).toBe('-');
    expect(breakLines('ACH-001', 40, ten)).toEqual(['AC', 'H-00', '1']);
    expect(breakLines('ACH-001', 30, ten)).toEqual(['AC', 'H-0', '01']);
    expect(breakLines('あいうACH-001', 40, ten)).toEqual(['あいう', 'AC', 'H-00', '1']);
    expect(breakLines('我们ABC-1234', 40, ten)).toEqual(['我们', 'AB', 'C-12', '34']);
    // A word whose every junction is beside a hyphen may part nowhere: it stays whole, wider than the line.
    expect(breakLines('1-2-3', 20, ten)).toEqual(['1-2-3']);
  });

  it('every pair of a doubled group stays whole cut by force, at the width of one character and narrower than the pair, in Japanese and in Chinese', () => {
    const pairs = classes.doubled.flatMap((group) => graphemesOf(group).flatMap((first) => graphemesOf(group).map((second) => `${first}${second}`)));
    for (const [head, tail] of AROUND) {
      for (const pair of pairs) {
        for (const width of [10, 15]) expect([pair, width, cut(`${head}${pair}${tail}`, width).some((line) => line.includes(pair))]).toEqual([pair, width, true]);
      }
    }
    // The inputs of the defect: the pair passes the width rather than part, as a sign that never starts a line.
    expect(cut('あ──い', 10)).toEqual(['あ', '──', 'い']);
    expect(cut('あいう――えお', 10)).toEqual(['あ', 'い', 'う', '――', 'え', 'お']);
    expect(cut('我们\u{2014}\u{2014}开会', 15)).toEqual(['我', '们', '\u{2014}\u{2014}', '开', '会']);
    expect(breakLines('あ──い', 10, ten, { hyphen: '-' })).toEqual(['あ', '──', 'い']);
    expect(breakLines('あa──bい', 20, ten)).toEqual(['あ', 'a', '──', 'bい']);
    // Held already by the signs that never start a line, as before.
    expect(cut('あ……い', 10)).toEqual(['あ……', 'い']);
  });

  it('a run of three or more signs of a doubled group, or of the mixed signs of one group, is never cut by force either, as the rule never breaks it', () => {
    expect(cut('あ───い', 10)).toEqual(['あ', '───', 'い']);
    // The pair would hold at 25, the run does not: the run passes the width rather than leave one sign alone.
    expect(cut('あ───い', 25)).toEqual(['あ', '───', 'い']);
    expect(cut('我们――――开会', 30)).toEqual(['我们', '――――', '开会']);
    expect(cut('……あ', 10)).toEqual(['……', 'あ']);
    expect(cut('!?‼?あ', 10)).toEqual(['!?‼?', 'あ']);
    expect(cut('我们!?!?开会', 15)).toEqual(['我', '们!?!?', '开', '会']);
  });
});

describe('the words of the writings with spaces, and the graphemes (decision 147)', () => {
  it('a Latin word is cut only when it alone exceeds an empty line: French and English lines as before', () => {
    const six = (text: string) => text.length * 6;
    expect(breakLines('Valider la demande du client final', 96, six)).toEqual(['Valider la', 'demande du', 'client final']);
    expect(breakLines('Check the request of the customer', 96, six)).toEqual(['Check the', 'request of the', 'customer']);
    expect(breakLines('ab Anticonstitutionnellement', 60, ten)).toEqual(['ab', 'Antico', 'nstitu', 'tionne', 'llemen', 't']);
    // Beside Japanese or Chinese, a Latin word goes whole to the next line.
    expect(cut('あいうExcelへ', 60)).toEqual(['あいう', 'Excelへ']);
    expect(cut('我们用Excel表格', 60)).toEqual(['我们用', 'Excel表', '格']);
  });

  it('splits a French text at its spaces only, its words and signs whole, as the video joins them', () => {
    const pieces = piecesOf('  Le dossier est-il complet ? Oui, VIS-E001 (Calc)  ');
    expect(pieces.map((piece) => piece.text)).toEqual(['Le', 'dossier', 'est-il', 'complet', '?', 'Oui,', 'VIS-E001', '(Calc)']);
    expect(joinPieces(pieces)).toBe('Le dossier est-il complet ? Oui, VIS-E001 (Calc)');
    expect(piecesOf('受注、管理（Calc）').map((piece) => [piece.text, piece.space])).toEqual([['受', false], ['注、', false], ['管', false], ['理', false], ['（Calc）', false]]);
  });

  it('a cut and an abridgement count graphemes: a kana with its mark and an emoji with its modifier stay whole', () => {
    for (const whole of ['か\u{3099}', '\u{1F44D}\u{1F3FD}', '葛\u{E0100}']) {
      expect([whole, breakLines(whole.repeat(6), 30, points)]).toEqual([whole, Array.from({ length: 6 }, () => whole)]);
      expect([whole, abridge(`あいうえお${whole}`, 75, points)]).toEqual([whole, 'あいうえお…']);
      expect([whole, abridge(`我们今天开${whole}`, 75, points)]).toEqual([whole, '我们今天开…']);
    }
    expect(abridge('Valider la demande', 60, (text) => text.length * 6)).toBe('Valider l…');
  });

  it('the ellipsis fits in the width in the BPMN view and the SVG', () => {
    const font = { size: 12, weight: 500 };
    for (const name of ['申請者は休暇申請書に記入して上長に提出し承認を受けます', '申请人填写休假申请表并提交给上级领导审批后存档']) {
      const { container } = render(createElement('svg', null, createElement(Lines, { text: name, x: 0, y: 0, width: 100, lines: 2, centred: true })));
      const shown = Array.from(container.querySelectorAll('tspan'), (tspan) => tspan.textContent);
      expect([name, shown.length, shown[1]?.endsWith('…')]).toEqual([name, 2, true]);
      expect([name, shown.every((line) => estimateMeasure(line, font) <= 100)]).toEqual([name, true]);
    }
    expect(clamped(['あいうえおか\u{3099}', 'x'], 1, 75, points, font)).toEqual(['あいうえお…']);
    expect(clamped(['我们今天开葛\u{E0100}', 'x'], 1, 75, points, font)).toEqual(['我们今天开…']);
  });

  it('in the BPMN view a French label keeps its line of 3.5 where the ellipsis holds; only an ellipsis that passed the width shortens it (plan, B1)', () => {
    const font = { size: 12, weight: 500 };
    const label = 'Vérifier la demande du client et la transmettre au service comptable';
    const shownOf = (lines: number) => Array.from(render(createElement('svg', null, createElement(Lines, { text: label, x: 0, y: 0, width: 100, lines, centred: true }))).container.querySelectorAll('tspan'), (tspan) => tspan.textContent);
    const wrapped = wrapLines(label, 100, estimateMeasure, font);
    expect(wrapped.slice(0, 4)).toEqual(['Vérifier la', 'demande du', 'client et la', 'transmettre au']);
    // The ellipsis holds: the output of 3.5, the line kept whole and the ellipsis after it.
    for (const lines of [2, 3]) expect([lines, shownOf(lines).at(-1)]).toEqual([lines, `${wrapped[lines - 1] ?? ''}…`]);
    // The ellipsis passed the width (« transmettre au… », 100.8 px in 100): the change the plan names, « un abrègement de la vue BPMN qui débordait ».
    expect(shownOf(4)).toEqual(['Vérifier la', 'demande du', 'client et la', 'transmettre a…']);
  });

  it('a French label is abridged as in 3.5; written decomposed, it keeps each accent with its letter where 3.5 tore it off', () => {
    const font = { size: 12, weight: 500 };
    const labels = ['Vérifier la complétude du dossier', 'Résumé de la réunion', 'Contrôle qualité à réception'];
    for (const label of labels) {
      for (const width of [40, 60, 80, 120]) {
        for (const measure of [points, (text: string) => estimateMeasure(text, font)]) {
          expect([label, width, clamped([label, 'x'], 1, width, measure, font)[0]]).toEqual([label, width, clampedOf35(label, width, measure)]);
        }
      }
    }
    // Decomposed, measured a code point at a time, 3.5 dropped the accent of the last letter: « Résume… » for « Résumé ».
    const decomposed = 'Résumé'.normalize('NFD');
    expect([clampedOf35(decomposed, 80, points), clamped([decomposed, 'x'], 1, 80, points, font)[0]]).toEqual(['Re\u{301}sume…', 'Re\u{301}sum…']);
    // Measured as the browser draws it, an accent taking no width, a decomposed label is cut as its composed form.
    for (const label of labels) {
      for (const width of [40, 60, 80]) expect(clamped([label.normalize('NFD'), 'x'], 1, width, ten, font)[0]?.normalize('NFC')).toBe(clamped([label, 'x'], 1, width, ten, font)[0]);
    }
  });
});

describe('the writings cut by a dictionary, Korean, and the wide characters (decision 147)', () => {
  it('a Thai line is cut only between the words of the segmenter, a Lao one too, no language given', () => {
    for (const text of ['ภาษาไทยเป็นภาษาที่สวยงามมาก', 'ພາສາລາວແມ່ນພາສາທີ່ສວຍງາມ']) {
      const words = new Set(Array.from(new Intl.Segmenter('fr', { granularity: 'word' }).segment(text), (part) => part.index));
      const lines = cut(text, 80);
      expect(lines.length).toBeGreaterThan(2);
      let at = 0;
      for (const line of lines.slice(0, -1)) {
        at += line.length;
        expect([line, words.has(at)]).toEqual([line, true]);
      }
    }
  });

  it('a Korean line is cut between its syllables, never inside a syllable written in jamo', () => {
    expect(cut('대한민국의수도는서울입니다', 50)).toEqual(['대한민국의', '수도는서울', '입니다']);
    const lines = cut('\u{1112}\u{1161}\u{11AB}\u{1100}\u{116E}\u{11A8}'.repeat(4), 30);
    expect(lines).toHaveLength(3);
    expect(lines.every((line) => /^[\u{1100}-\u{115F}]/u.test(line) && /[\u{11A8}-\u{11FF}]$/u.test(line))).toBe(true);
  });

  it('half-width katakana (ﾌﾟﾛｾｽ) are not counted wide, a character of an ideographic plane is', () => {
    expect(graphemesOf('ﾌﾟﾛｾｽ').map(isWide)).toEqual([false, false, false, false]);
    expect(graphemesOf('プロセス流程\u{20B9F}\u{2A6A5}').every(isWide)).toBe(true);
    expect(['A', 'é', 'ｱ', '｡', '\u{1F44D}'].some(isWide)).toBe(false);
  });
});

/** The texts of the pieces of a text. */
const textsOf = (text: string): string[] => piecesOf(text).map((piece) => piece.text);

/** The vertical brackets of the compatibility forms, opening and closing (UAX #14, OP and CL). */
const VERTICAL_OPENING = ['\u{FE35}', '\u{FE37}', '\u{FE39}', '\u{FE3B}', '\u{FE3D}', '\u{FE3F}', '\u{FE41}', '\u{FE43}', '\u{FE47}'];
const VERTICAL_CLOSING = ['\u{FE36}', '\u{FE38}', '\u{FE3A}', '\u{FE3C}', '\u{FE3E}', '\u{FE40}', '\u{FE42}', '\u{FE44}', '\u{FE48}'];

describe('the classes checked on their sources: the line-break classes of Unicode and the screen (decision 147)', () => {
  it('a sign that never starts a line in its sources opens none, beside a kana', () => {
    const closing = ['〛', '〞', '⦆', ...VERTICAL_CLOSING, '\u{FE11}', '\u{FE12}', '\u{FE18}', '\u{FE50}', '\u{FE52}', '\u{FE5A}', '\u{FE5C}', '\u{FE5E}'];
    const separating = ['\u{2013}', '/', '·', '‧', '‽', '\u{FE10}', '\u{FE13}', '\u{FE14}', '\u{FE15}', '\u{FE16}', '\u{FE19}', '\u{FE54}', '\u{FE55}', '\u{FE56}', '\u{FE57}', '⋯'];
    const after = ['￠', '¢', '℉', '‱', '\u{FE6A}', '〼', '〵', '\u{16FF2}', '\u{16FF3}'];
    const smallKana = ['\u{1B132}', '\u{1B150}', '\u{1B151}', '\u{1B152}', '\u{1B155}', '\u{1B164}', '\u{1B165}', '\u{1B166}', '\u{1B167}'];
    for (const sign of [...closing, ...separating, ...after, ...smallKana]) expect([sign, textsOf(`あ${sign}い`)]).toEqual([sign, [`あ${sign}`, 'い']]);
    // The colon of Khmer, between the words of its segmenter.
    expect(textsOf('សំណើ៖អនុម័ត')).toEqual(['សំណើ៖', 'អនុម័ត']);
    expect(cut('あいうえお\u{2013}かき', 50)).toEqual(['あいうえ', 'お\u{2013}かき']);
    expect(cut('書類の申請/承認を行う', 50)).toEqual(['書類の申', '請/承認を', '行う']);
  });

  it('a sign that never ends a line in its sources goes down with the character after it; a currency sign too, before a number in kanji', () => {
    const opening = ['〚', '⦅', ...VERTICAL_OPENING, '\u{FE17}', '\u{FE59}', '\u{FE5B}', '\u{FE5D}'];
    const currency = ['¥', '￥', '$', '＄', '£', '￡', '€', '₩', '￦'];
    for (const sign of [...opening, ...currency]) expect([sign, textsOf(`あ${sign}い`)]).toEqual([sign, ['あ', `${sign}い`]]);
    expect(textsOf('金額￥一万円')).toEqual(['金', '額', '￥一', '万', '円']);
    expect(cut('あいうえ〚項目〛かき', 50)).toEqual(['あいうえ', '〚項目〛か', 'き']);
  });

  it('a sign before a number stays with it, before full-width figures too: the pound, the won, the dollar of the small forms, the plus and minus signs', () => {
    for (const sign of ['￡', '\u{2212}', '+', '±', '￦', '₩', '\u{FE69}']) expect([sign, textsOf(`気温${sign}１５度`)]).toEqual([sign, ['気', '温', `${sign}１５`, '度']]);
  });

  it('a full-width closing bracket the screen trims at the end of a line is measured half wide: the white brackets, the low double prime, the white parenthesis', () => {
    expect(['〙', '〗', '〟', '｠', '〞'].map((sign) => holds(`あいう${sign}`, 35, ten))).toEqual([true, true, true, true, true]);
    expect(cut('あいう〗かきくけ', 35)).toEqual(['あいう〗', 'かきく', 'け']);
    // The white square bracket keeps its full width on screen.
    expect(holds('あいう〛', 35, ten)).toBe(false);
  });

  it('the two halves of a kana repeat mark stay together, two marks part', () => {
    expect(cut('あいうえ〳〵〳〵お', 60)).toEqual(['あいうえ〳〵', '〳〵お']);
    expect(cut('あいうえ〴〵〴〵お', 60)).toEqual(['あいうえ〴〵', '〴〵お']);
  });

  it('a symbol of the ideographic blocks parts from a Latin word beside it; a half-width sign read as a letter does not', () => {
    for (const symbol of ['㉑', '㎞', '\u{1F202}', '\u{FE5F}']) expect([symbol, textsOf(`手順${symbol}Excel`)]).toEqual([symbol, ['手', '順', symbol, 'Excel']]);
    expect(textsOf('Excel￮Word')).toEqual(['Excel￮Word']);
  });

  it('what the sources ask and the rule does already, as the screen: two-em dashes whole, a half-width sound mark with its kana; a ditto mark, a small ideographic comma may start a line', () => {
    expect(textsOf('あいう⸺⸺かき')).toEqual(['あ', 'い', 'う', '⸺⸺', 'か', 'き']);
    expect(textsOf('あいうえｶﾞかき')).toEqual(['あ', 'い', 'う', 'え', 'ｶﾞ', 'か', 'き']);
    expect(cut('あいうえお〃かき', 50)).toEqual(['あいうえお', '〃かき']);
    expect(cut('我们今天开\u{FE51}会议', 50)).toEqual(['我们今天开', '\u{FE51}会议']);
    expect(cut('あいうえお\u{1B168}かき', 50)).toEqual(['あいうえお', '\u{1B168}かき']);
  });
});

/** Ten a wide character, five another: the measure of the ten texts below. */
const wideOrNarrow = (text: string): number => graphemesOf(text).reduce((sum, grapheme) => sum + (isWide(grapheme) ? 10 : 5), 0);

/** Ten texts taken word for word from public Japanese documents on processes and task inventories, each with its lines at the width of ten wide characters. */
const TEN_TEXTS: readonly (readonly [string, readonly string[]])[] = [
  // A small katakana at the eleventh place: the letter before it comes down with it.
  ['業務スマート化プロジェクト計画書', ['業務スマート化プロ', 'ジェクト計画書']],
  // The prolonged sound mark at the eleventh place.
  ['本市が目指すアウトソーシング', ['本市が目指すアウト', 'ソーシング']],
  // An ideographic comma at the eleventh place.
  ['調査対象業務において、発生する処理や処理単位', ['調査対象業務におい', 'て、発生する処理や処', '理単位']],
  // An opening bracket at the tenth place never ends the line.
  ['住民票の写しの交付（本人）', ['住民票の写しの交付', '（本人）']],
  // A closing bracket measured half wide at the end of the line, a Latin acronym whole.
  ['公開型GIS「すわなび」のデータ更新', ['公開型GIS「すわなび」', 'のデータ更新']],
  // The katakana middle dot at the eleventh place.
  ['上席者への説明・準備・決裁', ['上席者への説明・準', '備・決裁']],
  // Numbers with their separators whole.
  ['全対象業務合計：136,400件（1.13件）', ['全対象業務合計：', '136,400件（1.13件）']],
  // A counter after a number may start the next line.
  ['（２）広域福祉課計14名（市職員9名、嘱託4名、臨時職員1名）', ['（２）広域福祉課計14', '名（市職員9名、嘱託4', '名、臨時職員1名）']],
  // A Latin code never cut after its hyphen.
  ['画像の文字認識：AI-OCR', ['画像の文字認識：', 'AI-OCR']],
  // A slash never starts a line.
  ['○○市・町住民課住民係（記入日：２０２６/3/31）', ['○○市・町住民課住民係', '（記入日：', '２０２６/3/31）']],
];

describe('ten texts of public Japanese process documents, and the French and English lines (decision 147)', () => {
  it('the ten texts break as the rule and the screen break them, at the width of ten wide characters', () => {
    for (const [text, lines] of TEN_TEXTS) expect([text, breakLines(text, 100, wideOrNarrow)]).toEqual([text, lines]);
  });

  it('the signs taken from the sources for the writings without spaces leave a French or English text as it was, cut by force too', () => {
    const before: readonly (readonly [string, number, readonly string[]])[] = [
      ['Saisir achat/vente puis valider +5 % −3 ± 2 ‱', 60, ['Saisir', 'achat-', '/vente', 'puis', 'valid-', 'er +5', '% −3 ±', '2 ‱']],
      ['Saisir achat/vente puis valider +5 % −3 ± 2 ‱', 120, ['Saisir', 'achat/vente', 'puis valider', '+5 % −3 ± 2', '‱']],
      ['Budget $30 €40 £20 ₩100 100¢ 70℉ \u{2013} revoir le 2026/3/31', 60, ['Budget', '$30', '€40', '£20', '₩100', '100¢', '70℉ \u{2013}', 'revoir', 'le', '2026/-', '3/31']],
      ['Budget $30 €40 £20 ₩100 100¢ 70℉ \u{2013} revoir le 2026/3/31', 120, ['Budget $30', '€40 £20 ₩100', '100¢ 70℉ \u{2013}', 'revoir le', '2026/3/31']],
      ['Check input/output ratio‽ and/or +/− totals⋯', 60, ['Check', 'input-', '/outp-', 'ut', 'ratio‽', 'and/or', '+/−', 'total-', 's⋯']],
      ['Check input/output ratio‽ and/or +/− totals⋯', 120, ['Check', 'input/output', 'ratio‽', 'and/or +/−', 'totals⋯']],
      ['achat/vente/stock/livraison/facturation', 60, ['achat-', '/vent-', 'e/sto-', 'ck/li-', 'vrais-', 'on/fa-', 'ctura-', 'tion']],
      ['achat/vente/stock/livraison/facturation', 120, ['achat/vente-', '/stock/livr-', 'aison/factu-', 'ration']],
      ['Paris\u{2013}Lyon\u{2013}Marseille+Nice±Lille', 60, ['Paris-', '\u{2013}Lyon-', '\u{2013}Mars-', 'eille-', '+Nice-', '±Lille']],
      ['Paris\u{2013}Lyon\u{2013}Marseille+Nice±Lille', 120, ['Paris\u{2013}Lyon\u{2013}-', 'Marseille+N-', 'ice±Lille']],
      // Doubled signs in Latin words: a word without a character of a writing without spaces is cut by force as before, its pairs too.
      ['Vraiment!? Voir la suite… puis ―― fin', 10, ['V-', 'r-', 'a-', 'i-', 'm-', 'e-', 'n-', 't-', '!-', '?', 'V-', 'o-', 'i-', 'r', 'l-', 'a', 's-', 'u-', 'i-', 't-', 'e-', '…', 'p-', 'u-', 'i-', 's', '―-', '―', 'f-', 'i-', 'n']],
      ['Vraiment!? Voir la suite… puis ―― fin', 60, ['Vraim-', 'ent!?', 'Voir', 'la', 'suite…', 'puis', '―― fin']],
      ['Wait!?!? Check\u{2014}\u{2014}now…… ok ── end', 20, ['W-', 'a-', 'i-', 't-', '!-', '?-', '!?', 'C-', 'h-', 'e-', 'c-', 'k-', '\u{2014}-', '\u{2014}-', 'n-', 'o-', 'w-', '……', 'ok', '──', 'e-', 'nd']],
      ['Wait!?!? Check\u{2014}\u{2014}now…… ok ── end', 60, ['Wait!-', '?!?', 'Check-', '\u{2014}\u{2014}now-', '…… ok', '── end']],
      ['Paris──Lyon――Nice\u{2014}\u{2014}Lille……Brest!?', 60, ['Paris-', '──Lyo-', 'n――Ni-', 'ce\u{2014}\u{2014}L-', 'ille…-', '…Bres-', 't!?']],
      ['Paris──Lyon――Nice\u{2014}\u{2014}Lille……Brest!?', 120, ['Paris──Lyon-', '――Nice\u{2014}\u{2014}Lil-', 'le……Brest!?']],
    ];
    for (const [text, width, lines] of before) expect([text, width, breakLines(text, width, ten, { hyphen: '-' })]).toEqual([text, width, lines]);
  });

  it('a French word written with the middle dot breaks as a Latin word, as in 3.5: its lines are those of the word written with a full stop', () => {
    expect(classes.withSpaces).toEqual(['Latin']);
    for (const label of ['Informer les salarié·es et les usager·ères', 'Le·la responsable valide']) {
      expect([label, textsOf(label)]).toEqual([label, label.split(' ')]);
      for (const width of [60, 100, 120]) {
        const stop = breakLines(label.replaceAll('·', '.'), width, ten, { hyphen: '-' }).map((line) => line.replaceAll('.', '·'));
        expect([label, width, breakLines(label, width, ten, { hyphen: '-' })]).toEqual([label, width, stop]);
      }
    }
    // Between two ideographs the middle dot is theirs: it never starts a line (the screen).
    expect(cut('我们欢迎约翰·史密斯', 50)).toEqual(['我们欢迎约', '翰·史密斯']);
  });
});
