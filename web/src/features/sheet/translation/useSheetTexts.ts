// useSheetTexts.ts
// The texts of the sheet in the language the maps are shown in, for the parts of the panel (3.6, lot 13, task 13.25), and the two gestures on a translation given to the marks beside them.

import { createContext } from 'react';
import { sheetTexts, type SheetTexts, type TextTarget } from '../model/translated.ts';
import { useSheet } from '../SheetContext.tsx';

/** Opens the dialog of the translations of a text, named as the sheet names it; confirms the translation shown as it is. */
export interface Gestures {
  readonly open: (target: TextTarget, label: string) => void;
  readonly confirm: (target: TextTarget, text: string) => void;
}

/** None where the sheet is not shown in a language of its project: nothing is corrected there. */
export const TranslationGestures = createContext<Gestures | null>(null);

export function useSheetTexts(): SheetTexts {
  const { view, props } = useSheet();
  return sheetTexts(view, props.translation?.language, props.step.laneSourceName, props.translation?.origin);
}
