// TranslationEditor.tsx
// The translation of a text of the sheet corrected in its dialog, or confirmed in one click, from the marks beside the text (3.6, lot 13, task 13.25): one dialog for the whole panel, which outlives the text it was opened from, so that a sheet read again under it never takes away what is typed.

import { useState, type ReactNode } from 'react';
import { ManualTranslationsDialog } from '../../translations/ManualTranslationsDialog.tsx';
import { longestOf, targetIn, type TargetReading, type TextTarget } from '../model/translated.ts';
import { useSheet } from '../SheetContext.tsx';
import { writeTranslation } from '../state/translationWrites.ts';
import { TranslationGestures } from './useSheetTexts.ts';

/** The fields typed on several lines, those the sheet itself gives several lines to. */
const SEVERAL_LINES = new Set(['purpose', 'free_text', 'text', 'description', 'action']);

interface Opened {
  readonly target: TextTarget;
  readonly label: string;
  readonly reading: TargetReading;
}

export function TranslationEditor({ children }: { children: ReactNode }) {
  const sheet = useSheet();
  const link = sheet.props.translation;
  const [opened, setOpened] = useState<Opened | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  if (link === undefined) return children;
  const open = (target: TextTarget, label: string) => {
    const reading = targetIn(sheet.view, target, link.origin);
    if (reading === null) return;
    setRefusal(null);
    setOpened({ target, label, reading });
  };
  const confirm = (target: TextTarget, text: string) => {
    const reading = targetIn(sheet.view, target, link.origin);
    if (reading !== null) void writeTranslation(sheet, link.projectId, target, reading, { [link.language]: text });
  };
  // The text as the sheet holds it now, else as it was when the dialog opened.
  const reading = opened === null ? null : targetIn(sheet.view, opened.target, link.origin) ?? opened.reading;
  return (
    <TranslationGestures.Provider value={{ open, confirm }}>
      {children}
      {opened !== null && reading !== null && (
        <ManualTranslationsDialog languages={link.languages} preferred={link.preferred} refusal={refusal}
          named={{
            name: reading.original, label: opened.label, sourceLanguage: reading.source, max: longestOf(opened.target), multiline: SEVERAL_LINES.has(opened.target.field),
            translations: Object.fromEntries(Object.entries(reading.translations).map(([language, translation]) => [language, translation.text])),
            stale: Object.entries(reading.translations).filter(([, translation]) => translation.stale).map(([language]) => language),
          }}
          onSave={(changes) => {
            setRefusal(null);
            return writeTranslation(sheet, link.projectId, opened.target, opened.reading, changes, setRefusal);
          }}
          onClose={() => { setOpened(null); }} />
      )}
    </TranslationGestures.Provider>
  );
}
