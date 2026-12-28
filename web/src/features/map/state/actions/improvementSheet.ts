// improvementSheet.ts
// The task of the summary sheet of an improvement (ADR 156, § 2.6 and § 2.9 of the lot 6): the states offered before, in their order, each named with its date; the project and its milestones read, then what the state chosen reads, by the role, never the map of the editor nor what the person reads; the content, then its one page; the rate and its currency given by the dialog, never in a request; the progress said, the abandon heard between two readings; the file saved, or nothing; refused while another export runs, holding the flag of the exports while it runs.

import { api, type Schema } from '../../../../api/client.ts';
import { download, exportFileName } from '../../../../shared/download.ts';
import { i18next, type Translate } from '../../../../shared/i18n/i18n.ts';
import { localizedName } from '../../../../shared/i18n/localizedName.ts';
import { compareStates, CURRENT_STATE, listMilestones, stateMap, type MilestoneView } from '../../../milestones/api/milestonesApi.ts';
import { exportFailure } from '../../export/exportFailure.ts';
import { sheetContent, type SheetReads } from '../../export/improvement/sheetContent.ts';
import { buildSheetPdf } from '../../export/improvement/sheetPdf.ts';
import { readsInLanguage, wantsTranslations } from '../../export/improvement/sheetTranslations.ts';
import type { MapImage } from '../../export/pdf.ts';
import { pdfFontSource } from '../../export/pdfFonts.ts';
import { mapRaster } from '../../export/project/mapRaster.ts';
import type { Paper } from '../../export/wallPrint.ts';
import { snapshotDate } from '../../model/snapshots.ts';
import type { MapEditor } from '../editor.ts';
import { projectDescription } from './projectDescription.ts';
import { classificationText, drawLine, pdfHeader, setupOf, svgLook, svgText, windowPainter } from './exports.ts';

type MapView = Schema<'MapView'>;
type SnapshotsView = Schema<'SnapshotsView'>;
type SnapshotView = Schema<'SnapshotView'>;

/** The state the sheet starts from: a milestone or the origin, a photo or the reference, or none (the proposal of an improvement). */
export type BeforeState = { readonly kind: 'milestone' | 'photo'; readonly id: string } | { readonly kind: 'none' };

/** What the dialog asks: the state before, the paper, the sign-off block or not, the rate and its currency (none when not usable), the qualitative effect. */
export interface ImprovementSheetAsk {
  readonly before: BeforeState;
  readonly paper: Paper;
  readonly signoff: boolean;
  readonly rate: number | null;
  readonly currency: string | null;
  readonly qualitative: string;
}

/** What the task runs with: the abandon of the dialog (Cancel, Escape, its closing), and where the step is said. */
export interface ImprovementSheetRun {
  readonly signal: AbortSignal;
  readonly progress: (text: string) => void;
}

/** How the task ended: saved, cancelled, failed or refused while another export runs, the last two with the message the dialog says. */
export type ImprovementSheetOutcome = { readonly kind: 'done' | 'cancelled' } | { readonly kind: 'failed' | 'refused'; readonly message: string };

/** A state offered before, as the dialog lists it: its value in the list, its group, the state the task reads, its name and the moment it was set, a reference or not. */
export interface BeforeChoice {
  readonly value: string;
  readonly group: 'milestones' | 'photos';
  readonly before: BeforeState;
  readonly name: string;
  readonly at: string;
  readonly reference: boolean;
}

/** The value of none in the list of the dialog. */
export const NO_BEFORE = 'none';

/** The photos of the project and its reference, read in their route (contract D 2.6). */
const readSnapshots = (projectId: string, signal: AbortSignal): Promise<SnapshotsView> =>
  api.get('/api/projects/{id}/snapshots', { path: { id: projectId }, signal });

/** The later first, by the moment read as a date. */
const latestFirst = (first: { readonly created_at: string }, second: { readonly created_at: string }): number =>
  Date.parse(second.created_at) - Date.parse(first.created_at);

/**
 * The states offered before (§ 2.9), in their order: the origin first, then the milestones, the latest first; the
 * reference, then the photos, the latest first. None is not among them: the dialog offers it last.
 */
export async function beforeChoices(projectId: string, signal: AbortSignal): Promise<BeforeChoice[]> {
  const [listed, snapshots] = await Promise.all([listMilestones(projectId, signal), readSnapshots(projectId, signal)]);
  const milestone = (found: MilestoneView): BeforeChoice => ({
    value: `milestone:${found.id}`, group: 'milestones', before: { kind: 'milestone', id: found.id }, name: found.name, at: found.created_at, reference: false,
  });
  const photo = (found: SnapshotView, reference: boolean): BeforeChoice => ({
    value: `photo:${found.id}`, group: 'photos', before: { kind: 'photo', id: found.id }, name: found.label, at: found.created_at, reference,
  });
  const origins = listed.milestones.filter((found) => found.kind === 'origin');
  const milestones = listed.milestones.filter((found) => found.kind !== 'origin').sort(latestFirst);
  return [
    ...[...origins, ...milestones].map(milestone),
    ...(snapshots.baseline === null ? [] : [photo(snapshots.baseline, true)]),
    ...[...snapshots.photos].sort(latestFirst).map((found) => photo(found, false)),
  ];
}

/** The name of a state offered, with its date, as the band of the sheet names it: a milestone or the origin by its name, the reference and a photo by their label. */
export function beforeLabel(choice: BeforeChoice, language: string, t: Translate): string {
  const date = snapshotDate(choice.at, language);
  if (choice.group === 'milestones') return t('comparison.side_milestone', { name: choice.name, date });
  return t(choice.reference ? 'target.reference' : 'improvement_sheet.photo_side', { label: choice.name, date });
}

/** The pain points now, as the role reads them: the current state compared with itself, without indicators. */
const presentOf = (projectId: string, signal: AbortSignal) => compareStates(projectId, CURRENT_STATE, CURRENT_STATE, { indicators: false, signal });

/** A photo or the reference, as the sheet reads it: what the role reads of it, never what the person reads. */
async function photoReads(projectId: string, id: string, signal: AbortSignal): Promise<SheetReads> {
  const snapshots = await readSnapshots(projectId, signal);
  const photo = [...(snapshots.baseline === null ? [] : [snapshots.baseline]), ...snapshots.photos].find((found) => found.id === id);
  if (photo === undefined) throw new Error('The photo chosen is no longer in the project.');
  signal.throwIfAborted();
  const { label, origin, created_at: createdAt, updated_at: updatedAt, changes_by_role: byRole } = photo;
  return { kind: 'photo', photo: { label, origin, created_at: createdAt, updated_at: updatedAt, changes_by_role: byRole }, present: await presentOf(projectId, signal) };
}

/**
 * What the state chosen reads (§ 2.6), one reading after the other, the abandon heard between them: an origin or a
 * milestone, its comparison with now and the root map of each side, without parent_step; a photo, the route of the photos
 * and the pain points now; none, the indicators now by the role, the pain points now and the current root map. Never the
 * map of the editor, never what the person reads.
 */
async function readsOf(projectId: string, before: BeforeState, signal: AbortSignal): Promise<SheetReads> {
  if (before.kind === 'photo') return photoReads(projectId, before.id, signal);
  if (before.kind === 'milestone') {
    const comparison = await compareStates(projectId, before.id, CURRENT_STATE, { indicators: true, signal });
    signal.throwIfAborted();
    const beforeMap = await stateMap(projectId, before.id, null, signal);
    signal.throwIfAborted();
    return { kind: 'state', comparison, beforeMap, afterMap: await stateMap(projectId, CURRENT_STATE, null, signal) };
  }
  const snapshots = await readSnapshots(projectId, signal);
  signal.throwIfAborted();
  const present = await presentOf(projectId, signal);
  signal.throwIfAborted();
  return { kind: 'none', snapshots: { current_by_role: snapshots.current_by_role }, present, currentMap: await stateMap(projectId, CURRENT_STATE, null, signal) };
}

/** The image of a thumbnail: the root map of its side drawn as the PDF of the project draws a map (documentMaps), never with the empty rows of the map shown. */
function thumbnailOf(editor: MapEditor, shown: string, classification: string): (view: MapView) => Promise<MapImage> {
  // The thumbnail is the size of a stamp: the workshop notes, which nobody would read there, are left out.
  const setup = setupOf(editor, true);
  const analysis = editor.preferences.getState().showAnalysis;
  return async (view) => {
    const name = localizedName({ name: view.name, source_language: view.source_language, name_translations: view.translations }, shown);
    const { title } = pdfHeader(view, name, classification, shown);
    const svg = await svgText(view, shown, { title, caption: classification, editable: false, analysis }, { ...setup, rows: {} });
    return mapRaster(svg.text, windowPainter(svg.text, svgLook().surface));
  };
}

/** The file of the sheet: the project and its milestones, the readings of the state chosen, the content, the page; saved under the code, the name and the word of the sheet. */
async function sheetFile(editor: MapEditor, map: MapView, ask: ImprovementSheetAsk, run: ImprovementSheetRun, t: Translate): Promise<void> {
  const { signal } = run;
  const language = i18next.language;
  const shown = editor.store.getState().shown?.language ?? language;
  run.progress(t('improvement_sheet.reading'));
  const project = await api.get('/api/projects/{id}', { path: { id: map.project_id }, signal });
  signal.throwIfAborted();
  const { milestones } = await listMilestones(map.project_id, signal);
  signal.throwIfAborted();
  const read = await readsOf(map.project_id, ask.before, signal);
  signal.throwIfAborted();
  // The comparison and the project give their texts as they were written: the translations are read beside, when one is wanted (lot 13).
  const root = project.root_map_id;
  const reads = wantsTranslations(read, shown) ? readsInLanguage(read, await api.get('/api/maps/{id}/action-plan', { path: { id: root }, signal }), shown) : read;
  signal.throwIfAborted();
  const described = await projectDescription(project, root, shown, null, signal);
  const description = described === null ? null : { text: described.text, language: described.language ?? project.source_language };
  signal.throwIfAborted();
  // The host sends the hours of a working day of every project, its default when the project keeps none: 7 is that default.
  const writing = { language, workdayHours: project.workday_hours ?? 7, t };
  const date = new Date();
  const content = sheetContent(reads, { project, description, milestones, writing, shown, date, rate: ask.rate, currency: ask.currency, qualitative: ask.qualitative });
  run.progress(t('project_pdf.writing', { page: 1 }));
  const word = t('improvement_sheet.file');
  const title = `${project.code} - ${word}`;
  const image = thumbnailOf(editor, shown, classificationText(project));
  const blob = await buildSheetPdf({ content, paper: ask.paper, signoff: ask.signoff, date, title }, { fonts: await pdfFontSource(), writing, image, draw: drawLine });
  signal.throwIfAborted();
  download(blob, exportFileName(project.code, `${localizedName(project, shown)} - ${word}`, '.pdf'));
}

/**
 * Exports the summary sheet from the map shown, as the dialog asks it: saved by the browser and « Export terminé… »;
 * cancelled, nothing saved and « Export annulé. »; anything else, failed, with the message of the host or that of a failed
 * export for the dialog, which stays open. Nothing goes through the writes of the map, and
 * the canvas is not put in its state of export. Asked while another export runs, it is refused, as the PDF of the project
 * is; while it runs, it holds the flag of the exports (`sheet`), as the exports of the map do, so that another export is
 * refused or left alone, and takes it off at its end, saved, failed or cancelled.
 */
export async function exportImprovementSheet(editor: MapEditor, ask: ImprovementSheetAsk, run: ImprovementSheetRun): Promise<ImprovementSheetOutcome> {
  const fixed = i18next.getFixedT(i18next.language);
  const t: Translate = (key, options) => fixed(key, options);
  const { map, exporting } = editor.store.getState();
  if (map === null) return { kind: 'failed', message: t('export.failed') };
  if (exporting !== null) return { kind: 'refused', message: t('export.running') };
  editor.store.setState({ exporting: { format: 'sheet', caption: null } });
  try {
    await sheetFile(editor, map, ask, run, t);
    editor.notify(t('export.done'), 'success');
    return { kind: 'done' };
  } catch (failure) {
    if (run.signal.aborted) {
      editor.notify(t('project_pdf.cancelled'));
      return { kind: 'cancelled' };
    }
    return { kind: 'failed', message: exportFailure(failure) };
  } finally {
    editor.store.setState({ exporting: null });
  }
}
