// bpmnNote.test.tsx
// The note of the open pain points of a step in the view in BPMN, by the language its drawing is written in (task 2.22, reprise c r1): a line a pain point in the model, a middle dot between two on the drawing; in French as the 3.5 drew it, in Japanese the middle dot without a space, whatever the language of the interface; in the view, the language the map is shown in.

import { act, render, screen, waitFor } from '@testing-library/react';
import { i18next, loadLanguage, type Translate } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapDocument } from '../../../../shared/pmap.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../../test/editor.tsx';
import { fakeApi } from '../../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../../test/maps.ts';
import { createMapEditor } from '../../state/editor.ts';
import { tellView } from '../../state/viewHandover.ts';
import { bpmnView } from '../bpmnState.ts';
import { NoteForm } from './BpmnShapes.tsx';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(async () => {
  bpmnView.setState({ open: false });
  await i18next.changeLanguage('fr');
});

/** The lines drawn of a note of two pain points, wide enough to hold them on one line, its drawing written in the texts given. */
function drawn(t: Translate): (string | null)[] {
  const { container } = render(<svg><NoteForm bounds={{ x: 0, y: 0, width: 260, height: 60 }} text={'[VIS-I001] Lent\n[VIS-I002] Faux'} t={t} /></svg>);
  return [...container.querySelectorAll('tspan')].map((line) => line.textContent);
}

describe('the pain points of a note in the view in BPMN, by the language of its drawing (task 2.22, reprise c r1)', () => {
  it('a middle dot between spaces in French, as the 3.5 drew it', () => {
    expect(drawn(i18next.getFixedT('fr'))).toEqual(['[VIS-I001] Lent · [VIS-I002] Faux']);
  });

  it('the Japanese middle dot without a space in Japanese, the interface staying in French', async () => {
    await loadLanguage('ja');
    expect(drawn(i18next.getFixedT('ja'))).toEqual(['[VIS-I001] Lent・[VIS-I002] Faux']);
  });

  it('the middle dot between spaces of a drawing in French, the interface in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    expect(drawn(i18next.getFixedT('fr'))).toEqual(['[VIS-I001] Lent · [VIS-I002] Faux']);
  });
});

/** The copy of the sample map for the view: the second step makes a document, the decision uses it with two open pain points. */
const copy: PmapDocument = {
  format: PMAP_FORMAT, version: '1.5', project: { code: 'VIS', name: 'Visites', language: 'fr' },
  map: {
    lanes: [{ id: 'VIS-C01', name: 'Commercial' }, { id: 'VIS-C02', name: 'Comptabilité', type: 'department' }],
    steps: [
      { id: 'VIS-E001', lane: 'VIS-C01', label: 'Demande reçue', type: 'start', column: 0 },
      { id: 'VIS-E002', lane: 'VIS-C01', label: 'Vérifier la demande', column: 1, sheet: { outputs: [{ id: 'VIS-E002-S1', name: 'Bon de commande' }] } },
      { id: 'VIS-E003', lane: 'VIS-C01', label: 'Conforme ?', type: 'decision', column: 2,
        sheet: { uses: [{ document: 'VIS-E002-S1', pain_point: 'Lent' }, { document: 'VIS-E002-S1', pain_point: 'Faux' }] } },
      { id: 'VIS-E004', lane: 'VIS-C02', label: 'Facture émise', type: 'end', column: 3 },
    ],
    flows: [{ source: 'VIS-E001', target: 'VIS-E002' }, { source: 'VIS-E002', target: 'VIS-E003' }, { source: 'VIS-E003', target: 'VIS-E004', label: 'oui' }],
  },
};

/** The lines drawn of the note in the view: its two short pain points hold on one. */
const noteLines = (): (string | null)[] => [...screen.getByTestId('bpmn-note').querySelectorAll('tspan')].map((line) => line.textContent);

/** The view drawn in the interface given, then the map shown in the language given, as the bar of the languages does. */
async function viewIn(screenLanguage: string, shown: string): Promise<void> {
  await loadLanguage('ja');
  await i18next.changeLanguage(screenLanguage);
  fakeApi({
    [`GET /api/maps/${MAP_ID}/pmap`]: { text: JSON.stringify(copy) },
    [`GET /api/projects/${PROJECT_ID}`]: { json: { classification: 'internal', members: [], sharing_group_label: null } },
  });
  tellView('none', 'map', () => null);
  bpmnView.setState({ open: true });
  const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), navigate: vi.fn() });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('bpmn-drawing', {}, { timeout: 5000 });
  act(() => { editor.store.getState().show({ language: shown, origin: 'fr', locked: false }); });
}

describe('the note of the view in BPMN 2.0, in the language the map is shown in, as the rest of its drawing (task 2.22, reprise c r1)', () => {
  it('the interface in French, the map shown in Japanese: the Japanese middle dot without a space', async () => {
    await viewIn('fr', 'ja');
    await waitFor(() => { expect(noteLines()).toEqual(['Lent・Faux']); });
  });

  it('the interface in Japanese, the map shown in French: the middle dot between spaces, as the 3.5 drew it', async () => {
    await viewIn('ja', 'fr');
    await waitFor(() => { expect(noteLines()).toEqual(['Lent · Faux']); });
  });
});
