// documentEntries.ts
// The images the pages « Documents » of the PDF of the project show for a map (3.7, lot A, decision D10), without jsPDF: those its steps show in the order of its steps, each once with every step that shows it, then the images of the map alone; and the rows said of each, the steps by their code and label, the name of the image, the documents of the sheet.

import type { TFunction } from 'i18next';
import type { Schema } from '../../../../api/client.ts';
import { localizedName } from '../../../../shared/i18n/localizedName.ts';
import { nameLanguage } from '../../../../shared/i18n/textLanguage.ts';
import { isFreeImage, type LinkedImage } from '../../documents/imageApi.ts';
import { showsUnder } from '../../documents/stripModel.ts';
import { stepLabel } from '../../model/mapLayout.ts';

type MapView = Schema<'MapView'>;
type StepView = Schema<'StepView'>;
type DocumentMarker = Schema<'DocumentMarkerView'>;

/** An image of the pages « Documents »: the image whose bytes are read, the steps that show it in the order of the map (none for an image of the map), the documents of their sheets it is the picture of. */
export interface DocumentEntry {
  readonly image: LinkedImage;
  readonly steps: readonly StepView[];
  readonly documents: readonly DocumentMarker[];
}

/**
 * What tells one content from another, the view giving no fingerprint: the same image shown under one step more is a
 * second image of the same name, type, weight and size. Two images that differ by one of them are written apart.
 */
const contentKey = (image: LinkedImage): string => `${image.media_type}|${String(image.content_bytes)}|${String(image.width_px)}|${String(image.height_px)}|${image.name}`;

/**
 * The images of a map for the pages « Documents »: those its steps show, in the order of its steps, an image several
 * steps show written once, at the first of them, with all of them named (the image of a document produced and received,
 * or one content shown under several steps); then the images no step shows, each alone, as the strip ranges them.
 */
export function documentEntries(view: MapView): DocumentEntry[] {
  const images: readonly LinkedImage[] = view.attachments ?? [];
  const groups = new Map<string, { readonly image: LinkedImage; readonly steps: StepView[]; readonly documents: DocumentMarker[] }>();
  for (const step of view.steps) {
    for (const image of images.filter((candidate) => showsUnder(candidate, step))) {
      const key = contentKey(image);
      const group = groups.get(key) ?? { image, steps: [], documents: [] };
      groups.set(key, group);
      if (!group.steps.includes(step)) group.steps.push(step);
      const document = image.document_id == null ? undefined : step.markers.documents.find((marker) => marker.document_id === image.document_id);
      if (document !== undefined && !group.documents.some((known) => known.document_id === document.document_id)) group.documents.push(document);
    }
  }
  const alone = images.filter((image) => !view.steps.some((step) => showsUnder(image, step)));
  return [...groups.values(), ...alone.map((image) => ({ image, steps: [], documents: [] }))];
}

/** A row said of an image: its label, of the interface, written on the first row of its kind only, and its text in its face and its language. */
export interface DocumentRow {
  readonly label: string;
  readonly text: string;
  readonly face: 'regular' | 'bold';
  readonly grey: boolean;
  readonly language?: string;
}

/** The steps named of an image at most: past them an ellipsis, so that the image keeps its room on the page. */
export const STEP_ROWS_MAX = 12;

/** The documents of the sheet named of an image at most, for the same reason: with the steps, the rows still leave the image its room on a sheet in landscape. */
export const DOCUMENT_ROWS_MAX = 4;

const inLanguage = (language: string | null | undefined): { language?: string } => (language == null ? {} : { language });

/**
 * The rows of an image: each step that shows it by its code and its label in the language shown, or « Image of the map »,
 * or that its document waits to be filed for the image of a remainder;
 * its name, in the language the map was written in; each document of the sheet in the language its name is shown in.
 */
export function entryRows(entry: DocumentEntry, view: MapView, t: TFunction, shown: string): DocumentRow[] {
  const steps: DocumentRow[] = entry.steps.slice(0, STEP_ROWS_MAX).map((step, index) => ({
    label: index === 0 ? t('project_pdf.fact_step') : '', text: `${step.code} ${stepLabel(step, shown)}`, face: 'bold', grey: false,
    ...inLanguage(nameLanguage(shown, step.source_language, step.translations)),
  }));
  if (entry.steps.length > STEP_ROWS_MAX) steps.push({ label: '', text: '\u2026', face: 'bold', grey: false });
  if (entry.steps.length === 0) steps.push({ label: '', text: t(isFreeImage(entry.image) ? 'project_pdf.map_image' : 'project_pdf.held_image'), face: 'regular', grey: true });
  const documents: DocumentRow[] = entry.documents.slice(0, DOCUMENT_ROWS_MAX).map((document, index) => ({
    label: index === 0 ? t('project_pdf.fact_document') : '', face: 'regular', grey: false,
    text: localizedName({ name: document.name, source_language: document.language ?? '', name_translations: document.translations ?? {} }, shown),
    ...inLanguage(nameLanguage(shown, document.language, document.translations)),
  }));
  if (entry.documents.length > DOCUMENT_ROWS_MAX) documents.push({ label: '', text: '\u2026', face: 'regular', grey: false });
  return [...steps, { label: t('project_pdf.fact_image'), text: entry.image.name, face: 'regular', grey: false, ...inLanguage(view.languages.origin) }, ...documents];
}
