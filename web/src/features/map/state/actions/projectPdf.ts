// projectPdf.ts
// The task of the PDF of the project (ADR 113): the project read, the maps walked from the map the export starts at, then the copy for a pdf (the only source of the sheets, read once), the rule set in the language of the process when a sheet cites a rule, and the action plan; each map drawn from its view when its page is written; when the pages « Documents » are asked (3.7, lot A), the bytes of each image read by the route of the images when its page is written, one at a time; the progress said, the abandon heard between two readings, two maps and two pages; the file saved, or nothing; refused while another export runs.

import type { TFunction } from 'i18next';
import { api, type Schema } from '../../../../api/client.ts';
import { download, exportFileName } from '../../../../shared/download.ts';
import { i18next } from '../../../../shared/i18n/i18n.ts';
import { formatLongDate } from '../../../../shared/i18n/formatDate.ts';
import { localizedName } from '../../../../shared/i18n/localizedName.ts';
import { nameLanguage } from '../../../../shared/i18n/textLanguage.ts';
import { pmapOf, type PmapDocument } from '../../../../shared/pmap.ts';
import { exportFailure } from '../../export/exportFailure.ts';
import { pdfFontSource } from '../../export/pdfFonts.ts';
import { documentPicture } from '../../export/project/documentPicture.ts';
import { mapRaster } from '../../export/project/mapRaster.ts';
import {
  buildProjectPdf, copySheets, PROJECT_PDF_LIMITS, ProjectPdfRefusal,
  type CopySheet, type ProjectPdfChoice, type ProjectPdfFacts, type ProjectPdfMap, type ProjectPdfProgress,
} from '../../export/project/projectPdf.ts';
import { branchOffered, walkProject } from '../../export/project/projectWalk.ts';
import type { WrittenText } from '../../export/translatedTexts.ts';
import { readRules } from '../../../rules/rulesApi.ts';
import type { MapEditor } from '../editor.ts';
import { attachmentContent } from './attachments.ts';
import { classificationText, drawLine, pdfHeader, setupOf, svgLook, svgText, windowPainter, type SvgSetup } from './exports.ts';
import { projectDescription } from './projectDescription.ts';

type MapView = Schema<'MapView'>;
type ProjectDetail = Schema<'ProjectDetail'>;

/** Where the document starts: the main map of the project, or the map shown and its levels. */
export type ProjectPdfScope = 'project' | 'branch';

/** What the dialog asks: the scope, its boxes, and the workshop notes hidden or shown (absent, as the person prefers; 3.6, lot 13). */
export interface ProjectPdfAsk {
  readonly scope: ProjectPdfScope;
  readonly choice: ProjectPdfChoice;
  readonly hideNotes?: boolean;
}

/** What the dialog shows while the task runs: the step said, and its bar (the maps drawn of the total; no value while unknown). */
export interface ProjectPdfStatus {
  readonly text: string;
  readonly value: number | null;
  readonly max: number | null;
}

/** What the task runs with: the abandon of the dialog (Cancel, Escape, its closing), and where the progress is said. */
export interface ProjectPdfRun {
  readonly signal: AbortSignal;
  readonly progress: (status: ProjectPdfStatus) => void;
}

/** Why the export is refused: past the maps or the pages, or another export running. */
export type ProjectPdfReason = 'maps' | 'pages' | 'busy';

/** How the task ended: saved, cancelled, or not made, its message said by the dialog, which stays open: failed, or refused by a bound or by an export running. */
export type ProjectPdfOutcome =
  | { readonly kind: 'done' | 'cancelled' }
  | { readonly kind: 'failed'; readonly message: string }
  | { readonly kind: 'refused'; readonly reason: ProjectPdfReason; readonly message: string };

/**
 * The texts of the refusals, said in the dialog. Past the maps, the advice is what the dialog offers there: on a detailed
 * map asked for the whole project, its branch; else, a detailed map further down to open, then its branch. Past the pages,
 * a detailed map and its levels are advised on a detailed map only; the main map is told to untick the sheets.
 */
function refusedOf(reason: ProjectPdfReason, t: TFunction, map: MapView, ask: ProjectPdfAsk): ProjectPdfOutcome {
  const scope = t('project_pdf.scope_branch');
  const maps = ask.scope === 'project' && branchOffered(map) ? 'project_pdf.too_many_maps' : 'project_pdf.too_many_maps_below';
  // Past the pages, a detailed map and its levels are advised only where there is one to export.
  const pages = branchOffered(map) ? 'project_pdf.too_many_pages' : 'project_pdf.too_many_pages_top';
  const message = reason === 'busy' ? t('export.running') : reason === 'maps' ? t(maps, { max: PROJECT_PDF_LIMITS.maps, scope }) : t(pages, { max: PROJECT_PDF_LIMITS.pages });
  return { kind: 'refused', reason, message };
}

/** The progress of the writing as the dialog says it: the bar follows the maps drawn, then the images read, the text the last step. */
function writingProgress(run: ProjectPdfRun, t: TFunction): (step: ProjectPdfProgress) => void {
  let bar: Pick<ProjectPdfStatus, 'value' | 'max'> = { value: null, max: null };
  return (step) => {
    if (step.kind !== 'writing') bar = { value: step.index, max: step.total };
    const text = step.kind === 'writing' ? t('project_pdf.writing', { page: step.page })
      : t(step.kind === 'drawing' ? 'project_pdf.drawing' : 'project_pdf.reading_image', { index: step.index, total: step.total });
    run.progress({ text, ...bar });
  };
}

/** The copy of the branch the export starts at, with the sheets as the person sees them, read for a pdf (the host writes its event). */
async function readSheets(start: string, signal: AbortSignal): Promise<PmapDocument> {
  signal.throwIfAborted();
  return pmapOf(await api.get('/api/maps/{id}/pmap', { path: { id: start }, query: { purpose: 'pdf' }, signal }));
}

/** What a map is drawn with: the preferences of the person, its band of the value stream as the box says, the empty rows of the map shown only. */
const setupFor = (setup: SvgSetup, view: MapView, shownId: string, stream: boolean): SvgSetup => ({
  preferences: { ...setup.preferences, showValueStream: stream }, rows: view.id === shownId ? setup.rows : {},
});

/** The maps of the walk for the document: each named and titled as the PDF of a map, its image drawn from its view only when its page is written. */
function documentMaps(editor: MapEditor, views: readonly MapView[], shown: string, classification: string, ask: ProjectPdfAsk): ProjectPdfMap[] {
  const setup = setupOf(editor, ask.hideNotes);
  const shownId = editor.store.getState().map?.id ?? '';
  const analysis = editor.preferences.getState().showAnalysis;
  return views.map((view) => {
    const name = localizedName({ name: view.name, source_language: view.source_language, name_translations: view.translations }, shown);
    const header = pdfHeader(view, name, classification, shown);
    const image = async () => {
      const svg = await svgText(view, shown, { title: header.title, caption: classification, editable: false, analysis }, setupFor(setup, view, shownId, ask.choice.stream));
      return mapRaster(svg.text, windowPainter(svg.text, svgLook().surface));
    };
    const { title, subtitle } = header.languages ?? {};
    return { view, name, title: header.title, path: header.subtitle, image, ...(title === undefined ? {} : { language: title }), ...(subtitle === undefined ? {} : { pathLanguage: subtitle }) };
  });
}

/** The facts of the title page: the project named in the language shown, the day alone, its description or the summary of the first map, the scope. */
function factsOf(project: ProjectDetail, about: WrittenText | null, first: MapView, scope: string | null, shown: string, classification: string): ProjectPdfFacts {
  const summary = first.summary ?? null;
  // The languages the names and texts are written in (B8): a name or the description the one it is shown in, else its own.
  const own = (key: string, language: string | null | undefined): Record<string, string> => (language == null ? {} : { [key]: language });
  const languages: NonNullable<ProjectPdfFacts['languages']> = {
    ...own('name', nameLanguage(shown, project.source_language, project.name_translations)), ...own('description', about?.language),
    ...own('summary', summary === null ? null : nameLanguage(shown, summary.source_language, summary.translations)),
    ...own('scope', scope === null ? null : nameLanguage(shown, first.source_language, first.translations)),
  };
  return {
    name: localizedName(project, shown), code: project.code, classification,
    date: formatLongDate(new Date(), i18next.language),
    description: about?.text ?? null,
    summary: summary === null ? null : localizedName({ name: summary.text, source_language: summary.source_language, name_translations: summary.translations }, shown),
    scope, languages,
  };
}

/** The file of the project: the readings in their order, then the document; a bound passed gives its refusal, nothing read past it. */
async function projectFile(editor: MapEditor, map: MapView, ask: ProjectPdfAsk, run: ProjectPdfRun, t: TFunction): Promise<ProjectPdfOutcome> {
  const { signal } = run;
  const shown = editor.store.getState().shown?.language ?? i18next.language;
  const project = await api.get('/api/projects/{id}', { path: { id: map.project_id }, signal });
  const classification = classificationText(project);
  const start = ask.scope === 'branch' ? map.id : map.breadcrumb[0]?.map_id ?? project.root_map_id;
  const walk = await walkProject(start, { signal, progress: (count) => { run.progress({ text: t('project_pdf.reading', { count }), value: null, max: null }); } });
  if (walk.kind === 'too_many') return refusedOf('maps', t, map, ask);
  const [first] = walk.maps;
  if (first === undefined) throw new Error('The walk read no map.');
  if (ask.choice.sheets) run.progress({ text: t('project_pdf.reading_sheets'), value: null, max: null });
  const copy = ask.choice.sheets ? await readSheets(start, signal) : null;
  const sheets = copy === null ? new Map<string, CopySheet>() : copySheets(copy);
  // The rule set in the language the process is shown in, as its sheets, read only when one of the copy cites a rule: the annex defines them (lot 4, lot 13).
  const cites = [...sheets.values()].some((found) => (found.sheet.rules ?? []).length > 0);
  const rules = cites ? await readRules(map.project_id, shown, signal) : null;
  signal.throwIfAborted();
  const plan = ask.choice.plan ? await api.get('/api/maps/{id}/action-plan', { path: { id: start }, signal }) : null;
  const scope = ask.scope === 'branch' ? localizedName({ name: first.name, source_language: first.source_language, name_translations: first.translations }, shown) : null;
  const facts = factsOf(project, await projectDescription(project, start, shown, copy?.project ?? null, signal), first, scope, shown, classification);
  const content = { facts, choice: ask.choice, maps: documentMaps(editor, walk.maps, shown, classification, ask), sheets, plan, depthCut: walk.depthCut, rules };
  // The bytes of an image as they were joined, asked when its page is written: the same route in both modes.
  const picture = async (image: { readonly id: string }) => documentPicture(await attachmentContent(image.id, signal));
  const tools = { fonts: await pdfFontSource(), t, language: i18next.language, shown, draw: drawLine, signal, progress: writingProgress(run, t), picture };
  const blob = await buildProjectPdf(content, tools);
  signal.throwIfAborted();
  download(blob, exportFileName(project.code, `${facts.name} - ${t('project_pdf.file')}`, '.pdf'));
  return { kind: 'done' };
}

/**
 * Exports the project as one PDF from the map shown, as the dialog asks it: saved by the browser and « Export terminé… »;
 * cancelled, nothing saved and « Export annulé. »; a bound passed, its refusal given to the dialog; anything else, failed,
 * nothing saved and what the host said given to the dialog.
 * Nothing goes through the writes of the map, and the canvas is not put in its state of export. Asked while another
 * export runs, it is refused, as the other exports leave alone one asked meanwhile (the dialog is modal: none starts
 * while it runs).
 */
export async function exportProjectPdf(editor: MapEditor, ask: ProjectPdfAsk, run: ProjectPdfRun): Promise<ProjectPdfOutcome> {
  const t = i18next.getFixedT(i18next.language);
  const { map, exporting } = editor.store.getState();
  if (map === null) return { kind: 'failed', message: t('export.failed') };
  if (exporting !== null) return refusedOf('busy', t, map, ask);
  try {
    const outcome = await projectFile(editor, map, ask, run, t);
    if (outcome.kind === 'done') editor.notify(t('export.done'), 'success');
    return outcome;
  } catch (error) {
    if (run.signal.aborted) {
      editor.notify(t('project_pdf.cancelled'));
      return { kind: 'cancelled' };
    }
    if (error instanceof ProjectPdfRefusal) return refusedOf(error.reason, t, map, ask);
    return { kind: 'failed', message: exportFailure(error) };
  }
}
