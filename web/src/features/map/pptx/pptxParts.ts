// pptxParts.ts
// The model of the slides of a deck and the parts of its PowerPoint file (decision 157), on the writing measured at lot 0, part for part: the content types, the relations, the presentation, the master and its two layouts (title; title only), the theme with the font of each East Asian script read from its data file, the notes master and its theme, the core and app properties, the slides and their notes pages; 16:9, every coordinate whole, the classification on every slide in native text and in a picture.

import { PRODUCT_NAME } from '../../../shared/i18n/i18n.ts';
import { argbOf } from '../export/workbook.ts';
import themeFonts from './themeFonts.json';
import {
  GROUP, NAMESPACES, RECTANGLE, XML_HEAD, boxXml, emptyParagraphXml, escapeXml, oneLine, pictureXml, placeholderXml, relationsXml, srgbClr, tableXml, textBodyXml, textBoxXml, whole,
  type Box, type PptxParagraph, type PptxPortion,
} from './pptxXml.ts';

/** A table: the relative widths of its columns, its rows, the first one its headers; a cell is its paragraphs, one at least. */
export interface PptxTable {
  readonly columns: readonly number[];
  readonly rows: readonly (readonly (readonly PptxParagraph[])[])[];
}

/** What every slide has: its title, its notes (none when empty). */
interface SlideBase {
  readonly title: readonly PptxParagraph[];
  readonly notes?: readonly PptxParagraph[];
}

/**
 * A slide, by its kind: the title of the deck (a subtitle under it); a stop (its picture on the left, described, and its
 * text on the right, none when it has no sentence); a table (a caption under it); a text (the summary). Every slide but a
 * stop carries the badge of the classification alone.
 */
export type PptxSlide =
  | (SlideBase & { readonly kind: 'title'; readonly subtitle?: readonly PptxParagraph[] })
  | (SlideBase & { readonly kind: 'stop'; readonly description: string; readonly text?: readonly PptxParagraph[] })
  | (SlideBase & { readonly kind: 'table'; readonly table: PptxTable; readonly caption?: readonly PptxParagraph[] })
  | (SlideBase & { readonly kind: 'text'; readonly text: readonly PptxParagraph[] });

/**
 * The token of the charter each colour of a file is read from at the export (spec 9.2: no colour is written in the code):
 * the second dark and light of the theme, its accents (the accent of the charter, then the inks of the first five lanes,
 * the series that tells the actors apart), the link and the link followed; the grey of the classification; the lines
 * and the headers of a table, those of the tables of the interface.
 */
export const LOOK_TOKENS = {
  text: '--text', ground: '--bg-app', accent: '--accent', series1: '--lane-1-ink', series2: '--lane-2-ink', series3: '--lane-3-ink',
  series4: '--lane-4-ink', series5: '--lane-5-ink', visited: '--accent-strong', muted: '--text-muted', line: '--border', header: '--table-header-bg',
} as const;

/** The colours of a file, each the value of its token as six hexadecimal digits. */
export type PptxLook = { readonly [Key in keyof typeof LOOK_TOKENS]: string };

/**
 * The colours of a file read in the charter, each token by the reader given (its value on the page), read as the workbook
 * reads its own; a token that cannot be read stops the export and names it, never a colour of the system in its place.
 */
export function lookOf(token: (name: string) => string): PptxLook {
  return Object.fromEntries(Object.entries(LOOK_TOKENS).map(([key, name]) => {
    const colour = argbOf(token(name))?.slice(2);
    if (colour === undefined) throw new Error(`a colour of the charter that cannot be read: ${name}`);
    return [key, colour];
  })) as PptxLook;
}

/** A deck: the title of the file, the classification and the language it is written in, the slides in their order, the colours it is drawn with. */
export interface PptxDeck {
  readonly title: string;
  readonly classification: Pick<PptxPortion, 'text' | 'language'>;
  readonly slides: readonly PptxSlide[];
  readonly look: PptxLook;
}

/** The images of a deck, each a PNG: the badge of the classification alone, the picture of each stop in the order of the stops. */
export interface PptxPictures {
  readonly badge: Uint8Array;
  readonly stops: readonly Uint8Array[];
}

/** A part of the package: its name, its content (an XML text or the bytes of an image), its content type when it is no default. */
export interface PptxPart {
  readonly name: string;
  readonly content: string | Uint8Array;
  readonly type?: string;
}

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const RELATION = {
  document: `${R}/officeDocument`, app: `${R}/extended-properties`, core: 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
  master: `${R}/slideMaster`, layout: `${R}/slideLayout`, slide: `${R}/slide`, theme: `${R}/theme`, image: `${R}/image`,
  notesMaster: `${R}/notesMaster`, notesSlide: `${R}/notesSlide`, presProps: `${R}/presProps`, viewProps: `${R}/viewProps`, tableStyles: `${R}/tableStyles`,
} as const;
const PML = 'application/vnd.openxmlformats-officedocument.presentationml';
const TYPE = {
  presentation: `${PML}.presentation.main+xml`, master: `${PML}.slideMaster+xml`, layout: `${PML}.slideLayout+xml`, slide: `${PML}.slide+xml`,
  notesMaster: `${PML}.notesMaster+xml`, notesSlide: `${PML}.notesSlide+xml`, presProps: `${PML}.presProps+xml`, viewProps: `${PML}.viewProps+xml`,
  tableStyles: `${PML}.tableStyles+xml`, theme: 'application/vnd.openxmlformats-officedocument.theme+xml',
  core: 'application/vnd.openxmlformats-package.core-properties+xml', app: 'application/vnd.openxmlformats-officedocument.extended-properties+xml',
} as const;

// The geometry, in EMU (914 400 to the inch), that of lot 0: a 16:9 slide, every coordinate whole (cause 3).
const SLIDE = { cx: 12192000, cy: 6858000 };
const NOTES_PAGE = { cx: 6858000, cy: 9144000 };
const MARGIN = 457200;
const GAP = 91440;
const TITLE_BOX: Box = { x: MARGIN, y: 228600, cx: 11277600, cy: 868680 };
const BODY_BOX: Box = { x: MARGIN, y: 1188720, cx: 11277600, cy: 4572000 };
const FRAME_BOX: Box = { x: MARGIN, y: 1188720, cx: 7315200, cy: 4114800 };
const STOP_TEXT_BOX: Box = { x: 7955280, y: 1188720, cx: 3779520, cy: 4114800 };
const BOTTOM = { y: 6309360, cy: 365760 };
const CLASSIFICATION_BOX: Box = { x: 3657600, y: BOTTOM.y, cx: 8077200, cy: BOTTOM.cy };
const BADGE_FRAME: Box = { x: MARGIN, y: BOTTOM.y, cx: CLASSIFICATION_BOX.x - GAP - MARGIN, cy: BOTTOM.cy };
const ROW_HEIGHT = 548640;
const CAPTION_HEIGHT = 640080;

const has = (paragraphs: readonly PptxParagraph[] | undefined): paragraphs is readonly PptxParagraph[] => paragraphs !== undefined && paragraphs.length > 0;

/** The fonts of the theme, by script: the table of its data file, the same for every file (point 7); no text names a font. */
const fontSet = (tag: string, latin: string): string =>
  `<a:${tag}><a:latin typeface="${latin}"/><a:ea typeface=""/><a:cs typeface=""/>${Object.entries(themeFonts.scripts).map(([script, face]) => `<a:font script="${escapeXml(script)}" typeface="${escapeXml(face)}"/>`).join('')}</a:${tag}>`;

/** The dark and the light of the system, as lot 0 wrote them: the first two colours of every theme. */
const DARK = '<a:sysClr val="windowText" lastClr="000000"/>';
const LIGHT = '<a:sysClr val="window" lastClr="FFFFFF"/>';

/** The theme: its colours read in the charter (the look of the deck), its fonts by script, its formats; the same for the slides and the notes. */
function themeXml(look: PptxLook): string {
  const name = escapeXml(PRODUCT_NAME);
  const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const colours = [['dk1', DARK], ['lt1', LIGHT], ['dk2', srgbClr(look.text)], ['lt2', srgbClr(look.ground)], ['accent1', srgbClr(look.accent)], ['accent2', srgbClr(look.series1)],
    ['accent3', srgbClr(look.series2)], ['accent4', srgbClr(look.series3)], ['accent5', srgbClr(look.series4)], ['accent6', srgbClr(look.series5)], ['hlink', srgbClr(look.accent)], ['folHlink', srgbClr(look.visited)]];
  const scheme = `<a:clrScheme name="${name}">${colours.map(([key = '', value = '']) => `<a:${key}>${value}</a:${key}>`).join('')}</a:clrScheme>`;
  const fonts = `<a:fontScheme name="${name}">${fontSet('majorFont', 'Calibri Light')}${fontSet('minorFont', 'Calibri')}</a:fontScheme>`;
  const lines = [6350, 12700, 19050].map((width) => `<a:ln w="${String(width)}">${solid}</a:ln>`).join('');
  const effects = '<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3);
  const format = `<a:fmtScheme name="${name}"><a:fillStyleLst>${solid.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${lines}</a:lnStyleLst><a:effectStyleLst>${effects}</a:effectStyleLst><a:bgFillStyleLst>${solid.repeat(3)}</a:bgFillStyleLst></a:fmtScheme>`;
  return `${XML_HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${name}"><a:themeElements>${scheme}${fonts}${format}</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
}

const COLOUR_MAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
const BACKGROUND = '<p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>';
const LOCKED = '<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr>';
const INSETS = 'lIns="91440" tIns="45720" rIns="91440" bIns="45720"';

/** A level of the styles of a master: the breaking rules PowerPoint writes itself, the fonts of the theme only (`+mj-ea`, `+mn-ea`). */
const level = (size: number, font: 'mj' | 'mn', before = ''): string =>
  `<a:lvl1pPr marL="0" indent="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">${before}<a:buNone/><a:defRPr sz="${whole(size)}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+${font}-lt"/><a:ea typeface="+${font}-ea"/><a:cs typeface="+${font}-cs"/></a:defRPr></a:lvl1pPr>`;

function masterXml(language: string): string {
  const empty = emptyParagraphXml(language);
  const title = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/>${LOCKED}<p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr>${boxXml(TITLE_BOX)}${RECTANGLE}</p:spPr>${textBodyXml(empty, `<a:bodyPr vert="horz" ${INSETS} rtlCol="0" anchor="ctr"><a:normAutofit/></a:bodyPr>`)}</p:sp>`;
  const text = `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Text"/>${LOCKED}<p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr>${boxXml(BODY_BOX)}${RECTANGLE}</p:spPr>${textBodyXml(empty, `<a:bodyPr vert="horz" ${INSETS} rtlCol="0"><a:normAutofit/></a:bodyPr>`)}</p:sp>`;
  const styles = `<p:txStyles><p:titleStyle>${level(3200, 'mj')}</p:titleStyle><p:bodyStyle>${level(2000, 'mn', '<a:spcBef><a:spcPts val="600"/></a:spcBef>')}</p:bodyStyle><p:otherStyle>${level(1800, 'mn')}</p:otherStyle></p:txStyles>`;
  const layouts = '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/></p:sldLayoutIdLst>';
  return `${XML_HEAD}<p:sldMaster ${NAMESPACES}><p:cSld>${BACKGROUND}<p:spTree>${GROUP}${title}${text}</p:spTree></p:cSld>${COLOUR_MAP}${layouts}${styles}</p:sldMaster>`;
}

const layoutXml = (type: string, name: string, shapes: string): string =>
  `${XML_HEAD}<p:sldLayout ${NAMESPACES} type="${type}" preserve="1"><p:cSld name="${name}"><p:spTree>${GROUP}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

/** The two layouts: the title of the deck (a title and a subtitle, centred); a title only. */
function layoutsXml(language: string): readonly [string, string] {
  const empty = emptyParagraphXml(language);
  const centre = (size: number) => `<a:lstStyle><a:lvl1pPr marL="0" indent="0" algn="ctr"><a:buNone/><a:defRPr sz="${whole(size)}"/></a:lvl1pPr></a:lstStyle>`;
  const space = (id: number, name: string, placeholder: string, box: Box, body: string) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${whole(id)}" name="${name}"/>${LOCKED}<p:nvPr>${placeholder}</p:nvPr></p:nvSpPr><p:spPr>${boxXml(box)}</p:spPr>${body}</p:sp>`;
  const title = space(2, 'Title', '<p:ph type="ctrTitle"/>', { x: 914400, y: 1600200, cx: 10363200, cy: 1828800 }, textBodyXml(empty, '<a:bodyPr anchor="b"/>', centre(4000)));
  const subtitle = space(3, 'Subtitle', '<p:ph type="subTitle" idx="1"/>', { x: 914400, y: 3611880, cx: 10363200, cy: 1097280 }, textBodyXml(empty, '<a:bodyPr/>', centre(2000)));
  const only = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/>${LOCKED}<p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/>${textBodyXml(empty)}</p:sp>`;
  return [layoutXml('title', 'Title Slide', title + subtitle), layoutXml('titleOnly', 'Title Only', only)];
}

function notesMasterXml(language: string): string {
  const image = `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr>${boxXml({ x: 685800, y: 1143000, cx: 5486400, cy: 3086100 })}${RECTANGLE}<a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>`;
  const notes = `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/>${LOCKED}<p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr>${boxXml({ x: 685800, y: 4400550, cx: 5486400, cy: 3600450 })}${RECTANGLE}</p:spPr>${textBodyXml(emptyParagraphXml(language), `<a:bodyPr vert="horz" ${INSETS} rtlCol="0"/>`)}</p:sp>`;
  return `${XML_HEAD}<p:notesMaster ${NAMESPACES}><p:cSld>${BACKGROUND}<p:spTree>${GROUP}${image}${notes}</p:spTree></p:cSld>${COLOUR_MAP}<p:notesStyle>${level(1200, 'mn')}</p:notesStyle></p:notesMaster>`;
}

/** A notes page: the image of its slide, then its paragraphs. */
function notesXml(paragraphs: readonly PptxParagraph[]): string {
  const image = '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>';
  return `${XML_HEAD}<p:notes ${NAMESPACES}><p:cSld><p:spTree>${GROUP}${image}${placeholderXml(3, 'Notes', '<p:ph type="body" idx="1"/>', paragraphs)}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
}

function presentationXml(slides: number): string {
  const ids = Array.from({ length: slides }, (_, index) => `<p:sldId id="${String(256 + index)}" r:id="rId${String(10 + index)}"/>`).join('');
  return `${XML_HEAD}<p:presentation ${NAMESPACES} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>${ids}</p:sldIdLst><p:sldSz cx="${whole(SLIDE.cx)}" cy="${whole(SLIDE.cy)}"/><p:notesSz cx="${whole(NOTES_PAGE.cx)}" cy="${whole(NOTES_PAGE.cy)}"/><p:defaultTextStyle>${level(1800, 'mn')}</p:defaultTextStyle></p:presentation>`;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_HEADER = [null, null, null, null, 0x49, 0x48, 0x44, 0x52];

/** The width and height of a PNG, read in its header; an image that is not a PNG stops the writing. */
function pngSize(png: Uint8Array): { readonly width: number; readonly height: number } {
  // The signature, then the first chunk: its length (4 bytes) and its type, the header IHDR (ISO/IEC 15948, 5.6).
  if (png.length < 24 || [...PNG_SIGNATURE, ...PNG_HEADER].some((byte, index) => byte !== null && png[index] !== byte)) throw new Error('an image that is not a PNG');
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const size = { width: view.getUint32(16), height: view.getUint32(20) };
  if (size.width === 0 || size.height === 0) throw new Error('an image without a size');
  return size;
}

/** The box of an image as large as it fits in the frame given, keeping its proportions, centred or at the left of the frame; whole. */
function fitted(frame: Box, png: Uint8Array, centred: boolean): Box {
  const { width, height } = pngSize(png);
  const scale = Math.min(frame.cx / width, frame.cy / height);
  const cx = Math.round(width * scale);
  const cy = Math.round(height * scale);
  return { x: frame.x + (centred ? Math.round((frame.cx - cx) / 2) : 0), y: frame.y + Math.round((frame.cy - cy) / 2), cx, cy };
}

/** The widths of the columns of a table in EMU, from their relative widths, filling the width of the body to the unit. */
function columnWidths(weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (weights.some((weight) => !(weight > 0) || !Number.isFinite(weight))) throw new Error('a column of a table without a width');
  let used = 0;
  return weights.map((weight, index) => {
    const width = index === weights.length - 1 ? BODY_BOX.cx - used : Math.floor((BODY_BOX.cx * weight) / total);
    used += width;
    return width;
  });
}

/** The table and its caption: rows as high as the space under the title allows, 0.6 inch at most; the caption under the table. */
function tableShapes(slide: Extract<PptxSlide, { kind: 'table' }>, next: () => number, look: PptxLook): string[] {
  const rows = Math.max(slide.table.rows.length, 1);
  const bottom = BOTTOM.y - GAP - (has(slide.caption) ? CAPTION_HEIGHT + GAP : 0);
  const rowHeight = Math.min(ROW_HEIGHT, Math.floor((bottom - BODY_BOX.y) / rows));
  const shapes = [tableXml(next(), 'Table', { x: BODY_BOX.x, y: BODY_BOX.y, columns: columnWidths(slide.table.columns), rowHeight, line: look.line, header: look.header }, slide.table.rows)];
  if (has(slide.caption)) shapes.push(textBoxXml(next(), 'Caption', { x: BODY_BOX.x, y: BODY_BOX.y + rowHeight * rows + GAP, cx: BODY_BOX.cx, cy: CAPTION_HEIGHT }, slide.caption));
  return shapes;
}

/** What a slide shows under its title, beside or after its picture. */
function contentShapes(slide: PptxSlide, next: () => number, look: PptxLook): string[] {
  if (slide.kind === 'table') return tableShapes(slide, next, look);
  if (slide.kind === 'title' || !has(slide.text)) return [];
  return [textBoxXml(next(), 'Text', slide.kind === 'stop' ? STOP_TEXT_BOX : BODY_BOX, slide.text)];
}

/**
 * One slide, its shapes in the order a screen reader reads them (audit of 10.5, MAJ-1): its title, the image of a stop,
 * its content, then at its foot the badge alone and the classification in native text at the bottom right.
 */
function slideXml(slide: PptxSlide, { classification, look }: PptxDeck, picture: Box): string {
  let id = 1;
  const next = (): number => (id += 1);
  const shapes = slide.kind === 'title'
    ? [placeholderXml(next(), 'Title', '<p:ph type="ctrTitle"/>', slide.title), ...(has(slide.subtitle) ? [placeholderXml(next(), 'Subtitle', '<p:ph type="subTitle" idx="1"/>', slide.subtitle)] : [])]
    : [placeholderXml(next(), 'Title', '<p:ph type="title"/>', slide.title)];
  if (slide.kind === 'stop') shapes.push(pictureXml(next(), 'Picture', slide.description, 'rId3', picture));
  shapes.push(...contentShapes(slide, next, look));
  if (slide.kind !== 'stop') shapes.push(pictureXml(next(), 'Classification badge', classification.text, 'rId3', picture));
  const line: PptxParagraph = { align: 'r', portions: [{ ...classification, size: 1200, bold: true, colour: look.muted }] };
  shapes.push(textBoxXml(next(), 'Classification', CLASSIFICATION_BOX, [line], { tight: true, anchor: 'ctr' }));
  return `${XML_HEAD}<p:sld ${NAMESPACES}><p:cSld><p:spTree>${GROUP}${shapes.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
}

/** The parts of the slides in their order: each slide and its relations, the image of a stop, its notes page; the badge last, when a slide carries it. */
function slideParts(deck: PptxDeck, pictures: PptxPictures): PptxPart[] {
  const stops = deck.slides.filter((slide) => slide.kind === 'stop').length;
  if (stops !== pictures.stops.length) throw new Error(`${String(stops)} stops for ${String(pictures.stops.length)} pictures`);
  const badge = deck.slides.some((slide) => slide.kind !== 'stop') ? fitted(BADGE_FRAME, pictures.badge, false) : null;
  const parts: PptxPart[] = [];
  let notes = 0;
  let stop = 0;
  deck.slides.forEach((slide, index) => {
    const number = String(index + 1);
    const relations: [string, string, string][] = [['rId1', RELATION.layout, `../slideLayouts/slideLayout${slide.kind === 'title' ? '1' : '2'}.xml`]];
    if (has(slide.notes)) relations.push(['rId2', RELATION.notesSlide, `../notesSlides/notesSlide${String((notes += 1))}.xml`]);
    const png = slide.kind === 'stop' ? pictures.stops[stop++] : undefined;
    relations.push(['rId3', RELATION.image, png === undefined ? '../media/badge.png' : `../media/image${number}.png`]);
    const box = png === undefined ? badge ?? FRAME_BOX : fitted(FRAME_BOX, png, true);
    parts.push({ name: `ppt/slides/slide${number}.xml`, content: slideXml(slide, deck, box), type: TYPE.slide }, { name: `ppt/slides/_rels/slide${number}.xml.rels`, content: relationsXml(relations) });
    if (png !== undefined) parts.push({ name: `ppt/media/image${number}.png`, content: png });
    if (!has(slide.notes)) return;
    parts.push({ name: `ppt/notesSlides/notesSlide${String(notes)}.xml`, content: notesXml(slide.notes), type: TYPE.notesSlide });
    parts.push({ name: `ppt/notesSlides/_rels/notesSlide${String(notes)}.xml.rels`, content: relationsXml([['rId1', RELATION.notesMaster, '../notesMasters/notesMaster1.xml'], ['rId2', RELATION.slide, `../slides/slide${number}.xml`]]) });
  });
  return badge === null ? parts : [...parts, { name: 'ppt/media/badge.png', content: pictures.badge }];
}

/** The properties of the file: its title, the product as creator and last editor, its counts; no date, no account, no name of a computer. */
function propertyParts(deck: PptxDeck, notes: number): PptxPart[] {
  const product = escapeXml(PRODUCT_NAME);
  const spaces = 'xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"';
  const core = `${XML_HEAD}<cp:coreProperties ${spaces}><dc:title>${escapeXml(oneLine(deck.title))}</dc:title><dc:creator>${product}</dc:creator><cp:lastModifiedBy>${product}</cp:lastModifiedBy></cp:coreProperties>`;
  const app = `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>${product}</Application><Slides>${String(deck.slides.length)}</Slides><Notes>${String(notes)}</Notes></Properties>`;
  return [{ name: 'docProps/core.xml', content: core, type: TYPE.core }, { name: 'docProps/app.xml', content: app, type: TYPE.app }];
}

/** The parts every file has, in the order of lot 0: the relations of the package, the properties, the presentation, the master, the layouts, the themes, the notes master. */
function fixedParts(deck: PptxDeck, notes: number): PptxPart[] {
  const language = deck.classification.language;
  const presentation: (readonly [string, string, string])[] = [['rId1', RELATION.master, 'slideMasters/slideMaster1.xml'], ['rId2', RELATION.notesMaster, 'notesMasters/notesMaster1.xml'], ['rId3', RELATION.theme, 'theme/theme1.xml'],
    ['rId4', RELATION.presProps, 'presProps.xml'], ['rId5', RELATION.viewProps, 'viewProps.xml'], ['rId6', RELATION.tableStyles, 'tableStyles.xml'],
    ...deck.slides.map((_, index) => [`rId${String(10 + index)}`, RELATION.slide, `slides/slide${String(index + 1)}.xml`] as const)];
  const [titleLayout, titleOnlyLayout] = layoutsXml(language);
  const toMaster = relationsXml([['rId1', RELATION.master, '../slideMasters/slideMaster1.xml']]);
  return [
    { name: '_rels/.rels', content: relationsXml([['rId1', RELATION.document, 'ppt/presentation.xml'], ['rId2', RELATION.core, 'docProps/core.xml'], ['rId3', RELATION.app, 'docProps/app.xml']]) },
    ...propertyParts(deck, notes),
    { name: 'ppt/presentation.xml', content: presentationXml(deck.slides.length), type: TYPE.presentation },
    { name: 'ppt/_rels/presentation.xml.rels', content: relationsXml(presentation) },
    { name: 'ppt/presProps.xml', content: `${XML_HEAD}<p:presentationPr ${NAMESPACES}/>`, type: TYPE.presProps },
    { name: 'ppt/viewProps.xml', content: `${XML_HEAD}<p:viewPr ${NAMESPACES}><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>`, type: TYPE.viewProps },
    { name: 'ppt/tableStyles.xml', content: `${XML_HEAD}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`, type: TYPE.tableStyles },
    { name: 'ppt/slideMasters/slideMaster1.xml', content: masterXml(language), type: TYPE.master },
    { name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', content: relationsXml([['rId1', RELATION.layout, '../slideLayouts/slideLayout1.xml'], ['rId2', RELATION.layout, '../slideLayouts/slideLayout2.xml'], ['rId3', RELATION.theme, '../theme/theme1.xml']]) },
    { name: 'ppt/slideLayouts/slideLayout1.xml', content: titleLayout, type: TYPE.layout },
    { name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', content: toMaster },
    { name: 'ppt/slideLayouts/slideLayout2.xml', content: titleOnlyLayout, type: TYPE.layout },
    { name: 'ppt/slideLayouts/_rels/slideLayout2.xml.rels', content: toMaster },
    { name: 'ppt/theme/theme1.xml', content: themeXml(deck.look), type: TYPE.theme },
    { name: 'ppt/notesMasters/notesMaster1.xml', content: notesMasterXml(language), type: TYPE.notesMaster },
    { name: 'ppt/notesMasters/_rels/notesMaster1.xml.rels', content: relationsXml([['rId1', RELATION.theme, '../theme/theme2.xml']]) },
    { name: 'ppt/theme/theme2.xml', content: themeXml(deck.look), type: TYPE.theme },
  ];
}

/** The parts of the package of a deck, `[Content_Types].xml` first, each typed part named in it. */
export function packageParts(deck: PptxDeck, pictures: PptxPictures): PptxPart[] {
  const slides = slideParts(deck, pictures);
  const all = [...fixedParts(deck, slides.filter((part) => part.type === TYPE.notesSlide).length), ...slides];
  const overrides = all.flatMap((part) => (part.type === undefined ? [] : [`<Override PartName="/${part.name}" ContentType="${part.type}"/>`])).join('');
  const defaults = '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>';
  return [{ name: '[Content_Types].xml', content: `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${defaults}${overrides}</Types>` }, ...all];
}
