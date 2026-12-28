// CarriedNotes.tsx
// How many workshop notes a deletion takes away with its steps, its flows and the detailed maps under them, said before it is confirmed (3.6, lot 13, cadrage Q10); nothing when it takes none.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { notesCarried, notesOf } from '../model/notes.ts';
import type { MapEditor } from '../state/editor.ts';
import { useEditor } from '../state/EditorContext.tsx';

type MapView = Schema<'MapView'>;

/** The detailed maps of steps of a map. */
const detailsOf = (map: MapView, steps?: readonly string[]): string[] =>
  map.steps.filter((step) => steps === undefined || steps.includes(step.id)).flatMap((step) => (step.sub_map_id === null ? [] : [step.sub_map_id]));

/** The notes of detailed maps and of all those under them, each map read once whatever the host answers. */
async function notesUnder(editor: MapEditor, mapIds: readonly string[], signal: AbortSignal): Promise<number> {
  const read = new Set<string>();
  const countOf = async (mapId: string): Promise<number> => {
    if (read.has(mapId) || signal.aborted) return 0;
    read.add(mapId);
    const { map } = await editor.read(mapId, signal);
    const below = await Promise.all(detailsOf(map).map(countOf));
    return below.reduce((sum, count) => sum + count, notesOf(map).length);
  };
  const counts = await Promise.all(mapIds.map(countOf));
  return counts.reduce((sum, count) => sum + count, 0);
}

/** The notes of the detailed maps, read when the question opens: null while they are read, « unread » when one cannot be. */
function useNotesBelow(details: readonly string[]): number | null | 'unread' {
  const editor = useEditor();
  // The maps by their identifiers, as one value the effect compares.
  const key = JSON.stringify(details);
  const [read, setRead] = useState<{ readonly key: string; readonly count: number | 'unread' } | null>(null);
  useEffect(() => {
    const ids = JSON.parse(key) as string[];
    if (ids.length === 0) return undefined;
    const abort = new AbortController();
    notesUnder(editor, ids, abort.signal).then((count) => {
      if (!abort.signal.aborted) setRead({ key, count });
    }, () => {
      if (!abort.signal.aborted) setRead({ key, count: 'unread' });
    });
    return () => {
      abort.abort();
    };
  }, [editor, key]);
  if (details.length === 0) return 0;
  return read?.key === key ? read.count : null;
}

interface CarriedNotesProps {
  readonly map: MapView;
  readonly steps: readonly string[];
  readonly flows?: readonly string[];
  /** The step stays, only its detail goes. */
  readonly detailOnly?: boolean;
  /** Another way out of the question keeps the notes: the sentence names the one that takes them. */
  readonly withSteps?: boolean;
}

export function CarriedNotes({ map, steps, flows = [], detailOnly = false, withSteps = false }: CarriedNotesProps) {
  const { t } = useTranslation();
  const below = useNotesBelow(detailsOf(map, steps));
  const counted = typeof below === 'number';
  const count = (detailOnly ? 0 : notesCarried(map, steps, flows)) + (counted ? below : 0);
  if (count === 0 && below !== 'unread') return null;
  const text = count === 0 ? t('notes.carried_unread') : t(withSteps ? 'notes.carried_with_steps' : 'notes.carried', { count });
  return <p className="message-warning" data-testid="deletion-notes">{counted || count === 0 ? text : t('notes.at_least', { text })}</p>;
}
