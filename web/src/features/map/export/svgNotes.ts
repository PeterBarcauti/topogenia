// svgNotes.ts
// The workshop notes in the image SVG of a map (3.6, lot 13): the card of each note, its text in the direction of its own writing, its link to its step or its flow, in the one colour of the notes; no mark is ever drawn on them; what the images of the page and of a presentation draw too.

import type { Rect } from '../model/geometry/grid.ts';
import { NOTE, type NoteFigure, type NotesLayout } from '../model/noteLayout.ts';
import { esc, lineOf, num, originTag, rectOf, type SvgLanguages } from './svgDraw.ts';

/** The one colour of the notes, read from the tokens of the charter at the export (spec 9.2: no colour is written in the code). */
export interface NoteLook {
  readonly ground: string;
  readonly border: string;
  readonly text: string;
}

/** The notes an image draws: their layout on the map and their colour. */
export interface SvgNotes {
  readonly layout: NotesLayout;
  readonly look: NoteLook;
}

/** The opacity of a note, null when it is drawn whole: that of its step or its flow on a presentation stage. */
export type NoteLight = (figure: NoteFigure) => number | null;

const WHOLE: NoteLight = () => null;

const lightOf = (figure: NoteFigure, light: NoteLight): string => {
  const opacity = light(figure);
  return opacity === null ? '' : ` opacity="${num(opacity)}"`;
};

/** The link of a note: a dashed line to the edge of its step or the middle of its flow, ended by a dot. */
function linkOf(look: NoteLook, figure: NoteFigure, light: NoteLight): string {
  if (figure.link === null) return '';
  const [from, to] = figure.link;
  return `<g class="note-link"${lightOf(figure, light)}><path d="M${num(from.x)} ${num(from.y)}L${num(to.x)} ${num(to.y)}" fill="none" stroke="${look.border}" stroke-dasharray="3 3"/>`
    + `<circle cx="${num(to.x)}" cy="${num(to.y)}" r="2" fill="${look.border}"/></g>`;
}

/**
 * What each line of a note read from right to left starts with: the mark of that direction (U+200F, drawn as nothing). A
 * line cut from the text may hold no letter (« 12). »), and would be read from left to right alone.
 */
const RIGHT_TO_LEFT = '\u200F';

/** The card of a note: its lines from its left side, from its right side for a writing read from right to left. */
function cardOf(look: NoteLook, figure: NoteFigure, languages: SvgLanguages | undefined, light: NoteLight): string {
  const { box, lines, rtl, untranslated, note } = figure;
  const tag = `${rtl ? ' unicode-bidi="plaintext"' : ''}${originTag(languages, untranslated, note.source_language)}`;
  const x = rtl ? box.x + box.width - NOTE.paddingX : box.x + NOTE.paddingX;
  const style = { font: { size: NOTE.fontSize, weight: NOTE.fontWeight }, fill: look.text, anchor: rtl ? 'end' as const : 'start' as const, italic: untranslated, tag };
  return `<g class="note"${lightOf(figure, light)}>${rectOf(box.x + 0.5, box.y + 0.5, box.width - 1, box.height - 1, NOTE.radius, `fill="${look.ground}" stroke="${look.border}"`)}`
    + `${lines.map((line, index) => lineOf(x, box.y + NOTE.paddingY + index * NOTE.lineHeight, NOTE.lineHeight, style, esc(rtl ? `${RIGHT_TO_LEFT}${line}` : line))).join('')}</g>`;
}

/**
 * Notes as pieces of the image, their links first so that no link crosses the text of another note: those over the steps,
 * where a person put them, or the others. One that is not of the scene presented is never over: faded, it would veil the step presented.
 */
export function notesOf(notes: SvgNotes, over: boolean, languages?: SvgLanguages, light: NoteLight = WHOLE): string[] {
  const figures = notes.layout.figures.filter((figure) => (figure.over && light(figure) === null) === over);
  return [...figures.map((figure) => linkOf(notes.look, figure, light)), ...figures.map((figure) => cardOf(notes.look, figure, languages, light))].filter((piece) => piece !== '');
}

/** A frame widened to hold the notes; the frame itself without any. */
export function withNotes<Frame extends Rect>(frame: Frame, notes: NotesLayout | null | undefined): Frame {
  if (notes == null) return frame;
  const { bounds } = notes;
  const [left, top] = [Math.min(frame.x, bounds.x), Math.min(frame.y, bounds.y)];
  const [right, bottom] = [Math.max(frame.x + frame.width, bounds.x + bounds.width), Math.max(frame.y + frame.height, bounds.y + bounds.height)];
  return { ...frame, x: left, y: top, width: right - left, height: bottom - top };
}
