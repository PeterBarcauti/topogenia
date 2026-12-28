// noteLayout.ts
// The workshop notes laid out on a map, without React nor DOM (3.6, lot 13): the text of each in the language shown, wrapped and cut; its place, the one a person gave it or a free one near its step or its flow; the notes of the map in a band over it; the link to what each one is about; what they cover and their bounds, for every drawing of the map.

import type { Schema } from '../../../api/client.ts';
import { isWrittenIn, localizedName } from '../../../shared/i18n/localizedName.ts';
import { pointOn, traceOf } from '../presenter/model/route.ts';
import { LANE_HEADER_WIDTH } from './geometry/constants.ts';
import type { Point, Rect } from './geometry/grid.ts';
import { isGateway, type Size } from './geometry/routing/model.ts';
import type { FlowFigure, MapLayout } from './mapLayout.ts';
import { around, centreOf, groundOf, grown, isDrawn, linesOf, meet, roomOf, type Ground } from './noteGround.ts';
import { clampLines, wrapLines, type TextFont, type TextMeasure } from './textSize.ts';

export type NoteView = Schema<'NoteView'>;

/**
 * The card of a note: its text of 11 px in 14 px lines, eight at most, in a card of 180 px at most; a note of the map, in
 * its header, is wider. A note the drawing places stands `gap` beside its anchor and `rise` over or under it, over the code of
 * a gateway beside it, with `clear` free round it; `far` is the longest distance it is sent to (the bound of the host for a
 * place chosen, 600).
 */
export const NOTE = { fontSize: 11, fontWeight: 400, lineHeight: 14, lines: 8, width: 180, headerWidth: 320, paddingX: 8, paddingY: 6, radius: 4, gap: 10, rise: 16, clear: 3, far: 600 } as const;

const FONT: TextFont = { size: NOTE.fontSize, weight: NOTE.fontWeight };

/** The text of a note as every drawing writes it: its lines, the size of its card, and how it reads. */
export interface NoteText extends Size {
  readonly lines: readonly string[];
  /** Some of the text is left out: its last line ends by an ellipsis. */
  readonly cut: boolean;
  /** Not written in the language shown: its text of origin. */
  readonly untranslated: boolean;
  /** Its first letter is of a writing read from right to left: its lines start on the right. */
  readonly rtl: boolean;
}

/** A note in its place. */
export interface NoteFigure extends NoteText {
  readonly note: NoteView;
  readonly box: Rect;
  /** From the edge of the note to the edge of its step, or to the middle of its flow; null for a note of the map and for one that touches its step. */
  readonly link: readonly [Point, Point] | null;
  /** It covers a step, where a person put it: drawn over the steps, the others under the flows. */
  readonly over: boolean;
}

export interface NotesLayout {
  /** In the order they are painted, the same as their reading order. */
  readonly figures: readonly NoteFigure[];
  readonly bounds: Rect;
  /** The flows a note drawn over the steps meets, by their path or their label: painted after it, so that no note hides one. */
  readonly crossing: ReadonlySet<string>;
}

const RIGHT_TO_LEFT = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/** Whether a text reads from right to left: the writing of its first letter, as `unicode-bidi: plaintext` decides it. */
const readsRightToLeft = (text: string): boolean => RIGHT_TO_LEFT.test(/\p{L}/u.exec(text)?.[0] ?? '');

const namedOf = (note: NoteView) => ({ name: note.text, source_language: note.source_language, name_translations: note.translations });

/** The text of a note in the language shown (else its text of origin), each line of the person wrapped in the width of the card, the empty ones dropped, cut at the last line of the card. */
export function noteText(note: NoteView, language: string, measure: TextMeasure, width: number = NOTE.width): NoteText {
  const named = namedOf(note);
  const text = localizedName(named, language);
  const untranslated = !isWrittenIn(named, language);
  const written = untranslated ? note.source_language : language;
  const room = width - 2 * NOTE.paddingX;
  const lines: string[] = [];
  let cut = false;
  // A sign no file can hold (a control character, half of a pair) would break the image: it is a space.
  for (const line of text.split(/\r\n|\r|\n/u).map((each) => each.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu, ' '))) {
    if (line.trim() === '') continue;
    const left = NOTE.lines - lines.length;
    // A line asked past the last one of the card: the last one shown ends by the ellipsis.
    if (left === 0) {
      lines.push(...clampLines(`${lines.pop() ?? ''} \u{2026}`, room, 1, measure, FONT, written));
      cut = true;
      break;
    }
    const wrapped = wrapLines(line, room, measure, FONT, written);
    if (wrapped.length > left) {
      lines.push(...wrapped.slice(0, left - 1), ...clampLines(`${wrapped[left - 1] ?? ''}\u{2026}`, room, 1, measure, FONT, written));
      cut = true;
      break;
    }
    lines.push(...wrapped);
  }
  const widest = Math.max(0, ...lines.map((line) => measure(line, FONT, written)));
  return {
    lines, cut, untranslated, rtl: readsRightToLeft(text),
    width: Math.min(width, Math.ceil(widest) + 2 * NOTE.paddingX + 1), height: Math.max(1, lines.length) * NOTE.lineHeight + 2 * NOTE.paddingY,
  };
}

/** What a note is about: its step in its box, or its flow at the middle of its path (a box of no size). */
interface Anchor {
  readonly box: Rect;
  readonly shape: 'card' | 'diamond' | 'point';
}

/** What the notes are kept off: the steps, the margin of the lanes and the notes in place always; the labels, then the paths, when there is room. */
interface Grounds {
  readonly solid: Ground;
  readonly labels: Ground;
  readonly paths: Ground;
}

/** The distances tried round an anchor, the nearest first, above before below and right before left at the same distance. */
const SPREAD: readonly Point[] = (() => {
  const points: Point[] = [];
  for (let x = -NOTE.far; x <= NOTE.far; x += 40) for (let y = -NOTE.far; y <= NOTE.far; y += 24) points.push({ x, y });
  return points.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y) || a.y - b.y || b.x - a.x);
})();

/** How far a note goes to keep off the paths of the flows; past it, it lets one pass under it. */
const NEAR = 320;

/** The places beside an anchor in their order: above on the right (the default), above on the left, below on the right, below on the left. */
function besides(anchor: Rect, size: Size): Point[] {
  const [left, right] = [anchor.x - NOTE.gap - size.width, anchor.x + anchor.width + NOTE.gap];
  const [above, below] = [anchor.y - NOTE.rise - size.height, anchor.y + anchor.height + NOTE.rise];
  return [{ x: right, y: above }, { x: left, y: above }, { x: right, y: below }, { x: left, y: below }];
}

/** The place the drawing gives a note: beside its anchor, else the nearest free one, off the paths of the flows when there is one near; null when the map is full round it. */
function placeOf(anchor: Rect, size: Size, grounds: Grounds): Rect | null {
  const centre = centreOf(anchor);
  // The corner of a note whose middle is at each distance; every corner stays within the bound of the host.
  const spread = SPREAD.map((point) => ({ x: centre.x + point.x - size.width / 2, y: centre.y + point.y - size.height / 2 }))
    .filter((point) => Math.abs(point.x - centre.x) <= NOTE.far && Math.abs(point.y - centre.y) <= NOTE.far);
  const near = spread.filter((point) => Math.hypot(point.x + size.width / 2 - centre.x, point.y + size.height / 2 - centre.y) <= NEAR);
  const boxOf = (point: Point): Rect => ({ x: Math.round(point.x), y: Math.round(point.y), ...size });
  const free = (box: Rect, off: readonly Ground[]): boolean => {
    const room = grown(box, NOTE.clear);
    return off.every((ground) => ground.free(room));
  };
  const find = (points: readonly Point[], off: readonly Ground[]): Rect | null => {
    for (const point of points) {
      const box = boxOf(point);
      if (free(box, off)) return box;
    }
    return null;
  };
  const beside = besides(anchor, size);
  return find([...beside, ...near], [grounds.solid, grounds.labels, grounds.paths]) ?? find([...beside, ...spread], [grounds.solid, grounds.labels]);
}

/** The link of a note: from its nearest edge towards the centre of what it is about, to the edge of its card or its diamond; none when they touch. */
function linkOf(box: Rect, anchor: Anchor): readonly [Point, Point] | null {
  const to = centreOf(anchor.box);
  const from = { x: Math.min(Math.max(to.x, box.x), box.x + box.width), y: Math.min(Math.max(to.y, box.y), box.y + box.height) };
  if (anchor.shape === 'point') return from.x === to.x && from.y === to.y ? null : [from, to];
  const [across, down] = [Math.abs(from.x - to.x) / (anchor.box.width / 2), Math.abs(from.y - to.y) / (anchor.box.height / 2)];
  const reach = anchor.shape === 'diamond' ? across + down : Math.max(across, down);
  if (reach <= 1) return null;
  return [from, { x: to.x + (from.x - to.x) / reach, y: to.y + (from.y - to.y) / reach }];
}

/** The anchor of each note on the map drawn; null for a note of the map, and for a step or a flow the map does not draw: the note goes to the header, never lost. */
function anchorsOf(layout: MapLayout): (note: NoteView) => Anchor | null {
  const steps = new Map(layout.steps.map((figure) => [figure.step.id, figure]));
  const flows = new Map(layout.flows.filter((figure) => isDrawn(figure.route)).map((figure) => [figure.route.id, figure.route]));
  return (note) => {
    const step = note.step_id === null ? undefined : steps.get(note.step_id);
    if (step !== undefined) return { box: step.box, shape: isGateway(step.step) ? 'diamond' : 'card' };
    const route = note.flow_id === null ? undefined : flows.get(note.flow_id);
    return route === undefined ? null : { box: { ...pointOn(traceOf(route), 0.5), width: 0, height: 0 }, shape: 'point' };
  };
}

/** The place a person gave a note, by the distance of its top left corner from the centre of its step or the middle of its flow; null for the choice of the drawing. */
function givenPlace(note: NoteView, anchor: Anchor, size: Size): Rect | null {
  const [x, y] = [note.offset_x, note.offset_y];
  if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const centre = centreOf(anchor.box);
  return { x: Math.round(centre.x + x), y: Math.round(centre.y + y), width: size.width, height: size.height };
}

/** The boxes of the header band, in rows from the left of the map, the last row `NOTE.gap` over the top given. */
function headerBoxes(sizes: readonly Size[], width: number, top: number): Rect[] {
  const limit = -LANE_HEADER_WIDTH + Math.max(width + LANE_HEADER_WIDTH, 2 * NOTE.headerWidth);
  let [x, y, row] = [-LANE_HEADER_WIDTH, 0, 0];
  const boxes = sizes.map((size): Rect => {
    if (x > -LANE_HEADER_WIDTH && x + size.width > limit) {
      [x, y, row] = [-LANE_HEADER_WIDTH, y + row + NOTE.gap, 0];
    }
    const box = { x, y, width: size.width, height: size.height };
    x += size.width + NOTE.gap;
    row = Math.max(row, size.height);
    return box;
  });
  const rise = top - NOTE.gap - (y + row);
  return boxes.map((box) => ({ ...box, y: box.y + rise }));
}

interface Laid {
  readonly note: NoteView;
  readonly text: NoteText;
  readonly anchor: Anchor | null;
}

const sizeOf = ({ width, height }: Size): Size => ({ width, height });

/** The flows a set of boxes meets, by their path or their label. */
function flowsMet(flows: readonly FlowFigure[], boxes: readonly Rect[]): Set<string> {
  if (boxes.length === 0) return new Set();
  const meets = (box: Rect): boolean => boxes.some((other) => meet(box, other));
  return new Set(flows.filter(({ route }) => isDrawn(route) && (linesOf(route).some(meets) || (route.label !== null && meets(route.label)))).map((figure) => figure.route.id));
}

const assembled = (figures: readonly NoteFigure[], flows: readonly FlowFigure[]): NotesLayout => (
  { figures, bounds: around(figures.map((figure) => figure.box)), crossing: flowsMet(flows, figures.filter((figure) => figure.over).map((figure) => figure.box)) }
);

/**
 * Lays the notes of a map out over its layout, in the language shown: those a person placed where they are; the others
 * beside their step or their flow, off the steps, the labels and each other, then off the paths when there is room near; a
 * note of the map in the header band over it, with the notes no place near their anchor is left for. The first note of each
 * anchor is placed before the second of any. Null for a map without notes: its image is then the one of a map without them.
 */
export function layoutNotes(notes: readonly NoteView[] | undefined, layout: MapLayout, language: string, measure: TextMeasure): NotesLayout | null {
  if (notes === undefined || notes.length === 0) return null;
  const anchorOf = anchorsOf(layout);
  const laid = [...notes].sort((a, b) => a.sort_order - b.sort_order).map((note): Laid => {
    const anchor = anchorOf(note);
    return { note, anchor, text: noteText(note, language, measure, anchor === null ? NOTE.headerWidth : NOTE.width) };
  });
  const boxes = new Map<string, Rect>();
  for (const { note, anchor, text } of laid) {
    const given = anchor === null ? null : givenPlace(note, anchor, text);
    if (given !== null) boxes.set(note.id, given);
  }
  const grounds: Grounds = {
    solid: groundOf([...layout.steps.map(roomOf), { x: -LANE_HEADER_WIDTH, y: 0, width: LANE_HEADER_WIDTH, height: layout.height }, ...boxes.values()]),
    labels: groundOf(layout.flows.flatMap((figure) => (figure.route.label === null ? [] : [figure.route.label]))),
    paths: groundOf(layout.flows.filter((figure) => isDrawn(figure.route)).flatMap((figure) => linesOf(figure.route))),
  };
  for (const { note, anchor, text } of laid) {
    if (anchor === null || boxes.has(note.id)) continue;
    const box = placeOf(anchor.box, sizeOf(text), grounds);
    if (box === null) continue;
    boxes.set(note.id, box);
    grounds.solid.add(box);
  }
  // The notes of the map first; then those the map has no room left for, from left to right as what they are about.
  const placeless = laid.filter(({ note }) => !boxes.has(note.id));
  const band = [...placeless.filter(({ anchor }) => anchor === null), ...placeless.filter(({ anchor }) => anchor !== null).sort((a, b) => (a.anchor?.box.x ?? 0) - (b.anchor?.box.x ?? 0))];
  const top = Math.min(0, ...[...boxes.values()].map((box) => box.y));
  headerBoxes(band.map(({ text }) => sizeOf(text)), layout.width, top).forEach((box, index) => {
    const id = band[index]?.note.id;
    if (id !== undefined) boxes.set(id, box);
  });
  const steps = groundOf(layout.steps.map((figure) => figure.box));
  const figures = laid.flatMap(({ note, anchor, text }): NoteFigure[] => {
    const box = boxes.get(note.id);
    return box === undefined ? [] : [{ ...text, note, box, link: anchor === null ? null : linkOf(box, anchor), over: !steps.free(box) }];
  });
  return assembled(figures, layout.flows);
}

/** The notes of a part of the map (the image of a selection), where they stand on the whole map: those kept, and the flows of that part they meet; null when none is. */
export function keepNotes(notes: NotesLayout, flows: readonly FlowFigure[], keeps: (note: NoteView) => boolean): NotesLayout | null {
  const figures = notes.figures.filter((figure) => keeps(figure.note));
  return figures.length === 0 ? null : assembled(figures, flows);
}
