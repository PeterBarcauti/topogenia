// stripInBpmn.test.tsx
// The strip of the documents under the view in BPMN 2.0 (3.7, lot A): the same strip, told by the view where its own steps stand, nothing fixed at its left, each cell under the form of its step, hidden and shown by D there too.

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
import { stripPlace } from './stripPlace.ts';

/** The copy the host gives for the sample map: its steps by their codes. */
const copy: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'VIS', name: 'Visites', language: 'fr' },
  map: {
    lanes: [{ id: 'VIS-C01', name: 'Commercial' }, { id: 'VIS-C02', name: 'Comptabilité', type: 'department' }],
    steps: [
      { id: 'VIS-E001', lane: 'VIS-C01', label: 'Demande reçue', type: 'start', column: 0 }, { id: 'VIS-E002', lane: 'VIS-C01', label: 'Vérifier la demande', column: 1 },
      { id: 'VIS-E003', lane: 'VIS-C01', label: 'Conforme ?', type: 'decision', column: 2 }, { id: 'VIS-E004', lane: 'VIS-C02', label: 'Facture émise', type: 'end', column: 3 },
    ],
    flows: [{ source: 'VIS-E001', target: 'VIS-E002' }, { source: 'VIS-E002', target: 'VIS-E003' }, { source: 'VIS-E003', target: 'VIS-E004', label: 'oui' }, { source: 'VIS-E003', target: 'VIS-E002', label: 'non' }],
  },
};

/** The wait for the drawing: the first one loads the layout of the view cold. */
const DRAWN = { timeout: 5000 };

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  tellView('none', 'map', () => null);
  bpmnView.setState({ open: true });
});

afterEach(() => {
  bpmnView.setState({ open: false });
  vi.unstubAllGlobals();
});

describe('the strip of the documents under the view in BPMN 2.0', () => {
  it('is the same region, after the view; the view tells where its steps stand, nothing fixed at its left; the cell of a step stands under its form; D hides it', async () => {
    fakeApi({
      [`GET /api/maps/${MAP_ID}/pmap`]: { text: JSON.stringify(copy) },
      [`GET /api/projects/${PROJECT_ID}`]: { json: { classification: 'internal', members: [], sharing_group_label: null } },
      'GET /api/attachments/i1/content': { refused: 404, code: 'INTROUVABLE' },
    });
    // The step of the image, which the 3.7 adds to what the contract of this tree names.
    const image = { ...imageOf('i1', { name: 'Bon.png' }), step_id: 's2' };
    const editor = createMapEditor({ source: sourceOf(sampleMap({ attachments: [image] })), storage: memoryStorage(), navigate: vi.fn() });
    renderMapScreen({ mapId: MAP_ID, editor });
    await screen.findByTestId('bpmn-drawing', {}, DRAWN);
    const strip = screen.getByRole('region', { name: 'Documents des étapes' });
    expect(strip.previousElementSibling).toBe(screen.getByTestId('bpmn-view'));
    await waitFor(() => { expect(stripPlace.getState().place?.columns.flatMap((column) => column.codes).sort()).toEqual(['VIS-E001', 'VIS-E002', 'VIS-E003', 'VIS-E004']); });
    const place = stripPlace.getState().place;
    expect([place?.mapId, place?.head, typeof place?.move]).toEqual([MAP_ID, 0, 'function']);
    expect(strip.querySelector('.document-strip-head')).toHaveClass('is-narrow');
    const cell = within(strip).getAllByTestId('document-cell').find((candidate) => within(candidate).queryByTestId('document-thumb') !== null);
    if (cell === undefined || place === null) throw new Error('No cell holds the image.');
    expect(within(cell).getByTestId('document-thumb')).toHaveAttribute('data-step', 'VIS-E002');
    const column = place.columns.find((candidate) => candidate.codes.includes('VIS-E002'));
    expect(Number.parseFloat(cell.style.left)).toBeCloseTo(place.view.x + (column?.x ?? 0) * place.view.zoom, 6);
    fireEvent.keyDown(document.body, { key: 'd' });
    expect([screen.queryByTestId('document-strip'), editor.preferences.getState().showDocuments]).toEqual([null, false]);
  });
});
