// detailPhotoJunction.test.tsx
// The junction of « Détailler depuis une photo » with the host (3.7, lot B): the dialog itself plays the whole gesture against the replies the host serves, read from the record both sides share (test/oracle/photo-detail-gesture.json), and what it sends is that record's requests, which the host replays as they are (PhotoDetailJunctionTests). A request the page changes, or a reply the host changes, on one side alone, fails here or there.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import french from '../../../shared/i18n/fragments/37-lotB-b2.fr.json';
import short from '../../../shared/i18n/fragments/37-lotB-reprise.fr.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT } from '../../../shared/pmap.ts';
import { WRITTEN } from '../../../test/capturePhotos.ts';
import { editorOf } from '../../../test/editorStore.ts';
import { fakeApi, type FakeReply, type SentCall } from '../../../test/fakeApi.ts';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { answerField, choose, confirm, openDialog, photo, shownPreview } from '../../../test/photoDetails.tsx';
import { replay } from '../state/actions/history.ts';

interface Served { readonly status: number; readonly body: unknown }
interface Recorded { readonly method: string; readonly route: string; readonly headers: Record<string, string>; readonly body: unknown }
interface Gesture {
  readonly answer: string;
  readonly requests: Record<string, Recorded>;
  readonly replies: Record<'status' | 'preview' | 'writing' | 'undo' | 'conflict' | 'gone' | 'frame', Served> & { readonly reading: Record<'started' | 'progress' | 'reply', unknown> };
}

// The record names the format of its answer by a slot: this side fills it with the name the page knows.
const gesture = JSON.parse(readFileSync(join(import.meta.dirname, '../../../test/oracle/photo-detail-gesture.json'), 'utf8').replaceAll('{format}', PMAP_FORMAT)) as Gesture;

const STEP = 's2';
const VERSION = 7;
const PHOTO = btoa(`${WRITTEN} 2048x1536`);

/** The values this side gives the slots of the record: its own map and step, the version its preview reads. */
const SLOTS: Readonly<Record<string, unknown>> = {
  '{map}': MAP_ID, '{step}': STEP, '{lane}': 'l1', '{detail}': 'new-detail', '{version}': VERSION, '{next_version}': VERSION + 1, '{via_server}': false,
  '{answer}': gesture.answer, '{text}': 'x', '{number}': 1, '{any}': 'x', '{optional}': null,
};

/** A reply of the record as the host would serve it here: each slot filled, the mark of a partial object left out. */
function filled(value: unknown): unknown {
  if (typeof value === 'string') return value in SLOTS ? SLOTS[value] : value;
  if (Array.isArray(value)) return value.map(filled);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).filter(([name]) => name !== '{others}').map(([name, part]) => [name, filled(part)]));
}

const json = (name: 'status' | 'preview' | 'writing' | 'undo'): FakeReply => ({ json: filled(gesture.replies[name].body) });

/** The messages of the host in French, read in its own file: a refusal bears the sentence the host would write, never one made here from its code. */
const HOST_MESSAGES = JSON.parse(readFileSync(join(import.meta.dirname, '../../../../../src/Topogenia.Host/Errors/messages.fr.json'), 'utf8')) as Record<string, string>;

/** The sentence of the host for the refusal of the record: a sentence, which is neither its code nor the text the page has for that code. */
function worded(name: 'conflict' | 'gone' | 'frame'): string {
  const { code } = gesture.replies[name].body as { code: string };
  const message = HOST_MESSAGES[code] ?? '';
  expect([message.length > code.length, message.includes(code), message.includes(' ')]).toEqual([true, false, true]);
  return message;
}

/** A refusal of the record, as the host words it. */
function refusal(name: 'conflict' | 'gone' | 'frame'): FakeReply {
  const { status, body } = gesture.replies[name];
  const read = filled(body) as { code: string; message: string; details: Record<string, unknown> };
  return { refused: status, code: read.code, message: worded(name), details: read.details };
}

const reading: FakeReply = { text: [gesture.replies.reading.started, gesture.replies.reading.progress, gesture.replies.reading.reply].map((line) => JSON.stringify(filled(line))).join('\n') };

const ROUTES = {
  status: `GET /api/maps/${MAP_ID}/assistant/capture`, reading: `POST /api/maps/${MAP_ID}/assistant/capture`,
  preview: `POST /api/steps/${STEP}/photo-detail/preview`, writing: `POST /api/steps/${STEP}/photo-detail`, undo: `POST /api/maps/${MAP_ID}/undo`,
};

/** A value sent, each of the values of this side put back as its slot; what is not one of them stays as sent, and shows. */
function slotted(value: unknown, content: string | null): unknown {
  if (typeof value === 'string') {
    if (value === content) return '{content}';
    if (value === PHOTO) return '{photo}';
    return value === STEP ? '{step}' : value;
  }
  if (Array.isArray(value)) return value.map((item) => slotted(item, content));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([name, part]) => [name, slotted(part, content)]));
}

/** A call the page sent, written as the record writes a request: its route with the slots of its path, its headers, its body. */
function recorded(call: SentCall, content: string | null): Recorded {
  const headers: Record<string, string> = {};
  call.headers.forEach((value, name) => {
    headers[name] = value.replace(`"${String(VERSION)}"`, '"{version}"');
  });
  return { method: call.method, route: call.path.replace(MAP_ID, '{map}').replace(`/steps/${STEP}`, '/steps/{step}'), headers, body: call.body === undefined ? null : slotted(call.body, content) };
}

/** The dialog played to the preview by the direct way, against the replies of the record. */
async function readAndPreview(routes: Record<string, FakeReply | FakeReply[]> = {}) {
  const opened = await openDialog({ [ROUTES.status]: json('status'), [ROUTES.reading]: reading, [ROUTES.preview]: json('preview'), [ROUTES.writing]: json('writing'), ...routes });
  await screen.findByTestId('capture-direct-choose');
  choose(photo());
  await userEvent.click(await screen.findByTestId('capture-direct-send'));
  await shownPreview();
  return opened;
}

const sentTo = (sent: readonly SentCall[], route: string): SentCall[] => sent.filter((call) => `${call.method} ${call.path}` === route);

/** The file the page found in the answer and sends: the `content` of the preview. */
const contentOf = (sent: readonly SentCall[]): string => (sentTo(sent, ROUTES.preview)[0]?.body as { content: string }).content;

beforeAll(() => {
  i18next.addResourceBundle('fr', 'translation', french, true, true);
  i18next.addResourceBundle('fr', 'translation', short, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the gesture as the page sends it and as the host answers it', () => {
  it('the state, the reading, the preview, the writing with the photo and the undo are the requests of the shared record; the replies of the host are read whole', async () => {
    const { sent, opened, notes } = await readAndPreview();
    // The answer of the model reaches the dialog as the stream of the host carries it, and the preview is the one of the host.
    expect(answerField().value).toBe(gesture.answer);
    const preview = await shownPreview();
    expect(preview).toHaveTextContent('Vérifier le dossier');
    expect(preview).toHaveTextContent('COMPTA');
    expect(preview).toHaveTextContent('Compta');
    expect(screen.getByTestId('capture-direct-confirm')).toBeInTheDocument();
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect(notes.map(([text]) => text)).toEqual(['Détail rempli. Étapes : 3. Pour annuler : remontez sur la carte de l’étape (Alt+Haut), puis Ctrl+Z.']);

    // The undo, from the map of the step, as the history of the page sends it; the kind the host names has its name.
    const undone = fakeApi({ [ROUTES.undo]: json('undo') });
    const { editor, notes: said } = await editorOf(sampleMap());
    editor.store.setState({ history: { undo: [{ operation_id: 'o1', kind: 'detailler_photo', at: '2026-12-30T08:00:00Z' }], redo: [] } });
    await replay(editor, 'undo');
    expect(said).toEqual([['Annulé : détail rempli depuis une photo', undefined]]);

    const content = contentOf(sent);
    const first = (route: string, from: readonly SentCall[] = sent): Recorded => recorded(from.find((call) => `${call.method} ${call.path}` === route) as SentCall, content);
    expect({ status: first(ROUTES.status), reading: first(ROUTES.reading), preview: first(ROUTES.preview), writing: first(ROUTES.writing), undo: first(ROUTES.undo, undone), content })
      .toEqual({ ...pick('status', 'reading', 'preview', 'writing', 'undo'), content: gesture.answer });
  });

  it('the box unticked, the writing is the request of the record that bears no photo', async () => {
    const { sent, opened } = await readAndPreview();
    await userEvent.click(screen.getByTestId('photo-detail-keep'));
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect(recorded(sentTo(sent, ROUTES.writing)[0] as SentCall, contentOf(sent))).toEqual(gesture.requests.writing_without_photo);
  });

  it.each(['gone', 'frame'] as const)('the conflict of the host asks the preview again, and its refusal (%s) is the one shown before a button held', async (name) => {
    const { sent } = await readAndPreview({ [ROUTES.preview]: [json('preview'), refusal(name)], [ROUTES.writing]: refusal('conflict') });
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(screen.getByTestId('photo-detail-error').textContent).toBe(worded(name));
    }, { timeout: 3000 });
    expect([sentTo(sent, ROUTES.preview).length, sentTo(sent, ROUTES.writing).length, confirm().disabled, answerField().value]).toEqual([2, 1, true, gesture.answer]);
  });

  // The host judges the step before the version: a step deleted since the preview refuses the writing 404, never as a conflict.
  it('a writing the host refuses for a step that is gone asks the preview again too, and the button is held', async () => {
    const { sent } = await readAndPreview({ [ROUTES.preview]: [json('preview'), refusal('gone')], [ROUTES.writing]: refusal('gone') });
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(sentTo(sent, ROUTES.preview)).toHaveLength(2);
    }, { timeout: 3000 });
    await waitFor(() => {
      expect(confirm().disabled).toBe(true);
    }, { timeout: 3000 });
    expect([screen.getByTestId('photo-detail-error').textContent, sentTo(sent, ROUTES.writing).length, answerField().value]).toEqual(['Élément introuvable.', 1, gesture.answer]);
    expect(new Set(['conflict', 'gone', 'frame'].map((name) => worded(name as 'conflict' | 'gone' | 'frame'))).size).toBe(3);
  });
});

function pick(...names: string[]): Record<string, Recorded | undefined> {
  return Object.fromEntries(names.map((name) => [name, gesture.requests[name]]));
}
