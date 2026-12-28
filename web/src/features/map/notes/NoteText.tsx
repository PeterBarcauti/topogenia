// NoteText.tsx
// The text of a workshop note as it is read, on the canvas, in the header of the map and in its dialog: the direction of its own writing, its language, its marks (3.6, lot 13, task 13.26).

import { useTranslation } from 'react-i18next';
import { LackMark, TextShown } from '../../../shared/ui/TextShown.tsx';
import { noteShown } from '../model/noteTexts.ts';
import type { MapNote } from '../model/notes.ts';
import { useMapLanguage } from '../state/EditorContext.tsx';

/** The text, then the mark of its language when it lacks a translation; never drawn as anything but text. */
export function NoteText({ note, className }: { readonly note: MapNote; readonly className: string }) {
  const { t } = useTranslation();
  const shown = noteShown(note, useMapLanguage());
  return (
    <>
      <span className={className} dir="auto"><TextShown shown={shown} /></span>
      <LackMark shown={shown} />
      {shown.stale && <span className="stale-mark">{t('sheet.translated.stale')}</span>}
    </>
  );
}
