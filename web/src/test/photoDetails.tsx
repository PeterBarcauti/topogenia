// photoDetails.tsx
// The dialog « Détailler depuis une photo » shown in a test (3.7, lot B): the four routes of the host answered as the frozen contract writes them, the editor of a map whose readings and ways to another map are counted, a browser of the tests that decodes every picture.

import { fireEvent, render, screen } from '@testing-library/react';
import type { Schema } from '../api/client.ts';
import { DetailPhotoDialog } from '../features/map/panels/DetailPhotoDialog.tsx';
import type { ImageEnv } from '../features/project/files/captureImage.ts';
import type { PhotoDetailPreview } from '../features/map/panels/photoDetailContract.ts';
import { createMapEditor } from '../features/map/state/editor.ts';
import { EditorProvider, useMapState } from '../features/map/state/EditorContext.tsx';
import { KeyboardProvider } from '../shared/keyboard/KeyboardContext.tsx';
import { PROCESS } from './captureAnswers.ts';
import { fakeImages, fileOf, jpeg } from './capturePhotos.ts';
import { memoryStorage } from './editor.tsx';
import { fakeApi, type FakeReply, type FakeRoutes } from './fakeApi.ts';
import { MAP_ID, replyOf, sampleMap } from './maps.ts';

type MapView = Schema<'MapView'>;

export const STATUS = `GET /api/maps/${MAP_ID}/assistant/capture`;
export const CAPTURE = `POST /api/maps/${MAP_ID}/assistant/capture`;
export const CAPTURE_PATH = `/api/maps/${MAP_ID}/assistant/capture`;
export const previewPath = (stepId: string) => `/api/steps/${stepId}/photo-detail/preview`;
export const writePath = (stepId: string) => `/api/steps/${stepId}/photo-detail`;

/** The state of the direct way of a map (route 1 of the contract): open on a workstation, the project internal. */
export const status = (changes: object = {}): FakeReply => ({
  json: {
    available: true, reason: null, connector: 'anthropic', model: 'claude-opus-5-5', region: null, max_images: 4, image_bytes: 0, total_bytes: 0, max_output_tokens: 64000,
    via_server: false, classification: 'internal', ...changes,
  },
});

/** The direct way closed, with its reason. */
export const closed = (reason: string, classification = 'internal'): FakeReply => status({ available: false, reason, connector: 'none', model: null, classification });

/** The stream of a reading (route 2): its start with the destination of a map, a progress, then the lines given. */
export const stream = (...lines: object[]): FakeReply => ({
  text: [
    { type: 'started', destination: { connector: 'anthropic', model: 'claude-opus-5-5', region: null, classification: 'internal', scope: 'map', map_name: 'Visites' } },
    { type: 'progress', phase: 'writing', thought: null, characters: 1200, elapsed_milliseconds: 4200 }, ...lines,
  ].map((line) => JSON.stringify(line)).join('\n'),
});

/** The answer of the model: a process of four steps on two lanes. */
export const ANSWER = JSON.stringify(PROCESS);
export const read: FakeReply = stream({ type: 'reply', raw_text: ANSWER, elapsed_milliseconds: 9000 });

/** The preview of the host (route 3): the fields of an insertion, then the step, the lanes one by one, what is replaced; nothing replaced unless told. */
export const previewOf = (overrides: Partial<PhotoDetailPreview> = {}): PhotoDetailPreview => ({
  project_code: null, project_name: 'Prêt de matériel', language: 'fr', maps: 1, lanes: 2, steps: 4, flows: 3, sheets: 1, depth: 1, room: 10,
  uncertainties: ['Étape e3 : graphie conservée telle quelle.'], remote_locations: 0, dropped_languages: [], label: 'Prêt de matériel', structure_version: 7, shared_tools: [],
  step: { id: 's2', code: 'VIS-E002', label: 'Vérifier la demande' },
  lane_matches: [
    { name: 'COMMERCIAL', lane_id: 'l1', matched_name: 'Commercial', needs_review: false },
    { name: 'Magasin', lane_id: null, matched_name: null, needs_review: true },
  ],
  replaced: { maps: 0, steps: 0, notes: 0, images: 0 },
  ...overrides,
});

/** The reply of the writing (route 4, `InsertionReply`): the step, the new detailed map first of `ids`, the map of the step. */
export const written = (map: MapView | null = sampleMap(), overrides: Partial<Schema<'InsertionReply'>> = {}): Schema<'InsertionReply'> => ({
  ...replyOf(map, { id: 's2', code: 'VIS-E002', ids: ['new-detail'] }), shared_tools: [], ...overrides,
});

/** A photo of a phone, under a name that says a place and a person. */
export const photo = (name = 'Atelier Lyon - Camille Martin.jpg') => fileOf(name, jpeg(4032, 3024), 'image/jpeg');

/** The dialog on the map the editor shows now: a map read again is shown again, as the floating element of the map does. */
function Shown({ stepId, images, onClose }: { stepId: string; images: ImageEnv; onClose: () => void }) {
  const map = useMapState((state) => state.map);
  return map === null ? null : <DetailPhotoDialog map={map} stepId={stepId} images={images} onClose={onClose} />;
}

export interface OpenedDialog {
  readonly sent: ReturnType<typeof fakeApi>;
  readonly editor: ReturnType<typeof createMapEditor>;
  readonly notes: [string, string | undefined][];
  /** The maps the editor went to. */
  readonly opened: string[];
  /** The maps the editor read, in their order. */
  readonly reads: string[];
  readonly onClose: ReturnType<typeof vi.fn>;
}

/** Opens the dialog on a step of a map read by an editor of a facilitator; the routes are those of the contract. */
export async function openDialog(routes: FakeRoutes, options: { readonly map?: MapView; readonly stepId?: string; readonly images?: ImageEnv } = {}): Promise<OpenedDialog> {
  const map = options.map ?? sampleMap();
  const sent = fakeApi(routes);
  const notes: [string, string | undefined][] = [];
  const opened: string[] = [];
  const reads: string[] = [];
  const editor = createMapEditor({
    source: (id) => {
      reads.push(id);
      return Promise.resolve({ map, history: { undo: [], redo: [] } });
    },
    storage: memoryStorage(), notify: (text, kind) => notes.push([text, kind]), navigate: (path) => opened.push(path),
  });
  await editor.store.getState().load(MAP_ID);
  const onClose = vi.fn();
  render(<KeyboardProvider><EditorProvider editor={editor}><Shown stepId={options.stepId ?? 's2'} images={options.images ?? fakeImages({ width: 4032, height: 3024 })} onClose={onClose} /></EditorProvider></KeyboardProvider>);
  await screen.findByRole('dialog');
  return { sent, editor, notes, opened, reads, onClose };
}

export const choose = (...files: File[]) => { fireEvent.change(screen.getByTestId('capture-direct-file'), { target: { files } }); };
export const answerField = () => screen.getByTestId<HTMLTextAreaElement>('photo-detail-answer');
export const confirm = () => screen.getByTestId<HTMLButtonElement>('photo-detail-confirm');
/** Pastes an answer in the field of the copy and paste. */
export const paste = (text: string) => { fireEvent.change(answerField(), { target: { value: text } }); };
/** The preview of the host, asked a little after the answer is read. */
export const shownPreview = () => screen.findByTestId('photo-detail-preview', {}, { timeout: 3000 });
