// sheetTranslations.ts
// The pain points of the summary sheet of an improvement in the language shown (lot 13, 13.28): the comparison gives each line as it was written, without its translations, which the action plan of the project carries; a line takes those of the same code only where its text is still the text translated, else it stays as it was written. Pure: no request, no store.

import type { Schema } from '../../../../api/client.ts';
import { localizedName, isWrittenIn } from '../../../../shared/i18n/localizedName.ts';
import { planInLanguage, planLineLanguages } from '../translatedTexts.ts';
import type { SheetReads } from './sheetContent.ts';
import type { SheetLine, SheetText } from './sheetPainPoints.ts';

type ActionPlanView = Schema<'ActionPlanView'>;
type ActionPlanLine = Schema<'ActionPlanLine'>;
type PainPointLine = Schema<'StatePainPointLine'>;

/** The sides a sheet reads its pain points from: the two of a comparison, or the one of the present state. */
const linesOf = (reads: SheetReads): readonly PainPointLine[] =>
  reads.kind === 'state' ? [...(reads.comparison.before_pain_points ?? []), ...(reads.comparison.after_pain_points ?? [])] : reads.present.after_pain_points ?? [];

/** Whether a sheet holds a pain point or a step written in another language than the one shown: its translations are read only then. */
export const wantsTranslations = (reads: SheetReads, shown: string): boolean =>
  linesOf(reads).some((line) => line.language !== shown || (line.step !== null && line.step.language !== shown));

/** A text of a line in the language shown when the plan still holds that very text, else undefined: the line keeps its own. */
const sameText = (text: string | null, planned: string | null, turned: string | null | undefined, language: string | undefined): SheetText | undefined =>
  text === null || text !== planned || turned === null || turned === undefined || language === undefined ? undefined : { text: turned, language };

/** The texts of a line in the language shown, read from the line of the plan of the same code. */
function translatedLine(line: PainPointLine, planned: ActionPlanLine, turned: ActionPlanLine, shown: string): SheetLine {
  if ((planned.language ?? line.language) !== line.language) return line;
  const languages = planLineLanguages(planned, shown);
  const name = { name: planned.step.text, source_language: planned.step.source_language, name_translations: planned.step.translations };
  const step = line.step === null || line.step.label !== planned.step.text || !isWrittenIn(name, shown) ? undefined : { text: localizedName(name, shown), language: shown };
  return {
    ...line,
    translated: {
      description: sameText(line.description, planned.description, turned.description, languages.description),
      action: sameText(line.action, planned.action, turned.action, languages.action), step,
    },
  };
}

/** The readings of a sheet with the texts of their pain points in the language shown, from the action plan of the project now. */
export function readsInLanguage(reads: SheetReads, plan: ActionPlanView, shown: string): SheetReads {
  const turned = planInLanguage(plan, shown).lines;
  const planned = new Map(plan.lines.map((line, index) => [line.code, { line, turned: turned[index] ?? line }] as const));
  const all = (lines: readonly PainPointLine[] = []): SheetLine[] => lines.map((line) => {
    const found = planned.get(line.code);
    return found === undefined ? line : translatedLine(line, found.line, found.turned, shown);
  });
  if (reads.kind === 'state') return { ...reads, comparison: { ...reads.comparison, before_pain_points: all(reads.comparison.before_pain_points), after_pain_points: all(reads.comparison.after_pain_points) } };
  return { ...reads, present: { ...reads.present, after_pain_points: all(reads.present.after_pain_points) } };
}
