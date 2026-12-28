// pptx.ts
// The PowerPoint files of the exports in the tests (decision 157): the strict reader of pptxReader.ts, given again here, and the decks of the tests: a PNG of one pixel, the classification and the colours of the charter, the traps of cause 4, the package of two slides, a table and a note, the language each run should declare.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PptxParagraph, PptxPortion } from '../features/map/pptx/pptxXml.ts';
import { LOOK_TOKENS, type PptxDeck, type PptxLook, type PptxPictures } from '../features/map/pptx/pptxParts.ts';
import { admitted, type PptxRun } from './pptxReader.ts';

export * from './pptxReader.ts';

/** A PNG of one pixel, grey and alpha. */
export const ONE_PIXEL_PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='), (char) => char.charCodeAt(0));

/** The classification of the decks of the tests, in the language of the interface. */
export const TEST_CLASSIFICATION = { text: 'Classification : Interne', language: 'fr' } as const;

const TOKENS = readFileSync(join(import.meta.dirname, '..', 'styles', 'tokens.css'), 'utf8');

/** The value of a token of the charter (tokens.css) as six hexadecimal digits, as the export reads it; null when it is not a colour written so. */
export const charterColour = (name: string): string | null => new RegExp(`(?<![\\w-])${name}:\\s*#([0-9A-Fa-f]{6})\\s*;`).exec(TOKENS)?.[1]?.toUpperCase() ?? null;

/** The colours of the decks of the tests: each token LOOK_TOKENS names, read in the charter. */
export const TEST_LOOK = Object.fromEntries(Object.entries(LOOK_TOKENS).map(([key, name]) => [key, charterColour(name)])) as PptxLook;

/** The text of a stop with the traps of cause 4 (lot 0): a vertical tab (a line break), then characters XML refuses; and its lines read back. */
export const TRAPPED = { input: '作業時間は 15 分です。\u000B入力は紙です。\u0001出力は\uFFFF表計算です。\uD800\u0000', lines: ['作業時間は 15 分です。', '入力は紙です。出力は表計算です。'] } as const;

/** A passage that carries the marks of XML. */
export const PASSAGE = '次は「R&D <B> "C"」への受け渡しです。';

const portion = (text: string, language: string, size?: number): PptxPortion => (size === undefined ? { text, language } : { text, language, size });
const one = (text: string, language: string, size?: number): PptxParagraph => ({ portions: [portion(text, language, size)] });

/**
 * The package of the tests: two slides, a table, a note, a PNG of one pixel. A stop (its picture, its trapped text, a
 * sentence in Chinese, its notes) and the table of before and after; the names shown in Japanese, the fixed texts and
 * the classification in French.
 */
export function testDeck(): { readonly deck: PptxDeck; readonly pictures: PptxPictures } {
  const gap: PptxParagraph = { portions: [portion('−15 分', 'ja'), portion(' (−33 %, mieux)', 'fr')] };
  const rows = [[[one('Indicateur', 'fr')], [one('Avant', 'fr')], [one('Après', 'fr')], [one('Gain', 'fr')]], [[one('作業時間', 'ja')], [one('45 分', 'ja')], [one('30 分', 'ja')], [gap]]];
  return {
    deck: {
      title: 'CONGES - 申請の流れ',
      classification: TEST_CLASSIFICATION,
      look: TEST_LOOK,
      slides: [
        {
          kind: 'stop', title: [one('申請の受付', 'ja')], description: `Étape 申請の受付. ${TEST_CLASSIFICATION.text}`,
          text: [one(TRAPPED.input, 'ja', 1600), one('审批流程', 'zh', 1600)],
          notes: [one(TRAPPED.input, 'ja'), one('Étape suivante', 'fr'), one(PASSAGE, 'ja')],
        },
        { kind: 'table', title: [one('Avant et après', 'fr')], table: { columns: [3, 2, 2, 3], rows } },
      ],
    },
    pictures: { badge: ONE_PIXEL_PNG, stops: [ONE_PIXEL_PNG] },
  };
}

/** The language and region the tests expect for each code of their decks (Intl gives them; the tests write them). */
export const TAGS: Readonly<Record<string, string>> = { ja: 'ja-JP', zh: 'zh-CN', 'zh-Hant': 'zh-TW', ko: 'ko-KR', fr: 'fr-FR', en: 'en-US' };

/** Every portion of a deck: titles, subtitles, texts, captions, cells, notes, and the classification. */
function portionsOf(deck: PptxDeck): PptxPortion[] {
  const paragraphs = deck.slides.flatMap((slide) => [
    ...slide.title, ...(slide.notes ?? []),
    ...(slide.kind === 'title' ? slide.subtitle ?? [] : slide.kind === 'table' ? [...slide.table.rows.flat(2), ...(slide.caption ?? [])] : slide.text ?? []),
  ]);
  return [...paragraphs.flatMap((paragraph) => paragraph.portions), { ...deck.classification }];
}

/** A text without the characters XML refuses, as the writing drops them. */
function withoutRefused(text: string): string {
  let out = '';
  for (const char of text) if (admitted(char.codePointAt(0) ?? 0)) out += char;
  return out;
}

/** What each run of a deck should declare: the language and region of the portion its text came from, by the lines of that portion. */
export function expectedLanguages(deck: PptxDeck): (run: PptxRun) => string | undefined {
  const byText = new Map(portionsOf(deck).flatMap((each) => each.text.split(/\r\n|[\n\r\v\u2028\u2029]/).map((line) => [withoutRefused(line), TAGS[each.language]] as const)));
  return (run) => byText.get(run.text);
}
