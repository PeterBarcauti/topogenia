// pptxReader.ts
// A PowerPoint file of the exports read back in the tests and the journeys (decision 157), pulling no module of the product (a journey loads it under the loader of Playwright, which refuses a JSON module imported without its attribute): its entries unzipped by fflate and read as written in the archive, its XML read by the strict parser of the DOM; the checks of the controller of lot 0 (controler-pptx.mjs) one by one: the structure (a relation or a content type written twice, the identifiers of the shapes of every part, of the slides, of the master and its layouts), the four known causes of a repair (the notes and their master, the order and the cardinality of the schema, read in pptxSchema.ts, whole coordinates, the characters XML admits), the classification on each slide, the reading order, the titles, the language of each portion and line break, no font named on a portion, the weight.

import { posix } from 'node:path';
import { unzipSync } from 'fflate';
import { coordinateProblemsIn, elementsOf, orderProblemsIn, ruleless } from './pptxSchema.ts';

export { coordinateProblemsIn, elementsOf, orderProblemsIn };


/** A package read back: its size in bytes, its parts by name, the root element of an XML part read strictly, once. */
export interface PptxPackage {
  readonly size: number;
  readonly parts: Readonly<Record<string, Uint8Array>>;
  readonly xml: (name: string) => Element;
}

const CONTENT_TYPES = '[Content_Types].xml';
const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const strictText = (bytes: Uint8Array): string => new TextDecoder('utf-8', { fatal: true }).decode(bytes);

/** The root element of a text of XML read by the strict parser of the DOM: a text that is not well formed throws with the reason of the parser. */
export function xmlOf(text: string): Element {
  const document = new DOMParser().parseFromString(text, 'application/xml');
  const error = document.getElementsByTagName('parsererror')[0];
  if (error !== undefined) throw new Error(error.textContent || 'not well formed');
  return document.documentElement;
}

/** The package of the parts given (the entries of an archive, or the parts before it). */
export function packageOf(parts: Readonly<Record<string, Uint8Array>>, size = 0): PptxPackage {
  const cache = new Map<string, Element>();
  const xml = (name: string): Element => {
    const known = cache.get(name);
    if (known !== undefined) return known;
    const bytes = parts[name];
    if (bytes === undefined) throw new Error(`no part ${name}`);
    const root = xmlOf(strictText(bytes));
    cache.set(name, root);
    return root;
  };
  return { size, parts, xml };
}

/** A file read back: its entries unzipped by fflate. */
export const readPptx = (bytes: Uint8Array): PptxPackage => packageOf(unzipSync(bytes), bytes.length);

/** An entry of the archive as written: its name, its method (0 stored, 8 deflated), its time and date as a ZIP archive writes them, its sizes and its bytes as stored. */
export interface ZipEntry {
  readonly name: string;
  readonly method: number;
  readonly time: number;
  readonly date: number;
  readonly size: number;
  readonly stored: Uint8Array;
}

/** The entries of an archive read in its central directory, each with the bytes its local header points to. */
export function zipEntriesOf(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error('no end of central directory');
  const entries: ZipEntry[] = [];
  let at = view.getUint32(end + 16, true);
  for (let index = 0; index < view.getUint16(end + 10, true); index++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new Error('a broken central directory');
    const [nameLength, extra, comment] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)];
    const local = view.getUint32(at + 42, true);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    entries.push({
      name: new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)), method: view.getUint16(at + 10, true),
      time: view.getUint16(at + 12, true), date: view.getUint16(at + 14, true), size: view.getUint32(at + 24, true),
      stored: bytes.subarray(start, start + view.getUint32(at + 20, true)),
    });
    at += 46 + nameLength + extra + comment;
  }
  return entries;
}

const childrenOf = (node: Element): Element[] => Array.from(node.children);
const named = (root: Element, name: string): Element[] => elementsOf(root).filter((node) => node.tagName === name);

/** The characters of the runs under an element. */
const textOf = (node: Element): string => named(node, 'a:t').map((t) => t.textContent).join('');
const paragraphText = (p: Element): string => childrenOf(p).map((child) => (child.tagName === 'a:r' ? textOf(child) : child.tagName === 'a:br' ? '\n' : '')).join('');

/** The text of a shape: its paragraphs, a line break between two, a break inside a paragraph as a line break. */
export const shapeText = (shape: Element): string => named(shape, 'a:p').map(paragraphText).join('\n');

/** The name, description and identifier of a shape (`p:cNvPr`). */
export function nameOf(shape: Element): { readonly name: string; readonly descr: string; readonly id: string } {
  const props = named(shape, 'p:cNvPr')[0];
  return { name: props?.getAttribute('name') ?? '', descr: props?.getAttribute('descr') ?? '', id: props?.getAttribute('id') ?? '' };
}

const SHAPES = new Set(['p:sp', 'p:pic', 'p:graphicFrame']);
/** The shapes of a slide or a notes page: text shapes, pictures, frames of a table. */
export const shapesOf = (root: Element): Element[] => elementsOf(root).filter((node) => SHAPES.has(node.tagName));

const relsName = (part: string): string => (part === '' ? '_rels/.rels' : `${posix.dirname(part) === '.' ? '' : `${posix.dirname(part)}/`}_rels/${posix.basename(part)}.rels`);
const isXml = (name: string): boolean => name.endsWith('.xml') || name.endsWith('.rels');

/** A relation of a part: the last word of its type, its target resolved from the part (null for an external one). */
export interface Relation {
  readonly type: string;
  readonly target: string | null;
}

/** The relations of a part by their identifiers, from its relations part (none when it has none). */
export function relsOf(pkg: PptxPackage, part: string): Readonly<Record<string, Relation>> {
  const name = relsName(part);
  if (!(name in pkg.parts)) return {};
  const out: Record<string, Relation> = {};
  for (const node of childrenOf(pkg.xml(name))) {
    const target = node.getAttribute('Target') ?? '';
    const resolved = target.startsWith('/') ? target.slice(1) : posix.join(part === '' ? '' : posix.dirname(part), target);
    out[node.getAttribute('Id') ?? ''] = { type: (node.getAttribute('Type') ?? '').split('/').pop() ?? '', target: node.getAttribute('TargetMode') === 'External' ? null : posix.normalize(resolved) };
  }
  return out;
}

/** The content type of a part: its override, else the default of its extension. */
export function typeOf(pkg: PptxPackage): (name: string) => string | undefined {
  const defaults = new Map<string, string>();
  const overrides = new Map<string, string>();
  for (const node of childrenOf(pkg.xml(CONTENT_TYPES))) {
    if (node.tagName === 'Default') defaults.set((node.getAttribute('Extension') ?? '').toLowerCase(), node.getAttribute('ContentType') ?? '');
    if (node.tagName === 'Override') overrides.set(node.getAttribute('PartName') ?? '', node.getAttribute('ContentType') ?? '');
  }
  return (name) => overrides.get(`/${name}`) ?? defaults.get((name.split('.').pop() ?? '').toLowerCase());
}

/** The slides in the order of presentation.xml, each with its identifier and its part. */
export function slidesOf(pkg: PptxPackage): { readonly id: string; readonly part: string }[] {
  const rels = relsOf(pkg, 'ppt/presentation.xml');
  return named(pkg.xml('ppt/presentation.xml'), 'p:sldId').map((node) => ({ id: node.getAttribute('id') ?? '', part: rels[node.getAttribute('r:id') ?? '']?.target ?? '' }));
}

/** The root of a part when it reads, undefined when it does not (the structure tells why). */
function readable(pkg: PptxPackage, name: string): Element | undefined {
  try {
    return pkg.xml(name);
  } catch {
    return undefined;
  }
}

const notesPartsOf = (pkg: PptxPackage): string[] => Object.keys(pkg.parts).filter((name) => /^ppt\/notesSlides\/[^/]+\.xml$/.test(name));
const drawingParts = (pkg: PptxPackage): string[] => Object.keys(pkg.parts).filter((name) => name.startsWith('ppt/') && name.endsWith('.xml'));

/** The parts the relations reach from the root, and the problems of the links met on the way: a target missing, an `r:` attribute without its relation. */
function reach(pkg: PptxPackage): { readonly reached: ReadonlySet<string>; readonly problems: string[] } {
  const problems: string[] = [];
  const reached = new Set([CONTENT_TYPES]);
  const queue = [''];
  for (let part = queue.shift(); part !== undefined; part = queue.shift()) {
    if (part !== '') reached.add(part);
    let rels: Readonly<Record<string, Relation>> = {};
    try { rels = relsOf(pkg, part); } catch { /* told by the structure: the relations part does not read */ }
    if (Object.keys(rels).length > 0) reached.add(relsName(part));
    for (const [id, rel] of Object.entries(rels)) {
      if (rel.target === null) continue;
      if (!(rel.target in pkg.parts)) problems.push(`${relsName(part)} ${id}: no target ${rel.target}`);
      else if (!reached.has(rel.target) && !queue.includes(rel.target)) queue.push(rel.target);
    }
    const root = part === '' || !isXml(part) ? undefined : readable(pkg, part);
    for (const node of root === undefined ? [] : elementsOf(root)) {
      for (const attribute of Array.from(node.attributes)) if (attribute.name.startsWith('r:') && !(attribute.value in rels)) problems.push(`${part}: ${attribute.name}="${attribute.value}" without a relation`);
    }
  }
  return { reached, problems };
}

/** The entries written twice in the relations parts (an identifier, xsd:ID) and in the content types (an extension, a part name; OPC compares them without case). */
function duplicateProblems(pkg: PptxPackage): string[] {
  const twice = (name: string, keys: readonly (readonly [key: string, said: string])[]): string[] => {
    const seen = new Set<string>();
    return keys.flatMap(([key, said]) => (seen.has(key) ? [`${name}: ${said} written twice`] : (seen.add(key), [])));
  };
  const problems = Object.keys(pkg.parts).filter((name) => name.endsWith('.rels')).flatMap((name) => {
    const root = readable(pkg, name);
    return root === undefined ? [] : twice(name, childrenOf(root).map((node) => [node.getAttribute('Id') ?? '', `identifier ${node.getAttribute('Id') ?? ''}`] as const));
  });
  const types = readable(pkg, CONTENT_TYPES);
  if (types === undefined) return problems;
  const entries = childrenOf(types).map((node) => {
    const attribute = node.tagName === 'Default' ? 'Extension' : 'PartName';
    const value = node.getAttribute(attribute) ?? '';
    return [`${node.tagName} ${value.toLowerCase()}`, `<${node.tagName} ${attribute}="${value}">`] as const;
  });
  return [...problems, ...twice(CONTENT_TYPES, entries)];
}

const FIRST_MASTER_ID = 2147483648;

/** The identifiers: the slides from 256 and below the masters (ST_SlideId), the master and its layouts from 2^31 to 2^32 - 1 and apart (ST_SlideMasterId, ST_SlideLayoutId), the shapes of each part apart. */
function identifierProblems(pkg: PptxPackage): string[] {
  const problems: string[] = [];
  const presentation = readable(pkg, 'ppt/presentation.xml');
  const slides = presentation === undefined ? [] : slidesOf(pkg).map((slide) => Number(slide.id));
  if (slides.some((id) => !Number.isInteger(id) || id < 256 || id >= FIRST_MASTER_ID) || new Set(slides).size !== slides.length) problems.push('identifiers of the slides wrong');
  const masters = Object.keys(pkg.parts).filter((name) => name.startsWith('ppt/slideMasters/') && name.endsWith('.xml')).map((name) => readable(pkg, name));
  const ids = [presentation, ...masters].flatMap((root) => (root === undefined ? [] : named(root, root === presentation ? 'p:sldMasterId' : 'p:sldLayoutId')))
    .map((node) => Number(node.getAttribute('id')));
  if (ids.some((id) => !Number.isInteger(id) || id < FIRST_MASTER_ID || id > 4294967295) || new Set(ids).size !== ids.length) problems.push('identifiers of the master and its layouts wrong');
  for (const part of drawingParts(pkg)) {
    const root = readable(pkg, part);
    const shapeIds = root === undefined || named(root, 'p:spTree').length === 0 ? [] : named(root, 'p:cNvPr').map((node) => node.getAttribute('id'));
    if (new Set(shapeIds).size !== shapeIds.length) problems.push(`${part}: identifiers of shapes written twice`);
  }
  return problems;
}

/** Structure: every part typed, every XML part well formed, every link resolved, no part unreachable, nothing written twice, the identifiers sound. */
export function structureProblems(pkg: PptxPackage): string[] {
  let type: (name: string) => string | undefined;
  try { type = typeOf(pkg); } catch (error) { return [`${CONTENT_TYPES}: ${reasonOf(error)}`]; }
  const problems: string[] = [];
  for (const name of Object.keys(pkg.parts)) {
    if (name !== CONTENT_TYPES && !name.endsWith('.rels') && type(name) === undefined) problems.push(`${name}: no content type`);
    if (isXml(name)) try { pkg.xml(name); } catch (error) { problems.push(`${name}: XML not well formed (${reasonOf(error)})`); }
  }
  const { reached, problems: links } = reach(pkg);
  problems.push(...links, ...Object.keys(pkg.parts).filter((name) => !reached.has(name)).map((name) => `${name}: a part nothing reaches`));
  return [...problems, ...duplicateProblems(pkg), ...identifierProblems(pkg)];
}

const hasPlaceholder = (root: Element, type: string): boolean => named(root, 'p:ph').some((node) => (node.getAttribute('type') ?? 'body') === type);

/** The problems of one notes page: linked to the master and to its slide, which names it back; its two spaces; its type. */
function notesPageProblems(pkg: PptxPackage, part: string, master: Relation | undefined, type: (name: string) => string | undefined): string[] {
  const problems: string[] = [];
  const rels = Object.values(relsOf(pkg, part));
  const toMaster = rels.filter((rel) => rel.type === 'notesMaster');
  const toSlide = rels.filter((rel) => rel.type === 'slide');
  if (toMaster.length !== 1 || master === undefined || toMaster[0]?.target !== master.target) problems.push(`${part}: no link to the notes master`);
  const slide = toSlide.length === 1 ? toSlide[0]?.target ?? null : null;
  if (slide === null || !(slide in pkg.parts)) problems.push(`${part}: no link to its slide`);
  else if (!Object.values(relsOf(pkg, slide)).some((rel) => rel.type === 'notesSlide' && rel.target === part)) problems.push(`${part}: its slide does not name it`);
  const root = readable(pkg, part);
  if (root === undefined || !hasPlaceholder(root, 'sldImg') || !hasPlaceholder(root, 'body')) problems.push(`${part}: no spaces for the image and the text`);
  if (type(part)?.endsWith('notesSlide+xml') !== true) problems.push(`${part}: without its type`);
  return problems;
}

/** Cause 1: the notes and their master, linked both ways; the master typed, with its theme and its two spaces. */
export function notesProblems(pkg: PptxPackage): string[] {
  const problems: string[] = [];
  const type = typeOf(pkg);
  const notesParts = notesPartsOf(pkg);
  const presentation = readable(pkg, 'ppt/presentation.xml');
  const ids = presentation === undefined ? [] : named(presentation, 'p:notesMasterId');
  const master = ids.length === 1 ? relsOf(pkg, 'ppt/presentation.xml')[ids[0]?.getAttribute('r:id') ?? ''] : undefined;
  const target = master?.target ?? null;
  const present = target !== null && target in pkg.parts;
  if (notesParts.length > 0 && (master?.type !== 'notesMaster' || !present)) problems.push('notes without a notes master named in presentation.xml');
  if (target !== null && present) {
    if (type(target)?.endsWith('notesMaster+xml') !== true) problems.push('the notes master without its type');
    const theme = Object.values(relsOf(pkg, target)).find((rel) => rel.type === 'theme')?.target ?? null;
    if (theme === null || !(theme in pkg.parts)) problems.push('the notes master without a theme');
    const root = readable(pkg, target);
    if (root === undefined || !hasPlaceholder(root, 'sldImg') || !hasPlaceholder(root, 'body')) problems.push('the notes master without its two spaces (image, text)');
  }
  for (const part of notesParts) problems.push(...notesPageProblems(pkg, part, master, type));
  return problems;
}

/** Cause 2: the order and the cardinality of the schema in every part of the presentation, the root of a part with children and no rule said. */
export const orderProblems = (pkg: PptxPackage): string[] => drawingParts(pkg).flatMap((part) => {
  const root = readable(pkg, part);
  return root === undefined ? [] : [...ruleless(root, part), ...orderProblemsIn(root, part)];
});

/** Cause 3: whole coordinates in every part of the presentation. */
export const coordinateProblems = (pkg: PptxPackage): string[] => drawingParts(pkg).flatMap((part) => {
  const root = readable(pkg, part);
  return root === undefined ? [] : coordinateProblemsIn(root, part);
});

export const admitted = (cp: number): boolean => cp === 9 || cp === 10 || cp === 13 || (cp >= 0x20 && cp <= 0xd7ff) || (cp >= 0xe000 && cp <= 0xfffd) || (cp >= 0x10000 && cp <= 0x10ffff);
const codeOf = (cp: number): string => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;

/** Cause 4: every XML part in UTF-8, without a character XML refuses, written or by reference. */
export function characterProblems(pkg: PptxPackage): string[] {
  const problems: string[] = [];
  for (const [name, bytes] of Object.entries(pkg.parts).filter(([part]) => isXml(part))) {
    let text: string;
    try { text = strictText(bytes); } catch { problems.push(`${name}: not UTF-8`); continue; }
    for (const char of text) {
      const cp = char.codePointAt(0) ?? 0;
      if (!admitted(cp)) problems.push(`${name}: character ${codeOf(cp)}`);
    }
    for (const match of text.matchAll(/&#(x[0-9a-fA-F]+|\d+);/g)) {
      const reference = match[1] ?? '';
      if (!admitted(reference.startsWith('x') ? parseInt(reference.slice(1), 16) : parseInt(reference, 10))) problems.push(`${name}: reference ${match[0]}`);
    }
  }
  return problems;
}

/** The classification read on one slide: a native text of the slide itself (no placeholder), its languages, and the picture that names it. */
export interface ClassificationRow {
  readonly slide: number;
  readonly text: boolean;
  readonly languages: string;
  readonly image: string | null;
}

const langOf = (run: Element): string | null => childrenOf(run).find((child) => child.tagName === 'a:rPr')?.getAttribute('lang') ?? null;

/** The classification on each slide: its native text and the picture whose description carries it, its image in the package. */
export function classificationRows(pkg: PptxPackage, expected: string): ClassificationRow[] {
  return slidesOf(pkg).map((slide, index) => {
    const shapes = shapesOf(pkg.xml(slide.part));
    const rels = relsOf(pkg, slide.part);
    const text = shapes.find((shape) => shape.tagName === 'p:sp' && named(shape, 'p:ph').length === 0 && shapeText(shape) === expected);
    const image = shapes.find((shape) => {
      const target = rels[named(shape, 'a:blip')[0]?.getAttribute('r:embed') ?? '']?.target;
      return shape.tagName === 'p:pic' && nameOf(shape).descr.includes(expected) && target != null && target in pkg.parts;
    });
    const languages = text === undefined ? '' : [...new Set(named(text, 'a:r').map(langOf))].join(' ');
    return { slide: index + 1, text: text !== undefined, languages, image: image === undefined ? null : nameOf(image).name };
  });
}

/** The classification on each slide, twice: in native text, declared in the language given, and in a picture. */
export function classificationProblems(pkg: PptxPackage, expected: string, language: string): string[] {
  const rows = classificationRows(pkg, expected);
  if (rows.length === 0) return ['no slide'];
  return rows.flatMap((row) => [
    ...(row.text ? [] : [`slide ${String(row.slide)}: no native text of the classification`]),
    ...(row.text && row.languages !== language ? [`slide ${String(row.slide)}: the classification declared ${row.languages}`] : []),
    ...(row.image === null ? [`slide ${String(row.slide)}: no picture that names the classification`] : []),
  ]);
}

const TITLES = new Set(['title', 'ctrTitle']);

/** The place of a content shape between the title and the classification, by its name: the picture, the table and the subtitle first, then the text and the caption that go with them. */
const CONTENT_RANK: Readonly<Record<string, number>> = { Subtitle: 1, Picture: 1, Table: 1, Text: 2, Caption: 2 };

/** The content shapes of a slide read in a wrong order (audit of 10.6, MIN-1): a text before its picture, a caption before its table. */
function contentOrderProblems(shapes: readonly Element[], number: string): string[] {
  const names = shapes.map((shape) => nameOf(shape).name).filter((name) => name in CONTENT_RANK);
  const late = names.find((name, index) => names.slice(0, index).some((earlier) => (CONTENT_RANK[earlier] ?? 0) > (CONTENT_RANK[name] ?? 0)));
  const before = late === undefined ? undefined : names.find((name) => (CONTENT_RANK[name] ?? 0) > (CONTENT_RANK[late] ?? 0) && names.indexOf(name) < names.indexOf(late));
  return late === undefined || before === undefined ? [] : [`slide ${number}: "${before}" read before "${late}"`];
}

/**
 * The order a screen reader reads a slide in, that of the shapes of its tree (audit of 10.5, MAJ-1): its title first, the
 * content in its order (audit of 10.6, MIN-1), and the classification (its native text, the picture that carries it alone)
 * after everything else, at the foot of the slide.
 */
export function readingProblems(pkg: PptxPackage, expected: string): string[] {
  return slidesOf(pkg).flatMap((slide, index) => {
    const shapes = shapesOf(pkg.xml(slide.part));
    const footer = shapes.map((shape) => (shape.tagName === 'p:pic' ? nameOf(shape).descr === expected : named(shape, 'p:ph').length === 0 && shapeText(shape) === expected));
    const first = shapes[0];
    const titled = first !== undefined && named(first, 'p:ph').some((ph) => TITLES.has(ph.getAttribute('type') ?? ''));
    const number = String(index + 1);
    return [
      ...(titled ? [] : [`slide ${number}: its title not read first`]),
      ...(footer.includes(true) && footer.indexOf(true) < footer.lastIndexOf(false) ? [`slide ${number}: the classification read before the content`] : []),
      ...contentOrderProblems(shapes, number),
    ];
  });
}

/** Two non-blank slides of a file never have the same title (the rule of the accessibility checker of the application that opens the file, decision 158). */
export function titleProblems(pkg: PptxPackage): string[] {
  const seen = new Map<string, number>();
  return slidesOf(pkg).flatMap((slide, index) => {
    const title = shapesOf(pkg.xml(slide.part)).find((shape) => named(shape, 'p:ph').some((ph) => TITLES.has(ph.getAttribute('type') ?? '')));
    const text = title === undefined ? '' : shapeText(title).trim();
    const first = seen.get(text);
    if (text === '') return [];
    if (first === undefined) {
      seen.set(text, index + 1);
      return [];
    }
    return [`slides ${String(first)} and ${String(index + 1)}: the same title "${text}"`];
  });
}

/** A run of the slides and the notes pages: its part, the name of its shape, its characters and its language (null when it declares none). */
export interface PptxRun {
  readonly part: string;
  readonly shape: string;
  readonly text: string;
  readonly lang: string | null;
}

const textParts = (pkg: PptxPackage): string[] => [...slidesOf(pkg).map((slide) => slide.part), ...notesPartsOf(pkg)];

/** Every run of the slides, then of the notes pages, in their order. */
export const runsOf = (pkg: PptxPackage): PptxRun[] => textParts(pkg).flatMap((part) => shapesOf(pkg.xml(part)).flatMap((shape) =>
  named(shape, 'a:r').map((run) => ({ part, shape: nameOf(shape).name, text: textOf(run), lang: langOf(run) }))));

/** The run of the portion a line break cuts: the run before it in its paragraph, after it when it opens the paragraph. */
function runOfBreak(line: Element): Element | undefined {
  const siblings = childrenOf(line.parentElement ?? line);
  const at = siblings.indexOf(line);
  return siblings.slice(0, at).reverse().find((node) => node.tagName === 'a:r') ?? siblings.slice(at + 1).find((node) => node.tagName === 'a:r');
}

/** A line break declares a language, that of the portion it cuts (second reader of 10.5, point 3). */
function breakProblem(part: string, line: Element): string[] {
  const lang = langOf(line);
  if (lang === null) return [`${part}: a line break without a language`];
  const run = runOfBreak(line);
  const portion = run === undefined ? null : langOf(run);
  return portion === null || portion === lang ? [] : [`${part}: a line break declared ${lang} in a portion declared ${portion}`];
}

/**
 * The language of each portion: declared on every run, every line break and every end of paragraph of the slides and the
 * notes pages, a line break in the language of its portion; when the test says what a run should declare (by its text and
 * shape), the run declares it.
 */
export function languageProblems(pkg: PptxPackage, expected: (run: PptxRun) => string | undefined = () => undefined): string[] {
  const ends = textParts(pkg).flatMap((part) => named(pkg.xml(part), 'a:endParaRPr').filter((end) => end.getAttribute('lang') === null).map(() => `${part}: an end of paragraph without a language`));
  const breaks = textParts(pkg).flatMap((part) => named(pkg.xml(part), 'a:br').flatMap((line) => breakProblem(part, line)));
  const runs = runsOf(pkg);
  const problems = runs.flatMap((run) => {
    if (run.lang === null) return [`${run.part} ${run.shape}: a portion without a language: ${run.text.slice(0, 20)}`];
    const wanted = expected(run);
    return wanted === undefined || wanted === run.lang ? [] : [`${run.part} ${run.shape}: ${run.text.slice(0, 20)} declared ${run.lang}, not ${wanted}`];
  });
  return [...ends, ...breaks, ...problems, ...(runs.length === 0 ? ['no portion of text'] : [])];
}

const NAMED_FONTS = new Set(['a:latin', 'a:ea', 'a:cs', 'a:sym']);

/** No font named on a portion of a slide or a notes page, at a run, a line break or an end of paragraph (point 7: only the theme names a font). */
export const fontProblems = (pkg: PptxPackage): string[] => textParts(pkg).flatMap((part) => elementsOf(pkg.xml(part))
  .filter((node) => (node.tagName === 'a:rPr' || node.tagName === 'a:endParaRPr'))
  .flatMap((props) => childrenOf(props).filter((child) => NAMED_FONTS.has(child.tagName)).map((font) => `${part}: <${font.tagName} typeface="${font.getAttribute('typeface') ?? ''}"> on a portion`)));

/** The weight of a file: its bytes, its images and their bytes, its XML unzipped, its slides. */
export function weightOf(pkg: PptxPackage): { readonly bytes: number; readonly images: number; readonly imageBytes: number; readonly xmlBytes: number; readonly slides: number } {
  const media = Object.keys(pkg.parts).filter((name) => name.startsWith('ppt/media/'));
  const sum = (names: string[]) => names.reduce((total, name) => total + (pkg.parts[name]?.length ?? 0), 0);
  return { bytes: pkg.size, images: media.length, imageBytes: sum(media), xmlBytes: sum(Object.keys(pkg.parts).filter(isXml)), slides: slidesOf(pkg).length };
}

/** Every check of the controller of lot 0 on a package, by its name; each list empty when the check holds. */
export function pptxProblems(pkg: PptxPackage, classification: { readonly text: string; readonly language: string }, expected?: (run: PptxRun) => string | undefined): Readonly<Record<string, string[]>> {
  const checks: Record<string, () => string[]> = {
    structure: () => structureProblems(pkg), notes: () => notesProblems(pkg), order: () => orderProblems(pkg), coordinates: () => coordinateProblems(pkg),
    characters: () => characterProblems(pkg), classification: () => classificationProblems(pkg, classification.text, classification.language),
    reading: () => readingProblems(pkg, classification.text), titles: () => titleProblems(pkg), languages: () => languageProblems(pkg, expected),
    fonts: () => fontProblems(pkg),
  };
  return Object.fromEntries(Object.entries(checks).map(([name, check]) => {
    try {
      return [name, check()];
    } catch (error) {
      return [name, [`check impossible: ${reasonOf(error)}`]];
    }
  }));
}
