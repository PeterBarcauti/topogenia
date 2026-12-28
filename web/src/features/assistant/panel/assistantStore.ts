// assistantStore.ts
// The thread of the panel of the assistant: its state for the map, the turns asked and answered, the files joined, the exchange read as a stream, the prompt copied and the reply pasted, the copy and paste taken when no model is called any more, a request aimed at the notes of a step past the gate of its sheet; kept by the page only, never in the browser nor the host (spec 3.0 sections 3.1-8, 3.4, 5; lot 4; ADR 142, ADR 144).

import { createStore, type StoreApi } from 'zustand/vanilla';
import { api, type Schema } from '../../../api/client.ts';
import { isApiError } from '../../../api/errors.ts';
import { sendStream } from '../../../api/request.ts';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import type { Notifier } from '../../../shared/ui/toasts.ts';
import type { SheetGate } from '../../map/state/sheetMarks.ts';
import type { FileBounds, FileLabel, JoinedFile } from './attachments.ts';

export type Intent = 'free' | 'create' | 'modify' | 'analyze' | 'ask' | 'translate' | 'report' | 'summaries' | 'comments' | 'notes';

/**
 * A translation of the whole process by the assistant (ADR 083): the language asked, and the root map it is asked on,
 * whose preview and application take only the translations into that language.
 */
export interface Translation {
  readonly language: string;
  readonly mapId: string;
}

/**
 * The summaries of maps asked of the assistant (plan 3.1, lot R), on the root map: the maps named, none for every map
 * without a summary or whose summary is stale.
 */
export interface SummaryAim {
  readonly mapId: string;
  readonly maps: readonly string[];
}

/**
 * The notes of a step to sort into the sections of its sheet (ADR 143 point 1, ADR 144 point 2): the map of the step and
 * the step, taken at the click, never the selection nor the map open later; once the prompt is copied, the version of the
 * sheet the host read with it, given back with the reply pasted.
 */
export interface SheetNotesAim {
  readonly mapId: string;
  readonly stepId: string;
  readonly version?: number | null | undefined;
}

/** What an exchange aims at besides the map open: a translation, summaries, or the notes of a step. */
export type Aim = Translation | SummaryAim | SheetNotesAim;

/** The translation an aim is, if it is one. */
export const translationOf = (aim: Aim | undefined): Translation | undefined => (aim !== undefined && 'language' in aim ? aim : undefined);

/** The sheet an aim names, if it names one. */
const sheetAimOf = (aim: Aim | undefined): SheetNotesAim | undefined => (aim !== undefined && 'stepId' in aim ? aim : undefined);
export type AssistantStatus = Schema<'AssistantStatusView'>;
export type AssistantReply = Schema<'AssistantReplyView'>;
export type AssistantDestination = Schema<'AssistantDestinationView'>;
type AssistantEvent = Schema<'AssistantEvent'>;
type AssistantCost = Schema<'AssistantCostView'>;

/** A request of the person, as it was sent. */
export interface RequestTurn {
  readonly kind: 'request';
  readonly id: number;
  readonly intent: Intent;
  readonly text: string;
  readonly selection: readonly string[];
  readonly files: readonly FileLabel[];
  readonly translation?: Translation | undefined;
}

/** The model at work: its phase, the last line of its thinking, the characters written, the time since the request. */
export interface ProgressTurn {
  readonly kind: 'progress';
  readonly id: number;
  readonly phase: string;
  readonly thought: string | null;
  readonly characters: number;
  readonly elapsed: number;
  readonly destination: AssistantDestination | null;
}

export interface ReplyTurn {
  readonly kind: 'reply';
  readonly id: number;
  readonly reply: AssistantReply;
  readonly cost: AssistantCost | null;
  readonly elapsed: number;
  /** The reply came from the AI of the person, pasted (the copy and paste). */
  readonly pasted: boolean;
  /** The translation asked, whose proposal takes only the translations into its language (ADR 083). */
  readonly translation?: Translation | undefined;
}

/** An exchange that failed: the code of the failure of the provider or of the reply, or the message of a refusal of the host. */
export interface FailureTurn {
  readonly kind: 'failure';
  readonly id: number;
  /** The practice asked, which says whether a reply refused for its form was refused for the role of the person. */
  readonly intent: Intent;
  readonly failure: string;
  readonly detail: string | null;
  readonly message: string | null;
  readonly retry: { readonly intent: Intent; readonly text: string; readonly files: readonly JoinedFile[]; readonly translation?: Aim | undefined } | null;
}

/** The prompt copied for the AI of the person (the copy and paste): the panel then waits for its reply, pasted. */
export interface CopiedTurn {
  readonly kind: 'copied';
  readonly id: number;
  readonly intent: Intent;
  readonly text: string;
  readonly copied: boolean;
  readonly prompt: string;
  readonly files: readonly JoinedFile[];
  /** The aim of the request copied, given back with the reply pasted. */
  readonly translation?: Aim | undefined;
  /** The request was sent to a model and went by copy and paste, no model being called any more (ADR 142 point 3). */
  readonly switched: boolean;
}

export type Turn = RequestTurn | ProgressTurn | ReplyTurn | FailureTurn | CopiedTurn;

/** A former turn given back to the model: the request, the JSON it replied, the files joined to the request (sent again at their place). */
interface HistoryTurn {
  readonly request: string;
  readonly reply: string;
  readonly files: readonly JoinedFile[];
}

/**
 * What the panel acts on: the map open (none for a project yet to create, from the home page) and the codes selected on
 * it; on a map, the gate of a sheet that a request aimed at a sheet passes first, and where it says why it stopped (ADR
 * 144 points 3 and 4). Without a gate, the home page, nothing aims at a sheet.
 */
export interface AssistantTarget {
  readonly mapId: () => string | null;
  readonly selection: () => readonly string[];
  readonly sheetReady?: ((stepId: string) => Promise<SheetGate>) | undefined;
  readonly notify?: Notifier | undefined;
}

/** The longest request, in characters, as the host bounds it. */
export const REQUEST_MAX = 100_000;

/** The most former turns given back, as the host bounds them; the oldest are left out beyond. */
const TURNS_MAX = 40;

export interface AssistantState {
  /** The panel is shown (the map); the thread lives on while it is closed, with the editor of the map. */
  readonly open: boolean;
  readonly status: AssistantStatus | null;
  readonly statusError: unknown;
  readonly turns: readonly Turn[];
  readonly history: readonly HistoryTurn[];
  readonly running: boolean;
  readonly draft: string;
  /** The practice of the tile chosen, until the request is sent or the chip removed. */
  readonly intent: Intent | null;
  /** The pill of the selection was removed: the codes selected are not sent. */
  readonly selectionDropped: boolean;
  /** The files joined to the next request, kept by the page until it is sent. */
  readonly files: readonly JoinedFile[];
  /** The bounds of the files of the connector, from the state of the panel or the settings on the home page; null before them. */
  readonly bounds: FileBounds | null;
  readonly setBounds: (bounds: FileBounds | null) => void;
  readonly addFiles: (files: readonly Omit<JoinedFile, 'id'>[]) => void;
  readonly removeFile: (id: number) => void;
  /** A model called by the host, or the prompt copied for the AI of the person; from the state of the panel, or the settings on the home page. */
  readonly mode: 'model' | 'copy_paste';
  readonly setMode: (mode: 'model' | 'copy_paste') => void;
  readonly setOpen: (open: boolean) => void;
  readonly loadStatus: () => Promise<void>;
  readonly setDraft: (draft: string) => void;
  readonly choose: (intent: Intent, example: string) => void;
  readonly clearIntent: () => void;
  readonly dropSelection: (dropped: boolean) => void;
  /** Sends the request of the field with its files (or the text given, with the files given), to the model or, without a model, copies its prompt. */
  readonly send: (text?: string, intent?: Intent, files?: readonly JoinedFile[], aim?: Aim) => Promise<void>;
  readonly stop: () => void;
  /** A new thread: the turns and the history forgotten, nothing kept anywhere. */
  readonly restart: () => void;
  /** Reads the reply pasted from the AI of the person, for the prompt copied of a turn. */
  readonly paste: (turnId: number, reply: string) => Promise<void>;
  /**
   * What became of the proposal of each turn on the map, applied or put aside: kept with the thread, so that a card shown
   * again (the panel closed then opened) does not offer it again (audit 5.5).
   */
  readonly outcomes: Readonly<Record<number, ProposalOutcome>>;
  readonly settle: (turnId: number, outcome: ProposalOutcome) => void;
  /**
   * How many summaries of each turn were saved: kept with the thread, so that a card shown again does not offer to save
   * them once more with the versions they replaced (CONFLIT_VERSION, audit 3.1 V2 5.3).
   */
  readonly summariesSaved: Readonly<Record<number, number>>;
  readonly keepSummaries: (turnId: number, count: number) => void;
  /** How many comments of presentation of each turn were saved (F-130), kept with the thread as the summaries saved. */
  readonly commentsSaved: Readonly<Record<number, number>>;
  readonly keepComments: (turnId: number, count: number) => void;
}

/** A proposal applied on the map, or put aside. */
export type ProposalOutcome = 'applied' | 'dismissed';

/** What the steps of an exchange share: the state, the turns written, the body of a request, the numbers of the turns, the call that runs. */
interface Kit {
  readonly get: () => AssistantState;
  readonly set: (partial: Partial<AssistantState>) => void;
  readonly target: AssistantTarget;
  readonly next: () => number;
  readonly calls: { running: AbortController | null };
}

const push = (kit: Kit, turn: Turn) => {
  kit.set({ turns: [...kit.get().turns, turn] });
};

const replace = (kit: Kit, id: number, turn: Turn) => {
  kit.set({ turns: kit.get().turns.map((candidate) => (candidate.id === id ? turn : candidate)) });
};

const wire = (file: JoinedFile) => ({ name: file.name, data: file.data });

/** The body of a request: the practice, the text, the codes selected unless the pill was removed, the former turns with their files, the files of the request. */
const bodyOf = (kit: Kit, intent: Intent, text: string, files: readonly JoinedFile[], aim?: Aim) => ({
  intent, request: text, selection: kit.get().selectionDropped || aim !== undefined ? [] : [...kit.target.selection()],
  history: kit.get().history.slice(-TURNS_MAX).map((turn) => ({ request: turn.request, reply: turn.reply, files: turn.files.map(wire) })),
  files: files.map(wire),
  ...aimed(aim),
});

/** What the body of a request says of its aim: the language of a translation, the maps of summaries, the step of notes. */
function aimed(aim: Aim | undefined) {
  if (aim === undefined) return {};
  if ('language' in aim) return { language: aim.language };
  return 'stepId' in aim ? { step: aim.stepId } : { maps: [...aim.maps] };
}

/**
 * The gate of the sheet a request aims at (ADR 144 point 4), before anything enters the thread: the panel busy from the
 * entry, free again by the `finally` whatever happens; the writes of the sheets waited for, then the mark of the step read.
 * Writes that fail: nothing sent nor read, no turn added, a notification says it, the turns already there keep their
 * buttons. A marked step: nothing sent nor read, a turn of failure without « Réessayer » says to reopen the sheet. True when
 * the request may go.
 */
async function passGate(kit: Kit, aim: SheetNotesAim): Promise<boolean> {
  kit.set({ running: true });
  let gate: SheetGate;
  try {
    gate = kit.target.sheetReady === undefined ? 'ready' : await kit.target.sheetReady(aim.stepId);
  } catch {
    // A gate that could not tell is a gate closed: nothing leaves on writes that may be lost.
    gate = 'unsaved';
  } finally {
    kit.set({ running: false });
  }
  if (gate === 'unsaved') kit.target.notify?.(i18next.t('assistant.panel.failures.sheet_unsaved'), 'error');
  if (gate === 'lost') push(kit, { kind: 'failure', id: kit.next(), intent: 'notes', failure: 'sheet_lost', detail: null, message: null, retry: null });
  return gate === 'ready';
}

const remember = (kit: Kit, request: string, reply: AssistantReply, files: readonly JoinedFile[]) => {
  kit.set({ history: [...kit.get().history, { request, reply: reply.raw, files }].slice(-TURNS_MAX) });
};

/** Every file of the conversation: those of the former turns, then those joined to the next request; the bounds count them together. */
export const threadFiles = (state: Pick<AssistantState, 'history' | 'files'>): readonly JoinedFile[] => [...state.history.flatMap((turn) => turn.files), ...state.files];

/** The refusal of the host when no model is called any more: the request then goes by copy and paste (ADR 142 point 3). */
const NO_MODEL = 'IA_INDISPONIBLE';

/**
 * Whether the start of an exchange tells another place of the data than the state read: another connector, model, region
 * or classification. The scope and the map are left aside: a translation asked on a detailed map goes to the root map
 * (ADR 142 point 2).
 */
function elsewhere(read: AssistantDestination | undefined, started: AssistantDestination | null | undefined): boolean {
  if (read === undefined || started === null || started === undefined) return false;
  return read.connector !== started.connector || read.model !== started.model || read.region !== started.region || read.classification !== started.classification;
}

/** The progress turn moved on by a line of the stream. */
function progressed(progress: ProgressTurn, event: AssistantEvent): ProgressTurn {
  if (event.type === 'started') return { ...progress, destination: event.destination ?? null };
  return {
    ...progress, phase: event.phase ?? progress.phase, thought: event.thought ?? progress.thought, characters: event.characters ?? progress.characters,
    elapsed: event.elapsed_milliseconds ?? progress.elapsed,
  };
}

/**
 * Sends a request to the model and reads its reply as a stream: the progress turn becomes the reply, or the failure; a
 * start toward another place than the state read reads the state again; a refusal because no model is called any more
 * sends the same request by copy and paste (ADR 142 points 2 and 3).
 */
async function exchange(kit: Kit, intent: Intent, text: string, files: readonly JoinedFile[], aim?: Aim): Promise<void> {
  const mapId = aim?.mapId ?? kit.target.mapId();
  const translation = translationOf(aim);
  const controller = new AbortController();
  kit.calls.running = controller;
  const id = kit.next();
  let progress: ProgressTurn = { kind: 'progress', id, phase: 'waiting', thought: null, characters: 0, elapsed: 0, destination: null };
  const end = { reached: false };
  push(kit, progress);
  kit.set({ running: true });
  const failed = (failure: string, message: string | null, detail: string | null = null) => {
    end.reached = true;
    replace(kit, id, { kind: 'failure', id, intent, failure, detail, message, retry: { intent, text, files, translation: aim } });
  };
  const onLine = (line: unknown) => {
    const event = line as AssistantEvent;
    if (event.type === 'reply' && event.reply) {
      end.reached = true;
      replace(kit, id, { kind: 'reply', id, reply: event.reply, cost: event.cost ?? null, elapsed: event.elapsed_milliseconds ?? progress.elapsed, pasted: false, translation });
      remember(kit, text, event.reply, files);
    } else if (event.type === 'failure') failed(event.failure ?? 'other', null, event.detail ?? null);
    else {
      if (event.type === 'started' && elsewhere(kit.get().status?.destination, event.destination)) void kit.get().loadStatus();
      progress = progressed(progress, event);
      replace(kit, id, progress);
    }
  };
  try {
    const route = mapId === null ? '/api/assistant/exchanges' : `/api/maps/${mapId}/assistant/exchanges`;
    await sendStream(route, { body: bodyOf(kit, intent, text, files, aim), signal: controller.signal }, onLine);
    // A stream that ends without its reply or its failure was cut on the way.
    if (!end.reached) failed('other', null);
  } catch (failure) {
    if (controller.signal.aborted) failed('cancelled', null);
    else if (isApiError(failure, NO_MODEL)) await switchToCopy(kit, id, intent, text, files, aim);
    else failed(isApiError(failure) ? failure.code : 'other', messageOf(failure));
  } finally {
    if (kit.calls.running === controller) kit.calls.running = null;
    kit.set({ running: false });
  }
}

/**
 * No model called any more (ADR 142 point 3): the copy and paste from now on, the state read again when there is a map,
 * then the prompt of the same request copied in place of its waiting turn. A refusal of the prompt itself is told as a
 * failure, never tried again.
 */
async function switchToCopy(kit: Kit, waiting: number, intent: Intent, text: string, files: readonly JoinedFile[], aim?: Aim): Promise<void> {
  kit.set({ mode: 'copy_paste' });
  void kit.get().loadStatus();
  await copyPrompt(kit, intent, text, files, aim, waiting);
}

/**
 * Without a model, the whole prompt of the request copied for the AI of the person, then its reply awaited. Given the
 * waiting turn of a request refused because no model is called any more, the copy takes its place and says so.
 */
async function copyPrompt(kit: Kit, intent: Intent, text: string, files: readonly JoinedFile[], aim?: Aim, waiting?: number): Promise<void> {
  const mapId = aim?.mapId ?? kit.target.mapId();
  const id = waiting ?? kit.next();
  const place = (turn: Turn) => {
    if (waiting === undefined) push(kit, turn);
    else replace(kit, waiting, turn);
  };
  kit.set({ running: true });
  try {
    const body = bodyOf(kit, intent, text, files, aim);
    const reply = mapId === null
      ? await api.post('/api/assistant/prompt', { body })
      : await api.post('/api/maps/{id}/assistant/prompt', { path: { id: mapId }, body });
    let copied = false;
    try {
      await navigator.clipboard.writeText(reply.prompt);
      copied = true;
    } catch {
      // The page may not write the clipboard (a browser that refuses): the prompt is copied by its button.
    }
    // The notes of a step: the version of the sheet read with this prompt, given back with its reply (ADR 144 point 2).
    const sheet = sheetAimOf(aim);
    const kept = sheet === undefined ? aim : { ...sheet, version: reply.sheet_version };
    place({ kind: 'copied', id, intent, text, copied, prompt: reply.prompt, files, translation: kept, switched: waiting !== undefined });
  } catch (failure) {
    place({ kind: 'failure', id, intent, failure: isApiError(failure) ? failure.code : 'other', detail: null, message: messageOf(failure), retry: { intent, text, files, translation: aim } });
  } finally {
    kit.set({ running: false });
  }
}

/** The reply of the AI of the person, pasted for a prompt copied, read by the host as the reply of a model. */
async function readPasted(kit: Kit, turnId: number, pasted: string): Promise<void> {
  const turn = kit.get().turns.find((candidate): candidate is CopiedTurn => candidate.id === turnId && candidate.kind === 'copied');
  if (turn === undefined || pasted.trim() === '') return;
  // The notes of a step: the gate of its sheet first, the version of the prompt copied sent back (ADR 144 points 2 and 4).
  const sheet = sheetAimOf(turn.translation);
  if (sheet !== undefined && (kit.get().running || !(await passGate(kit, sheet)))) return;
  const mapId = turn.translation?.mapId ?? kit.target.mapId();
  kit.set({ running: true });
  // The files stay in the AI of the person: the host reads the reply pasted, not them again.
  const asked = bodyOf(kit, turn.intent, turn.text, [], turn.translation);
  const body = {
    intent: asked.intent, request: asked.request, selection: asked.selection, history: asked.history.map(({ request, reply }) => ({ request, reply })), reply: pasted,
    ...aimed(turn.translation), ...(sheet === undefined ? {} : { sheet_version: sheet.version ?? null }),
  };
  try {
    const read = mapId === null
      ? await api.post('/api/assistant/replies', { body })
      : await api.post('/api/maps/{id}/assistant/replies', { path: { id: mapId }, body });
    const id = kit.next();
    if (read.reply) {
      push(kit, { kind: 'reply', id, reply: read.reply, cost: null, elapsed: 0, pasted: true, translation: translationOf(turn.translation) });
      remember(kit, turn.text, read.reply, turn.files);
    } else push(kit, { kind: 'failure', id, intent: turn.intent, failure: read.failure ?? 'invalid_reply', detail: read.detail ?? null, message: null, retry: null });
  } catch (failure) {
    push(kit, { kind: 'failure', id: kit.next(), intent: turn.intent, failure: isApiError(failure) ? failure.code : 'other', detail: null, message: messageOf(failure), retry: null });
  } finally {
    kit.set({ running: false });
  }
}

/** The state of the panel for one map (made by its editor) or for a project yet to create (made by the home page). */
export function createAssistantStore(target: AssistantTarget): StoreApi<AssistantState> {
  let number = 1;
  // The readings of the state asked: of two that cross, the last asked is kept (ADR 142 point 2).
  let readings = 0;
  let reading: Promise<void> = Promise.resolve();
  const calls: Kit['calls'] = { running: null };
  return createStore<AssistantState>()((setState, getState) => {
    const kit: Kit = { get: getState, set: setState, target, next: () => number++, calls };
    const readStatus = async (mapId: string) => {
      const asked = ++readings;
      try {
        const status = await api.get('/api/maps/{id}/assistant', { path: { id: mapId } });
        if (asked === readings) setState({ status, statusError: null, mode: status.mode === 'model' ? 'model' : 'copy_paste', bounds: status.files });
      } catch (failure) {
        if (asked === readings) setState({ statusError: failure });
      }
    };
    return {
      open: false, status: null, statusError: null, turns: [], history: [], running: false, draft: '', intent: null, selectionDropped: false, mode: 'model',
      files: [], bounds: null, outcomes: {}, summariesSaved: {}, commentsSaved: {},
      settle: (turnId, outcome) => { setState({ outcomes: { ...getState().outcomes, [turnId]: outcome } }); },
      keepSummaries: (turnId, count) => { setState({ summariesSaved: { ...getState().summariesSaved, [turnId]: count } }); },
    keepComments: (turnId, count) => { setState({ commentsSaved: { ...getState().commentsSaved, [turnId]: count } }); },
      setMode: (mode) => { setState({ mode }); },
      setBounds: (bounds) => { setState({ bounds }); },
      addFiles: (added) => { setState({ files: [...getState().files, ...added.map((file) => ({ ...file, id: number++ }))] }); },
      removeFile: (id) => { setState({ files: getState().files.filter((file) => file.id !== id) }); },
      setOpen: (open) => { setState({ open }); },
      async loadStatus() {
        const mapId = target.mapId();
        if (mapId === null) return;
        reading = readStatus(mapId);
        // Whoever waits for the state waits for the reading kept: the panel that opens meanwhile asks one of its own.
        for (let last: Promise<void> | null = null; last !== reading;) {
          last = reading;
          await last;
        }
      },
      setDraft: (draft) => { setState({ draft }); },
      choose: (intent, example) => { setState({ intent, draft: example }); },
      clearIntent: () => { setState({ intent: null }); },
      dropSelection: (dropped) => { setState({ selectionDropped: dropped }); },
      async send(given, givenIntent, givenFiles, aim) {
        const state = getState();
        const text = (given ?? state.draft).trim();
        if (text === '' || state.running) return;
        // A request aimed at a sheet enters the thread only past the gate of its sheet (ADR 144 point 4).
        const sheet = sheetAimOf(aim);
        if (sheet !== undefined && !(await passGate(kit, sheet))) return;
        const intent = givenIntent ?? state.intent ?? 'free';
        const files = given === undefined ? state.files : givenFiles ?? [];
        const labels = files.map(({ name, size, kind }) => ({ name, size, kind }));
        const selection = state.selectionDropped || aim !== undefined ? [] : [...target.selection()];
        push(kit, { kind: 'request', id: kit.next(), intent, text, selection, files: labels, translation: translationOf(aim) });
        if (given === undefined) setState({ draft: '', intent: null, files: [] });
        await (getState().mode === 'model' ? exchange(kit, intent, text, files, aim) : copyPrompt(kit, intent, text, files, aim));
      },
      stop: () => { calls.running?.abort(); },
      restart() {
        calls.running?.abort();
        setState({ turns: [], history: [], draft: '', intent: null, selectionDropped: false, files: [], outcomes: {}, summariesSaved: {}, commentsSaved: {} });
      },
      paste: (turnId, pasted) => readPasted(kit, turnId, pasted),
    };
  });
}
