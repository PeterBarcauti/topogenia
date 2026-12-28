// pptxXml.ts
// The XML of the parts of a PowerPoint file written by hand (decision 157), on the writing measured at lot 0: the characters XML admits and the escapes, whole EMU, the language and region of each portion drawn from its code by Intl.Locale (never a table of languages), the runs and ends of paragraph, the text boxes, placeholders, pictures and tables, each element in the order of the schema.

/** The head of every XML part. */
export const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** The namespaces of a part of the presentation: drawing, relations, presentation. */
export const NAMESPACES = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';

/** A box on a slide, in EMU (914 400 to the inch). */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly cx: number;
  readonly cy: number;
}

/** A portion of text: its characters, the code of its language, its size in hundredths of a point, bold or not, its colour (six hexadecimal digits, read in the charter) or that of its master. */
export interface PptxPortion {
  readonly text: string;
  readonly language: string;
  readonly size?: number;
  readonly bold?: boolean;
  readonly colour?: string;
}

/** A paragraph: its portions, one at least, and its alignment. */
export interface PptxParagraph {
  readonly portions: readonly PptxPortion[];
  readonly align?: 'l' | 'ctr' | 'r';
}

/** Whether XML 1.0 admits a code point: the tab, the line feed, the carriage return, and the planes without the surrogates, U+FFFE and U+FFFF. */
const admitted = (cp: number): boolean => cp === 0x9 || cp === 0xa || cp === 0xd || (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || cp >= 0x10000;

/** The characters XML admits, the others dropped (cause 4): a control character, a lone half of a surrogate pair, U+FFFE, U+FFFF. */
export function xmlSafe(text: string): string {
  let out = '';
  // The iteration of a string gives a whole pair as one character, and a lone half as itself.
  for (const char of text) if (admitted(char.codePointAt(0) ?? 0)) out += char;
  return out;
}

/** A text or the value of an attribute, safe for XML and its marks escaped, as at lot 0. */
export const escapeXml = (text: string): string => xmlSafe(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A coordinate, a size of a text or an identifier: a whole number written in digits (a safe integer), or the writing stops (cause 3). */
export function whole(value: number): string {
  if (!Number.isSafeInteger(value)) throw new Error(`a number that is not whole: ${String(value)}`);
  return String(value);
}

/** A size of a box: a whole number never negative. */
export function extent(value: number): string {
  if (value < 0) throw new Error(`a negative size: ${String(value)}`);
  return whole(value);
}

/** The identifier of a shape: an unsigned int (ST_DrawingElementId), from 0 to 2^32 - 1, or the writing stops. */
function identifier(id: number): string {
  if (id > 0xffffffff) throw new Error(`an identifier past an unsigned int: ${String(id)}`);
  return extent(id);
}

/**
 * The language of a portion as the file declares it: the language and the region of its code, made likely by
 * Intl.Locale, without the script (lot 0 measured them so). A portion without a language stops the writing.
 */
export function languageTag(code: string): string {
  // Read as unknown: a model built in a script may carry no language at all.
  const given: unknown = code;
  if (typeof given !== 'string' || given.trim() === '') throw new Error('a portion of text without a language');
  const { language, region } = new Intl.Locale(code).maximize();
  if (region === undefined) throw new Error(`a language without a region: ${code}`);
  return `${language}-${region}`;
}

/** A colour as the file writes it: six hexadecimal digits, or the writing stops (a token read wrong never reaches the file). */
export function srgbClr(colour: string): string {
  if (!/^[0-9A-Fa-f]{6}$/.test(colour)) throw new Error(`a colour that is not six hexadecimal digits: ${colour}`);
  return `<a:srgbClr val="${colour.toUpperCase()}"/>`;
}

const solidFill = (colour: string): string => `<a:solidFill>${srgbClr(colour)}</a:solidFill>`;

/** A size of text in hundredths of a point, within 1 and 4000 points (ST_TextFontSize), or the writing stops. */
function fontSize(size: number): string {
  if (size < 100 || size > 400000) throw new Error(`a size of text out of 1 to 4000 points: ${String(size)}`);
  return whole(size);
}

/** The properties of a portion: its language always, then its size and weight; its fill as their only child. */
function propertiesXml(portion: PptxPortion, tag: 'a:rPr' | 'a:endParaRPr'): string {
  const size = portion.size === undefined ? '' : ` sz="${fontSize(portion.size)}"`;
  const head = `<${tag} lang="${languageTag(portion.language)}"${size}${portion.bold === true ? ' b="1"' : ''}`;
  return portion.colour === undefined ? `${head}/>` : `${head}>${solidFill(portion.colour)}</${tag}>`;
}

/** The line breaks typed in a text: a new line, a carriage return, the vertical tab PowerPoint copies for a soft return, the separators of line and paragraph. */
const BREAKS = /\r\n|[\n\r\v\u2028\u2029]/;

/** A text written on one line (a title, a description): each line break a space, so that two words are never glued. */
export const oneLine = (text: string): string => text.replace(new RegExp(BREAKS.source, 'g'), ' ');

/** The runs of a portion: one a line, a break between two, each with the properties of the portion. */
function runsXml(portion: PptxPortion): string {
  const properties = propertiesXml(portion, 'a:rPr');
  return portion.text.split(BREAKS).map((line) => `<a:r>${properties}<a:t>${escapeXml(line)}</a:t></a:r>`).join(`<a:br>${properties}</a:br>`);
}

/** A paragraph in the order the schema sets (cause 2): its properties, its runs, the end of paragraph in the language of its last portion. */
export function paragraphXml(paragraph: PptxParagraph): string {
  const last = paragraph.portions[paragraph.portions.length - 1];
  if (last === undefined) throw new Error('a paragraph without a portion');
  const properties = paragraph.align === undefined ? '' : `<a:pPr algn="${paragraph.align}"/>`;
  return `<a:p>${properties}${paragraph.portions.map(runsXml).join('')}${propertiesXml(last, 'a:endParaRPr')}</a:p>`;
}

/** The paragraphs of a text, one at least. */
function paragraphsXml(paragraphs: readonly PptxParagraph[]): string {
  if (paragraphs.length === 0) throw new Error('a text without a paragraph');
  return paragraphs.map(paragraphXml).join('');
}

/** The body of a text in the order of the schema: its properties, its list of styles, its paragraphs. */
export const textBodyXml = (paragraphs: string, bodyProperties = '<a:bodyPr/>', listStyle = '<a:lstStyle/>', tag = 'p:txBody'): string => `<${tag}>${bodyProperties}${listStyle}${paragraphs}</${tag}>`;

/** The place of a shape: its corner and its extent, whole. */
export const boxXml = (box: Box): string => `<a:xfrm><a:off x="${whole(box.x)}" y="${whole(box.y)}"/><a:ext cx="${extent(box.cx)}" cy="${extent(box.cy)}"/></a:xfrm>`;

/** The geometry of a rectangle. */
export const RECTANGLE = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';

/** The group every tree of shapes starts with. */
export const GROUP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

/** The paragraph of an empty space of a master or a layout: its end alone, in the language given. */
export const emptyParagraphXml = (language: string): string => `<a:p><a:endParaRPr lang="${languageTag(language)}"/></a:p>`;

/** A space of a layout filled on the slide (title, subtitle, notes), placed by its layout. */
export function placeholderXml(id: number, name: string, placeholder: string, paragraphs: readonly PptxParagraph[]): string {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${identifier(id)}" name="${escapeXml(name)}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${placeholder}</p:nvPr></p:nvSpPr><p:spPr/>${textBodyXml(paragraphsXml(paragraphs))}</p:sp>`;
}

/** How a text box lays its text: without insets, and where it anchors it. */
export interface TextBoxOptions {
  readonly tight?: boolean;
  readonly anchor?: 't' | 'ctr' | 'b';
}

/** A text box of the slide itself: its text wrapped in its box, never fitted by PowerPoint (a long text flows down, no word lost). */
export function textBoxXml(id: number, name: string, box: Box, paragraphs: readonly PptxParagraph[], options: TextBoxOptions = {}): string {
  const insets = options.tight === true ? ' lIns="0" tIns="0" rIns="0" bIns="0"' : '';
  const bodyProperties = `<a:bodyPr wrap="square"${insets} rtlCol="0" anchor="${options.anchor ?? 't'}"><a:noAutofit/></a:bodyPr>`;
  return `<p:sp><p:nvSpPr><p:cNvPr id="${identifier(id)}" name="${escapeXml(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>${boxXml(box)}${RECTANGLE}<a:noFill/></p:spPr>${textBodyXml(paragraphsXml(paragraphs), bodyProperties)}</p:sp>`;
}

/** A picture, its text of replacement given, its image by the relation named, stretched in its box. */
export function pictureXml(id: number, name: string, description: string, relation: string, box: Box): string {
  return `<p:pic><p:nvPicPr><p:cNvPr id="${identifier(id)}" name="${escapeXml(name)}" descr="${escapeXml(oneLine(description))}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${escapeXml(relation)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${boxXml(box)}${RECTANGLE}</p:spPr></p:pic>`;
}

/** The frame of a table: its corner, the widths of its columns, the height of a row, in EMU; the colour of its lines and of its headers, none when absent. */
export interface TableFrame {
  readonly x: number;
  readonly y: number;
  readonly columns: readonly number[];
  readonly rowHeight: number;
  readonly line?: string | null;
  readonly header?: string | null;
}

const fillOf = (colour: string | null | undefined): string => (colour === null || colour === undefined ? '<a:noFill/>' : solidFill(colour));

/** A cell in the order of the schema: its text, then its properties, the four lines before the fill. */
function cellXml(paragraphs: readonly PptxParagraph[], frame: TableFrame, header: boolean): string {
  const lines = ['lnL', 'lnR', 'lnT', 'lnB'].map((side) => `<a:${side} w="12700">${fillOf(frame.line)}</a:${side}>`).join('');
  return `<a:tc>${textBodyXml(paragraphsXml(paragraphs), '<a:bodyPr/>', '<a:lstStyle/>', 'a:txBody')}<a:tcPr marL="91440" marR="91440" marT="45720" marB="45720" anchor="ctr">${lines}${fillOf(header ? frame.header : null)}</a:tcPr></a:tc>`;
}

/** A native table: its grid, its rows of the height given, the first one its headers; every row as many cells as columns. */
export function tableXml(id: number, name: string, frame: TableFrame, rows: readonly (readonly (readonly PptxParagraph[])[])[]): string {
  if (frame.columns.length === 0 || rows.length === 0) throw new Error('a table without a column or without a row');
  if (rows.some((row) => row.length !== frame.columns.length)) throw new Error('a row of a table without a cell for each column');
  const grid = frame.columns.map((width) => `<a:gridCol w="${extent(width)}"/>`).join('');
  const lines = rows.map((row, index) => `<a:tr h="${extent(frame.rowHeight)}">${row.map((cell) => cellXml(cell, frame, index === 0)).join('')}</a:tr>`).join('');
  const width = frame.columns.reduce((sum, column) => sum + column, 0);
  const place = `<p:xfrm><a:off x="${whole(frame.x)}" y="${whole(frame.y)}"/><a:ext cx="${extent(width)}" cy="${extent(frame.rowHeight * rows.length)}"/></p:xfrm>`;
  const table = `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${grid}</a:tblGrid>${lines}</a:tbl></a:graphicData></a:graphic>`;
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="${identifier(id)}" name="${escapeXml(name)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${place}${table}</p:graphicFrame>`;
}

/** A part of relations: each relation by its identifier, its type and its target. */
export function relationsXml(list: readonly (readonly [id: string, type: string, target: string])[]): string {
  const relations = list.map(([id, type, target]) => `<Relationship Id="${escapeXml(id)}" Type="${escapeXml(type)}" Target="${escapeXml(target)}"/>`).join('');
  return `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relations}</Relationships>`;
}
