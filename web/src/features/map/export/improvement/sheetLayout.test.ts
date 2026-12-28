// sheetLayout.test.ts
// The page of the summary sheet laid out without drawing (§ 2.8 of the lot 6): each box to sign keeps at least 18 mm of usable side on A4 as on A3, nothing written in it; a name of milestone too long cut with an ellipsis; the thumbnail fitted to its box with its proportions; four hundred wide characters of qualitative effect held whole in their block on A4, the sign-off block asked and two hundred pain points cut; every line within the page; every line measured in the language of its text (B8); the action of a countermeasure on two lines at most, whole up to about sixty characters, cut after a whole word beyond, laid by the rule of the lines in Japanese and Chinese; rows one or two lines high, « and N more » counted right and nothing out of the frame of the block, a row of one line as high as before; the words of the cell of the last milestone kept on one line when they are its widest text, the sign-off block in French and in English laid as before.

import type { jsPDF as JsPdf } from 'jspdf';
import type { Schema } from '../../../../api/client.ts';
import { PRODUCT_NAME } from '../../../../shared/i18n/i18n.ts';
import en from '../../../../shared/i18n/locales/en.json';
import fr from '../../../../shared/i18n/locales/fr.json';
import ja from '../../../../shared/i18n/locales/ja.json';
import { graphemesOf } from '../../../../shared/text/lineBreak.ts';
import { interFonts } from '../../../../test/pdf.ts';
import { SHEET_MILESTONES, SHEET_PROJECT, milestoneComparison, painPointLine, sheetSideMap } from '../../../../test/improvementSheet.ts';
import { AFTER_WORKSHOP } from '../../../../test/milestones.ts';
import type { StreamWriting } from '../../model/valueStream.ts';
import { fontSetOf, fontTables, interOf, PDF_MARGIN, registerFonts, writingOf, type LineDrawer, type PdfWriting } from '../pdf.ts';
import type { Measure } from '../project/pageFlow.ts';
import { PAPERS, type Paper } from '../wallPrint.ts';
import { sheetContent, type ImprovementSheetContent, type StateReads } from './sheetContent.ts';
import { sheetLayout, type SheetBox, type SheetFrame, type SheetLayout, type SheetLine } from './sheetLayout.ts';

type PainPointLine = Schema<'StatePainPointLine'>;

/** A translation that writes the key and its values. */
const t = (key: string, options?: Record<string, unknown>): string => (options === undefined ? key : `${key} ${JSON.stringify(options)}`);
const writing: StreamWriting = { language: 'fr', workdayHours: 7, t };
const japanese: StreamWriting = { language: 'ja', workdayHours: 7, t };

/** The texts of the interface in French as its language file writes them; a key with values, or one the file lacks, written as the key and its values. */
function inFrench(key: string, options?: Record<string, unknown>): string {
  const found = key.split('.').reduce<unknown>((node, part) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined), fr);
  return options === undefined && typeof found === 'string' ? found : t(key, options);
}
const french: StreamWriting = { language: 'fr', workdayHours: 7, t: inFrench };
const DATE = new Date('2026-12-18T10:00:00Z');

/** A white pixel. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The width in millimetres of a line drawn in these tests: a grapheme 0.36 of its size in points. */
const wide = (text: string, size: number): number => graphemesOf(text).length * size * 0.36;
const draw: LineDrawer = (text, size) => ({ dataUrl: PIXEL, width: wide(text, size), height: 5, baseline: 4 });

/** The writing of a document of each paper, as the PDF measures its lines: Inter by jsPDF, a line Inter does not carry whole as drawn. */
const writings = new Map<Paper, PdfWriting>();
beforeAll(async () => {
  const { jsPDF } = await import('jspdf');
  const carried = interOf(await fontTables());
  for (const paper of ['a3', 'a4'] as const) {
    const doc: JsPdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: paper });
    registerFonts(doc, interFonts());
    writings.set(paper, writingOf(doc, carried, draw, wide, { fonts: fontSetOf(await fontTables()), names: {} }));
  }
});

/** Two hundred pain points, open on both sides. */
const MANY = Array.from({ length: 200 }, (_, index) => painPointLine(index + 1, `Irritant ${String(index + 1)}`, { lost_hours_per_month: (index % 7) + 1 }));

const stateReads = (comparison = milestoneComparison()): StateReads => ({
  kind: 'state', comparison, beforeMap: sheetSideMap(comparison.before, 120.5, true), afterMap: sheetSideMap(comparison.after, 98.25, true),
});

interface Ask {
  readonly paper?: Paper;
  readonly signoff?: boolean;
  readonly qualitative?: string;
  readonly reads?: StateReads;
  readonly image?: { readonly width: number; readonly height: number };
  readonly writing?: StreamWriting;
  readonly project?: typeof SHEET_PROJECT;
  readonly milestones?: typeof SHEET_MILESTONES;
  readonly measure?: Measure;
}

/** The content of a milestone compared with now. */
const contentOf = (ask: Ask = {}): ImprovementSheetContent => sheetContent(ask.reads ?? stateReads(), {
  project: ask.project ?? SHEET_PROJECT, milestones: ask.milestones ?? SHEET_MILESTONES, writing: ask.writing ?? writing, shown: 'fr', date: DATE, rate: 45,
  currency: 'EUR', qualitative: ask.qualitative ?? '',
});

/** The measure of the lines of a paper, as the PDF measures them. */
function measureOf(paper: Paper): Measure {
  const measure = writings.get(paper)?.measure;
  if (measure === undefined) throw new Error('no writing');
  return measure;
}

/** The page of a milestone compared with now, laid out on a paper. */
function layoutOf(ask: Ask = {}): SheetLayout {
  const paper = ask.paper ?? 'a3';
  const content = contentOf(ask);
  const image = ask.image ?? { width: 2000, height: 500 };
  return sheetLayout({ content, paper, signoff: ask.signoff ?? false, date: DATE, writing: ask.writing ?? writing, thumbnail: () => image, measure: ask.measure ?? measureOf(paper) });
}

const within = (inner: SheetBox, outer: SheetBox): boolean =>
  inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6 && inner.x + inner.width <= outer.x + outer.width + 1e-6 && inner.y + inner.height <= outer.y + outer.height + 1e-6;
const frameOf = (layout: SheetLayout, name: string): SheetFrame => {
  const found = layout.frames.find((frame) => frame.kind === 'block' && frame.name === name);
  if (found === undefined) throw new Error(`no frame ${name}`);
  return found;
};

describe('the sign-off block (§ 2.8)', () => {
  it('each box to sign keeps at least 18 mm of usable side, on A4 landscape as on A3', () => {
    for (const paper of ['a3', 'a4'] as const) {
      const layout = layoutOf({ paper, signoff: true, reads: stateReads(milestoneComparison({ before_pain_points: MANY, after_pain_points: MANY })) });
      const boxes = layout.frames.filter((frame) => frame.kind === 'signoff' && frame.head > 0);
      expect(boxes.map((box) => box.name)).toEqual(['drafted', 'checked', 'approved']);
      const usable = boxes.map((box) => ({ x: box.x, y: box.y + box.head, width: box.width, height: box.height - box.head }));
      for (const room of usable) expect(Math.min(room.width, room.height)).toBeGreaterThanOrEqual(18);
      // Nothing written in the room left to sign.
      expect(layout.lines.filter((line) => usable.some((room) => line.x >= room.x && line.x <= room.x + room.width && line.y > room.y && line.y < room.y + room.height))).toEqual([]);
      // The block within the page, on the right, above the blocks.
      const cells = layout.frames.filter((frame) => frame.kind === 'signoff');
      expect(cells.every((cell) => within(cell, { x: 0, y: 0, ...PAPERS[paper] }))).toBe(true);
      expect(Math.max(...cells.map((cell) => cell.x + cell.width))).toBeCloseTo(PAPERS[paper].width - PDF_MARGIN, 6);
      const blocks = layout.frames.filter((frame) => frame.kind === 'block');
      expect(Math.min(...blocks.map((block) => block.y))).toBeGreaterThan(Math.max(...cells.map((cell) => cell.y + cell.height)));
    }
  });

  it('a name of milestone too long for its cell is cut, its last line kept ended by an ellipsis, in the language of the interface or another', () => {
    const name = 'Atelier de réorganisation du service des congés et des absences du personnel '.repeat(3).trim();
    for (const paper of ['a3', 'a4'] as const) {
      for (const interfaceWriting of [writing, japanese]) {
        const layout = layoutOf({ paper, signoff: true, writing: interfaceWriting, milestones: [{ ...AFTER_WORKSHOP, name }] });
        const cell = layout.frames.find((frame) => frame.kind === 'signoff' && frame.name === 'milestone');
        if (cell === undefined) throw new Error('no cell of the milestone');
        const lines = layout.lines.filter((line) => line.x >= cell.x && line.x < cell.x + cell.width && line.y > cell.y && line.y < cell.y + cell.height);
        // As many lines as the cell holds, the last one ended by an ellipsis, each within the cell.
        expect(lines.length).toBe(Math.floor((cell.height - 1.5) / 4));
        expect(lines.at(-1)?.text.endsWith('…')).toBe(true);
        expect(lines.filter((line) => measureOf(paper)(line.text, line.face, line.size, line.language) > cell.width - 3 + 1e-6)).toEqual([]);
        // What is kept of the name is its beginning, in its language.
        const kept = lines.filter((line) => line.language === 'fr').map((line) => line.text.replace(/…$/, '')).join(' ');
        expect(name.startsWith(kept.slice(kept.indexOf('Atelier')))).toBe(true);
      }
    }
  });
});

describe('the thumbnail (§ 2.8)', () => {
  it('the thumbnail keeps its proportions in its box', () => {
    for (const paper of ['a3', 'a4'] as const) {
      for (const image of [{ width: 2000, height: 500 }, { width: 500, height: 2000 }]) {
        const layout = layoutOf({ paper, image });
        const [thumbnail] = layout.thumbnails;
        if (thumbnail === undefined) throw new Error('no thumbnail');
        expect(thumbnail.image.width / thumbnail.image.height).toBeCloseTo(image.width / image.height, 6);
        expect(within(thumbnail.image, thumbnail.box)).toBe(true);
        // It fills its box on one side, and its box is in the block of the situation.
        const fills = Math.abs(thumbnail.image.width - thumbnail.box.width) < 1e-6 || Math.abs(thumbnail.image.height - thumbnail.box.height) < 1e-6;
        expect(fills).toBe(true);
        expect(within(thumbnail.box, frameOf(layout, 'situation'))).toBe(true);
        expect(thumbnail.box.height).toBeGreaterThan(10);
      }
    }
  });
});

describe('the table of the countermeasures (§ 2.8)', () => {
  it('the due date of a countermeasure is written whole, on A4 as on A3', () => {
    const measures = contentOf().blocks.find((block) => block.key === 'measures')?.parts.find((part) => part.kind === 'pain_points');
    const dues = measures?.kind === 'pain_points' ? measures.items.flatMap((item) => (item.due === null ? [] : [item.due.text])) : [];
    expect(dues.length).toBeGreaterThan(1);
    for (const paper of ['a3', 'a4'] as const) {
      expect(layoutOf({ paper }).lines.map((line) => line.text)).toEqual(expect.arrayContaining(dues));
    }
  });
});

/** The heads of the table of the countermeasures in French, and the rank of the column of the action. */
const HEADS = ['Irritant', 'Étape', 'Action', 'Responsable', 'Échéance', 'État'] as const;
const ACTION = 2;

/** The size of the body in points by paper; in millimetres, a line of the body, the head of a block, the margin inside it. */
const BODY: Readonly<Record<Paper, number>> = { a3: 9, a4: 6.5 };
const LINE: Readonly<Record<Paper, number>> = { a3: 4.5, a4: 3.25 };
const HEAD: Readonly<Record<Paper, number>> = { a3: 6.82, a4: 5.27 };
const PAD: Readonly<Record<Paper, number>> = { a3: 2.5, a4: 1.5 };

/** A column of the table: the left of its head, and the room of its cells up to the head on its right. */
interface Column {
  readonly x: number;
  readonly room: number;
}

/** The table of the countermeasures of a page: its frame, its columns read on their heads, a row a pain point (each cell its lines from the top), « and N more » after them. */
interface Table {
  readonly frame: SheetFrame;
  readonly columns: readonly Column[];
  readonly rows: readonly (readonly (readonly SheetLine[])[])[];
  readonly more: SheetLine | undefined;
}

const MORE = 'improvement_sheet.and_more ';
const same = (one: number, other: number): boolean => Math.abs(one - other) < 1e-6;

/** The table of the countermeasures as laid out: a row starts at the code of its pain point, in the first column, and goes on to the next one. */
function tableOf(layout: SheetLayout): Table {
  const frame = frameOf(layout, 'measures');
  const inside = layout.lines.filter((line) => line.x >= frame.x && line.x <= frame.x + frame.width && line.y > frame.y && line.y < frame.y + frame.height);
  const heads = HEADS.map((head) => inside.find((line) => line.text === head && line.face === 'bold'));
  const xs = heads.map((head) => head?.x ?? Number.NaN);
  const columns = xs.map((x, index) => ({ x, room: (xs[index + 1] ?? frame.x + frame.width) - x - 1.5 }));
  const top = heads[0]?.y ?? Number.NaN;
  const more = inside.find((line) => line.text.startsWith(MORE));
  const body = inside.filter((line) => line.y > top + 1e-6 && line !== more);
  const starts = body.filter((line) => same(line.x, xs[0] ?? Number.NaN) && /^CONGES-I\d{3}\b/.test(line.text)).map((line) => line.y);
  const rows = starts.map((start, index) => xs.map((x) => body.filter((line) => same(line.x, x) && line.y > start - 1e-6 && line.y < (starts[index + 1] ?? Infinity) - 1e-6)));
  return { frame, columns, rows, more };
}

const textsOf = (cell: readonly SheetLine[] | undefined): string[] => (cell ?? []).map((line) => line.text);
const actionsOf = (table: Table): string[][] => table.rows.map((row) => textsOf(row[ACTION]));
/** The top line of each row: where it starts. */
const startsOf = (table: Table): number[] => table.rows.map((row) => row[0]?.[0]?.y ?? Number.NaN);
const gaps = (values: readonly number[]): number[] => values.slice(1).map((value, index) => value - (values[index] ?? 0));
const rounded = (value: number): number => Math.round(value * 1e6) / 1e6;

/** A step of a line of the table, in French. */
const stepOf = (number: number, label: string): Schema<'StatePainPointStep'> => ({ code: `CONGES-E${String(number).padStart(3, '0')}`, number, label, language: 'fr' });

/** The page of the pain points given now, none before, on a paper, the interface in French. */
const measuresLayout = (after: readonly PainPointLine[], paper: Paper, signoff = false): SheetLayout =>
  layoutOf({ paper, signoff, writing: french, reads: stateReads(milestoneComparison({ before_pain_points: [], after_pain_points: [...after] })) });

/** The pain points of the example of the leaves (the sample of the product) before its workshop; now, the one of the step removed is gone. */
const EXAMPLE_BEFORE: readonly PainPointLine[] = [
  painPointLine(1, 'Relances multiples du manager', {
    status: 'scored', lost_hours_per_month: 3.5, action: 'Rappel automatique au bout de 48 h', owner: 'Service RH', due_date: '2026-12-15', step: stepOf(9, 'Valider la demande'),
  }),
  painPointLine(3, 'Aucun outil unique pour les absences', { status: 'under_review' }),
  painPointLine(4, 'Papier égaré', { status: 'dropped', open: false, action: 'Supprimer l\'archivage papier', owner: 'Service RH', due_date: '2026-10-15', step: stepOf(15, 'Archiver le papier') }),
];

/** Actions of about sixty characters, the second the hardest to lay on two lines of those measured. */
const SIXTY = ['Numériser les justificatifs et supprimer les doubles saisies', 'Mettre en place un rappel automatique au bout de 48 heures'];
const LONG = 'Remplacer le formulaire papier par une demande en ligne, relancer le manager au bout de 48 heures et archiver le dossier sans aucune impression papier';

/** Actions of forty signs of writings without spaces between their words, each with the description of its pain point. */
const SPACELESS = [
  { language: 'ja', description: '書類の紛失', action: '申請を電子化して紙の原本保管を廃止し上長承認と回付の記録を自動で残す仕組みを導入' },
  { language: 'zh', description: '文件丢失', action: '将申请表电子化并取消纸质原件存档由系统自动通知上级审批并保存全部记录以便日后追溯' },
] as const;

/** Each line of a cell within the room of its column, as it is written or drawn. */
function heldIn(table: Table, column: number, paper: Paper): void {
  for (const line of table.rows.flatMap((row) => row[column] ?? [])) {
    expect(measureOf(paper)(line.text, line.face, line.size, line.language)).toBeLessThanOrEqual((table.columns[column]?.room ?? 0) + 1e-6);
  }
}

describe('the action of a countermeasure on two lines at most (§ 2.8)', () => {
  it('the action of the example, 28 characters, is written whole, on A3 as on A4', () => {
    for (const paper of ['a3', 'a4'] as const) {
      const table = tableOf(layoutOf({ paper, writing: french, reads: stateReads(milestoneComparison({ before_pain_points: [...EXAMPLE_BEFORE], after_pain_points: EXAMPLE_BEFORE.slice(0, 2) })) }));
      expect(actionsOf(table).map((lines) => lines.join(' '))).toEqual(['Rappel automatique au bout de 48 h', '', 'Supprimer l\'archivage papier']);
      expect(actionsOf(table).flat().filter((text) => text.endsWith('…'))).toEqual([]);
      heldIn(table, ACTION, paper);
    }
  });

  it('an action of about sixty characters is written whole on two lines, each within its column, on A3 as on A4', () => {
    expect(SIXTY.map((action) => action.length)).toEqual([60, 58]);
    const after = SIXTY.map((action, index) => painPointLine(index + 1, 'Saisie en double', { action, owner: 'Service RH', step: stepOf(4, 'Saisir la demande') }));
    for (const paper of ['a3', 'a4'] as const) {
      const table = tableOf(measuresLayout(after, paper));
      expect(actionsOf(table).map((lines) => lines.length)).toEqual([2, 2]);
      expect(actionsOf(table).map((lines) => lines.join(' '))).toEqual(SIXTY);
      heldIn(table, ACTION, paper);
    }
  });
});

describe('an action longer than its two lines (§ 2.8)', () => {
  it('an action of 150 characters is cut on its second line after a whole word, an ellipsis at its end, its row two lines high', () => {
    expect(LONG).toHaveLength(150);
    const after = [painPointLine(1, 'Saisie en double', { action: LONG }), painPointLine(2, 'Relance manuelle', { action: 'Relier les outils' })];
    for (const paper of ['a3', 'a4'] as const) {
      const table = tableOf(measuresLayout(after, paper));
      const [lines = [], short = []] = actionsOf(table);
      expect([lines.length, short]).toEqual([2, ['Relier les outils']]);
      const [first = '', second = ''] = lines;
      expect([first.endsWith('…'), second.endsWith('…')]).toEqual([false, true]);
      // What is kept is the beginning of the action, cut before a space: never in the middle of a word.
      expect(LONG.startsWith(`${first} ${second.slice(0, -1)} `)).toBe(true);
      heldIn(table, ACTION, paper);
      // The row is as high as its highest cell: the next one starts two lines of the body below.
      expect(gaps(startsOf(table))).toEqual([expect.closeTo(2 * LINE[paper], 6)]);
    }
  });

  it('the ellipsis never falls inside a word, even when the second line leaves no room for it', () => {
    for (const paper of ['a3', 'a4'] as const) {
      const at = (action: string): Table => tableOf(measuresLayout([painPointLine(1, 'Saisie', { action })], paper));
      const room = at('Relier').columns[ACTION]?.room ?? 0;
      const width = (text: string): number => measureOf(paper)(text, 'regular', BODY[paper], 'fr');
      const fullest = (word: string): string => {
        let line = word;
        while (width(`${line} ${word}`) <= room) line = `${line} ${word}`;
        return line;
      };
      // Words of one length, the shortest whose fullest line leaves less room than an ellipsis after it.
      const word = Array.from({ length: 12 }, (_, index) => 'abcdefghijklmnop'.slice(0, index + 3)).find((candidate) => width(`${fullest(candidate)}…`) > room) ?? '';
      expect(word).not.toBe('');
      const action = Array.from({ length: 60 }, () => word).join(' ');
      const [first = '', second = ''] = actionsOf(at(action))[0] ?? [];
      expect(second.endsWith('…')).toBe(true);
      expect(action.startsWith(`${first} ${second.slice(0, -1)} `)).toBe(true);
    }
  });

  it('an action of forty signs written without spaces, in Japanese as in Chinese, is laid on two lines by the rule of the lines, the second cut by an ellipsis', () => {
    for (const { language, description, action } of SPACELESS) {
      expect(graphemesOf(action)).toHaveLength(40);
      for (const paper of ['a3', 'a4'] as const) {
        const table = tableOf(measuresLayout([painPointLine(1, description, { language, action })], paper));
        const cell = table.rows[0]?.[ACTION] ?? [];
        const [first = '', second = ''] = textsOf(cell);
        expect(cell.map((line) => line.language)).toEqual([language, language]);
        expect([first.endsWith('…'), second.endsWith('…')]).toEqual([false, true]);
        expect(action.startsWith(`${first}${second.slice(0, -1)}`)).toBe(true);
        heldIn(table, ACTION, paper);
        // The first line is full: one sign more would pass its column.
        const size = cell[0]?.size ?? 0;
        expect(wide(graphemesOf(action).slice(0, graphemesOf(first).length + 1).join(''), size)).toBeGreaterThan(table.columns[ACTION]?.room ?? 0);
      }
    }
  });
});

describe('the rows of the table of the countermeasures (§ 2.8)', () => {
  it('the due date and the state, the widest of their columns, are written whole, on A4 as on A3', () => {
    const after = [1, 2].map((number) => painPointLine(number, 'Saisie', { due_date: '2026-12-15' }));
    for (const paper of ['a3', 'a4'] as const) {
      expect(tableOf(measuresLayout(after, paper)).rows.map((row) => [textsOf(row[4]), textsOf(row[5])])).toEqual(after.map(() => [['15/12/2026'], ['signalé']]));
    }
  });

  it('a long table of rows one or two lines high is cut by « and N more », counted right, and nothing leaves the frame of its block, on A3 as on A4', () => {
    const after = Array.from({ length: 200 }, (_, index) => painPointLine(index + 1, `Irritant ${String(index + 1)}`, { action: index % 2 === 0 ? (SIXTY[0] ?? '') : 'Relier les outils' }));
    for (const paper of ['a3', 'a4'] as const) {
      const layout = measuresLayout(after, paper, true);
      const table = tableOf(layout);
      const shown = table.rows.length;
      expect(shown).toBeGreaterThan(3);
      // The rows kept are the first ones in their order, a long action on two lines, a short one on one.
      expect(table.rows.map((row) => row[0]?.[0]?.text)).toEqual(after.slice(0, shown).map((line) => `${line.code} ${line.description}`));
      const heights = after.slice(0, shown).map((_, index) => (index % 2 === 0 ? 2 : 1));
      expect(actionsOf(table).map((lines) => lines.length)).toEqual(heights);
      expect(gaps(startsOf(table)).map(rounded)).toEqual(heights.slice(0, -1).map((lines) => rounded(lines * LINE[paper])));
      // « and N more »: N is the rows left out.
      const count = (JSON.parse((table.more?.text ?? MORE).slice(MORE.length) || 'null') as { count: number } | null)?.count;
      expect(count).toBe(after.length - shown);
      // Nothing between the top of the block and the next block outside the frame, which the next one does not overlap.
      const { frame } = table;
      const next = layout.frames.filter((other) => other.kind === 'block' && same(other.x, frame.x) && other.y > frame.y).sort((one, other) => one.y - other.y)[0];
      if (next === undefined) throw new Error('no block under the countermeasures');
      expect(frame.y + frame.height).toBeLessThan(next.y);
      const column = layout.lines.filter((line) => line.x >= frame.x && line.x <= frame.x + frame.width && line.y > frame.y && line.y < next.y);
      expect(column.filter((line) => line.y > frame.y + frame.height - 1e-6)).toEqual([]);
      for (const line of column) expect(line.x + measureOf(paper)(line.text, line.face, line.size, line.language)).toBeLessThanOrEqual(frame.x + frame.width + 1e-6);
    }
  });

  it('rows whose cells hold on one line keep the height of one line of the body, as before', () => {
    const after = [1, 2, 3].map((number) => painPointLine(number, 'Saisie', { action: 'Relier les outils', owner: 'Service RH', step: stepOf(4, 'Saisir') }));
    for (const paper of ['a3', 'a4'] as const) {
      const table = tableOf(measuresLayout(after, paper));
      expect(table.rows.map((row) => row.map((cell) => cell.length))).toEqual(after.map(() => [1, 1, 1, 1, 0, 1]));
      expect(gaps(startsOf(table))).toEqual([expect.closeTo(LINE[paper], 6), expect.closeTo(LINE[paper], 6)]);
      // The block: its head, its two inner margins, the row of the heads and three rows of one line.
      expect(table.frame.height).toBeCloseTo(HEAD[paper] + 2 * PAD[paper] + 4 * LINE[paper], 6);
    }
  });
});

describe('the room of the page (§ 2.8)', () => {
  it('four hundred wide characters of qualitative effect hold in their block on A4', () => {
    const qualitative = '改善'.repeat(200);
    expect(graphemesOf(qualitative)).toHaveLength(400);
    for (const signoff of [false, true]) {
      const layout = layoutOf({ paper: 'a4', signoff, qualitative, reads: stateReads(milestoneComparison({ before_pain_points: MANY, after_pain_points: MANY })) });
      const lines = layout.lines.filter((line) => line.text !== '' && qualitative.includes(line.text));
      expect(lines.map((line) => line.text).join('')).toBe(qualitative);
      expect(lines.length).toBeGreaterThan(1);
      const effect = frameOf(layout, 'effect');
      for (const line of lines) {
        expect(within({ x: line.x, y: line.y - 3, width: wide(line.text, line.size), height: 3 }, effect)).toBe(true);
      }
      expect(effect.y + effect.height).toBeLessThanOrEqual(PAPERS.a4.height - PDF_MARGIN - 6);
    }
  });

  it('every line and every frame holds in the page, above the room of the footer', () => {
    for (const paper of ['a3', 'a4'] as const) {
      const layout = layoutOf({ paper, signoff: true, reads: stateReads(milestoneComparison({ before_pain_points: MANY, after_pain_points: MANY })) });
      const bottom = PAPERS[paper].height - PDF_MARGIN - 6;
      const [footer, ...body] = [...layout.lines].sort((first, second) => second.y - first.y);
      expect([footer?.text, footer?.y]).toEqual([t('export.footer', { name: PRODUCT_NAME }), PAPERS[paper].height - PDF_MARGIN + 2]);
      expect(body.filter((line) => line.y > bottom)).toEqual([]);
      expect(layout.frames.filter((frame) => frame.y + frame.height > bottom + 1e-6)).toEqual([]);
      expect(layout.page).toEqual(PAPERS[paper]);
      // The three lists of two hundred are cut: fewer codes than lines, and three times « and N more ».
      expect(layout.lines.filter((line) => /^CONGES-I\d{3} /.test(line.text)).length).toBeLessThan(3 * MANY.length);
      expect(layout.lines.filter((line) => line.text.startsWith('improvement_sheet.and_more '))).toHaveLength(3);
    }
  });
});

describe('the language of each line (B8)', () => {
  it('every line is measured in the language of its text: a Japanese interface and French names on one page', () => {
    const project = { ...SHEET_PROJECT, description: `${SHEET_PROJECT.description ?? ''} `.repeat(40).trim() };
    for (const paper of ['a3', 'a4'] as const) {
      const calls: { readonly text: string; readonly language: string | undefined }[] = [];
      const measure: Measure = (text, face, size, language) => {
        calls.push({ text, language });
        return measureOf(paper)(text, face, size, language);
      };
      const reads = stateReads(milestoneComparison({ before_pain_points: MANY, after_pain_points: MANY }));
      const layout = layoutOf({ paper, signoff: true, writing: japanese, project, reads, measure });
      // Every measure is told a language, and every line but the footer is measured in its own.
      expect(calls.filter((call) => call.language === undefined)).toEqual([]);
      const footer = layout.lines.at(-1);
      expect(layout.lines.filter((line) => line !== footer && !calls.some((call) => call.text === line.text && call.language === line.language))).toEqual([]);
      // Two languages on the page: the interface in Japanese; the project, its pain points and its last milestone in French; the theme cut in French.
      expect([...new Set(layout.lines.map((line) => line.language))].sort()).toEqual(['fr', 'ja']);
      expect(layout.lines.filter((line) => line.text === 'Après l’atelier').map((line) => line.language)).toEqual(['fr']);
      expect(layout.lines.filter((line) => line.language === 'fr' && line.text.endsWith('…') && project.description.includes(line.text.slice(0, 20)))).toHaveLength(1);
    }
  });
});

/** The texts of the interface as a language file writes them, each value in its place; a key the file lacks written as the key. */
const writtenBy = (language: string, file: unknown): StreamWriting => ({
  language, workdayHours: 7,
  t: (key, options) => {
    const found = key.split('.').reduce<unknown>((node, part) => (typeof node === 'object' && node !== null ? (node as Record<string, unknown>)[part] : undefined), file);
    if (typeof found !== 'string') return key;
    return found.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
      const value = options?.[name];
      return typeof value === 'string' ? value : '';
    });
  },
});

/** Each cell of the sign-off block: its name, its width, and each line written in it with its place in the cell. */
const signoffBlock = (layout: SheetLayout) => layout.frames.filter((frame) => frame.kind === 'signoff').map((cell) => ({
  name: cell.name, width: Number(cell.width.toFixed(4)),
  lines: layout.lines.filter((line) => line.x >= cell.x && line.x < cell.x + cell.width && line.y > cell.y && line.y < cell.y + cell.height)
    .map((line) => `${line.text} @ ${(line.x - cell.x).toFixed(4)}, ${(line.y - cell.y).toFixed(4)}`),
}));

/** The three boxes to sign of the block, each with its word, as wide as before. */
const boxes = (drafted: string, checked: string, approved: string) => [
  { name: 'drafted', width: 22, lines: [`${drafted} @ 1.5000, 3.3300`] }, { name: 'checked', width: 22, lines: [`${checked} @ 1.5000, 3.3300`] },
  { name: 'approved', width: 22, lines: [`${approved} @ 1.5000, 3.3300`] },
];

describe('the cell of the last milestone (lot 3, task 3.6 bis)', () => {
  it('the words of the cell, its widest text, are kept on one line: their room is the width they measure, not that width with its margins less its margins', () => {
    // Japanese measured as the reduced font writes it, each sign a square of its size: the eleven signs of the words, 31.044… mm in 8 points, lose
    // a unit of the last place when their margins are added and taken away again, and they were cut before their last two signs.
    const squares = (paper: Paper): Measure => (text, face, size, language) => (language === 'ja' ? (graphemesOf(text).length * size * 25.4) / 72 : measureOf(paper)(text, face, size, language));
    for (const paper of ['a3', 'a4'] as const) {
      const layout = layoutOf({ paper, signoff: true, writing: writtenBy('ja', ja), measure: squares(paper) });
      expect(signoffBlock(layout).find((cell) => cell.name === 'milestone')).toEqual({ name: 'milestone', width: 34.0444, lines: ['最新のマイルストーン： @ 1.5000, 3.3300', 'Après l’atelier @ 1.5000, 7.3300'] });
    }
  });

  it('in French and in English the sign-off block is laid as before: each cell as wide, each line the same at the same place', () => {
    // Read before the room of the cells was measured (lot 3, task 3.6 bis).
    const french = [...boxes('Rédigé', 'Vérifié', 'Approuvé'), { name: 'date', width: 36.7464, lines: ['Date : 18 décembre 2026 @ 1.5000, 3.3300'] },
      { name: 'milestone', width: 40.2381, lines: ['Dernier jalon : Après l’atelier @ 1.5000, 3.3300'] }];
    const english = [...boxes('Prepared', 'Checked', 'Approved'), { name: 'date', width: 37.019, lines: ['Date: December 18, 2026 @ 1.5000, 3.3300'] },
      { name: 'milestone', width: 23.1685, lines: ['Last milestone: @ 1.5000, 3.3300', 'Après l’atelier @ 1.5000, 7.3300'] }];
    for (const paper of ['a3', 'a4'] as const) {
      expect(signoffBlock(layoutOf({ paper, signoff: true, writing: writtenBy('fr', fr) }))).toEqual(french);
      expect(signoffBlock(layoutOf({ paper, signoff: true, writing: writtenBy('en', en) }))).toEqual(english);
    }
  });
});
