// pastedJson.ts
// The JSON object in a text pasted from a conversation: a sentence before it, a Markdown block of code around it, a sentence after it are left out, as is a block or a brace of the words written before the file; an object that never closes is told apart from a text without any, and a text that holds several files from a text that holds one; how deep an object nests is measured without reading it (task 13.30).

/** The place of the last character of the object or list that opens at `start`; -1 when the text ends before it closes. */
function closingOf(text: string, start: number): number {
  let depth = 0;
  let quoted = false;
  for (let index = start; index < text.length; index += 1) {
    const sign = text[index];
    if (quoted) {
      // The character after a backslash is never the end of the string.
      if (sign === '\\') index += 1;
      else if (sign === '"') quoted = false;
    } else if (sign === '"') quoted = true;
    else if (sign === '{' || sign === '[') depth += 1;
    else if (sign === '}' || sign === ']') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** Whether a JSON text nests more objects and lists one in another than `max`, told by its signs alone: no call goes down with the text. */
export function nestsOver(json: string, max: number): boolean {
  let depth = 0;
  let quoted = false;
  for (let index = 0; index < json.length; index += 1) {
    const sign = json[index];
    if (quoted) {
      if (sign === '\\') index += 1;
      else if (sign === '"') quoted = false;
    } else if (sign === '"') quoted = true;
    else if (sign === '{' || sign === '[') {
      depth += 1;
      if (depth > max) return true;
    } else if (sign === '}' || sign === ']') depth -= 1;
  }
  return false;
}

/** The blocks of code looked at, and the braces tried in one text: a conversation writes a few before the file, never more. */
const BLOCKS_MAX = 16;
const BRACES_MAX = 8;

/** The insides of the Markdown blocks of code that hold a brace, the last one closed or not, in their order. */
function blocksOf(text: string): string[] {
  const blocks: string[] = [];
  let from = 0;
  while (blocks.length < BLOCKS_MAX) {
    const open = text.indexOf('```', from);
    const line = open < 0 ? -1 : text.indexOf('\n', open);
    if (line < 0) break;
    const close = text.indexOf('```', line + 1);
    const inside = text.slice(line + 1, close < 0 ? undefined : close);
    if (inside.includes('{')) blocks.push(inside);
    if (close < 0) break;
    from = close + 3;
  }
  return blocks;
}

/** Where a .pmap begins, which a brace of the sentence written before it is not. */
const HEADER = /\{\s*"format"\s*:/;

/** The field `format` of an object, read from the quote that opens its name. */
const FORMAT_FIELD = /"format"\s*:/y;

/** Whether an object names its format among its own fields: neither an object it holds nor a text it carries counts. */
function namesFormat(json: string): boolean {
  let depth = 0;
  let quoted = false;
  for (let index = 0; index < json.length; index += 1) {
    const sign = json[index];
    if (quoted) {
      if (sign === '\\') index += 1;
      else if (sign === '"') quoted = false;
    } else if (sign === '"') {
      FORMAT_FIELD.lastIndex = index;
      if (depth === 1 && FORMAT_FIELD.test(json)) return true;
      quoted = true;
    } else if (sign === '{' || sign === '[') depth += 1;
    else if (sign === '}' || sign === ']') depth -= 1;
  }
  return false;
}

/** What one text holds: an object, a .pmap by its field `format` or not; or none, an object left open or no brace at all. */
type Found = { readonly json: string; readonly file: boolean } | { readonly json: null; readonly cut: boolean };

/**
 * The object of one text. It begins at the header of a .pmap when there is one. Else the objects of the text are read in
 * turn, and the first that names its format among its own fields is the file: an AI may write the version first, after a
 * sentence that holds a brace or an object that holds another one with a format. Without any, the first object is given, unless a brace before it stayed open: what follows is then a piece of a
 * file cut short, not a file.
 */
function objectOf(part: string): Found {
  const header = HEADER.exec(part)?.index;
  if (header !== undefined) {
    const end = closingOf(part, header);
    return end < 0 ? { json: null, cut: true } : { json: part.slice(header, end + 1), file: true };
  }
  let first: string | null = null;
  let cut = false;
  let from = 0;
  for (let tried = 0; tried < BRACES_MAX; tried += 1) {
    const start = part.indexOf('{', from);
    if (start < 0) break;
    const end = closingOf(part, start);
    if (end < 0) {
      cut = true;
      from = start + 1;
    } else {
      const json = part.slice(start, end + 1);
      if (namesFormat(json)) return { json, file: true };
      if (!cut) first ??= json;
      from = end + 1;
    }
  }
  return first === null ? { json: null, cut } : { json: first, file: false };
}

/** The header of a .pmap, read from the brace that opens it. */
const HEADER_HERE = /\{\s*"format"\s*:/y;

/** The files of a pasted text: the whole ones, each once, and the beginnings of files that never close. */
interface Files { readonly whole: Set<string>; readonly begun: string[] }

/**
 * Adds to `files` the files of one text: its objects that close and name their format, each read from its first brace to
 * its last, so that an object a file holds is never counted; the objects of a list are, a list of files being several
 * files. A header that opens an object never closed is a file begun, kept with all that follows it. It stops at the
 * second whole file, or after the braces left open that a conversation may write.
 */
function addFiles(part: string, files: Files): void {
  let open = 0;
  let from = 0;
  while (files.whole.size < 2 && open < BRACES_MAX) {
    const start = part.indexOf('{', from);
    if (start < 0) return;
    const end = closingOf(part, start);
    if (end < 0) {
      HEADER_HERE.lastIndex = start;
      if (HEADER_HERE.test(part)) files.begun.push(part.slice(start));
      open += 1;
      from = start + 1;
    } else {
      const json = part.slice(start, end + 1);
      if (namesFormat(json)) files.whole.add(json);
      from = end + 1;
    }
  }
}

/**
 * Whether the parts of a pasted text hold more than one file. The same file written twice, character for character, is
 * one file. A file begun and cut short after a whole one is a second file; the beginning of a whole file, which a block
 * mark written in one of its texts cuts out of its block, is that file.
 */
function severalFiles(parts: readonly string[]): boolean {
  const files: Files = { whole: new Set<string>(), begun: [] };
  for (const part of parts) addFiles(part, files);
  const whole = [...files.whole];
  return whole.length > 1 || files.begun.some((begun) => !whole.some((file) => file.startsWith(begun.trimEnd())));
}

/**
 * What a pasted text holds: the text of its object, and whether it holds `several` files, of which this object is only
 * the first; or none, the text stopping before the object closes (`cut`) or holding no object at all.
 */
export type Pasted = { readonly json: string; readonly several: boolean } | { readonly json: null; readonly cut: boolean };

/**
 * The object of a pasted text: looked for in its blocks of code first, then in the whole text (a block mark inside a text
 * of the object would cut the block short). A .pmap is taken wherever it is, after a block or a brace of the words written
 * before it; without one, the first object found is given, to be told what it lacks. Nothing is corrected: the characters
 * of the object are given as they were pasted. Two files are told, the second one whole or cut short: the person may
 * believe the second one is taken.
 */
export function pastedObject(text: string): Pasted {
  const parts = [...blocksOf(text), text];
  let other: string | null = null;
  let cut = false;
  for (const part of parts) {
    const found = objectOf(part);
    if (found.json === null) cut ||= found.cut;
    else if (found.file) return { json: found.json, several: severalFiles(parts) };
    else other ??= found.json;
  }
  return other === null ? { json: null, cut } : { json: other, several: false };
}
