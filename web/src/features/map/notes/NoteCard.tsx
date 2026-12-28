// NoteCard.tsx
// The card of a workshop note, on the canvas and in the header of the map (3.6, lot 13, task 13.26): one button that opens the note, its text cut to two lines, its menu, its keys while it has the focus, its mark while a result of the search leads to it.

import { useRef, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useKeyLayer } from '../../../shared/keyboard/KeyboardContext.tsx';
import type { Schema } from '../../../api/client.ts';
import type { Point } from '../model/geometry/grid.ts';
import { anchorName, noteShown } from '../model/noteTexts.ts';
import { anchorOf, type MapNote } from '../model/notes.ts';
import { runMapCommand, useEditor, useMapLanguage } from '../state/EditorContext.tsx';
import { NoteText } from './NoteText.tsx';
import { ReviewBadge } from './ReviewBadge.tsx';
import { useSoughtNote } from './useSoughtNote.ts';

/** The gestures of the mouse on a card of the canvas; a card of the header has none. */
export interface CardGestures {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLElement>) => void;
  /** Whether the click that comes ends a drag, asked once: it then opens nothing. */
  readonly endsDrag: () => boolean;
}

/** An arrow pressed on a card, and its release, for a card that moves. */
export interface CardArrows {
  readonly press: (step: Point) => void;
  readonly release: () => void;
  readonly cancel: () => boolean;
}

interface NoteCardProps {
  readonly map: Schema<'MapView'>;
  readonly note: MapNote;
  readonly className: string;
  readonly style?: CSSProperties | undefined;
  readonly gestures?: CardGestures | undefined;
  readonly arrows?: CardArrows | undefined;
}

/** The step of an arrow, in units of the drawing: fine, or by a larger one with Shift. */
const FINE = 10;
const LARGE = 40;
const ARROWS: Readonly<Record<string, Point>> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

/** The keys of the card that has the focus, asked before those of the canvas: a key pressed on a note never acts on a step. */
function useCardKeys(note: MapNote, card: { readonly current: HTMLElement | null }, arrows: CardArrows | undefined, at: () => Point) {
  const editor = useEditor();
  const run = (id: string) => runMapCommand(editor, id, { kind: 'note', noteId: note.id, at: at() });
  useKeyLayer('panel', (event, chord) => {
    if (card.current === null || document.activeElement !== card.current) return false;
    const way = ARROWS[event.key];
    if (way !== undefined && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.type === 'keyup') arrows?.release();
      else arrows?.press({ x: way.x * (event.shiftKey ? LARGE : FINE), y: way.y * (event.shiftKey ? LARGE : FINE) });
      return true;
    }
    if (event.type !== 'keydown') return false;
    if (chord === 'Escape') return arrows?.cancel() === true;
    const id = chord === 'F2' ? 'note.edit' : chord === 'Delete' || chord === 'Backspace' ? 'note.delete' : null;
    if (id !== null) run(id);
    return id !== null;
  });
}

export function NoteCard({ map, note, className, style, gestures, arrows }: NoteCardProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const language = useMapLanguage();
  const card = useRef<HTMLButtonElement>(null);
  const corner = (): Point => {
    const box = card.current?.getBoundingClientRect();
    return { x: box?.left ?? 0, y: box?.bottom ?? 0 };
  };
  useCardKeys(note, card, arrows, corner);
  const sought = useSoughtNote(note.id) !== null;
  const menu = (at: Point) => {
    editor.floating.getState().open({ kind: 'menu', target: { kind: 'note', noteId: note.id, at }, at });
  };
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    // The key of the menu gives no point: the menu opens under the card.
    menu(event.clientX === 0 && event.clientY === 0 ? corner() : { x: event.clientX, y: event.clientY });
  };
  const open = (event: MouseEvent) => {
    // A click of the keyboard (`detail` 0: Enter, Space, a screen reader) ends no drag: never swallowed.
    if (gestures?.endsDrag() !== true || event.detail === 0) editor.floating.getState().open({ kind: 'note', noteId: note.id, at: corner() });
  };
  // The steps chosen are given up with the focus: what is typed or deleted from here is not theirs.
  const onFocus = () => {
    const { selection } = editor.store.getState();
    if (selection.steps.length + selection.flows.length > 0) editor.store.setState({ selection: { steps: [], flows: [] } });
  };
  const { text } = noteShown(note, language);
  return (
    <button ref={card} type="button" className={`${className} nodrag nopan`} style={style} title={text} data-testid="note-card" data-note-id={note.id}
      aria-label={t('notes.card', { text, object: anchorName(map, anchorOf(note), language, t) })} aria-haspopup="dialog" aria-current={sought ? 'true' : undefined}
      onClick={open} onContextMenu={onContextMenu} onFocus={onFocus} onBlur={arrows?.release}
      onPointerDown={gestures?.onPointerDown} onPointerMove={gestures?.onPointerMove} onPointerUp={gestures?.onPointerUp} onPointerCancel={gestures?.onPointerCancel}>
      <NoteText note={note} className="note-card-text" />
      {note.needs_review && <ReviewBadge testId="note-review" />}
    </button>
  );
}
