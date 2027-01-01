// scriptCarryOn.test.ts
// The subtitles of a sentence that carries on (3.7): each one but the last marked, with what the voice says from it to the end of the sentence; the pieces said in another language served in a row to the first subtitles.

import { beforeAll, describe, expect, it } from 'vitest';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { segmentsOf } from './script.ts';
import { chunksOf } from './subtitles.ts';

beforeAll(async () => {
  await i18next.changeLanguage('fr');
});

describe('the subtitles of a sentence that carries on (3.7)', () => {
  it('marks every subtitle of a long sentence but the last as carried on by the next, worded in another language or not; a short sentence bears no mark (3.7)', () => {
    const long = Array.from({ length: 30 }, (_, index) => `mot${String(index)}`).join(' ');
    const t = i18next.getFixedT('fr');
    for (const sentence of [{ text: long }, { text: long, spoken: long }]) {
      const marks = segmentsOf({ ...sentence, actualLanguage: 'fr', source: 'sentence', t }).map((segment) => segment.continued);
      expect(marks.length).toBeGreaterThan(1);
      expect(marks).toEqual([...marks.slice(1).map(() => true), undefined]);
    }
    expect(segmentsOf({ text: 'Court.', actualLanguage: 'fr', source: 'sentence', t }).map((segment) => 'continued' in segment || 'onward' in segment)).toEqual([false]);
  });

  it('gives each subtitle that carries on what the voice says from it to the end of the sentence, as the sentence writes it (3.7)', () => {
    const long = Array.from({ length: 45 }, (_, index) => `mot${String(index)}`).join(' ');
    const t = i18next.getFixedT('fr');
    for (const sentence of [{ text: long }, { text: long, spoken: long }]) {
      const segments = segmentsOf({ ...sentence, actualLanguage: 'fr', source: 'sentence', t });
      expect(segments.length).toBeGreaterThan(2);
      expect(segments.map((segment) => segment.onward)).toEqual([long, ...segments.slice(1, -1).map((_, index) => segments.slice(index + 1).map((segment) => segment.spoken).join(' ')), undefined]);
    }
  });

  it('serves the pieces said in a row to the first subtitles when they are fewer: no empty subtitle between two that speak, and no mark once all is said (3.7, review)', () => {
    const shown = Array.from({ length: 60 }, (_, index) => `mot${String(index)}`).join(' ');
    const said = Array.from({ length: 5 }, () => '注文書を確認して担当者に渡します。').join('');
    const segments = segmentsOf({ text: shown, spoken: said, actualLanguage: 'ja', source: 'sentence', t: i18next.getFixedT('fr') });
    const pieces = chunksOf(said).length;
    expect(segments.length).toBeGreaterThan(pieces);
    expect(pieces).toBeGreaterThan(1);
    expect(segments.map((segment) => segment.spoken !== '')).toEqual(segments.map((_, index) => index < pieces));
    expect(segments.map((segment) => segment.continued === true)).toEqual(segments.map((_, index) => index < pieces - 1));
    expect(segments.map((segment) => segment.spoken).join('')).toBe(said);
    expect(segments[0]?.onward).toBe(said);
  });
});
