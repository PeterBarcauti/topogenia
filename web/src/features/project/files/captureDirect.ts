// captureDirect.ts
// The direct way of the capture of a whiteboard: whether the AI provider of the settings reads a photo (asked of the host of the product when the dialog opens), the photos chosen and made ready in the page, their sending to that provider through the host as one stream of JSON lines, stopped by the person or by a silence too long, and the answer of the model given back as a text to read like one pasted. The page itself calls nothing but its host (capture directe, lot 13).

import i18next from 'i18next';
import { useEffect, useRef, useState } from 'react';
import type { Schema } from '../../../api/client.ts';
import { isApiError } from '../../../api/errors.ts';
import { send, sendStream, type RequestParts } from '../../../api/request.ts';
import { sentences } from '../../../shared/i18n/assembly.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { CLASSIFICATIONS } from '../classification.ts';
import { faultsOf } from './fileFaults.ts';
import { base64Of, prepareImage, type ImageEnv, type PhotoRefusal, type PhotoSize } from './captureImage.ts';
import { photoFaults, type QualityFault } from './photoQuality.ts';
import type { Sending } from './useSending.ts';

const ROUTE = '/api/assistant/capture';

/** The same two routes for a map open (3.7, lot B): the photo read to detail a step of it, judged by the role in its project and by the classification of that project. */
const MAP_ROUTE = '/api/maps/{id}/assistant/capture';

/** Where a reading is asked from a map: the map shown, and the step the answer will detail, which the host judges before anything leaves. */
export interface DirectPlace {
  readonly mapId: string;
  readonly stepId: string;
}

/** The route of a place and the values of its path: the capture of a new project without a place. */
const routeOf = (place: DirectPlace | undefined): { readonly route: string; readonly parts: Pick<RequestParts, 'path'> } =>
  (place === undefined ? { route: ROUTE, parts: {} } : { route: MAP_ROUTE, parts: { path: { id: place.mapId } } });

/** Asks the state of the direct way: the one of the map of a place, the one of a new project without a place. */
function askStatus(place: DirectPlace | undefined, signal: AbortSignal): Promise<unknown> {
  const { route, parts } = routeOf(place);
  return send('get', route, { ...parts, signal });
}

/** The longest silence of the stream, in milliseconds: the host writes a line every two seconds, so a stream silent that long is cut on the way. */
export const SILENCE_MAX = 60_000;

/**
 * The state of the direct way as the host gives it (`GET /api/assistant/capture`), every part read (`statusOf`):
 * `reason` says why the way is closed (`no_provider`, `no_images`, `classification_refused`), null when it is open;
 * `via_server` that the host runs in server mode, the photos going through it before they go to the provider;
 * `classification` the one of the project of the map, null for a project yet to create (3.7, lot B).
 */
export type DirectStatus = Readonly<Required<Schema<'AssistantCaptureStatusView'>>>;

/** A photo ready to send: its number in the dialog, what is sent of it, its address for the page to show it. The name of its file is not kept: it may say a place or a person, and never leaves the page. */
export interface Photo extends PhotoSize {
  readonly id: number;
  readonly blob: Blob;
  readonly url: string | null;
  /** What may spoil its reading, measured in the page: told before the sending, which it never holds. */
  readonly faults: readonly QualityFault[];
}

/** A file refused, by its name; `too_many` names none, `too_heavy` is a photo written heavier than the provider takes. */
export interface FileRefusal {
  readonly kind: PhotoRefusal | 'too_many' | 'too_heavy';
  readonly name: string;
}

/** How a sending ended when it gave no answer: a code of failure, or the message of a refusal of the host; the detail of the provider if any. */
export interface DirectFailure {
  readonly code: string | null;
  readonly message: string | null;
  readonly detail: string | null;
}

/** What the model does while the person waits. */
export interface DirectProgress {
  readonly phase: string;
  readonly characters: number;
  readonly seconds: number;
}

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? value as Record<string, unknown> : {});
const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** The state read from the reply of the host, each part as it can be read; a reply that is no state closes the way. */
export function statusOf(reply: unknown): DirectStatus {
  const read = record(reply);
  return {
    available: read.available === true, reason: text(read.reason), connector: text(read.connector) ?? 'none', model: text(read.model), region: text(read.region),
    max_images: count(read.max_images), image_bytes: count(read.image_bytes), total_bytes: count(read.total_bytes), max_output_tokens: count(read.max_output_tokens),
    via_server: read.via_server === true, classification: CLASSIFICATIONS.find((level) => level === read.classification) ?? null,
  };
}

/** A refusal of the host in its own words: its message, then the faults of a file it lists, each as the host writes it. */
const saidBy = (failure: unknown): string => sentences([messageOf(failure), ...faultsOf(failure).map((fault) => fault.message)], i18next.t);

const aborted = (): DOMException => new DOMException('Aborted', 'AbortError');

/** The answer of a sending: the text of the model, or its failure. */
type Outcome = { readonly text: string } | DirectFailure;

/**
 * One sending: the photos in base64 to the host, its stream read line by line. Ends at once when the person stops it,
 * whatever the request does then, and after {@link SILENCE_MAX} without a line; both abort the request itself.
 */
export async function sendPhotos(photos: readonly Photo[], control: AbortController, onProgress: (progress: DirectProgress) => void, place?: DirectPlace): Promise<Outcome> {
  // A neutral name, by the rank of the photo and the format it was written in: never the name of the file chosen.
  const files = await Promise.all(photos.map(async (photo, index) => ({ name: `photo-${String(index + 1)}.jpg`, data: await base64Of(photo.blob) })));
  // Kept in an object: what the lines and the watch write is read after the stream, where a variable would be thought unchanged.
  const heardSoFar: { outcome: Outcome | null; silent: boolean } = { outcome: null, silent: false };
  let watch: ReturnType<typeof setTimeout> | undefined;
  const heard = () => {
    clearTimeout(watch);
    watch = setTimeout(() => {
      heardSoFar.silent = true;
      control.abort();
    }, SILENCE_MAX);
  };
  const onLine = (line: unknown) => {
    heard();
    const event = record(line);
    if (event.type === 'reply') heardSoFar.outcome = { text: text(event.raw_text) ?? '' };
    else if (event.type === 'failure') heardSoFar.outcome = { code: text(event.failure) ?? 'other', message: null, detail: text(event.detail) };
    else if (event.type === 'progress')
      onProgress({ phase: text(event.phase) ?? 'waiting', characters: count(event.characters), seconds: Math.floor(count(event.elapsed_milliseconds) / 1000) });
  };
  const stopped = new Promise<never>((_, reject) => {
    if (control.signal.aborted) reject(aborted());
    control.signal.addEventListener('abort', () => { reject(aborted()); }, { once: true });
  });
  heard();
  try {
    const { route, parts } = routeOf(place);
    // From a map the step comes first, as the host reads it: it is judged before the photos are.
    const body = place === undefined ? { files } : { step_id: place.stepId, files };
    await Promise.race([sendStream(route, { ...parts, body, signal: control.signal }, onLine), stopped]);
    // A stream that ends without its reply nor its failure was cut on the way.
    return heardSoFar.outcome ?? { code: 'other', message: null, detail: null };
  } catch (failure) {
    if (heardSoFar.silent) return { code: 'unreachable', message: null, detail: null };
    if (control.signal.aborted) return { code: 'cancelled', message: null, detail: null };
    return { code: isApiError(failure) ? null : 'other', message: isApiError(failure) ? saidBy(failure) : null, detail: null };
  } finally {
    clearTimeout(watch);
  }
}

/** What the pane of the direct way reads and does. */
export interface Direct {
  /** `null` while the host is asked; then its state, or the message of its refusal. */
  readonly status: DirectStatus | null;
  readonly closed: string | null;
  readonly photos: readonly Photo[];
  readonly refusal: FileRefusal | null;
  readonly progress: DirectProgress | null;
  readonly failure: DirectFailure | null;
  /** The last sending gave an answer, now read by the dialog. */
  readonly received: boolean;
  readonly choose: (files: readonly File[]) => Promise<void>;
  readonly remove: (id: number) => void;
  readonly sendAll: () => Promise<void>;
  readonly stop: () => void;
}

const urlOf = (blob: Blob): string | null => (typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null);
const forget = (photo: Photo): void => {
  if (photo.url !== null) URL.revokeObjectURL(photo.url);
};

/** The files chosen, each made ready in its turn; the first refused stops the choice, and the photos past the bound of the host are not taken. */
async function readied(files: readonly File[], room: number, status: DirectStatus, env: ImageEnv | undefined, nextId: () => number):
Promise<{ readonly taken: Photo[]; readonly refusal: FileRefusal | null }> {
  const taken: Photo[] = [];
  for (const file of files) {
    if (taken.length >= room) return { taken, refusal: { kind: 'too_many', name: '' } };
    const result = await prepareImage(file, 'capture', env);
    if ('refusal' in result) return { taken, refusal: { kind: result.refusal, name: file.name } };
    // A photo written again heavier than the host takes is refused here, as the host would refuse it.
    if (status.image_bytes > 0 && result.blob.size > status.image_bytes) return { taken, refusal: { kind: 'too_heavy', name: file.name } };
    taken.push({ id: nextId(), blob: result.blob, width: result.width, height: result.height, url: urlOf(result.blob), faults: await photoFaults(result, env) });
  }
  return { taken, refusal: null };
}

/**
 * The direct way of a dialog: its state asked once, the photos chosen, the sending held by the dialog (`sending`), whose
 * answer goes to `onReply` with the photos it was read from, as they were sent: what the person chooses or takes away
 * afterwards is not what the answer says. A dialog taken away stops its sending and frees its photos. `place` is the
 * map and the step of a reading asked from a map; without it, the capture of a new project.
 */
export function useCaptureDirect(sending: Sending, onReply: (answer: string, photos: readonly Photo[]) => void, env?: ImageEnv, place?: DirectPlace): Direct {
  const { mapId, stepId }: Partial<DirectPlace> = place ?? {};
  const [status, setStatus] = useState<DirectStatus | null>(null);
  const [closed, setClosed] = useState<string | null>(null);
  const [photos, setPhotos] = useState<readonly Photo[]>([]);
  const [refusal, setRefusal] = useState<FileRefusal | null>(null);
  const [progress, setProgress] = useState<DirectProgress | null>(null);
  const [failure, setFailure] = useState<DirectFailure | null>(null);
  const [received, setReceived] = useState(false);
  const running = useRef<AbortController | null>(null);
  const kept = useRef<readonly Photo[]>([]);
  const ids = useRef(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const asked = new AbortController();
    askStatus(mapId === undefined || stepId === undefined ? undefined : { mapId, stepId }, asked.signal).then(
      (reply) => { setStatus(statusOf(reply)); },
      (refused: unknown) => {
        if (!asked.signal.aborted) setClosed(messageOf(refused));
      },
    );
    return () => {
      alive.current = false;
      asked.abort();
      running.current?.abort();
      kept.current.forEach(forget);
    };
  }, [mapId, stepId]);

  const keep = (next: readonly Photo[]) => {
    kept.current = next;
    setPhotos(next);
  };
  const choose: Direct['choose'] = async (files) => {
    if (status === null || sending.sending || files.length === 0) return;
    setRefusal(null);
    setFailure(null);
    setReceived(false);
    const { taken, refusal: refused } = await readied(files, status.max_images - kept.current.length, status, env, () => (ids.current += 1));
    if (!alive.current) {
      taken.forEach(forget);
      return;
    }
    keep([...kept.current, ...taken]);
    setRefusal(refused);
  };
  const remove: Direct['remove'] = (id) => {
    if (sending.sending) return;
    kept.current.filter((photo) => photo.id === id).forEach(forget);
    keep(kept.current.filter((photo) => photo.id !== id));
    setRefusal(null);
  };
  const sendAll: Direct['sendAll'] = async () => {
    const sent = kept.current;
    // `running` is read at once: a second click before the page is drawn again must not take the place of the request under way, which « Annuler l'envoi » cuts.
    if (sent.length === 0 || sending.sending || running.current !== null) return;
    const control = new AbortController();
    running.current = control;
    setFailure(null);
    setReceived(false);
    setProgress({ phase: 'waiting', characters: 0, seconds: 0 });
    await sending.send(() => sendPhotos(sent, control, (told) => {
      if (alive.current) setProgress(told);
    }, place), (outcome) => {
      setProgress(null);
      if ('text' in outcome) {
        setReceived(true);
        onReply(outcome.text, sent);
      } else setFailure(outcome);
    }, () => {
      setProgress(null);
      setFailure({ code: 'other', message: null, detail: null });
    });
    if (running.current === control) running.current = null;
  };
  const stop = () => { running.current?.abort(); };
  return { status, closed, photos, refusal, progress, failure, received, choose, remove, sendAll, stop };
}
