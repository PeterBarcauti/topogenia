// sheetPainPoints.ts
// The pain points of the summary sheet of an improvement (ADR 136 point 5, ADR 156 point 5): the lines of the two sides of a comparison paired by the number of their code and counted closed, reopened, new and still open; the causes, the heaviest first; the countermeasures, the lines removed since included and read before; the next steps; « detached » for a line without step. A count of lines, never a figure of the core computed; each text with its language.

import type { Schema } from '../../../../api/client.ts';
import { formatDay } from '../../../../shared/i18n/formatDate.ts';
import { hoursText, type StreamWriting } from '../../model/valueStream.ts';

type PainPointLine = Schema<'StatePainPointLine'>;

/** A text of the sheet and the language it is written in (B8): the interface, the project, a pain point, a step. */
export interface SheetText {
  readonly text: string;
  readonly language: string;
}

/** A line of a side with its texts in the language shown, those the action plan still translates (lot 13); a text absent stays as the line has it. */
export type SheetLine = PainPointLine & {
  readonly translated?: { readonly description: SheetText | undefined; readonly action: SheetText | undefined; readonly step: SheetText | undefined };
};

/** A pain point on the sheet: its code, its description, its hours lost a month, its step or « detached », its action, owner, due date and state. */
export interface SheetPainPoint {
  readonly code: SheetText;
  readonly description: SheetText;
  readonly hours: SheetText | null;
  readonly step: SheetText;
  readonly detached: boolean;
  readonly action: SheetText | null;
  readonly owner: SheetText | null;
  readonly due: SheetText | null;
  readonly state: SheetText | null;
  /** In the countermeasures, a line of the side before that the side after no longer has: written « removed ». */
  readonly removed: boolean;
}

/** The pain points of two sides counted line by line (ADR 136 point 5). */
export interface PainPointCounts {
  /** Open before, then absent or no longer open after. */
  readonly closed: number;
  /** Not open before, open after. */
  readonly reopened: number;
  /** After only, open or not. */
  readonly added: number;
  /** After only and open: counted among the open ones after. */
  readonly addedOpen: number;
  /** Open on both sides. */
  readonly stillOpen: number;
}

/** What pairs two lines: the number of the code, the same on both sides of a comparison; a code without a number by the code itself. */
const pairOf = (line: PainPointLine): string => (line.number === null ? `code:${line.code}` : `number:${String(line.number)}`);

const byPair = (lines: readonly PainPointLine[]): ReadonlyMap<string, PainPointLine> => new Map(lines.map((line) => [pairOf(line), line]));

/**
 * The lines of two sides counted (ADR 136 point 5): open before and absent after, or no longer open, closed; not open
 * before and open after, reopened; after only, new, and among the open ones after when it is; open on both sides, still
 * open. A line not open on either side, or before only and not open, is in no count. Open before, minus closed, plus new
 * open and reopened, is the number of open lines after.
 */
export function painPointCounts(before: readonly PainPointLine[], after: readonly PainPointLine[]): PainPointCounts {
  const [earlier, later] = [byPair(before), byPair(after)];
  const closed = before.filter((line) => line.open && later.get(pairOf(line))?.open !== true).length;
  const fresh = after.filter((line) => !earlier.has(pairOf(line)));
  const kept = after.filter((line) => line.open && earlier.has(pairOf(line)));
  const reopened = kept.filter((line) => earlier.get(pairOf(line))?.open === false).length;
  return { closed, reopened, added: fresh.length, addedOpen: fresh.filter((line) => line.open).length, stillOpen: kept.length - reopened };
}

/** Hours written in their unit: the hours a pain point loses a month, a charge, the hours saved. */
export function writtenHours(hours: number, writing: StreamWriting): string {
  return `${hoursText(hours, writing.language)} ${writing.t('stream.units.hours')}`;
}

/** A text of a line, in the language of the line; none when the line has none. */
const ownText = (text: string | null, line: PainPointLine): SheetText | null => (text === null ? null : { text, language: line.language });

/** A line on the sheet: its own texts in the language shown when they are translated, else in its language, its step alike, the rest in the language of the interface. */
function sheetLineOf(line: SheetLine, removed: boolean, writing: StreamWriting): SheetPainPoint {
  const { language, t } = writing;
  const inInterface = (text: string): SheetText => ({ text, language });
  const step = line.step === null ? inInterface(t('improvement_sheet.detached')) : line.translated?.step ?? { text: line.step.label, language: line.step.language };
  const state = removed ? t('improvement_sheet.removed') : line.status === null ? null : t(`sheet.pain_point.statuses.${line.status}`);
  return {
    code: inInterface(line.code), description: line.translated?.description ?? { text: line.description, language: line.language },
    hours: line.lost_hours_per_month === null ? null : inInterface(writtenHours(line.lost_hours_per_month, writing)), step, detached: line.step === null,
    action: line.translated?.action ?? ownText(line.action, line), owner: ownText(line.owner, line), due: line.due_date === null ? null : inInterface(formatDay(line.due_date, language)),
    state: state === null ? null : inInterface(state), removed,
  };
}

/** The heaviest first, those without hours after; at equal hours by number, a code without a number after; then by code. */
function heavierFirst(first: PainPointLine, second: PainPointLine): number {
  const [a, b] = [first.lost_hours_per_month, second.lost_hours_per_month];
  if (a !== b) return a === null ? 1 : b === null ? -1 : b - a;
  if (first.number !== second.number) return first.number === null ? 1 : second.number === null ? -1 : first.number - second.number;
  return first.code < second.code ? -1 : first.code > second.code ? 1 : 0;
}

/** The causes (ADR 156 point 5): the open lines of a side, the heaviest first, those without hours after, ties by number. */
export function causesOf(lines: readonly PainPointLine[], writing: StreamWriting): SheetPainPoint[] {
  return lines.filter((line) => line.open).sort(heavierFirst).map((line) => sheetLineOf(line, false, writing));
}

/**
 * The countermeasures (ADR 156 point 5): every line after, in the order of the host, then the lines before that the side
 * after no longer has, written « removed », with their action, owner and due date as they were before.
 */
export function measuresOf(before: readonly PainPointLine[], after: readonly PainPointLine[], writing: StreamWriting): SheetPainPoint[] {
  const later = byPair(after);
  const gone = before.filter((line) => !later.has(pairOf(line)));
  return [...after.map((line) => sheetLineOf(line, false, writing)), ...gone.map((line) => sheetLineOf(line, true, writing))];
}

/** The next steps (ADR 156 point 5): the open lines after, in the order of the host. */
export function nextStepsOf(after: readonly PainPointLine[], writing: StreamWriting): SheetPainPoint[] {
  return after.filter((line) => line.open).map((line) => sheetLineOf(line, false, writing));
}
