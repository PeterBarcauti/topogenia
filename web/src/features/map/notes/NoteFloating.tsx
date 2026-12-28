// NoteFloating.tsx
// The floating elements of the version 3.6 over the map: a workshop note read, written, deleted or hung elsewhere, the images joined to the map, the .pmap copy before it is saved (lot 13, task 13.26).

import type { Schema } from '../../../api/client.ts';
import { AttachmentsDialog } from '../attachments/AttachmentsDialog.tsx';
import { PmapCopyDialog } from '../panels/PmapCopyDialog.tsx';
import type { Floating } from '../state/floating.ts';
import { NewNoteDialog, NoteDialog } from './NoteDialog.tsx';
import { NoteDeleteDialog, NoteReanchorDialog } from './NoteQuestions.tsx';

type Kind = 'note' | 'note-new' | 'note-delete' | 'note-reanchor' | 'attachments' | 'pmap-copy';

interface NoteFloatingProps {
  readonly map: Schema<'MapView'>;
  readonly floating: Extract<Floating, { readonly kind: Kind }>;
  readonly onClose: () => void;
}

export function NoteFloating({ map, floating, onClose }: NoteFloatingProps) {
  switch (floating.kind) {
    case 'note':
      return <NoteDialog key={`${floating.noteId} ${String(floating.editing === true)}`} map={map} noteId={floating.noteId} editing={floating.editing === true} at={floating.at} onClose={onClose} />;
    case 'note-new':
      return <NewNoteDialog map={map} anchor={floating.anchor} at={floating.at} onClose={onClose} />;
    case 'note-delete':
      return <NoteDeleteDialog map={map} noteId={floating.noteId} onClose={onClose} />;
    case 'note-reanchor':
      return <NoteReanchorDialog map={map} noteId={floating.noteId} onClose={onClose} />;
    case 'attachments':
      return <AttachmentsDialog map={map} onClose={onClose} />;
    case 'pmap-copy':
      return <PmapCopyDialog map={map} scope={floating.scope} onClose={onClose} />;
  }
}
