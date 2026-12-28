// streamPdf.ts
// The pages of the value stream in the PDF of a map, with its layer on (spec 3.0 section 15.4, ADR 086): the summary and its base, the main path a row a step, the check grouped by code with the object of each mention, the texts of the panel.

import type { Schema } from '../../../api/client.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { nameLanguage } from '../../../shared/i18n/textLanguage.ts';
import { streamPanelOf, type CheckSubject } from '../model/streamPanel.ts';
import type { StreamPdfContent, StreamPdfLine } from './pdf.ts';
import { facts } from '../../../shared/i18n/assembly.ts';

/** The language of a name as an option of a line: none when it is not given. */
const written = (language: string | null | undefined): { language?: string } => (language === undefined || language === null ? {} : { language });

/** The line of the object of a mention: the name the panel gives it, in the language of that name. */
const subjectLine = (subject: CheckSubject): StreamPdfLine => ({ text: subject.name === '' ? subject.code : subject.name, indent: true, ...written(subject.language) });

/**
 * The content of the pages: the numbers in the language of the interface, the steps named in the language shown. Each line
 * carries the language of its text (B8): a step the language it is shown in (its own when it has no translation), the
 * object of a mention the language of its name; the texts of the interface, the lines without one, that of the interface.
 */
export function streamPdfOf(map: Schema<'MapView'>, shown: string, mapTitle: string, language: string, t: Translate): StreamPdfContent {
  const figure = streamPanelOf(map, shown, { language, workdayHours: map.value_stream.work_time.workday_hours, t });
  const stepNamed = (id: string): string | null | undefined => {
    const step = map.steps.find((candidate) => candidate.id === id);
    return step === undefined ? undefined : nameLanguage(shown, step.source_language, step.translations);
  };
  const titled = nameLanguage(shown, map.source_language, map.translations);
  const summary = figure.tiles.flatMap((tile): StreamPdfLine[] => [
    { text: t(`stream.panel.tiles.${tile.key}`), figures: [tile.value] },
    ...(tile.note === null ? [] : [{ text: tile.note, grey: true, indent: true }]),
  ]);
  const path: StreamPdfLine[] = figure.path === null ? [{ text: t('stream.timeline.none'), grey: true }] : [
    { text: t('stream.timeline.lead'), figures: [figure.path.lead] },
    { text: t('stream.timeline.work'), figures: [figure.path.work] },
    { text: t('stream.panel.ratio'), figures: [figure.path.ratio] },
    { text: t('stream.panel.step'), figures: [t('stream.timeline.lead'), t('stream.timeline.work')], grey: true },
    ...figure.path.rows.map((row) => ({ text: `${row.code} ${row.label}`, figures: [row.lead, row.work], ...written(stepNamed(row.stepId)) })),
  ];
  const checks: StreamPdfLine[] = figure.checks.length === 0 ? [{ text: t('stream.check.none') }] : figure.checks.flatMap((group) => [
    { text: group.label, figures: [String(group.subjects.length)], bold: group.severity === 'warning', grey: group.severity !== 'warning' },
    ...group.subjects.map(subjectLine),
  ]);
  return {
    title: facts([t('ribbon.value_stream'), mapTitle], t),
    language,
    ...(titled == null ? {} : { titleLanguage: titled }),
    subtitle: facts([figure.quantified, figure.basis], t),
    sections: [
      { title: t('stream.panel.summary'), lines: summary },
      { title: t('stream.timeline.title'), lines: path },
      { title: t('stream.check.title'), lines: checks },
    ],
  };
}
