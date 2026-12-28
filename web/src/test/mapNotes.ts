// mapNotes.ts
// Fictitious workshop notes as the API gives them (NoteView), and the maps the tests of the graphic exports share: one note of each anchor, the hostile texts (Japanese without spaces, Arabic, XML signs), five hundred notes on a map.

import type { Schema } from '../api/client.ts';
import { flowOf, laneOf, MAP_ID, mapOf, sampleMap, stepOf } from './maps.ts';

type MapView = Schema<'MapView'>;
type NoteView = Schema<'NoteView'>;

/** A note of the map (in the header) unless an anchor is given, written in French, without a place of its own. */
export const noteOf = (id: string, overrides: Partial<NoteView> = {}): NoteView => ({
  id, map_id: overrides.step_id == null && overrides.flow_id == null ? MAP_ID : null, step_id: null, flow_id: null, text: `Note ${id}`, source_language: 'fr', translations: {}, stale: [],
  offset_x: null, offset_y: null, sort_order: 0, needs_review: false, ink_color: null, created_by: '0190a1b2-0000-7000-8000-00000000c001', created_at: '2026-12-20T08:00:00Z', version: 1,
  permissions: { edit: true, move: true, reanchor: true, delete: true }, ...overrides,
});

/** Two thousand characters of Japanese without a space: the longest note the host takes. */
export const JAPANESE_NOTE = '受注内容を確認して在庫を引き当てる作業で毎回二重入力が発生している'.repeat(70).slice(0, 2_000);

/** An Arabic note that ends with Latin letters, a number and a bracket: its order is only right with the direction of its own text. */
export const ARABIC_NOTE = 'مراجعة الطلب قبل الإرسال (ERP 12).';

/** A note whose text holds every sign XML gives a meaning to. */
export const XML_NOTE = '<script>alert("1")</script> & \'2\' ]]>';

/** The sample map with one note of each anchor: a step, a flow, the header. */
export const notedMap = (overrides: Partial<MapView> = {}): MapView => sampleMap({
  notes: [
    noteOf('n1', { step_id: 's2', text: 'Ressaisie à chaque demande', translations: { en: 'Typed again for each request' } }),
    noteOf('n2', { flow_id: 'f1', text: 'Par courriel' }),
    noteOf('n3', { text: 'Atelier du 20 décembre' }),
  ],
  ...overrides,
});

/** The sample map with a mark « to review » on a lane, a step, a flow and a note, and a stale translation. */
export function reviewedMap(overrides: Partial<MapView> = {}): MapView {
  const map = notedMap();
  return {
    ...map,
    lanes: map.lanes.map((lane, index) => ({ ...lane, needs_review: index === 0 })),
    steps: map.steps.map((step) => ({ ...step, needs_review: step.id === 's2' })),
    flows: map.flows.map((flow) => ({ ...flow, needs_review: flow.id === 'f1' })),
    notes: (map.notes ?? []).map((note) => (note.id === 'n1' ? { ...note, needs_review: true, stale: ['en'] } : note)),
    ...overrides,
  };
}

/** The most notes a map holds (the bound of the host). */
export const NOTES_MAX = 500;

/**
 * A large map: `steps` steps over five lanes, each followed by the next, and `notes` notes spread over the steps, the flows
 * and the header, one in ten placed by a person, their lengths from a word to three lines; the two hostile texts among them.
 */
export function crowdedMap(notes = NOTES_MAX, steps = 100): MapView {
  const lanes = [0, 1, 2, 3, 4].map((order) => laneOf(`l${String(order)}`, order));
  const drawn = Array.from({ length: steps }, (_, index) => stepOf(`s${String(index)}`, `l${String(index % 5)}`, Math.floor(index / 5), { label: `Étape ${String(index)}` }));
  const flows = Array.from({ length: steps - 1 }, (_, index) => flowOf(`f${String(index)}`, `s${String(index)}`, `s${String(index + 1)}`));
  const written = Array.from({ length: notes }, (_, index): NoteView => {
    const text = index === 3 ? JAPANESE_NOTE : index === 4 ? ARABIC_NOTE : 'Relance faite à la main quand la demande arrive incomplète, puis reprise le lendemain'.slice(0, 12 + (index * 7) % 73);
    const place = index % 10 === 9 ? { offset_x: ((index * 53) % 1201) - 600, offset_y: ((index * 97) % 1201) - 600 } : {};
    const rank = { sort_order: Math.floor(index / steps), text, ...(index === 3 ? { source_language: 'ja' } : index === 4 ? { source_language: 'ar' } : {}) };
    if (index % 25 === 24) return noteOf(`n${String(index)}`, rank);
    return noteOf(`n${String(index)}`, { ...rank, ...place, ...(index % 4 === 3 ? { flow_id: `f${String(index % (steps - 1))}` } : { step_id: `s${String(index % steps)}` }) });
  });
  return mapOf({ lanes, steps: drawn, flows, notes: written });
}
