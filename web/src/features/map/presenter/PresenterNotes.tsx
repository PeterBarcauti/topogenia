// PresenterNotes.tsx
// The workshop notes on the stage of a presentation (3.6, lot 13, review C5-01), drawn as in its video: under the flows and the steps, those a person put over a step above it, each lit or left aside with what it is about; read only, for everyone.

import { ViewportPortal } from '@xyflow/react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteDrawing } from '../canvas/NoteDrawing.tsx';
import { noteLight } from '../export/svg.ts';
import { notesOf } from '../export/svgNotes.ts';
import type { NoteFigure, NotesLayout } from '../model/noteLayout.ts';
import { noteLook } from '../state/actions/exports.ts';
import type { Spot } from './model/spotlight.ts';

export function PresenterNotes({ notes, spot, language }: { notes: NotesLayout; spot: Spot; language: string }) {
  const { i18n } = useTranslation();
  const ui = i18n.language;
  const layers = useMemo(() => {
    const drawn = { layout: notes, look: noteLook() };
    const light = (figure: NoteFigure) => noteLight({ spot }, figure);
    return [{ name: 'under', over: false }, { name: 'over', over: true }]
      .map(({ name, over }) => ({ name, pieces: notesOf(drawn, over, { shown: language, ui }, light).join('') }))
      .filter(({ pieces }) => pieces !== '');
  }, [notes, spot, language, ui]);
  return (
    <ViewportPortal>
      {layers.map(({ name, pieces }) => <NoteDrawing key={name} className={`export-notes export-notes--${name}`} language={language} pieces={pieces} />)}
    </ViewportPortal>
  );
}
