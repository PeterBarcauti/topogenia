// LanguageCoverage.tsx
// How far the project is written in a language, the texts of the maps, those of the sheets and those of the notes apart, with the translations « to review » (lot 13, cadrage 3.2): one percentage for all of them would show a project of the 3.5 translated in full as hardly begun, or its map as the whole.

import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ownName } from '../../shared/i18n/languageNames.ts';
import { facts, labelled } from '../../shared/i18n/assembly.ts';
import { coverageOf, type LanguageCounts, type ProjectLanguages } from '../../shared/state/processLanguage.ts';

const NO_TEXT: LanguageCounts = { total: 0, written: {} };

/** The three parts of a project with their counts, the maps first. */
function partsOf({ total, written, sheets = NO_TEXT, notes = NO_TEXT }: ProjectLanguages): readonly { readonly key: 'map' | 'sheets' | 'notes'; readonly counts: LanguageCounts }[] {
  return [{ key: 'map', counts: { total, written } }, { key: 'sheets', counts: sheets }, { key: 'notes', counts: notes }];
}

/** The share of a part written in a language, in the writing of the interface; null for a part without a text. */
function shareOf(counts: LanguageCounts, { origin }: ProjectLanguages, language: string, shownIn: string): string | null {
  if (counts.total === 0) return null;
  return new Intl.NumberFormat(shownIn, { style: 'percent' }).format(coverageOf({ origin, ...counts }, language) / 100);
}

/** The coverage of a language on one line, for its card: each part that has a text, then what is to review, when there is. */
export function coverageLine(coverage: ProjectLanguages, language: string, shownIn: string, t: TFunction): string {
  const shares = partsOf(coverage).flatMap(({ key, counts }) => {
    const share = shareOf(counts, coverage, language, shownIn);
    return share === null ? [] : [labelled(t(`translations.part_${key}`), share, t)];
  });
  const review = coverage.stale?.[language] ?? 0;
  return facts(review === 0 ? shares : [...shares, labelled(t('translations.to_review'), String(review), t)], t);
}

/** The coverage of the languages of the workbook, a line a language. */
export function CoverageTable({ coverage, languages }: { coverage: ProjectLanguages; languages: readonly string[] }) {
  const { t, i18n } = useTranslation();
  if (languages.length === 0) return null;
  const parts = partsOf(coverage);
  return (
    <table className="translation-coverage" data-testid="translations-coverage">
      <caption className="muted">{t('translations.coverage_title')}</caption>
      <thead>
        <tr>
          <th scope="col">{t('translations.coverage_language')}</th>
          {parts.map(({ key }) => <th key={key} scope="col">{t(`translations.part_${key}`)}</th>)}
          <th scope="col">{t('translations.to_review')}</th>
        </tr>
      </thead>
      <tbody>
        {languages.map((language) => (
          <tr key={language}>
            <th scope="row" lang={language}>{ownName(language)}</th>
            {parts.map(({ key, counts }) => <td key={key}>{shareOf(counts, coverage, language, i18n.language) ?? <span className="muted">{t('translations.no_text')}</span>}</td>)}
            <td>{coverage.stale?.[language] ?? 0}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
