// NoteStrip.tsx
// The strip over the canvas for what belongs to the whole map (3.6, lot 13, task 13.26): its workshop notes in their order with those of an object the map does not draw, how many notes are hidden, how many of the objects seen remain to check, its joined images; nothing when there is none.

import { useEffect, useRef } from 'react';
import { BadgeCheck, Eye, Images } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { Schema } from '../../../api/client.ts';
import { Icon } from '../../../shared/ui/Icon.tsx';
import { headerNotes, notesOf, type MapNote } from '../model/notes.ts';
import { marksAllSeen, toReview } from '../model/reviewMarks.ts';
import { imagesOf } from '../state/actions/attachments.ts';
import { liftAllMarks } from '../state/actions/reviewMarks.ts';
import { runMapCommand, useEditor } from '../state/EditorContext.tsx';
import { NoteCard } from './NoteCard.tsx';
import { useSoughtNote } from './useSoughtNote.ts';

/** A note of the strip, scrolled into sight when a result of the search leads to it: the strip shows a few rows only. */
function StripNote({ map, note }: { readonly map: Schema<'MapView'>; readonly note: MapNote }) {
  const item = useRef<HTMLLIElement>(null);
  const sought = useSoughtNote(note.id);
  useEffect(() => {
    if (sought !== null) item.current?.scrollIntoView({ block: 'nearest' });
  }, [sought]);
  return <li ref={item}><NoteCard map={map} note={note} className="note-card note-card--strip" /></li>;
}

export function NoteStrip({ map }: { readonly map: Schema<'MapView'> }) {
  const { t } = useTranslation();
  const editor = useEditor();
  const hidden = useStore(editor.preferences, (state) => state.hideNotes);
  const [notes, all, images, marks] = [headerNotes(map), notesOf(map).length, imagesOf(map).length, toReview(map, !hidden)];
  const masked = hidden && all > 0;
  if (!masked && notes.length === 0 && images === 0 && marks === 0) return null;
  return (
    <div className="note-strip" role="group" aria-label={t('notes.strip')} data-testid="note-strip">
      {marks > 0 && <span className="note-strip-fact" data-testid="note-strip-marks">{t('notes.to_check_count', { count: marks })}</span>}
      {marks > 0 && map.rights.structure && marksAllSeen(map, !hidden) && (
        <button type="button" className="note-strip-button" data-testid="note-strip-check-all" onClick={() => void liftAllMarks(editor)}><Icon icon={BadgeCheck} size={14} />{t('notes.check_all')}</button>
      )}
      {images > 0 && (
        <button type="button" className="note-strip-button" data-testid="note-strip-images" onClick={() => { runMapCommand(editor, 'file.images'); }}>
          <Icon icon={Images} size={14} />{t('attachments.count', { count: images })}
        </button>
      )}
      {masked && (
        <button type="button" className="note-strip-button" data-testid="note-strip-show" onClick={() => { runMapCommand(editor, 'notes'); }}>
          <Icon icon={Eye} size={14} />{t('notes.hidden_count', { count: all })}
        </button>
      )}
      {!masked && notes.length > 0 && (
        <ul className="note-strip-notes" aria-label={t('notes.on_map_list')}>
          {notes.map((note) => <StripNote key={note.id} map={map} note={note} />)}
        </ul>
      )}
    </div>
  );
}
