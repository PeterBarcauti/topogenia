// readingModel.test.ts
// What the reading window shows (3.7, lot A, decision D3): the documents of the step read, in the order of the strip; the first one of a step clicked while the window is open, or none; the one before and the one after, round; the image of a remainder read without error.

import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { imageOf } from '../../../test/workshopNotes.ts';
import { documentReading } from './reading.ts';
import { readItems, readingOfStep, showStepDocuments, turned } from './readingModel.ts';

const linked = (id: string, link: { step_id?: string | null; document_id?: string | null } = {}) => ({ ...imageOf(id), ...link });
const map = sampleMap({ attachments: [linked('a1', { step_id: 's2' }), linked('a2', { step_id: 's2' }), linked('a3', { step_id: 's4' }), linked('m1'), linked('m2', { step_id: null, document_id: 'd9' })] });
const idsOf = (reading: Parameters<typeof readItems>[1]) => readItems(map, reading).map((item) => item.image.id);

beforeEach(() => { documentReading.getState().read(null); });

describe('the documents the window turns between', () => {
  it('are those of the step read, in the order of the strip; those of the map for an image no step shows', () => {
    expect(idsOf({ mapId: MAP_ID, imageId: 'a2', stepId: 's2' })).toEqual(['a1', 'a2']);
    expect(idsOf({ mapId: MAP_ID, imageId: null, stepId: 's3' })).toEqual([]);
    expect(idsOf({ mapId: MAP_ID, imageId: 'm1', stepId: null })).toEqual(['m1', 'm2']);
  });

  it('the image of a remainder (a document, no step) is read with the images of the map, said held, never free', () => {
    const held = readItems(map, { mapId: MAP_ID, imageId: 'm2', stepId: null }).find((item) => item.image.id === 'm2');
    expect([held?.held, held?.step]).toEqual([true, null]);
  });

  it('the one after the last is the first, the one before the first is the last; alone, it stays', () => {
    const second = { mapId: MAP_ID, imageId: 'a2', stepId: 's2' };
    expect(turned(map, second, 1)).toEqual({ mapId: MAP_ID, imageId: 'a1', stepId: 's2' });
    expect(turned(map, { ...second, imageId: 'a1' }, -1)).toEqual(second);
    expect(turned(map, { mapId: MAP_ID, imageId: 'a3', stepId: 's4' }, 1)).toBeNull();
    expect(turned(map, { mapId: MAP_ID, imageId: null, stepId: 's3' }, 1)).toBeNull();
  });
});

describe('a step clicked', () => {
  it('names its first document, or none for a step without document', () => {
    expect(readingOfStep(map, 's2')).toEqual({ mapId: MAP_ID, imageId: 'a1', stepId: 's2' });
    expect(readingOfStep(map, 's3')).toEqual({ mapId: MAP_ID, imageId: null, stepId: 's3' });
  });

  it('window open, the window shows the documents of that step (decision D3)', () => {
    documentReading.getState().read({ mapId: MAP_ID, imageId: 'a3', stepId: 's4' });
    showStepDocuments(map, 's2');
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: 'a1', stepId: 's2' });
    showStepDocuments(map, 's3');
    expect(documentReading.getState().reading).toEqual({ mapId: MAP_ID, imageId: null, stepId: 's3' });
  });

  it('window closed, a click on a step opens nothing; the window of another map is left as it is', () => {
    showStepDocuments(map, 's2');
    expect(documentReading.getState().reading).toBeNull();
    const other = { mapId: 'another-map', imageId: 'z1', stepId: null };
    documentReading.getState().read(other);
    showStepDocuments(map, 's2');
    expect(documentReading.getState().reading).toBe(other);
  });

  it('the step already read keeps the document shown: a second click does not go back to the first', () => {
    const second = { mapId: MAP_ID, imageId: 'a2', stepId: 's2' };
    documentReading.getState().read(second);
    showStepDocuments(map, 's2');
    expect(documentReading.getState().reading).toBe(second);
  });
});
