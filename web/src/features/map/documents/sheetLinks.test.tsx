// sheetLinks.test.tsx
// The images of the sheet of a step as the map gives them (3.7, lot A, task A.9): those the strip shows under the step, never the image of a remainder nor an image of the map; a link written with the version of the image and undone as any change; the right on the structure alone writes; a refusal said, the map and the sheet read again; the reading window asked through its store, the new image of a document by the choice of a file opened in the click.

import { act, fireEvent, screen, within } from '@testing-library/react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { openSheetOf, showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeRoutes } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { documentOf, documentUseOf, inputOf, sheetViewOf } from '../../../test/sheets.ts';
import { imageOf, MAP_RIGHTS } from '../../../test/workshopNotes.ts';
import { bpmnView } from '../bpmn/bpmnState.ts';
import { documentReading } from './reading.ts';

const linked = (id: string, name: string, link: { step_id?: string | null; document_id?: string | null }, version = 1) => ({ ...imageOf(id, { name, version }), has_thumbnail: false, ...link });

/** s2 produces « Facture » (o1) and receives « Bon de commande » (d1) from s5; the map says both in the markers of s2. */
const invoice = documentOf('o1', { step_id: 's2', name: 'Facture' });
const order = documentOf('d1', { step_id: 's5', name: 'Bon de commande' });
const sheet = (overrides: Parameters<typeof sheetViewOf>[0] = {}) => sheetViewOf({
  outputs: [{ document: invoice, used_by: [] }], inputs: [inputOf(order, { used: true, use: documentUseOf('d1', 's2') })], ...overrides,
});
const STEPS = [
  stepOf('s1', 'l1', 0, { type: 'start', label: 'Demande reçue' }),
  stepOf('s2', 'l1', 1, { label: 'Vérifier la demande', markers: { documents: [{ document_id: 'o1', name: 'Facture', direction: 'output' }, { document_id: 'd1', name: 'Bon de commande', direction: 'input' }], pain_points: [] } }),
  stepOf('s5', 'l2', 2, { label: 'Saisir la commande', markers: { documents: [{ document_id: 'd1', name: 'Bon de commande', direction: 'output' }], pain_points: [] } }),
];
const SCAN = linked('k1', 'Facture scan.png', { step_id: 's2', document_id: 'o1' }, 6);
const FORM = linked('k2', 'Bon.png', { step_id: 's5', document_id: 'd1' });
const SCREEN = linked('k3', 'Écran.png', { step_id: 's2' }, 4);
const mapWith = (images: ReturnType<typeof linked>[], overrides: Parameters<typeof sampleMap>[0] = {}) => sampleMap({ steps: STEPS, flows: [], attachments: images, ...overrides });

const project = { json: { members: [], sharing_group_label: null } };
const imagesIn = (holder: HTMLElement) => within(holder).queryAllByTestId('sheet-image').map((thumb) => thumb.dataset.image);
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 20); }));
/** Every exchange with the host, by its method and its path, in the order of the names: what a test that says « nothing is sent » compares whole. */
const exchanges = (sent: ReturnType<typeof fakeApi>) => sent.map((call) => `${call.method} ${call.path}`).sort();
/** The exchanges of the sheet of s2 shown, each named once: the project and its rules, the sheet, and the bytes of each image drawn. */
const shownWith = (...images: string[]) => [...images.map((image) => `GET /api/attachments/${image}/content`), `GET /api/projects/${PROJECT_ID}`, `GET /api/projects/${PROJECT_ID}/rules`, 'GET /api/steps/s2/sheet'];

/** The map shown with the sheet of s2 open and unfolded. */
async function open(map: ReturnType<typeof sampleMap>, routes: FakeRoutes = {}, ...next: ReturnType<typeof sampleMap>[]) {
  const sent = fakeApi({ 'GET /api/steps/s2/sheet': { json: sheet() }, [`GET /api/projects/${PROJECT_ID}`]: project, ...routes });
  const shown = await showEditor(map, ...next);
  shown.editor.store.setState({ sheetsUnfolded: true });
  openSheetOf(shown.canvas, 's2');
  await screen.findByTestId('output-o1');
  return { ...shown, sent, panel: screen.getByTestId('sheet-panel') };
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  documentReading.getState().read(null);
  bpmnView.setState({ open: false });
});

afterEach(() => {
  bpmnView.setState({ open: false });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the images the map gives the sheet of a step', () => {
  it('those the strip shows under the step: its own, those of a document it receives; never the image of a remainder (rule 1) nor an image of the map', async () => {
    const held = linked('k8', 'Reliquat.png', { step_id: null, document_id: 'o1' });
    const free = linked('k9', 'Plan du site.png', {});
    const { panel } = await open(mapWith([SCAN, FORM, SCREEN, held, free]));
    expect([imagesIn(screen.getByTestId('output-o1')), imagesIn(screen.getByTestId('input-d1')), imagesIn(within(panel).getByTestId('sheet-step-images'))]).toEqual([['k1'], ['k2'], ['k3']]);
    fireEvent.click(within(panel).getByRole('button', { name: 'Lier une image à « Facture »' }));
    expect(within(within(panel).getByRole('group', { name: 'Images de l’étape sans document' })).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['Lier « Écran.png » à « Facture »']);
  });

  it('the map read again (server mode) is followed: an image linked by someone else comes under its document', async () => {
    const { editor } = await open(mapWith([SCREEN]), {}, mapWith([{ ...SCREEN, document_id: 'o1', version: 5 }], { structure_version: 9 }));
    expect(imagesIn(screen.getByTestId('output-o1'))).toEqual([]);
    await act(() => editor.reload());
    expect([imagesIn(screen.getByTestId('output-o1')), screen.queryByTestId('sheet-step-images')]).toEqual([['k3'], null]);
  });
});

describe('a link written by the sheet (cadrage C7, P2)', () => {
  it('an image of the step linked to a document: the version of the image, its step kept; the map answered moves it under the document, and the change is undone as any other', async () => {
    const after = mapWith([SCAN, FORM, { ...SCREEN, document_id: 'o1', version: 5 }], { structure_version: 8 });
    const undo = [{ operation_id: 'op9', kind: 'lier_image', at: '2026-12-30T08:00:00Z' }];
    const { sent, editor, panel } = await open(mapWith([SCAN, FORM, SCREEN]), { 'PUT /api/attachments/k3/link': { json: replyOf(after, { id: 'k3', history: { undo, redo: [] } }) } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Lier une image à « Facture »' }));
    fireEvent.click(within(panel).getByRole('button', { name: 'Lier « Écran.png » à « Facture »' }));
    await vi.waitFor(() => { expect(imagesIn(screen.getByTestId('output-o1'))).toEqual(['k1', 'k3']); });
    const [call] = callsTo(sent, 'PUT', '/api/attachments/k3/link');
    expect([call?.body, call?.headers.get('If-Match')]).toEqual([{ step_id: 's2', document_id: 'o1' }, '"4"']);
    expect([screen.queryByTestId('sheet-step-images'), editor.store.getState().history?.undo]).toEqual([null, undo]);
  });

  it('an image unlinked from its document stays under the step: its step sent, no document', async () => {
    const after = mapWith([{ ...SCAN, document_id: null, version: 7 }, FORM], { structure_version: 8 });
    const { sent, panel } = await open(mapWith([SCAN, FORM]), { 'PUT /api/attachments/k1/link': { json: replyOf(after, { id: 'k1' }) } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' }));
    await vi.waitFor(() => { expect(imagesIn(within(panel).getByTestId('sheet-step-images'))).toEqual(['k1']); });
    const [call] = callsTo(sent, 'PUT', '/api/attachments/k1/link');
    expect([call?.body, call?.headers.get('If-Match'), imagesIn(screen.getByTestId('output-o1'))]).toEqual([{ step_id: 's2', document_id: null }, '"6"', []]);
  });

  it.each([
    ['a version passed (409)', { refused: 409, code: 'CONFLIT_VERSION', message: 'L’image a changé entre-temps.' }],
    ['a document removed meanwhile (400)', { refused: 400, code: 'VALEUR_INVALIDE', message: 'Le document n’est pas à cette étape.' }],
    ['a step in the trash (404)', { refused: 404, code: 'INTROUVABLE', message: 'L’étape est introuvable.' }],
  ])('%s is said in the words of the host; the map is read again once, and the sheet', async (_case, refusal) => {
    const again = mapWith([FORM, SCREEN], { structure_version: 9 });
    const never = mapWith([], { structure_version: 10 });
    const { sent, editor, notes, panel } = await open(mapWith([SCAN, FORM, SCREEN]), {
      'PUT /api/attachments/k1/link': refusal, 'GET /api/steps/s2/sheet': [{ json: sheet() }, { json: sheet({ outputs: [] }) }],
    }, again, never);
    fireEvent.click(within(panel).getByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' }));
    await vi.waitFor(() => { expect(screen.queryByTestId('output-o1')).toBeNull(); });
    await settle();
    expect(notes).toEqual([[refusal.message, 'error']]);
    expect([editor.store.getState().map?.structure_version, callsTo(sent, 'GET', '/api/steps/s2/sheet').length]).toEqual([9, 2]);
  });
});

describe('a document removed in the sheet (cadrage C4)', () => {
  it('the map is read again after the sheet: the image the host left to the step comes back among the images of the step', async () => {
    const after = mapWith([{ ...SCAN, document_id: null, version: 7 }], { structure_version: 9 });
    const { sent, panel } = await open(mapWith([SCAN]), { 'DELETE /api/steps/s2/documents/o1': { json: sheet({ outputs: [] }) } }, after);
    expect(within(panel).queryByTestId('sheet-step-images')).toBeNull();
    fireEvent.click(within(panel).getByRole('button', { name: 'Retirer « Facture »' }));
    await vi.waitFor(() => { expect(imagesIn(within(panel).getByTestId('sheet-step-images'))).toEqual(['k1']); });
    expect([screen.queryByTestId('output-o1'), callsTo(sent, 'DELETE', '/api/steps/s2/documents/o1').length]).toEqual([null, 1]);
  });
});

describe('who may write (cadrage C7, C10)', () => {
  it.each([['a reader', MAP_RIGHTS.reader], ['a contributor', MAP_RIGHTS.contributor]])('%s sees the images of the sheet and has no gesture that writes', async (_who, rights) => {
    const { sent, panel } = await open(mapWith([SCAN, FORM, SCREEN], { rights }));
    expect(imagesIn(panel)).toEqual(['k2', 'k1', 'k3']);
    expect(within(panel).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent).filter((name) => ['Lier', 'Délier', 'Ajouter une image'].some((word) => name.includes(word)))).toEqual([]);
    await settle();
    // Every exchange of the visit, by name: the sheet and its project read, the images read to be drawn, and nothing else, written or read.
    expect([...new Set(exchanges(sent))]).toEqual(shownWith('k1', 'k2', 'k3'));
  });

  it('the version of origin locked (another language shown) takes the gestures away from the facilitator too: the lock is in the right on the structure', async () => {
    const { editor, panel } = await open(mapWith([SCAN, FORM, SCREEN]));
    expect(within(panel).queryByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' })).not.toBeNull();
    act(() => { editor.store.getState().show({ language: 'en', origin: 'fr', locked: true }); });
    expect(editor.store.getState().map?.rights.structure).toBe(false);
    expect(imagesIn(screen.getByTestId('sheet-panel'))).toEqual(['k2', 'k1', 'k3']);
    expect(screen.getByTestId('sheet-panel').querySelector('.sheet-image-unlink, [data-testid^="sheet-image-link-"], [data-testid^="sheet-image-add-"]')).toBeNull();
  });

  it('beside the view in BPMN 2.0 the sheet is read only: its images are seen, nothing is linked there', async () => {
    const { panel } = await open(mapWith([SCAN, FORM, SCREEN]));
    expect(within(panel).queryByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' })).not.toBeNull();
    act(() => { bpmnView.setState({ open: true }); });
    const beside = await screen.findByTestId('sheet-panel');
    await within(beside).findByTestId('output-o1');
    expect(imagesIn(beside)).toEqual(['k2', 'k1', 'k3']);
    expect(within(beside).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent).filter((name) => ['Lier', 'Délier', 'Ajouter une image'].some((word) => name.includes(word)))).toEqual([]);
  });
});

describe('the hooks of the reading window and of the gesture that joins', () => {
  it('a click on a thumbnail of the sheet opens the reading on that image under this step, and the thumbnail read is marked', async () => {
    const { panel } = await open(mapWith([SCAN, FORM, SCREEN]));
    fireEvent.click(within(panel).getByRole('button', { name: 'Ouvrir l’image « Bon.png »' }));
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'k2', stepId: 's2' });
    expect(within(panel).getAllByTestId('sheet-image').map((thumb) => thumb.getAttribute('aria-current'))).toEqual(['true', null, null]);
  });

  it('« Ajouter une image » opens the choice of a file while its click is handled; nothing is sent before a file is chosen', async () => {
    const boxes: string[] = [];
    vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function click(this: HTMLInputElement) { boxes.push(this.dataset.testid ?? ''); });
    const { sent, panel } = await open(mapWith([SCAN]));
    await settle();
    const before = exchanges(sent);
    fireEvent.click(within(panel).getByRole('button', { name: 'Ajouter une image à « Facture »' }));
    expect(boxes).toEqual(['link-file']);
    await settle();
    // Nothing at all: no exchange is added to those of the sheet shown, read or written.
    expect(exchanges(sent)).toEqual(before);
    expect([...new Set(before)]).toEqual(shownWith('k1'));
    document.querySelector('input[data-testid="link-file"]')?.remove();
  });
});
