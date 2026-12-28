// streamSheets.ts
// The three sheets of the value stream in the workbook of a map, with the layer on (spec 14.9, ADR 085): « Flux de valeur », a row a step with content, its figures in numbers at full precision and the origin of each, the bounds of the duration of its sheet (F-111); « Bilan », the totals, the parts of the lead time and the handoffs (plan 3.1), the settings and the completeness check; « Où agir », the places where the team can act (plan 3.1).

import type { Schema } from '../../../api/client.ts';
import type { Translate } from '../../../shared/i18n/i18n.ts';
import { actionRowsOf } from '../model/analysisPanel.ts';
import { laneName, stepLabel } from '../model/mapLayout.ts';
import { laneRanks, readingOrder } from '../model/readingOrder.ts';
import { hasContent } from '../model/stepFacts.ts';
import { checkLinesOf } from '../model/streamPanel.ts';
import type { Sheet } from './workbook.ts';
import { facts } from '../../../shared/i18n/assembly.ts';

type MapView = Schema<'MapView'>;

/**
 * « Flux de valeur »: a row a step with content in the reading order, numbers at full precision, an unknown value empty (spec 14.9).
 * The bounds of the duration are those of the summary of the sheet as the host gives it to the viewer (F-111): the rule of the
 * reading of the sheets is applied there, a reader never gets the bounds of a draft; they are headed as the sheet names them, the
 * names the import of a table reads again.
 */
function streamSheet(map: MapView, language: string, t: Translate): Sheet {
  const lanes = new Map(map.lanes.map((lane) => [lane.id, lane]));
  const order = readingOrder(laneRanks(map.lanes));
  const steps = [...map.steps].filter((step) => hasContent(step.type)).sort(order);
  const value = (number: number | null | undefined): number | string => number ?? '';
  return {
    name: t('export.sheet_stream'),
    headers: [
      t('raci.column_code'), t('raci.column_step'), t('export.stream.lane'), t('export.stream.throughput'), t('export.stream.executions'), t('export.stream.basis'),
      t('export.stream.work'), t('export.stream.work_origin'), t('sheet.duration_min'), t('sheet.duration_max'), t('export.stream.lead'), t('export.stream.lead_origin'), t('export.stream.work_per_case'),
      t('export.stream.charge'), t('export.stream.fte'), t('export.stream.sheet'), t('export.stream.draft'),
    ],
    rows: steps.flatMap((step) => {
      const stream = map.value_stream.steps[step.id];
      if (stream === undefined) return [];
      const lane = lanes.get(step.lane_id);
      return [[
        step.code, stepLabel(step, language), lane === undefined ? '' : laneName(lane, language), value(stream.throughput), value(stream.executions),
        t(`export.stream.bases.${stream.basis}`), value(stream.work_minutes), t(`export.stream.origins.${stream.work_origin}`),
        value(step.sheet.duration_min_minutes), value(step.sheet.duration_max_minutes), value(stream.lead_hours),
        t(`export.stream.origins.${stream.lead_origin}`), value(stream.work_per_case_minutes), stream.human ? value(stream.charge_hours) : 0, stream.human ? value(stream.fte) : 0,
        t(`map.sheet_states.${step.sheet.status}`), stream.from_draft ? t('export.yes') : '',
      ]];
    }),
    widths: [12, 36, 22, 14, 14, 26, 14, 22, 14, 14, 14, 22, 14, 14, 10, 14, 12],
  };
}

/** « Bilan »: each total with its unit, the parts of the lead time, the handoffs, the settings, then a row a mention of the completeness check (spec 14.4, 14.9, plan 3.1). */
function summarySheet(map: MapView, language: string, t: Translate): Sheet {
  const { totals, work_time: work, main_path: path, handoffs, value_classes: values, media_breaks: breaks, analysis } = map.value_stream;
  const lead = analysis.lead;
  const hours = t('export.stream.units.working_hours');
  const line = (key: string, number: number | null | undefined, unit: string): (number | string)[] => [t(`export.stream.totals.${key}`), number ?? '', unit];
  const complete = (done: boolean) => t(done ? 'export.stream.complete' : 'export.stream.minimum');
  const rows: (number | string)[][] = [
    line('entry', totals.entry_volume, t('export.stream.units.per_month')),
    line('path_lead', path?.lead_hours, facts([t('export.stream.units.working_hours'), path === null ? '' : complete(path.lead_complete)], t)),
    line('path_work', path?.work_minutes, facts([t('export.stream.units.minutes'), path === null ? '' : complete(path.work_complete)], t)),
    line('ratio', path?.work_ratio, t('export.stream.units.share')),
    line('expected_lead', totals.expected_lead_hours, t('export.stream.units.working_hours')),
    line('lead_work', lead === null ? null : lead.work_hours + lead.waste_work_hours, hours),
    line('lead_handoff_wait', lead?.handoff_wait_hours, hours),
    line('lead_other_wait', lead?.other_wait_hours, hours),
    line('work_per_case', totals.work_per_case_minutes, t('export.stream.units.minutes')),
    line('charge', totals.charge_hours, facts([t('export.stream.units.hours_per_month'), complete(totals.charge_complete)], t)),
    line('fte', totals.fte, t('export.stream.units.fte')),
    line('rolled', totals.rolled_complete_accurate, t('export.stream.units.rated', { rated: totals.rated_receptions, receptions: totals.receptions })),
    line('lost', totals.lost_hours_per_month, t('export.stream.units.lost', { count: totals.open_pain_points })),
    line('handoffs', handoffs.count, t('export.stream.units.handoffs')),
    line('handoffs_per_case', handoffs.per_case, t('export.stream.units.handoffs_per_case')),
    line('value_added_share', values.value_added_share, t('export.stream.units.of_classified')),
    line('value_coverage', values.coverage, t('export.stream.units.of_work')),
    line('media_breaks', breaks.count, t('export.stream.units.media_breaks')),
    line('quantified', totals.steps_quantified, t('export.stream.units.quantified', { count: totals.steps_with_content })),
    line('leads_entered', analysis.leads_entered, t('export.stream.units.quantified', { count: totals.steps_with_content })),
    line('workday', work.workday_hours, t('export.stream.units.hours')),
    line('fte_hours', work.fte_hours_per_month, t('export.stream.units.hours')),
    ...checkLinesOf(map, language, { language, workdayHours: work.workday_hours, t })
      .map((check) => [t('export.stream.check', { severity: t(`stream.check.${check.severity}`) }), check.code, check.text]),
  ];
  return { name: t('export.sheet_summary'), headers: [t('export.stream.item'), t('export.stream.value'), t('export.stream.unit')], rows, widths: [36, 26, 70] };
}

/** « Où agir »: a row a place in the order of the core, its lost times in numbers at full precision and its causes in words (plan 3.1). */
function placesSheet(map: MapView, language: string, t: Translate): Sheet {
  const places = new Map(map.value_stream.analysis.places.map((place) => [place.step_id, place]));
  const rows = actionRowsOf(map, { language, workdayHours: map.value_stream.work_time.workday_hours, t }, language);
  return {
    name: t('export.sheet_places'),
    headers: (['code', 'step', 'lost', 'visits', 'lost_per_case', 'causes'] as const).map((key) => t(`export.places.${key}`)),
    rows: rows.map((row) => {
      const place = places.get(row.stepId);
      return [row.code, row.name, place?.lost_hours ?? '', place?.visits ?? '', place?.lost_per_case ?? '', facts(row.causes.map((cause) => cause.text), t)];
    }),
    widths: [12, 36, 18, 14, 18, 70],
  };
}

/** The three sheets of the value stream, after the three of the map. */
export const streamSheets = (map: MapView, language: string, t: Translate): Sheet[] => [streamSheet(map, language, t), summarySheet(map, language, t), placesSheet(map, language, t)];
