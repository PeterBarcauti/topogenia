// processLanguage.test.ts
// Whether a project is translated into a language counts its three parts (M-24-1): a language written on the maps alone, in the sheets alone or in the notes alone is one of its translations, and what it still lacks is the sum of the three.

import { missingIn } from '../../features/translations/OriginLanguage.tsx';
import { isTranslatedInto, type ProjectLanguages } from './processLanguage.ts';

const PARTS = ['maps', 'sheets', 'notes'] as const;

/** A French project of 10 texts on its maps, 6 in its sheets and 4 in its notes; 3 of them written in Japanese, in one part only, or in none. */
function project(part?: (typeof PARTS)[number]): ProjectLanguages {
  const written = (one: (typeof PARTS)[number], total: number) => ({ total, written: { fr: total, ...(one === part ? { ja: 3 } : {}) } });
  return { origin: 'fr', ...written('maps', 10), sheets: written('sheets', 6), notes: written('notes', 4) };
}

describe('the languages of a project whose texts are translated in one part only', () => {
  it.each(PARTS)('Japanese is one of them when its %s alone are written in it, and lacks the rest of the three parts', (part) => {
    expect(isTranslatedInto(project(part), 'ja')).toBe(true);
    expect(missingIn(project(part), 'ja')).toBe(17);
  });

  it('a language written nowhere is not one, nor is the language of origin; a project counted before the 3.6 has its maps alone', () => {
    expect([isTranslatedInto(project(), 'ja'), missingIn(project(), 'ja')]).toEqual([false, 20]);
    expect([isTranslatedInto(project('notes'), 'fr'), missingIn(project('notes'), 'fr')]).toEqual([false, 0]);
    expect(isTranslatedInto({ origin: 'fr', total: 10, written: { fr: 10, ja: 1 } }, 'ja')).toBe(true);
  });
});
