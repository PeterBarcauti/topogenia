// detailPhotoForm.ts
// The state of « Détailler depuis une photo » (3.7, lot B): the answer read in the page, by the direct way with the photos it was read from, or pasted by hand without any; the preview of the host asked a little after an answer without fault; the photos kept on option; the writing in one operation, a refusal that keeps the reading and the photos, a stale preview read again, then the way to the new detail, which is never the map the editor shows.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schema } from '../../../api/client.ts';
import { isApiError } from '../../../api/errors.ts';
import { useConfiguredLanguages } from '../../../app/profile/ProfileProvider.tsx';
import { paths } from '../../../app/router.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { useShortcutLabel } from '../../../shared/ui/useShortcutLabel.ts';
import type { Photo } from '../../project/files/captureDirect.ts';
import { base64Of } from '../../project/files/captureImage.ts';
import { readCapture, type CaptureReading } from '../../project/files/captureResponse.ts';
import { faultsOf, type FileFault } from '../../project/files/fileFaults.ts';
import { useSending } from '../../project/files/useSending.ts';
import type { MapEditor } from '../state/editor.ts';
import { PREVIEW_DELAY } from './insertPmapForm.ts';
import { askPreview, writeDetail, type PhotoDetailBody, type PhotoDetailPreview, type PhotoDetailReply } from './photoDetailContract.ts';

/** A refusal shown in the dialog: its message, the faults of the file it lists, and whether it is the photos that are refused. */
export interface PhotoDetailError {
  readonly message: string;
  readonly faults: FileFault[];
  readonly photos: boolean;
}

/** The refusals of the writing that are about the photos joined, not about the file: the detail can be filled without them. */
const PHOTO_REFUSALS: readonly string[] = ['PIECE_FORMAT', 'PIECE_TROP_GROSSE', 'PIECES_LIMITE', 'PIECES_VOLUME', 'PIECE_METADONNEES', 'IA_FICHIER_ILLISIBLE', 'REQUETE_TROP_GROSSE'];

const errorOf = (failure: unknown, withPhotos: boolean): PhotoDetailError => ({
  message: messageOf(failure), faults: faultsOf(failure),
  photos: withPhotos && isApiError(failure) && (PHOTO_REFUSALS.includes(failure.code) || failure.status === 413),
});

interface PreviewRead {
  readonly key: string;
  readonly preview: PhotoDetailPreview | null;
  readonly error: PhotoDetailError | null;
}

/**
 * The file read by the host a little after its last change: what it would write under the step, or why it is refused. A
 * reply is kept with the text and the round it answers, so that a reply to an older text, or to the map as it was before
 * it was read again, is never shown; a request left behind is given up.
 */
function usePhotoPreview(stepId: string, content: string | null, round: number) {
  const key = `${String(round)}\u0000${content ?? ''}`;
  const [read, setRead] = useState<PreviewRead | null>(null);
  useEffect(() => {
    if (content === null) return undefined;
    const asked = new AbortController();
    const timer = window.setTimeout(() => {
      askPreview(stepId, content, asked.signal)
        .then((preview) => {
          if (!asked.signal.aborted) setRead({ key, preview, error: null });
        })
        .catch((failure: unknown) => {
          if (!asked.signal.aborted) setRead({ key, preview: null, error: errorOf(failure, false) });
        });
    }, PREVIEW_DELAY);
    return () => {
      asked.abort();
      window.clearTimeout(timer);
    };
  }, [stepId, content, round, key]);
  const answered = read !== null && read.key === key && content !== null;
  return { preview: answered ? read.preview : null, error: answered ? read.error : null };
}

/** The answer of the dialog, its reading in the page, and the photos it was read from: none for an answer the person pasted or changed. */
interface Answer {
  readonly answer: string;
  readonly reading: CaptureReading | null;
  readonly direct: boolean;
  readonly photos: readonly Photo[];
}

const EMPTY: Answer = { answer: '', reading: null, direct: false, photos: [] };

/** What is replaced, whole: a detail absent or empty holds nothing. */
export const replacedCount = (preview: PhotoDetailPreview): number => preview.replaced.maps + preview.replaced.steps + preview.replaced.notes + preview.replaced.images;

/** Sends the writing in the turn of the editor, and gives its reply or throws its refusal. */
async function write(editor: MapEditor, stepId: string, body: PhotoDetailBody, version: number): Promise<PhotoDetailReply> {
  const held: { reply: PhotoDetailReply | null; refused: unknown } = { reply: null, refused: null };
  // The reply is kept here and never given to the editor, which would read the map shown again: from inside the former
  // detail, that map has just been deleted. The page goes to the new detail instead.
  await editor.write(async () => {
    try {
      held.reply = await writeDetail(stepId, body, version);
    } catch (caught) {
      held.refused = caught ?? new Error();
    }
    return null;
  });
  if (held.reply === null) throw held.refused;
  return held.reply;
}

/** The refusals that tell the project is no longer the one the preview read, whatever its structure version. */
const STALE: readonly (readonly [number, string])[] = [[409, 'CONFLIT_VERSION'], [404, 'INTROUVABLE'], [403, 'ACCES_REFUSE'], [403, 'INSERTION_PROJET_PLUS_STRICT']];

/**
 * A refusal that tells the project changed since the preview: its version moved (409); the step is gone (404), which the
 * host judges before the version and so never answers as a conflict; the role of the person was taken away, or the
 * project the file names made stricter than this one (403), which move no structure version at all. The preview asked
 * again refuses alike, and holds the button.
 */
const changedSince = (refused: unknown): boolean =>
  isApiError(refused) && STALE.some(([status, code]) => refused.status === status && refused.code === code);

/** The refusals that are no verdict: the session ended, the host was too long or too busy; a failure of the exchange has no status of a refusal. */
const PASSING: readonly number[] = [401, 408, 429];

/**
 * A refusal the same click would get again: the host judged the file and refuses it for a reason the preview does not
 * read (a rule only the writing meets, as the notes a project may hold), neither a breakdown nor a session ended.
 */
const settled = (refused: unknown): boolean => isApiError(refused) && refused.status >= 400 && refused.status < 500 && !PASSING.includes(refused.status);

/** After the writing: the line that says how to undo, the notice of a map deeper than advised, then the new detail opened. */
function useWritten(editor: MapEditor, onClose: () => void) {
  const { t } = useTranslation();
  const shortcut = useShortcutLabel();
  return (reply: PhotoDetailReply, preview: PhotoDetailPreview) => {
    editor.notify(t('photo_detail.done', { steps: preview.steps, up: shortcut('Alt+ArrowUp'), undo: shortcut('Ctrl+Z') }), 'success');
    // The level of the new detail is read on the map of the step, which the reply gives: the map shown may be the former detail, one level lower.
    const above: Schema<'MapView'> | null = reply.map;
    if (above !== null && reply.warnings.includes('PROFONDEUR_DEPASSEE')) editor.notify(t('map.depth', { level: above.depth + 1, max: above.recommended_depth }));
    onClose();
    const detail = reply.ids[0] ?? above?.id;
    if (detail !== undefined) editor.navigate(paths.map(detail));
  };
}

/** The whole state of the dialog, and what it does: take an answer, keep or leave its photos, fill the detail. */
export function usePhotoDetailForm(editor: MapEditor, stepId: string, onClose: () => void) {
  const configured = useConfiguredLanguages();
  const [{ answer, reading, direct, photos }, setAnswer] = useState<Answer>(EMPTY);
  const [keep, setKeep] = useState(true);
  const [round, setRound] = useState(0);
  const [failure, setFailure] = useState<{ readonly content: string | null; readonly error: PhotoDetailError; readonly final: boolean } | null>(null);
  const sent = useSending();
  const written = useWritten(editor, onClose);
  // Only an answer read without fault is asked of the host: the file found in it, without the words around.
  const content = reading?.json ?? null;
  const read = usePhotoPreview(stepId, content, round);
  const preview = read.preview;
  // The photos of the reading whose answer is shown: frozen when the answer came, whatever is chosen or taken away afterwards.
  const kept = direct ? photos : [];

  // `read` are the photos the direct way read the answer from; a text the person then types or pastes is theirs, and has none.
  const paste = (text: string, from?: readonly Photo[]) => {
    setAnswer({ answer: text, reading: text.trim() === '' ? null : readCapture(text, configured), direct: from !== undefined, photos: from ?? [] });
    setFailure(null);
  };
  const submit = async () => {
    if (preview === null || content === null) return;
    setFailure(null);
    const joined = keep ? kept : [];
    await sent.send(async () => {
      const body: PhotoDetailBody = joined.length === 0 ? { content } : { content, photos: await Promise.all(joined.map(async (photo) => ({ data: await base64Of(photo.blob) }))) };
      return write(editor, stepId, body, preview.structure_version);
    }, (reply) => { written(reply, preview); }, (refused) => {
      const error = errorOf(refused, joined.length > 0);
      // Final for this answer unless the photos are what is refused (the box is left to untick) or the preview is asked again (it judges).
      setFailure({ content, error, final: settled(refused) && !error.photos && !changedSince(refused) });
      // The project changed since the preview: the map is read again and the preview asked again, the reading and the photos kept.
      if (changedSince(refused)) {
        void editor.reload();
        setRound((value) => value + 1);
      }
    });
  };
  // The refusal of the preview comes first: asked again after a stale writing, it says the true reason (the step deleted, a
  // frame opened meanwhile) before a button it holds. Else a refusal of the writing stays until the answer changes.
  const refusal = failure !== null && failure.content === content ? failure : null;
  const error = read.error ?? refusal?.error ?? null;
  // A final refusal holds the button for the answer it judged: the same click would get it again, and its reason stays read.
  const ready = !sent.sending && preview !== null && refusal?.final !== true;
  return { answer, reading, direct, photos: kept, keep, preview, error, sent, sending: sent.sending, ready, paste, setKeep, submit };
}
