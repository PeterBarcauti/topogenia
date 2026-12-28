// sheetPainPoints.test.ts
// The pain points of the summary sheet (ADR 136 point 5, ADR 156 point 5): the lines of the two sides paired by the number of their code and counted closed, reopened, new and still open, as the indicators count the open ones; the causes, the heaviest first; the countermeasures with the lines removed since, read before; « detached » for a line without step.

import type { Schema } from '../../../../api/client.ts';
import { AFTER_PAIN_POINTS, BEFORE_PAIN_POINTS, milestoneComparison, painPointLine } from '../../../../test/improvementSheet.ts';
import type { StreamWriting } from '../../model/valueStream.ts';
import { causesOf, measuresOf, nextStepsOf, painPointCounts, type SheetPainPoint } from './sheetPainPoints.ts';

type PainPointLine = Schema<'StatePainPointLine'>;

/** A translation that writes the key and its values, so that each text says where it comes from. */
const t = (key: string, options?: Record<string, unknown>): string => (options === undefined ? key : `${key} ${JSON.stringify(options)}`);
const writing: StreamWriting = { language: 'fr', workdayHours: 7, t };

const NO_COUNT = { closed: 0, reopened: 0, added: 0, addedOpen: 0, stillOpen: 0 };
const codes = (lines: readonly SheetPainPoint[]): string[] => lines.map((line) => line.code.text);

describe('the pain points counted by their lines (ADR 136 point 5)', () => {
  it('open before and absent after is closed, read before and written removed', () => {
    const before = [painPointLine(1, 'Papier égaré', { lost_hours_per_month: 6, action: 'Numériser', owner: 'Pôle archives', due_date: '2027-01-15' })];
    expect(painPointCounts(before, [])).toEqual({ ...NO_COUNT, closed: 1 });
    const [removed] = measuresOf(before, [], writing);
    expect(removed).toMatchObject({
      code: { text: 'CONGES-I001' }, description: { text: 'Papier égaré', language: 'fr' }, action: { text: 'Numériser' }, owner: { text: 'Pôle archives' },
      due: { text: '15/01/2027' }, state: { text: 'improvement_sheet.removed', language: 'fr' }, removed: true,
    });
    // Not open before, gone after: removed in the countermeasures, in no count.
    const dropped = [painPointLine(5, 'Doublon', { status: 'dropped', open: false })];
    expect(painPointCounts(dropped, [])).toEqual(NO_COUNT);
    expect(measuresOf(dropped, [], writing).map((line) => [line.code.text, line.state?.text, line.removed])).toEqual([['CONGES-I005', 'improvement_sheet.removed', true]]);
  });

  it('open then not open is closed', () => {
    const before = [painPointLine(3, 'Relance manuelle', { status: 'in_progress' })];
    const after = [painPointLine(3, 'Relance manuelle', { status: 'implemented', open: false })];
    expect(painPointCounts(before, after)).toEqual({ ...NO_COUNT, closed: 1 });
    expect(measuresOf(before, after, writing).map((line) => [line.state?.text, line.removed])).toEqual([['sheet.pain_point.statuses.implemented', false]]);
  });

  it('not open then open is reopened', () => {
    const before = [painPointLine(4, 'Validation tardive', { status: 'implemented', open: false })];
    const after = [painPointLine(4, 'Validation tardive', { status: 'in_progress' })];
    expect(painPointCounts(before, after)).toEqual({ ...NO_COUNT, reopened: 1 });
    // Paired by the number of the code, whatever its text and the order of the lines.
    const renamed = [painPointLine(7, 'Autre'), painPointLine(4, 'Validation enfin rapide', { status: 'in_progress' })];
    expect(painPointCounts([painPointLine(7, 'Autre'), ...before].reverse(), renamed)).toEqual({ ...NO_COUNT, reopened: 1, stillOpen: 1 });
  });

  it('after only is new', () => {
    const after = [painPointLine(8, 'Missing receipt', { language: 'en' }), painPointLine(9, 'Pièce illisible', { status: 'adopted', open: false })];
    expect(painPointCounts([], after)).toEqual({ ...NO_COUNT, added: 2, addedOpen: 1 });
    // A line never open before and open after is reopened only when it was there before.
    expect(painPointCounts([painPointLine(9, 'Pièce illisible', { status: 'adopted', open: false })], after)).toEqual({ ...NO_COUNT, added: 1, addedOpen: 1 });
  });

  it('open before minus closed plus new and reopened open equals open_pain_points after', () => {
    const counts = painPointCounts(BEFORE_PAIN_POINTS, AFTER_PAIN_POINTS);
    expect(counts).toEqual({ closed: 2, reopened: 1, added: 2, addedOpen: 1, stillOpen: 2 });
    const open = (lines: readonly PainPointLine[]) => lines.filter((line) => line.open).length;
    const indicator = milestoneComparison().indicators?.find((change) => change.indicator === 'open_pain_points');
    expect([indicator?.before, indicator?.after]).toEqual([open(BEFORE_PAIN_POINTS), open(AFTER_PAIN_POINTS)]);
    expect(open(BEFORE_PAIN_POINTS) - counts.closed + counts.addedOpen + counts.reopened).toBe(indicator?.after);
    expect(counts.stillOpen + counts.reopened + counts.addedOpen).toBe(open(AFTER_PAIN_POINTS));
  });
});

describe('the pain points of each block (ADR 156 point 5)', () => {
  it('the causes are the open pain points before, the heaviest first, those without hours after, ties by number', () => {
    // Given in the reverse order: the order is the rule's, not the host's.
    const causes = causesOf([...BEFORE_PAIN_POINTS].reverse(), writing);
    expect(codes(causes)).toEqual(['CONGES-I002', 'CONGES-I001', 'CONGES-I006', 'CONGES-I003']);
    expect(causes.map((line) => line.hours?.text ?? null)).toEqual(['10 stream.units.hours', '6 stream.units.hours', '6 stream.units.hours', null]);
    // A code without a number comes after those with one.
    const unnumbered = causesOf([painPointLine(null, 'Sans numéro', { lost_hours_per_month: 6 }), painPointLine(6, 'Formulaire perdu', { lost_hours_per_month: 6 })], writing);
    expect(codes(unnumbered)).toEqual(['CONGES-I006', 'CONGES-I']);
  });

  it('the countermeasures are the lines after, then those before gone since, removed, with their action, owner and due date read before', () => {
    const measures = measuresOf(BEFORE_PAIN_POINTS, AFTER_PAIN_POINTS, writing);
    expect(measures.map((line) => [line.code.text, line.removed])).toEqual([
      ['CONGES-I002', false], ['CONGES-I003', false], ['CONGES-I004', false], ['CONGES-I006', false], ['CONGES-I008', false], ['CONGES-I009', false],
      ['CONGES-I001', true], ['CONGES-I005', true],
    ]);
    expect(measures.find((line) => line.removed)).toMatchObject({
      step: { text: 'Archiver le papier', language: 'fr' }, action: { text: 'Numériser les justificatifs' }, owner: { text: 'Pôle archives' }, due: { text: '15/01/2027' },
    });
    expect(codes(nextStepsOf(AFTER_PAIN_POINTS, writing))).toEqual(['CONGES-I002', 'CONGES-I004', 'CONGES-I006', 'CONGES-I008']);
  });

  it('a detached line is marked detached in the measures and the next steps', () => {
    const detached = (lines: readonly SheetPainPoint[]) =>
      lines.filter((line) => line.detached).map((line) => [line.code.text, line.step.text, line.step.language]);
    expect(detached(measuresOf(BEFORE_PAIN_POINTS, AFTER_PAIN_POINTS, writing))).toEqual([['CONGES-I006', 'improvement_sheet.detached', 'fr']]);
    expect(detached(nextStepsOf(AFTER_PAIN_POINTS, writing))).toEqual([['CONGES-I006', 'improvement_sheet.detached', 'fr']]);
    // A line on a step names it by its label, in the language of the step.
    expect(nextStepsOf(AFTER_PAIN_POINTS, writing).map((line) => [line.step.text, line.step.language, line.detached])[0]).toEqual(['申請を入力', 'ja', false]);
  });
});
