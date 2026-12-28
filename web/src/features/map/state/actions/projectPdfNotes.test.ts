// projectPdfNotes.test.ts
// The workshop notes on the map plates of the PDF of the project (3.6, lot 13): those of every map of the walk, hidden by the box or by the preference, the plates of the 3.5 without them, no mark « to review » on a plate nor in the document; the copy asked for a pdf, never with the reduction to the 3.5; a refusal of the host said in its words to the dialog, nothing saved.

import type { Schema } from '../../../../api/client.ts';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { PMAP_FORMAT, type PmapDocument } from '../../../../shared/pmap.ts';
import { captureDownloads } from '../../../../test/downloads.ts';
import { editorOf } from '../../../../test/editorStore.ts';
import { callsTo, fakeApi, type FakeRoutes } from '../../../../test/fakeApi.ts';
import { crowdedMap, noteOf } from '../../../../test/mapNotes.ts';
import { laneOf, mapOf, PROJECT_ID, stepOf } from '../../../../test/maps.ts';
import { pdfTexts } from '../../../../test/pdf.ts';
import { exportProjectPdf, type ProjectPdfAsk } from './projectPdf.ts';

vi.mock('../../export/pdfFonts.ts', async () => {
  const { fontSource, interFonts } = await import('../../../../test/pdf.ts');
  return { pdfFonts: () => Promise.resolve(interFonts()), pdfFontSource: () => Promise.resolve(fontSource()) };
});

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let downloads: ReturnType<typeof captureDownloads>;
let plates: Blob[];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  downloads = captureDownloads();
  plates = [];
  vi.stubGlobal('Image', class { src = ''; decode = () => Promise.resolve(); });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn(), measureText: (text: string) => ({ width: 7 * text.length }) } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PIXEL);
  const record = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (content: Blob | MediaSource) => {
    if ((content as Blob).type === 'image/svg+xml') plates.push(content as Blob);
    return record(content);
  };
});

afterEach(() => {
  downloads.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const lanes = [laneOf('l1', 0, { name: 'Accueil', needs_review: true })];
const crumb = (id: string, name: string) => ({ map_id: id, name, source_language: 'fr', translations: {} });
const ROOT = mapOf({
  id: 'root', name: 'Visites', lanes, breadcrumb: [crumb('root', 'Visites')],
  steps: [stepOf('a', 'l1', 0, { code: 'VIS-E001', label: 'Accueillir', sub_map_id: 'ma', sub_map_empty: false, needs_review: true })],
  notes: [noteOf('n1', { step_id: 'a', text: 'Badge oublié une fois sur deux', needs_review: true, stale: ['en'] }), noteOf('n2', { text: 'Atelier de décembre' })],
});
const MA = mapOf({
  id: 'ma', name: 'Accueillir', lanes, parent_step_id: 'a', depth: 2, breadcrumb: [crumb('root', 'Visites'), crumb('ma', 'Accueillir')],
  steps: [stepOf('c', 'l1', 0, { code: 'VIS-E002', label: 'Contrôler' })], notes: [noteOf('n3', { step_id: 'c', text: 'Lecteur en panne' })],
});
const COPY: PmapDocument = { format: PMAP_FORMAT, version: '1.7', project: { name: 'Visites clients' }, map: { lanes: [], steps: [{ id: 'VIS-E001', lane: 'c1', label: 'Accueillir', sub_map: { lanes: [], steps: [{ id: 'VIS-E002', lane: 'c1', label: 'Contrôler' }] } }] } };
const PROJECT = { id: PROJECT_ID, code: 'VIS', name: 'Visites clients', source_language: 'fr', name_translations: {}, description: null, classification: 'internal', root_map_id: 'root', role: 'facilitator', members: [], version: 4 };

const replyOf = (view: Schema<'MapView'>) => ({ json: { map: view, history: { undo: [], redo: [] } } });
const routesOf = (changes: FakeRoutes = {}): FakeRoutes => ({
  [`GET /api/projects/${PROJECT_ID}`]: { json: PROJECT }, 'GET /api/maps/root': replyOf(ROOT), 'GET /api/maps/ma': replyOf(MA),
  'GET /api/maps/root/pmap': { text: JSON.stringify(COPY) }, 'GET /api/maps/root/action-plan': { json: { open_lost_hours_per_month: 0, lines: [] } }, ...changes,
});
const NONE = { sheets: false, raci: false, stream: false, plan: false } as const;
const ASK: ProjectPdfAsk = { scope: 'project', choice: NONE };

async function run(ask: ProjectPdfAsk, routes: FakeRoutes = routesOf(), hidden = false, map: Schema<'MapView'> = ROOT) {
  const sent = fakeApi(routes);
  const { editor, notes } = await editorOf(map);
  editor.preferences.getState().set('hideNotes', hidden);
  plates.length = 0;
  const outcome = await exportProjectPdf(editor, ask, { signal: new AbortController().signal, progress: () => undefined });
  return { sent, notes, outcome, svgs: await Promise.all(plates.map((plate) => plate.text())) };
}

const written = (svg: string): string[] => [...new DOMParser().parseFromString(svg, 'image/svg+xml').querySelectorAll('g.note')].map((note) => note.textContent.replace(/\s/g, ''));

describe('the notes on the map plates', () => {
  it('each map of the document holds its own; the box hides them, else the preference does, and the plates are then those of the maps without notes', { timeout: 20_000 }, async () => {
    const shown = await run(ASK);
    expect(shown.outcome).toEqual({ kind: 'done' });
    expect(shown.svgs.map((svg) => written(svg).sort())).toEqual([['Atelierdedécembre', 'Badgeoubliéunefoissurdeux'], ['Lecteurenpanne']]);
    for (const svg of shown.svgs) expect(svg).not.toMatch(/var\(|foreignObject|NaN|Infinity/);
    const hidden = await run({ ...ASK, hideNotes: true });
    const bare = await run(ASK, routesOf({ 'GET /api/maps/root': replyOf({ ...ROOT, notes: [] }), 'GET /api/maps/ma': replyOf({ ...MA, notes: [] }) }));
    expect(hidden.svgs).toEqual(bare.svgs);
    expect((await run(ASK, routesOf(), true)).svgs).toEqual(bare.svgs);
    expect((await run({ ...ASK, hideNotes: false }, routesOf(), true)).svgs).toEqual(shown.svgs);
  });

  it('no mark « to review » nor « stale » on a plate nor on a page', { timeout: 20_000 }, async () => {
    const { svgs } = await run(ASK);
    const saved = downloads.files[0]?.content;
    const pages = saved === undefined ? '' : pdfTexts(new TextDecoder('latin1').decode(await saved.arrayBuffer())).map((text) => text.text).join(' ');
    expect(pages).toContain('Visites');
    const texts = [...svgs, pages];
    expect(texts).toHaveLength(3);
    for (const text of texts) expect(text).not.toMatch(/à vérifier|à revoir/i);
  });

  it('five hundred notes on a map: its plate holds them all, in finite numbers', { timeout: 30_000 }, async () => {
    const crowd = { ...crowdedMap(), id: 'root', breadcrumb: [crumb('root', 'Visites')] };
    const { svgs, outcome } = await run(ASK, routesOf({ 'GET /api/maps/root': replyOf(crowd) }), false, crowd);
    expect(outcome).toEqual({ kind: 'done' });
    expect(written(svgs[0] ?? '')).toHaveLength(500);
    expect(svgs[0]).not.toMatch(/NaN|Infinity/);
  });
});

describe('what the host is asked and what it refuses', () => {
  it('the copy is read for a pdf, never reduced to the 3.5', { timeout: 20_000 }, async () => {
    const { sent } = await run({ scope: 'project', choice: { ...NONE, sheets: true } });
    expect(callsTo(sent, 'GET', '/api/maps/root/pmap').map((call) => Object.fromEntries(call.query))).toEqual([{ purpose: 'pdf' }]);
  });

  it.each([
    [403, 'ACCES_REFUSE', 'Vous n’avez pas accès à ce projet.'], [404, 'INTROUVABLE', 'Projet introuvable.'], [503, 'SERVICE_INDISPONIBLE', 'La base est occupée.'],
  ])('a refusal %i is given to the dialog in the words of the host, nothing saved', async (refused, code, message) => {
    const { outcome, notes } = await run(ASK, routesOf({ 'GET /api/maps/ma': { refused, code, message } }));
    expect([outcome, notes, downloads.files]).toEqual([{ kind: 'failed', message }, [], []]);
  });
});
