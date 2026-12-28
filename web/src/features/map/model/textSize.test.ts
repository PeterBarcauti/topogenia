// textSize.test.ts
// The sizes of the label box of a flow and of the label under a gateway, as the routing keeps them clear (B-3.4-35, B-3.4-38, AR-57); the lines cut and abridged by the one rule of the lines, the measure given the language of the text (decision 147).

import { EDGE_LABEL, GATEWAY_LABEL } from './geometry/constants.ts';
import { canvasMeasure, clampLines, edgeLabelSize, estimateMeasure, gatewayLabelSize, wrapLines, type TextMeasure } from './textSize.ts';

/** Six pixels a character, whatever the font: sizes that can be computed by hand. */
const six: TextMeasure = (text) => text.length * 6;
const font = { size: 11, weight: 500 };

describe('the wrapping of a text', () => {
  it('goes to the next line before a word that would pass the width', () => {
    expect(wrapLines('Valider la demande du client final', 96, six, font)).toEqual(['Valider la', 'demande du', 'client final']);
  });

  it('goes to the next line as soon as one pixel passes the width, and keeps a line that just holds', () => {
    expect(wrapLines('abcdefgh ijklmnop', 101, six, font)).toEqual(['abcdefgh', 'ijklmnop']);
    expect(wrapLines('abcdefgh ijklmnop', 102, six, font)).toEqual(['abcdefgh ijklmnop']);
  });

  it('cuts a word wider than the width, as the style sheet does', () => {
    expect(wrapLines('abcdefghij', 30, six, font)).toEqual(['abcde', 'fghij']);
  });

  it('starts no empty first line when a single character is wider than the width (F-227)', () => {
    expect(wrapLines('abcd', 4, six, font)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('gives no line for a blank text', () => {
    expect(wrapLines('   ', 96, six, font)).toEqual([]);
  });
});

describe('the label box of a flow (B-3.4-35, B-3.4-38)', () => {
  it('holds its text with the padding and the border, one line of 14 px', () => {
    expect(edgeLabelSize('oui', 0, six)).toEqual({ width: 14 + 18 + 1, height: 14 + 1 + 2 + 2 });
  });

  it('adds the document icon and its count after the text', () => {
    expect(edgeLabelSize('oui', 2, six)).toEqual({ width: 14 + 18 + 6 + 11 + 3 + 6 + 1, height: 19 });
    expect(edgeLabelSize('', 3, six)).toEqual({ width: 14 + 11 + 3 + 6 + 1, height: 19 });
  });

  it('is 110 px wide at most: a long text goes on several lines', () => {
    const size = edgeLabelSize('Valider la demande du client final', 0, six);
    expect(size).toEqual({ width: 14 + 72 + 1, height: 3 * 14 + 5 });
    const long = edgeLabelSize('Une étiquette très longue qui ne tient jamais sur une seule ligne de la boîte', 4, six);
    expect(long?.width).toBeLessThanOrEqual(EDGE_LABEL.maxWidth);
  });

  it('has no box without a text nor documents', () => {
    expect(edgeLabelSize('  ', 0, six)).toBeNull();
  });
});

describe('the label written under a gateway (AR-57)', () => {
  it('holds its text and its side padding, on lines of 15 px', () => {
    expect(gatewayLabelSize('Conforme ?', six)).toEqual({ width: 60 + 8 + 1, height: 15 });
  });

  it('keeps two lines at most, 200 px wide at most', () => {
    const size = gatewayLabelSize('Le dossier est-il complet et signé par toutes les personnes concernées par la demande initiale ?', six);
    expect(size?.height).toBe(GATEWAY_LABEL.lines * GATEWAY_LABEL.lineHeight);
    expect(size?.width).toBeLessThanOrEqual(GATEWAY_LABEL.maxWidth);
  });

  it('has nothing to keep clear without a label', () => {
    expect(gatewayLabelSize('', six)).toBeUndefined();
  });
});

describe('the measure of the browser', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes the text in the font of the page on a canvas, once for each text', () => {
    const measureText = vi.fn((text: string) => ({ width: text.length * 7 }) as TextMetrics);
    const pen = { font: '', measureText };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D);
    const measure = canvasMeasure();
    expect(measure('abc', font)).toBe(21);
    expect(measure('abc', font)).toBe(21);
    expect(measureText).toHaveBeenCalledTimes(1);
    expect(pen.font).toMatch(/^500 11px 'Inter Variable'/);
  });

  it('estimates the width where no canvas is available', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(canvasMeasure()).toBe(estimateMeasure);
    expect(estimateMeasure('abcd', { size: 10, weight: 500 })).toBeCloseTo(22.4);
  });

  it('counts a Japanese, Chinese or Korean character and a full-width form one em wide, the others as before (F-227)', () => {
    const ten = { size: 10, weight: 500 };
    expect(estimateMeasure('受注管理', ten)).toBeCloseTo(40);
    expect(estimateMeasure('한국어', ten)).toBeCloseTo(30);
    expect(estimateMeasure('（Calc）', ten)).toBeCloseTo(42.4);
    expect(estimateMeasure('Excel', ten)).toBeCloseTo(28);
  });

  it('wraps a long Japanese label within its width where no canvas measures it, as the BPMN view does (F-227)', () => {
    const label = '受注管理Excelへ手入力・メール連絡';
    const width = 104;
    const lines = wrapLines(label, width, estimateMeasure, font);
    expect(lines.join('')).toBe(label);
    for (const line of lines) expect(estimateMeasure(line, font)).toBeLessThanOrEqual(width);
    // Measured as a Japanese reader sees it (one em a character), no line passes the width.
    const em: TextMeasure = (text, used) => { let width = 0; for (const character of text) width += (character.codePointAt(0) ?? 0) >= 0x3000 ? used.size : used.size * 0.56; return width; };
    for (const line of lines) expect(em(line, font)).toBeLessThanOrEqual(width);
  });

  it('never starts a wrapped line with 。, 、, ）, 」 or 』 when breaking a long word (F-227)', () => {
    const ten: TextMeasure = (text) => text.length * 10;
    for (const mark of ['。', '、', '）', '」', '』']) {
      const text = `あいうえお${mark}かきく`;
      const lines = wrapLines(text, 50, ten, font);
      expect(lines.join('')).toBe(text);
      expect(lines.length).toBeGreaterThan(1);
      for (const line of lines) {
        expect(ten(line, font)).toBeLessThanOrEqual(50);
        expect(line.startsWith(mark)).toBe(false);
      }
      expect(lines).toEqual(['あいうえ', `お${mark}かきく`]);
    }
  });

  it('keeps consecutive closing punctuation off the start of a line and terminates on edge cases (F-227)', () => {
    const ten: TextMeasure = (text) => text.length * 10;
    // Two forbidden marks in a row right at the boundary: pulls back to the last allowed character.
    const paired = wrapLines('あいうえ」。かき', 50, ten, font);
    expect(paired).toEqual(['あいう', 'え」。かき']);
    // Leading closing mark before a forbidden break, all-punctuation string, and a 1-char width all terminate without losing text;
    // a closing mark never opens a line, even cut by force: it keeps the character before it, the line passing the width (decision 147).
    expect(wrapLines('」あいうえ。', 50, ten, font)).toEqual(['」あいう', 'え。']);
    expect(wrapLines('」』）」。、', 30, ten, font)).toEqual(['」』）」。、']);
    expect(wrapLines('あ。い', 10, ten, font)).toEqual(['あ。', 'い']);
  });
});

describe('the one rule of the lines, read from its module (decision 147)', () => {
  const ten: TextMeasure = (text) => text.length * 10;

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('the measure receives the language of the text and the legible rendering', () => {
    const pen = { font: '', lang: 'inherit', textRendering: 'auto', measureText: (text: string) => ({ width: text.length * 7 }) as TextMetrics };
    const seen: string[] = [];
    const measureText = vi.spyOn(pen, 'measureText').mockImplementation((text) => {
      seen.push(`${pen.lang} ${pen.textRendering} ${text}`);
      return { width: text.length * 7 } as TextMetrics;
    });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as CanvasRenderingContext2D);
    const measure = canvasMeasure();
    for (const language of ['ja', 'zh', 'ja']) measure('受注', font, language);
    expect(seen).toEqual(['ja optimizeLegibility 受注', 'zh optimizeLegibility 受注']);
    expect(measureText).toHaveBeenCalledTimes(2);
    const languages = new Set<string | undefined>();
    wrapLines('受注管理', 20, (text, _font, language) => {
      languages.add(language);
      return text.length * 10;
    }, font, 'zh');
    expect([...languages]).toEqual(['zh']);
  });

  it('wraps Japanese and Chinese by the rule: a small kana or a comma never starts a line, an opening bracket never ends one', () => {
    expect(wrapLines('あいうえおッか', 50, ten, font)).toEqual(['あいうえ', 'おッか']);
    expect(wrapLines('我们今天开，会议', 50, ten, font)).toEqual(['我们今天', '开，会议']);
    expect(wrapLines('我们今天（开会议', 50, ten, font)).toEqual(['我们今天', '（开会议']);
  });

  it('holds a Japanese or Chinese text on its lines by the rule, the last abridged by graphemes', () => {
    expect(clampLines('申請者は休暇申請書に記入', 50, 2, ten, font)).toEqual(['申請者は休', '暇申請書…']);
    expect(clampLines('申请人填写休假申请表并提交', 50, 2, ten, font)).toEqual(['申请人填写', '休假申请…']);
    expect(clampLines('Valider la demande du client final', 60, 2, six, font)).toEqual(['Valider la', 'demande d…']);
  });

  it('counts a character of an ideographic plane or of Yi one em wide, half-width katakana as letters, by the one table of the module', () => {
    const tenPx = { size: 10, weight: 500 };
    expect(estimateMeasure('\u{20B9F}', tenPx)).toBeCloseTo(10);
    expect(estimateMeasure('ꀀ', tenPx)).toBeCloseTo(10);
    expect(estimateMeasure('ﾌﾟﾛｾｽ', tenPx)).toBeCloseTo(28);
  });
});
