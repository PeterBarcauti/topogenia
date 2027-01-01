// ReadingInBpmn.test.tsx
// The reading window of the documents over the view in BPMN 2.0 (3.7, lot A, decisions D2 and D3): the same window, opened by a thumbnail of the strip under the view, a step of the drawing pressed showing its documents, Escape closing it.

import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18next from 'i18next';
import { PMAP_FORMAT, type PmapDocument } from '../../../shared/pmap.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { imageOf } from '../../../test/workshopNotes.ts';
import { bpmnView } from '../bpmn/bpmnState.ts';
import { createMapEditor } from '../state/editor.ts';
import { tellView } from '../state/viewHandover.ts';
import { documentReading } from './reading.ts';

/** The copy the host gives for the sample map: its steps by their codes. */
const copy: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'VIS', name: 'Visites', language: 'fr' },
  map: {
    lanes: [{ id: 'VIS-C01', name: 'Commercial' }, { id: 'VIS-C02', name: 'Comptabilité', type: 'department' }],
    steps: [
      { id: 'VIS-E001', lane: 'VIS-C01', label: 'Demande reçue', type: 'start', column: 0 }, { id: 'VIS-E002', lane: 'VIS-C01', label: 'Vérifier la demande', column: 1 },
      { id: 'VIS-E003', lane: 'VIS-C01', label: 'Conforme ?', type: 'decision', column: 2 }, { id: 'VIS-E004', lane: 'VIS-C02', label: 'Facture émise', type: 'end', column: 3 },
    ],
    flows: [{ source: 'VIS-E001', target: 'VIS-E002' }, { source: 'VIS-E002', target: 'VIS-E003' }, { source: 'VIS-E003', target: 'VIS-E004', label: 'oui' }],
  },
};

/** The wait for the drawing: the first one loads the layout of the view cold. */
const DRAWN = { timeout: 5000 };

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  tellView('none', 'map', () => null);
  bpmnView.setState({ open: true });
  documentReading.getState().read(null);
});

afterEach(() => {
  bpmnView.setState({ open: false });
  documentReading.getState().read(null);
  vi.unstubAllGlobals();
});

describe('the reading window over the view in BPMN 2.0', () => {
  it('opens from a thumbnail under the view; a step of the drawing pressed shows its documents; Escape closes it', async () => {
    fakeApi({
      [`GET /api/maps/${MAP_ID}/pmap`]: { text: JSON.stringify(copy) },
      [`GET /api/projects/${PROJECT_ID}`]: { json: { classification: 'internal', members: [], sharing_group_label: null } },
      'GET /api/attachments/i1/content': { refused: 404, code: 'INTROUVABLE' },
      'GET /api/attachments/i2/content': { refused: 404, code: 'INTROUVABLE' },
    });
    const images = [{ ...imageOf('i1', { name: 'Bon.png' }), step_id: 's2' }, { ...imageOf('i2', { name: 'Grille.png' }), step_id: 's3' }];
    const editor = createMapEditor({ source: sourceOf(sampleMap({ attachments: images })), storage: memoryStorage(), navigate: vi.fn() });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const thumb = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-testid="document-thumb"][data-image="i1"]');
      if (found === null) throw new Error('No thumbnail yet.');
      return found;
    });
    fireEvent.click(thumb);
    const dialog = screen.getByRole('dialog', { name: 'Bon.png, étape VIS-E002 Vérifier la demande' });
    expect(dialog.parentElement).toHaveClass('map-stage');
    // The whole image refused by the host: the window says so and stays in use.
    expect(await within(dialog).findByTestId('reading-failed')).toHaveTextContent('L’image n’a pas pu être lue.');
    fireEvent.click(screen.getAllByTestId('bpmn-node').find((node) => node.getAttribute('data-step') === 'VIS-E003') as Element);
    expect(screen.getByRole('dialog', { name: 'Grille.png, étape VIS-E003 Conforme ?' })).toBe(dialog);
    // A step that holds no document: said so in the same window.
    fireEvent.click(screen.getAllByTestId('bpmn-node').find((node) => node.getAttribute('data-step') === 'VIS-E001') as Element);
    expect(within(dialog).getByTestId('reading-empty')).toHaveTextContent('Aucun document pour cette étape.');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByTestId('reading-window')).toBeNull();
  });

  it('a step of the drawing pressed opens its sheet beside the window, never under it: the window is held in the room the panel leaves (relecture A.7, M1)', async () => {
    const sent = fakeApi({
      [`GET /api/maps/${MAP_ID}/pmap`]: { text: JSON.stringify(copy) },
      [`GET /api/projects/${PROJECT_ID}`]: { json: { classification: 'internal', members: [], sharing_group_label: null } },
      'GET /api/attachments/i1/content': { refused: 404, code: 'INTROUVABLE' },
    });
    // A screen of 1024 px; the sheet of a step, docked at the right, leaves 584 px to the drawing.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function measure(this: HTMLElement) {
      const [width, height] = this.classList.contains('map-canvas') ? [584, 600] : [0, 0];
      return { x: 0, y: 0, left: 0, top: 0, width, height, right: width, bottom: height, toJSON: () => ({}) };
    });
    const images = [{ ...imageOf('i1', { name: 'Bon.png' }), step_id: 's2' }];
    const editor = createMapEditor({ source: sourceOf(sampleMap({ attachments: images })), storage: memoryStorage({ 'app.readingWindow': '500 60 500 400' }), navigate: vi.fn() });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    fireEvent.click(await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-testid="document-thumb"][data-image="i1"]');
      if (found === null) throw new Error('No thumbnail yet.');
      return found;
    }));
    fireEvent.click(screen.getAllByTestId('bpmn-node').find((node) => node.getAttribute('data-step') === 'VIS-E002') as Element);
    const box = screen.getByTestId('reading-window').style;
    expect([editor.store.getState().openSheet, Number.parseFloat(box.left) + Number.parseFloat(box.width)]).toEqual(['s2', 584]);
    // Under the view in BPMN 2.0 the map hears no paste: a capture in the clipboard is linked to no step, even chosen.
    const before = sent.length;
    editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
    fireEvent.paste(document.body, { clipboardData: { types: ['Files'], files: [new File(['png'], 'image.png', { type: 'image/png' })], getData: () => '' } });
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(sent.slice(before).filter((call) => call.method !== 'GET')).toEqual([]);
    vi.restoreAllMocks();
  });
});
