// pptxXml.test.ts
// The XML of the parts of a PowerPoint file (decision 157): the characters XML admits, a vertical tab made a line break, the escapes in a text and in an attribute, whole EMU, the language and region of a portion for the four East Asian scripts of the theme and for French and English, a language on every portion and every end of paragraph, the elements of a text in the order of the schema.

import { NAMESPACES, escapeXml, languageTag, paragraphXml, pictureXml, placeholderXml, tableXml, textBoxXml, whole, xmlSafe, type PptxParagraph } from './pptxXml.ts';
import { TEST_LOOK, coordinateProblemsIn, elementsOf, orderProblemsIn, shapeText, xmlOf } from '../../../test/pptx.ts';

/** A fragment read strictly, inside a root that declares the namespaces of the parts. */
const fragment = (xml: string): Element => xmlOf(`<p:root ${NAMESPACES}>${xml}</p:root>`);
const tagged = (root: Element, ...names: string[]): Element[] => elementsOf(root).filter((node) => names.includes(node.tagName));
const childNames = (node: Element | undefined): string[] => Array.from(node?.children ?? []).map((child) => child.tagName);

const BOX = { x: 457200, y: 228600, cx: 11277600, cy: 868680 };
const SHOWN: PptxParagraph[] = [{ portions: [{ text: '申請の受付', language: 'ja' }] }];

describe('the characters and the escapes of XML (decision 157, cause 4)', () => {
  it('keeps the characters XML admits, turns a vertical tab into a line break and drops the others, a lone surrogate included', () => {
    const admitted = 'a\tb\nc\rd Étape suivante 申請の流れ 审批流程 審批 결재 \u3000 \u{20B9F} \uE000 \uFFFD';
    expect(xmlSafe(admitted)).toBe(admitted);
    const refused = ['\u0000', '\u0001', '\u0008', '\u000B', '\u000C', '\u000E', '\u001F', '\uFFFE', '\uFFFF', '\uD800', '\uDBFF', '\uDC00'];
    expect(refused.map((char) => xmlSafe(`前${char}後`))).toEqual(refused.map(() => '前後'));
    expect(xmlSafe('末\uD83D')).toBe('末');
    const paragraph = fragment(paragraphXml({ portions: [{ text: '受付\u000B确认\u0001\uFFFF\uD800完了', language: 'ja' }] }));
    expect(shapeText(paragraph)).toBe('受付\n确认完了');
    expect(tagged(paragraph, 'a:br')).toHaveLength(1);
    expect(shapeText(fragment(paragraphXml({ portions: [{ text: 'Next step\u000BÉtape suivante', language: 'fr' }] })))).toBe('Next step\nÉtape suivante');
  });

  it('escapes the marks of XML in a text and in an attribute', () => {
    expect(escapeXml('R&D <B> "C" \'d\'')).toBe('R&amp;D &lt;B&gt; &quot;C&quot; \'d\'');
    expect(escapeXml('研究&開発\u0001')).toBe('研究&amp;開発');
    const text = 'R&D <B> "C" 研究&開発';
    expect(shapeText(fragment(paragraphXml({ portions: [{ text, language: 'en' }] })))).toBe(text);
    const props = tagged(fragment(pictureXml(2, 'A & <B>', `Étape <1>. ${text}`, 'rId3', BOX)), 'p:cNvPr')[0];
    expect([props?.getAttribute('name'), props?.getAttribute('descr')]).toEqual(['A & <B>', `Étape <1>. ${text}`]);
  });
});

describe('whole EMU (decision 157, cause 3)', () => {
  it('refuses a coordinate or a size that is not a whole number of EMU', () => {
    expect(coordinateProblemsIn(fragment(textBoxXml(2, 'Text', BOX, SHOWN)), 'box')).toEqual([]);
    expect(coordinateProblemsIn(fragment(textBoxXml(2, 'Text', { ...BOX, x: -9144 }, SHOWN)), 'box')).toEqual([]);
    const wrong = [{ x: 457200.5 }, { y: Number.NaN }, { cx: Number.POSITIVE_INFINITY }, { cy: -1 }, { cx: 0.1 + 0.2 }];
    expect(wrong.filter((change) => {
      try {
        textBoxXml(2, 'Text', { ...BOX, ...change }, SHOWN);
        return true;
      } catch {
        return false;
      }
    })).toEqual([]);
    expect(() => pictureXml(2, 'Picture', 'x', 'rId3', { ...BOX, cy: 868680.25 })).toThrow();
    expect(() => paragraphXml({ portions: [{ text: '受付', language: 'ja', size: 1450.5 }] })).toThrow();
    expect(() => tableXml(2, 'Table', { x: 0, y: 0, columns: [100.5, 200], rowHeight: 300 }, [[SHOWN, SHOWN]])).toThrow();
    expect(() => tableXml(2, 'Table', { x: 0, y: 0, columns: [100, 200], rowHeight: 300.5 }, [[SHOWN, SHOWN]])).toThrow();
  });
});

describe('the language of a portion (decision 157, point 6)', () => {
  it('gives a portion the language and region of its code, never its script', () => {
    // The four East Asian scripts of the theme (Jpan, Hans twice, Hant, Hang), then French and English as before.
    const tags = { ja: 'ja-JP', zh: 'zh-CN', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW', ko: 'ko-KR', fr: 'fr-FR', en: 'en-US' };
    expect(Object.fromEntries(Object.keys(tags).map((code) => [code, languageTag(code)]))).toEqual(tags);
    expect(Object.keys(tags).map(languageTag).filter((tag) => !/^[a-z]{2,3}-[A-Z]{2}$/.test(tag))).toEqual([]);
    const paragraph = fragment(paragraphXml({ portions: [{ text: '審批', language: 'zh-Hant' }, { text: '결재', language: 'ko' }] }));
    expect(tagged(paragraph, 'a:rPr', 'a:endParaRPr').map((node) => node.getAttribute('lang'))).toEqual(['zh-TW', 'ko-KR', 'ko-KR']);
  });

  it('declares the language of every portion and every end of paragraph', () => {
    const paragraphs: PptxParagraph[] = [
      { portions: [{ text: '−15 分', language: 'ja' }, { text: ' (−33 %, mieux)', language: 'fr' }] },
      { portions: [{ text: '审批\n完成', language: 'zh' }] },
      { portions: [{ text: 'Next step', language: 'en' }] },
    ];
    const shapes = fragment([
      textBoxXml(2, 'Text', BOX, paragraphs), placeholderXml(3, 'Title', '<p:ph type="title"/>', paragraphs),
      tableXml(4, 'Table', { x: 0, y: 0, columns: [914400, 914400], rowHeight: 365760 }, [[paragraphs, SHOWN]]),
    ].join(''));
    const properties = tagged(shapes, 'a:rPr', 'a:endParaRPr');
    expect(properties.length).toBeGreaterThan(20);
    expect(properties.filter((node) => node.getAttribute('lang') === null)).toEqual([]);
    expect(tagged(shapes, 'a:endParaRPr').map((node) => node.getAttribute('lang'))).toEqual([...['fr-FR', 'zh-CN', 'en-US'], ...['fr-FR', 'zh-CN', 'en-US'], ...['fr-FR', 'zh-CN', 'en-US'], 'ja-JP']);
    expect(tagged(shapes, 'a:br').map((node) => tagged(node, 'a:rPr')[0]?.getAttribute('lang'))).toEqual(['zh-CN', 'zh-CN', 'zh-CN']);
  });
});

describe('the order of the schema (decision 157, cause 2)', () => {
  it('writes the elements of a text body, a paragraph and a run in the order of the schema', () => {
    const paragraphs: PptxParagraph[] = [{ align: 'r', portions: [{ text: '一\n二', language: 'ja', size: 1200, bold: true, colour: TEST_LOOK.muted }, { text: 'trois', language: 'fr' }] }];
    const shapes = fragment([
      textBoxXml(2, 'Text', BOX, paragraphs, { tight: true, anchor: 'ctr' }), placeholderXml(3, 'Title', '<p:ph type="title"/>', paragraphs),
      pictureXml(4, 'Picture', 'x', 'rId3', BOX), tableXml(5, 'Table', { x: 0, y: 0, columns: [914400, 914400], rowHeight: 365760, line: TEST_LOOK.line, header: TEST_LOOK.header }, [[paragraphs, SHOWN], [SHOWN, paragraphs]]),
    ].join(''));
    expect(orderProblemsIn(shapes, 'shapes')).toEqual([]);
    const paragraph = tagged(shapes, 'a:p')[0];
    expect(childNames(paragraph)).toEqual(['a:pPr', 'a:r', 'a:br', 'a:r', 'a:r', 'a:endParaRPr']);
    expect(childNames(tagged(shapes, 'a:r')[0])).toEqual(['a:rPr', 'a:t']);
    expect(childNames(tagged(shapes, 'a:rPr')[0])).toEqual(['a:solidFill']);
    expect(tagged(shapes, 'p:txBody', 'a:txBody').map((body) => childNames(body).slice(0, 3))).toEqual(Array.from({ length: 6 }, () => ['a:bodyPr', 'a:lstStyle', 'a:p']));
    expect(childNames(tagged(shapes, 'a:tc')[0])).toEqual(['a:txBody', 'a:tcPr']);
    expect(childNames(tagged(shapes, 'a:tcPr')[0])).toEqual(['a:lnL', 'a:lnR', 'a:lnT', 'a:lnB', 'a:solidFill']);
    expect(childNames(tagged(shapes, 'p:pic')[0])).toEqual(['p:nvPicPr', 'p:blipFill', 'p:spPr']);
  });
});

describe('the ranges of the schema and the edge cases (audit 10.2, MIN-1 to MIN-4)', () => {
  const refused = (write: () => string): boolean => {
    try {
      write();
      return false;
    } catch {
      return true;
    }
  };

  it('keeps a size of text within 1 and 4000 points (ST_TextFontSize)', () => {
    const sized = (size: number) => () => paragraphXml({ portions: [{ text: '受付', language: 'ja', size }] });
    expect([99, 100, 400000, 400001, 0].map((size) => refused(sized(size)))).toEqual([true, false, false, true, true]);
  });

  it('refuses a negative identifier, a number past the safe integers, and a table without a column or a row', () => {
    const writes = [
      () => placeholderXml(-1, 'Title', '<p:ph type="title"/>', SHOWN), () => textBoxXml(-1, 'Text', BOX, SHOWN), () => pictureXml(-1, 'Picture', 'x', 'rId3', BOX),
      () => tableXml(-1, 'Table', { x: 0, y: 0, columns: [100], rowHeight: 300 }, [[SHOWN]]), () => whole(2 ** 53), () => whole(1e21),
      () => tableXml(2, 'Table', { x: 0, y: 0, columns: [], rowHeight: 300 }, [[]]), () => tableXml(2, 'Table', { x: 0, y: 0, columns: [100], rowHeight: 300 }, []),
    ];
    expect(writes.map(refused)).toEqual(writes.map(() => true));
    expect([whole(2 ** 53 - 1), whole(-9144)]).toEqual(['9007199254740991', '-9144']);
    // An identifier of a shape is an unsigned int (ST_DrawingElementId): 2^32 - 1 at most (audit of 10.5, MIN-2).
    const shapesWith = (id: number) => [
      () => placeholderXml(id, 'Title', '<p:ph type="title"/>', SHOWN), () => textBoxXml(id, 'Text', BOX, SHOWN), () => pictureXml(id, 'Picture', 'x', 'rId3', BOX),
      () => tableXml(id, 'Table', { x: 0, y: 0, columns: [100], rowHeight: 300 }, [[SHOWN]]),
    ];
    expect([shapesWith(2 ** 32).map(refused), shapesWith(2 ** 32 - 1).map(refused)]).toEqual([[true, true, true, true], [false, false, false, false]]);
  });

  it('writes a description on one line: a line break becomes a space, two words never glued', () => {
    const props = tagged(fragment(pictureXml(2, 'Picture', 'Étape A\u000BB\r\nC\nD\u2028E. Classification : Interne', 'rId3', BOX)), 'p:cNvPr')[0];
    expect(props?.getAttribute('descr')).toBe('Étape A B C D E. Classification : Interne');
  });
});
