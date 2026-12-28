// improvementSheet.test.ts
// The task of the summary sheet of an improvement against a fake host (ADR 156, § 2.6 and § 2.9 of the lot 6): the readings of each before state, by the role and never the map of the editor nor what the person reads; the page of none ending after the measures; the rate and its currency in no request; the name of the file; the abandon, a refusal of the host, another export running; the flag of the exports set while the sheet runs and taken off at its end.

import t5en from '../../../../shared/i18n/fragments/36-lot6-t5.en.json';
import t5fr from '../../../../shared/i18n/fragments/36-lot6-t5.fr.json';
import t6en from '../../../../shared/i18n/fragments/36-lot6-t6.en.json';
import t6fr from '../../../../shared/i18n/fragments/36-lot6-t6.fr.json';
import t7en from '../../../../shared/i18n/fragments/36-lot6-t7.en.json';
import t7fr from '../../../../shared/i18n/fragments/36-lot6-t7.fr.json';
import { i18next, loadLanguage } from '../../../../shared/i18n/i18n.ts';
import { captureDownloads } from '../../../../test/downloads.ts';
import { editorOf } from '../../../../test/editorStore.ts';
import { callsTo, fakeApi, heldReply, type FakeRoutes, type SentCall } from '../../../../test/fakeApi.ts';
import {
  CURRENT_BY_PERSON, CURRENT_BY_ROLE, SHEET_MILESTONES, SHEET_PROJECT, milestoneComparison, photoOf, presentComparison, referenceOf, sheetSideMap, sideOf, snapshotsOf,
} from '../../../../test/improvementSheet.ts';
import { MAP_ID, PROJECT_ID, laneOf, mapOf, stepOf } from '../../../../test/maps.ts';
import { noteOf } from '../../../../test/mapNotes.ts';
import { BEFORE_WORKSHOP, BEFORE_WORKSHOP_ID, milestonesOf } from '../../../../test/milestones.ts';
import { PMAP_FORMAT } from '../../../../shared/pmap.ts';
import { textOf } from '../../../../test/officeLabels.ts';
import { pdfInfo, pdfPages } from '../../../../test/pdf.ts';
import { indicatorValuesOf } from '../../model/snapshots.ts';
import { exportMap } from './exports.ts';
import { exportImprovementSheet, type ImprovementSheetAsk } from './improvementSheet.ts';

// The faces of Inter read from the package on the disk, those of the reduced fonts as the plugin serves them: jsdom serves no file of the application.
vi.mock('../../export/pdfFonts.ts', async () => {
  const { fontSource, interFonts } = await import('../../../../test/pdf.ts');
  return { pdfFonts: () => Promise.resolve(interFonts()), pdfFontSource: () => Promise.resolve(fontSource()) };
});

/** A white pixel: what the browser gives for each map drawn. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let downloads: ReturnType<typeof captureDownloads>;
let drawings: Blob[];

beforeAll(async () => {
  // The texts of the lot, as the language files will carry them once its fragments are merged.
  await loadLanguage('en');
  for (const [language, fragments] of [['fr', [t5fr, t6fr, t7fr]], ['en', [t5en, t6en, t7en]]] as const) {
    for (const fragment of fragments) i18next.addResourceBundle(language, 'translation', fragment, true, true);
  }
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 19, 10, 15, 20));
  await i18next.changeLanguage('fr');
  downloads = captureDownloads();
  // The images drawn of the maps, kept: the thumbnail says which map it is.
  drawings = [];
  const record = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (content: Blob | MediaSource) => {
    if ((content as Blob).type === 'image/svg+xml') drawings.push(content as Blob);
    return record(content);
  };
  vi.stubGlobal('Image', class { src = ''; decode = () => Promise.resolve(); });
  const context = { font: '', fillStyle: '', textBaseline: '', fillRect: vi.fn(), fillText: vi.fn(), measureText: (text: string) => ({ width: 7 * text.length }), drawImage: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PIXEL);
});

afterEach(() => {
  downloads.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const PROJECT = `/api/projects/${PROJECT_ID}`;
const ROUTES = { comparison: `${PROJECT}/comparison`, sideMap: `${PROJECT}/comparison/map`, snapshots: `${PROJECT}/snapshots`, milestones: `${PROJECT}/milestones`, plan: `/api/maps/${MAP_ID}/action-plan`, copy: `/api/maps/${MAP_ID}/pmap` };
const crumb = (id: string, name: string) => ({ map_id: id, name, source_language: 'fr', translations: {} });

/** The map shown in the editor: « Traiter », a detailed map under the main map of the project, its one step « Détaillage ». */
const DETAILED = mapOf({
  project_code: 'CONGES', name: 'Traiter', parent_step_id: 'step-detailed', depth: 2, breadcrumb: [crumb('root-map', 'Congés'), crumb(MAP_ID, 'Traiter')],
  lanes: [laneOf('d1', 0)], steps: [stepOf('d2', 'd1', 0, { label: 'Détaillage' })],
});

/** The root map of the milestone, its one step « Dépôt ». */
function rootBefore() {
  const side = sheetSideMap(sideOf(BEFORE_WORKSHOP), 120.5, true);
  return { ...side, view: { ...side.view, lanes: [laneOf('r1', 0)], steps: [stepOf('r2', 'r1', 0, { label: 'Dépôt' })] } };
}

/** The host: the project, its milestones, the comparison of the milestone, the root map of each side in the order asked, the photos; those given replace them. */
const routesOf = (overrides: FakeRoutes = {}): FakeRoutes => ({
  [`GET ${PROJECT}`]: { json: SHEET_PROJECT },
  [`GET ${ROUTES.milestones}`]: { json: milestonesOf({ milestones: [...SHEET_MILESTONES] }) },
  [`GET ${ROUTES.comparison}`]: { json: milestoneComparison() },
  [`GET ${ROUTES.sideMap}`]: [{ json: rootBefore() }, { json: sheetSideMap(sideOf(null), 98.25, true) }],
  [`GET ${ROUTES.snapshots}`]: { json: snapshotsOf() },
  [`GET ${ROUTES.plan}`]: { json: { lines: [], open_lost_hours_per_month: 0 } },
  // The view of the map, read for the translation of the description when another language than its own is shown (lot 13).
  [`GET ${ROUTES.copy}`]: { text: JSON.stringify({ format: PMAP_FORMAT, version: '1.7', project: { name: 'Congés', language: 'fr' }, map: { lanes: [] } }) },
  ...overrides,
});

const ASK: ImprovementSheetAsk = { before: { kind: 'milestone', id: BEFORE_WORKSHOP_ID }, paper: 'a3', signoff: false, rate: null, currency: null, qualitative: '' };

/** Runs the task from the detailed map shown: the calls sent, the notifications, the texts said, its outcome. */
async function run(ask: ImprovementSheetAsk, routes: FakeRoutes = routesOf(), controller = new AbortController(), onText: (text: string) => void = () => undefined) {
  const sent = fakeApi(routes);
  const { editor, notes } = await editorOf(DETAILED);
  const outcome = await exportImprovementSheet(editor, ask, { signal: controller.signal, progress: onText });
  return { sent, notes, outcome, editor };
}

/** The texts of the one page of the file saved, their spaces that do not break made plain. */
async function savedTexts(): Promise<string[]> {
  const file = downloads.files[0];
  expect(file).toBeDefined();
  const pages = pdfPages(new TextDecoder('latin1').decode(await file?.content.arrayBuffer()));
  expect(pages).toHaveLength(1);
  return (pages[0]?.texts ?? []).map((text) => plain(text.text));
}

/** The routes of a map asked: the action plan alone, for the texts written in another language than the one shown (lot 13), never the map of the editor. */
const mapsRead = (sent: readonly SentCall[]): string[] => sent.map((call) => call.path).filter((path) => path.startsWith('/api/maps/'));
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, ' ');
const query = (call: SentCall | undefined): Record<string, string> => Object.fromEntries(call?.query.entries() ?? []);
const day = () => new Date().toISOString().slice(0, 10);
const DONE: [string, 'success'] = ['Export terminé : le fichier est dans le dossier Téléchargements.', 'success'];

describe('the readings of a milestone or an origin (§ 2.6 of the lot 6)', () => {
  it('the comparison and its maps are read without parent_step, never the map of the editor: a detailed map shown gives the root map', { timeout: 15_000 }, async () => {
    const { sent, notes, outcome } = await run(ASK);
    expect([outcome, notes]).toEqual([{ kind: 'done' }, [DONE]]);
    expect(callsTo(sent, 'GET', ROUTES.comparison).map(query)).toEqual([{ before: BEFORE_WORKSHOP_ID, after: 'current', indicators: 'true' }]);
    // The root map of each side: the milestone, then now, never the detail of the step the editor shows.
    expect(callsTo(sent, 'GET', ROUTES.sideMap).map(query)).toEqual([{ state: BEFORE_WORKSHOP_ID }, { state: 'current' }]);
    expect(mapsRead(sent)).toEqual([ROUTES.plan]);
    // The thumbnail is the root map before, read from the host, never the detailed map of the editor.
    const svgs = await Promise.all(drawings.map(textOf));
    expect(svgs).toHaveLength(1);
    expect([svgs[0]?.includes('CONGES - Congés avant'), svgs[0]?.includes('Dépôt'), svgs[0]?.includes('Détaillage'), svgs[0]?.includes('Traiter')]).toEqual([true, true, false, false]);
    // The project and its milestones are read first, then the before state; the photos are not read.
    expect(sent.slice(0, 2).map((call) => call.path)).toEqual([PROJECT, ROUTES.milestones]);
    expect(callsTo(sent, 'GET', ROUTES.snapshots)).toEqual([]);
  });
});

describe('the thumbnail of a map with workshop notes (3.6, lot 13)', () => {
  it('holds none of them, nobody could read one there, though the person shows them', { timeout: 15_000 }, async () => {
    const before = rootBefore();
    const noted = { ...before, view: { ...before.view, notes: [noteOf('n1', { step_id: 'r2', text: 'Ressaisie' }), noteOf('n2', { text: 'Atelier' })] } };
    const { outcome, editor } = await run(ASK, routesOf({ [`GET ${ROUTES.sideMap}`]: [{ json: noted }, { json: sheetSideMap(sideOf(null), 98.25, true) }] }));
    expect([outcome, editor.preferences.getState().hideNotes]).toEqual([{ kind: 'done' }, false]);
    const [svg = ''] = await Promise.all(drawings.map(textOf));
    expect([svg.includes('Dépôt'), svg.includes('Ressaisie'), svg.includes('Atelier'), svg.includes('class="note"')]).toEqual([true, false, false, false]);
  });
});

describe('the readings of a photo (§ 2.6 of the lot 6)', () => {
  it('a photo is read in the route of the photos and the present pain points in a comparison of the current state with itself', { timeout: 15_000 }, async () => {
    const photo = photoOf();
    const { sent, outcome } = await run({ ...ASK, before: { kind: 'photo', id: photo.id } }, routesOf({ [`GET ${ROUTES.comparison}`]: { json: presentComparison('reader') } }));
    expect(outcome).toEqual({ kind: 'done' });
    expect(callsTo(sent, 'GET', ROUTES.snapshots)).toHaveLength(1);
    expect(callsTo(sent, 'GET', ROUTES.comparison).map(query)).toEqual([{ before: 'current', after: 'current', indicators: 'false' }]);
    // No map before for a photo, no thumbnail: no map read, none drawn.
    expect([callsTo(sent, 'GET', ROUTES.sideMap), drawings, mapsRead(sent)]).toEqual([[], [], [ROUTES.plan]]);
    const texts = await savedTexts();
    expect(texts).toEqual(expect.arrayContaining(['Carte d’avant non disponible pour une photo.', 'Photo prise avec le regard de l’animateur, brouillons compris.']));
    // The reference of a target state is a photo of the same route.
    downloads.files.length = 0;
    const reference = referenceOf(null);
    const again = await run({ ...ASK, before: { kind: 'photo', id: reference.id } }, routesOf({ [`GET ${ROUTES.comparison}`]: { json: presentComparison() }, [`GET ${ROUTES.snapshots}`]: { json: snapshotsOf({ baseline: reference }) } }));
    expect([again.outcome, callsTo(again.sent, 'GET', ROUTES.sideMap)]).toEqual([{ kind: 'done' }, []]);
  });
});

describe('the readings of none, the proposal (§ 2.6 of the lot 6)', () => {
  it('none reads current_by_role in the route of the photos, the present pain points in a comparison of the current state with itself without indicators, and the current root map', { timeout: 15_000 }, async () => {
    const routes = routesOf({ [`GET ${ROUTES.comparison}`]: { json: presentComparison() }, [`GET ${ROUTES.sideMap}`]: { json: sheetSideMap(sideOf(null), 98.25, true) } });
    const { sent, outcome } = await run({ ...ASK, before: { kind: 'none' }, qualitative: 'Moins de relances.' }, routes);
    expect(outcome).toEqual({ kind: 'done' });
    expect(callsTo(sent, 'GET', ROUTES.snapshots)).toHaveLength(1);
    expect(callsTo(sent, 'GET', ROUTES.comparison).map(query)).toEqual([{ before: 'current', after: 'current', indicators: 'false' }]);
    expect(callsTo(sent, 'GET', ROUTES.sideMap).map(query)).toEqual([{ state: 'current' }]);
    expect(mapsRead(sent)).toEqual([ROUTES.plan]);
    // The twelve values printed are those read by the role, never those read by the person.
    const texts = await savedTexts();
    const values = indicatorValuesOf(CURRENT_BY_ROLE, { language: 'fr', workdayHours: 7, t: (key, options) => i18next.t(key, options) }) ?? [];
    expect(values.filter((row) => row.value !== null).map((row) => plain(row.value ?? '')).filter((value) => !texts.includes(value))).toEqual([]);
    expect(texts.filter((text) => text === 'inconnu')).toHaveLength(2);
    const person = indicatorValuesOf(CURRENT_BY_PERSON, { language: 'fr', workdayHours: 7, t: (key, options) => i18next.t(key, options) }) ?? [];
    expect(person.map((row) => plain(row.value ?? '')).filter((value) => texts.includes(value) && !values.some((row) => plain(row.value ?? '') === value))).toEqual([]);
  });

  it('the page of none ends after the measures: no block Effect nor Next steps, no effect typed, no hours saved', { timeout: 15_000 }, async () => {
    const routes = routesOf({ [`GET ${ROUTES.comparison}`]: { json: presentComparison() }, [`GET ${ROUTES.sideMap}`]: { json: sheetSideMap(sideOf(null), 98.25, true) } });
    await run({ ...ASK, before: { kind: 'none' }, qualitative: 'Moins de relances.', rate: 45, currency: 'EUR' }, routes);
    const texts = await savedTexts();
    expect(['Thème', 'État des lieux', 'Causes', 'Mesures'].filter((title) => !texts.includes(title))).toEqual([]);
    expect(texts.filter((text) => ['Effet', 'Suite', 'Effet quantitatif', 'Effet qualitatif', 'Moins de relances.'].includes(text))).toEqual([]);
    expect(texts.filter((text) => /^(Heures gagnées|Gain|Charge|Irritants fermés|Étapes retirées)/.test(text))).toEqual([]);
  });
});

describe('the rate, the file', () => {
  it('the rate and the currency write the money of the sheet and no request carries them', { timeout: 15_000 }, async () => {
    const { sent, outcome } = await run({ ...ASK, rate: 87.65, currency: 'CHF' });
    expect(outcome).toEqual({ kind: 'done' });
    const carried = sent.map((call) => `${call.path}?${call.query.toString()} ${JSON.stringify(call.body ?? null)} ${[...call.headers.values()].join(' ')}`);
    expect(carried.filter((text) => /87[.,]?65|CHF/.test(text))).toEqual([]);
    const rate = plain(new Intl.NumberFormat('fr', { style: 'currency', currency: 'CHF' }).format(87.65));
    expect((await savedTexts()).some((text) => text.includes(rate))).toBe(true);
  });

  it('the file name carries the code, the name and the word of the sheet', { timeout: 15_000 }, async () => {
    await run(ASK);
    expect(downloads.files.map((file) => [file.name, file.content.type])).toEqual([[`CONGES_Conges-feuille-de-synthese_${day()}.pdf`, 'application/pdf']]);
    expect(pdfInfo(new TextDecoder('latin1').decode(await downloads.files[0]?.content.arrayBuffer()), 'Title')).toBe('CONGES - feuille de synthèse');
    downloads.files.length = 0;
    await i18next.changeLanguage('en');
    await run(ASK);
    expect(downloads.files.map((file) => file.name)).toEqual([`CONGES_Leave-improvement-summary_${day()}.pdf`]);
  });
});

describe('the abandon, the failures, another export', () => {
  it('cancelled while the before state is read, nothing more is read and nothing is saved', async () => {
    const held = heldReply();
    const controller = new AbortController();
    const sent = fakeApi(routesOf({ [`GET ${ROUTES.comparison}`]: held.reply }));
    const { editor, notes } = await editorOf(DETAILED);
    const running = exportImprovementSheet(editor, ASK, { signal: controller.signal, progress: () => undefined });
    await vi.waitFor(() => {
      expect(callsTo(sent, 'GET', ROUTES.comparison)).toHaveLength(1);
    });
    controller.abort();
    held.give({ json: milestoneComparison() });
    expect(await running).toEqual({ kind: 'cancelled' });
    expect([callsTo(sent, 'GET', ROUTES.sideMap), downloads.files, notes]).toEqual([[], [], [['Export annulé.', undefined]]]);
  });

  it('the progress first says the states are read', async () => {
    const texts: string[] = [];
    const controller = new AbortController();
    await run(ASK, routesOf(), controller, (text) => {
      texts.push(text);
      controller.abort();
    });
    expect(texts[0]).toBe('Lecture des états…');
  });

  it('a refusal of the host fails the export and nothing is saved', async () => {
    const { outcome, notes } = await run(ASK, routesOf({ [`GET ${ROUTES.comparison}`]: { refused: 403, code: 'ACCES_REFUSE', message: 'Accès refusé.' } }));
    // Said by the dialog, which stays open, with the message of the host, and no longer by a notification (lot 13, 13.28).
    expect([outcome, notes, downloads.files]).toEqual([{ kind: 'failed', message: 'Accès refusé.' }, [], []]);
  });

  it('asked while another export runs, the export is refused with the message of the exports, nothing read', async () => {
    const sent = fakeApi(routesOf());
    const { editor, notes } = await editorOf(DETAILED);
    editor.store.setState({ exporting: { format: 'wall', caption: null } });
    const outcome = await exportImprovementSheet(editor, ASK, { signal: new AbortController().signal, progress: () => undefined });
    expect(outcome).toEqual({ kind: 'refused', message: 'Export en cours…' });
    expect([sent, notes, downloads.files]).toEqual([[], [], []]);
  });
});

/** Runs the task from the detailed map, the flag of the exports noted each time a step is said; the abandon asked at the first step when told. */
async function flagged(routes: FakeRoutes, abandon: boolean) {
  fakeApi(routes);
  const { editor } = await editorOf(DETAILED);
  const controller = new AbortController();
  const during: unknown[] = [];
  const outcome = await exportImprovementSheet(editor, ASK, {
    signal: controller.signal,
    progress: () => {
      during.push(editor.store.getState().exporting);
      if (abandon) controller.abort();
    },
  });
  return { outcome, during, after: editor.store.getState().exporting };
}

describe('the flag of the exports, set by the sheet while it runs (as the exports of the map)', () => {
  it('another export asked while the sheet runs is refused or left alone, the flag that of the sheet until its file is saved', { timeout: 15_000 }, async () => {
    const held = heldReply();
    const sent = fakeApi(routesOf({ [`GET ${ROUTES.comparison}`]: held.reply }));
    const { editor } = await editorOf(DETAILED);
    const running = exportImprovementSheet(editor, ASK, { signal: new AbortController().signal, progress: () => undefined });
    await vi.waitFor(() => {
      expect(callsTo(sent, 'GET', ROUTES.comparison)).toHaveLength(1);
    });
    expect(editor.store.getState().exporting).toEqual({ format: 'sheet', caption: null });
    expect(await exportImprovementSheet(editor, ASK, { signal: new AbortController().signal, progress: () => undefined })).toEqual({ kind: 'refused', message: 'Export en cours…' });
    const asked = sent.length;
    await exportMap(editor, 'md');
    expect(sent).toHaveLength(asked);
    held.give({ json: milestoneComparison() });
    expect(await running).toEqual({ kind: 'done' });
    expect([editor.store.getState().exporting, downloads.files]).toEqual([null, [expect.objectContaining({ name: `CONGES_Conges-feuille-de-synthese_${day()}.pdf` })]]);
  });

  it('the flag is taken off after a failure and after the abandon; a refusal leaves the flag of the export that runs', async () => {
    const failed = await flagged(routesOf({ [`GET ${ROUTES.comparison}`]: { refused: 403, code: 'ACCES_REFUSE', message: 'Accès refusé.' } }), false);
    expect([failed.outcome, failed.during, failed.after]).toEqual([{ kind: 'failed', message: 'Accès refusé.' }, [{ format: 'sheet', caption: null }], null]);
    const cancelled = await flagged(routesOf(), true);
    expect([cancelled.outcome, cancelled.during, cancelled.after]).toEqual([{ kind: 'cancelled' }, [{ format: 'sheet', caption: null }], null]);
    fakeApi(routesOf());
    const { editor } = await editorOf(DETAILED);
    const wall = { format: 'wall', caption: null } as const;
    editor.store.setState({ exporting: wall });
    await exportImprovementSheet(editor, ASK, { signal: new AbortController().signal, progress: () => undefined });
    expect(editor.store.getState().exporting).toEqual(wall);
  });
});
