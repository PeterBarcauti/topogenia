// remainderImages.test.tsx
// The images of the documents waiting in the remainder of a dissolution (3.7, lot A): under the line of its document, each image the map gives for it, to be looked at before the document is assigned or deleted; a click opens the reading window on it; nothing there links, unlinks or adds, for a facilitator as for a reader.

import { fireEvent, screen, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { frameOf, MAP_ID, sampleMap } from '../../../test/maps.ts';
import { imageOf, MAP_RIGHTS } from '../../../test/workshopNotes.ts';
import { documentReading } from '../documents/reading.ts';

const remainder: Partial<Schema<'FrameView'>> = {
  documents: [{ id: 'o', name: 'Devis', direction: 'output', used_by: [] }, { id: 'i', name: 'Demande', direction: 'input', used_by: [] }],
  usages: [], pain_points: [],
};
const linked = (id: string, name: string, link: { step_id?: string | null; document_id?: string | null }) => ({ ...imageOf(id, { name }), has_thumbnail: true, ...link });
/** Two scans of « Devis » waiting, an image of a step, a free image of the map: the two scans alone are of the remainder. */
const IMAGES = [linked('h1', 'Devis page 1.png', { step_id: null, document_id: 'o' }), linked('h2', 'Devis page 2.png', { step_id: null, document_id: 'o' }),
  linked('k1', 'Écran.png', { step_id: 's2' }), linked('m1', 'Plan.png', {})];

async function openPanel(overrides: Partial<Schema<'MapView'>> = {}) {
  const shown = await showEditor(sampleMap({ dissolution: frameOf(['s2', 's3'], remainder), attachments: IMAGES, ...overrides }));
  fireEvent.click(within(shown.canvas).getByTestId('dissolution-label'));
  return { ...shown, panel: within(shown.canvas.closest('.map-workspace') as HTMLElement).getByTestId('remainder-panel') };
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  documentReading.getState().read(null);
});

afterEach(() => {
  documentReading.getState().read(null);
  vi.unstubAllGlobals();
});

describe('the images of a document waiting in the remainder (relecture A.9, m2)', () => {
  it.each([['a facilitator', MAP_RIGHTS.facilitator], ['a reader', MAP_RIGHTS.reader]])('%s sees them under their document, each a button named by its image; a click reads it; no gesture links, unlinks or adds there', async (_who, rights) => {
    const sent = fakeApi({});
    const { panel } = await openPanel({ rights });
    const line = within(panel).getByTestId('remainder-document-o');
    const thumbs = within(line).getAllByTestId('remainder-image');
    expect(thumbs.map((thumb) => [thumb.dataset.image, thumb.getAttribute('aria-label')])).toEqual([['h1', 'Ouvrir l’image « Devis page 1.png »'], ['h2', 'Ouvrir l’image « Devis page 2.png »']]);
    expect(within(within(panel).getByTestId('remainder-document-i')).queryAllByTestId('remainder-image')).toEqual([]);
    fireEvent.click(thumbs[1] as HTMLElement);
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'h2', stepId: null });
    expect(within(line).getAllByTestId('remainder-image').map((thumb) => thumb.getAttribute('aria-current'))).toEqual([null, 'true']);
    expect([...line.querySelectorAll('button')].map((button) => button.getAttribute('aria-label')).filter((name) => ['Lier', 'Délier', 'Ajouter'].some((word) => (name ?? '').includes(word)))).toEqual([]);
    expect(sent.filter((call) => call.method !== 'GET').map((call) => [call.method, call.path])).toEqual([]);
    expect(screen.getByTestId('reading-window')).toBeInTheDocument();
  });
});
