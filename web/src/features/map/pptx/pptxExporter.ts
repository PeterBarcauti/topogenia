// pptxExporter.ts
// The export of the presentation as PowerPoint slides (decision 158, points 6, 7 and 10): what the dialog says before it (the number of slides, before and after offered or why not); then, before any image and without a file when one fails, the readings (the project for its classification, the comments read strictly, the milestones, the comparison where before and after is offered, on the project of the presentation); the timeline of the video set for the slides, the deck, the images one after the other, the file written and saved under the code and the name of the map; the abandon heard between two images; the readings, the drawing and the saving given by dependencies the tests replace.

import { api, type Schema } from '../../../api/client.ts';
import { download, exportFileName } from '../../../shared/download.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { compareStates, CURRENT_STATE, listMilestones, type BeforeAfter, type MilestonesView, type StateComparisonView } from '../../milestones/api/milestonesApi.ts';
import { fontFaces } from '../export/capture.ts';
import { exportFailure } from '../export/exportFailure.ts';
import { svgIcons } from '../export/svgIcons.ts';
import { mapInLanguage } from '../export/translatedMap.ts';
import { analysisMarksOf } from '../model/analysis.ts';
import type { CommentLine } from '../presenter/model/script.ts';
import { tourOf } from '../presenter/model/tour.ts';
import { analysisLook, classificationText, setupOf } from '../state/actions/exports.ts';
import type { MapEditor } from '../state/editor.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { loadMapComments, prepareVideoTimeline, stageInputsOf, type VideoRuntimeDeps } from '../video/videoExporter.ts';
import { readVideoPalette } from '../video/videoStageCanvas.ts';
import type { VideoExportSettings } from '../video/videoTypes.ts';
import { deckOf, type DeckBeforeAfter } from './pptxDeck.ts';
import { deckPictures, type PptxImageDeps } from './pptxImages.ts';
import { writePptx } from './pptxPackage.ts';
import { lookOf } from './pptxParts.ts';

type MapView = Schema<'MapView'>;

/**
 * What the export may be given instead of the host and the browser (the tests): the project, the milestones and the
 * comparison read, the rasterizer of a scene and the encoder of an image, the saving of the file.
 */
export interface PptxRuntimeDeps extends PptxImageDeps, Pick<VideoRuntimeDeps, 'readProject'> {
  readonly readMilestones?: (projectId: string, signal: AbortSignal) => Promise<Pick<MilestonesView, 'before_after'>>;
  readonly compare?: (projectId: string, originId: string, signal: AbortSignal) => Promise<Pick<StateComparisonView, 'indicators' | 'role'>>;
  readonly save?: (content: Blob, name: string) => void;
}

/** What the dialog says before the export: the number of slides, and before and after as the host offers it, with its reason when it does not. */
export interface PptxOffer {
  readonly slides: number;
  readonly beforeAfter: BeforeAfter;
}

/** An export asked: the editor and the map it shows, the abandon, the slide being made (its rank from 1, the number of the slides), the dependencies. */
export interface ExportPptxOptions {
  readonly editor: MapEditor;
  readonly map: MapView;
  readonly signal: AbortSignal;
  readonly onProgress?: (slide: number, slides: number) => void;
  readonly deps?: PptxRuntimeDeps;
  /** The notes of the workshop hidden or shown on the images; absent, as the person prefers (3.6, lot 13). */
  readonly hideNotes?: boolean;
}

/** How an export ended: the file saved, its name and its slides; cancelled, nothing saved; failed, nothing saved, with the message to show. */
export type PptxOutcome =
  | { readonly kind: 'done'; readonly fileName: string; readonly slides: number }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'failed'; readonly message: string };

/**
 * The setting of the slides (point 6): the timeline of a video in 1080p at its speed, with the sentences of the steps and
 * of the passages, from the start of the tour; the ceiling of its duration does not apply, a slide has no duration.
 */
const SLIDES: VideoExportSettings = { resolution: '1080p', speed: 1, stepMessages: true, flowMessages: true };

const PPTX_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/** The origin before and after compares the map with, as the presentation reads it: offered by the host with its origin, else none. */
const originOf = (beforeAfter: BeforeAfter): string | null => (beforeAfter.offered ? beforeAfter.origin_id : null);

/** The slides of a map: the title, one per stop of the tour from its start, before and after when offered, the summary. */
const slidesOf = (map: MapView, offered: boolean): number => tourOf(map, null).stops.length + (offered ? 3 : 2);

const readMilestones = (deps: PptxRuntimeDeps, map: MapView, signal: AbortSignal) => (deps.readMilestones ?? listMilestones)(map.project_id, signal);

/** What the dialog says before the export: the milestones of the project of the map read, the slides counted, before and after offered or why not. */
export async function readPptxOffer(map: MapView, signal: AbortSignal, deps: PptxRuntimeDeps = {}): Promise<PptxOffer> {
  const { before_after: beforeAfter } = await readMilestones(deps, map, signal);
  return { slides: slidesOf(map, originOf(beforeAfter) !== null), beforeAfter };
}

/** What the slides are written from, read before any image. */
interface Readings {
  readonly classification: string;
  readonly comments: Readonly<Record<string, readonly CommentLine[]>>;
  readonly beforeAfter: DeckBeforeAfter;
}

/**
 * The readings that stop the export (point 7), on the project of the map, the one the presentation reads: the project for
 * its classification, the comments read strictly (a failure stops, where the video goes on without them), the milestones;
 * then the comparison of the origin with now, only where before and after is offered.
 */
async function readingsOf(editor: MapEditor, map: MapView, signal: AbortSignal, deps: PptxRuntimeDeps): Promise<Readings> {
  const readProject = deps.readProject ?? ((id: string, sig: AbortSignal) => api.get('/api/projects/{id}', { path: { id }, signal: sig }));
  const [project, comments, milestones] = await Promise.all([
    readProject(map.project_id, signal), loadMapComments(editor.comments, map.id, signal, true), readMilestones(deps, map, signal),
  ]);
  signal.throwIfAborted();
  const origin = originOf(milestones.before_after);
  const compare = deps.compare ?? ((projectId: string, before: string, sig: AbortSignal) => compareStates(projectId, before, CURRENT_STATE, { indicators: true, signal: sig }));
  const compared = origin === null ? null : await compare(map.project_id, origin, signal);
  signal.throwIfAborted();
  // The host gives the indicators of a comparison that asks for them; none, the table has its headers alone.
  const comparison = compared === null ? null : { indicators: compared.indicators ?? [], role: compared.role };
  return { classification: classificationText(project), comments, beforeAfter: { offered: origin !== null, comparison } };
}

/** The value of a token of the charter on the page at the moment of the export (spec 9.2: no colour is written in the code). */
const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** The file of the slides: the readings, the timeline, the deck, the images, the package, saved under the code and the name of the map in the language shown. */
async function slidesFile({ editor, map: asWritten, signal, onProgress, deps = {}, hideNotes }: ExportPptxOptions): Promise<{ readonly fileName: string; readonly slides: number }> {
  signal.throwIfAborted();
  // The pain points said and the documents drawn are those of the language shown where they are translated (lot 13).
  const map = mapInLanguage(asWritten, editor.store.getState().shown?.language ?? i18next.language);
  const readings = await readingsOf(editor, map, signal, deps);
  const [icons, fonts, timeline] = await Promise.all([svgIcons(), fontFaces().catch(() => ''), prepareVideoTimeline(editor, map, { ...SLIDES, ...(hideNotes === undefined ? {} : { hideNotes }) }, readings.comments)]);
  signal.throwIfAborted();
  const language = i18next.language;
  const setup = setupOf(editor, hideNotes);
  const deck = deckOf({
    timeline, comments: readings.comments, classification: readings.classification, beforeAfter: readings.beforeAfter, role: map.rights.role,
    ui: { language, t: await shownTexts(language) }, codes: setup.preferences.showCodes, look: lookOf(token),
  });
  const slides = deck.slides.length;
  onProgress?.(1, slides);
  const analysis = editor.preferences.getState().showAnalysis ? { marks: analysisMarksOf(map.value_stream, map.steps), look: analysisLook() } : null;
  const stage = stageInputsOf(map, timeline, { icons, fonts, palette: readVideoPalette(), setup, analysis });
  // The image of a stop is that of its slide: the title first, so the stop of rank 0 is the second slide.
  const pictures = await deckPictures({ timeline, stage, classification: readings.classification, language, signal, onStop: (stop) => onProgress?.(stop + 2, slides) }, deps);
  signal.throwIfAborted();
  onProgress?.(slides, slides);
  const bytes = await writePptx(deck, pictures);
  signal.throwIfAborted();
  const name = localizedName({ name: map.name, source_language: map.source_language, name_translations: map.translations }, timeline.language);
  const fileName = exportFileName(map.project_code, name, '.pptx');
  (deps.save ?? download)(new Blob([bytes.slice()], { type: PPTX_TYPE }), fileName);
  return { fileName, slides };
}

/**
 * Exports the presentation of the map shown as PowerPoint slides: the file saved, or nothing. Cancelled, it says so; failed,
 * it gives the message of the host, else that of a failed export, in the language of the interface.
 */
export async function exportPresentationPptx(options: ExportPptxOptions): Promise<PptxOutcome> {
  try {
    const { fileName, slides } = await slidesFile(options);
    return { kind: 'done', fileName, slides };
  } catch (failure) {
    if (options.signal.aborted) return { kind: 'cancelled' };
    return { kind: 'failed', message: exportFailure(failure) };
  }
}
