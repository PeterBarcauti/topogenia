// writingRules.test.ts
// Decision 140, the automatic checks of the writing. Two rules of a family of writings, written here by Unicode properties over the eighteen language files of the interface and the thirty-six message files of the host, naming no language: no half-width mark touches a kana or an ideograph, nor a full-width bracket on the side of the sentence, the variables masked, a text passed to another lot, named, lifted by a closed list until its retouche there (R2); no half-width katakana, and no text out of its composed form (R3). Two rules whose data is the glossary of a language, each docs/glossaire-*.md in the form of decision 138, over the texts of the files it governs, the section of the properties of the language aside: no refused form outside the keys where it keeps another sense, named with all its lines, and every key listed still holds its form (R1); a sentence closed by the ideographic full stop or the full-width question mark, none closed between the two marks of a quotation or of parentheses, read without its final groups between parentheses and, before the question mark, without a particle of a question of its glossary, admitted endings first, fails when it ends by none of them but by a refused one (R4). Each detector and each rule of reading is proven on examples in Japanese and in Chinese, biting a faulty text and sparing a right one, and a malformed glossary is refused.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..', '..');
const read = (file: string): string => readFileSync(join(root, file), 'utf8');
const isFolder = (file: string): boolean => statSync(join(root, file)).isDirectory();

/** The texts of a file of texts, by the path of their key, its levels joined by a dot. */
type Texts = ReadonlyMap<string, string>;

/** Every string leaf of a file of texts, nested or flat, the plural forms each under its own key. */
function textsOf(node: unknown, path = '', found = new Map<string, string>()): Map<string, string> {
  if (typeof node === 'string') found.set(path, node);
  else if (typeof node === 'object' && node !== null) {
    for (const [key, value] of Object.entries(node)) textsOf(value, path === '' ? key : `${path}.${key}`, found);
  }
  return found;
}

// ---- R2 and R3, the rules of a family of writings ----

/** The half-width marks that may not touch a kana or an ideograph. */
const HALF_WIDTH_MARKS = new Set([',', '.', '!', '?', ':', ';', '(', ')']);
/** The variables of a text, each masked by one neutral character before R2, none spanning a brace or a parenthesis: $t(key), {{name}}, {name} or {0} of the host. */
const VARIABLE = /\$t\([^()]*\)|\{\{[^{}]*\}\}|\{[^{}]*\}/g;
const LETTER = /^[\p{L}\p{M}]$/u;
const HAN_OR_KANA = /^[\p{Script_Extensions=Han}\p{Script_Extensions=Hiragana}\p{Script_Extensions=Katakana}]$/u;
const OPENING = /^\p{Ps}$/u;
const CLOSING = /^\p{Pe}$/u;
/** The full-width variants of the ASCII signs, U+FF01 to U+FF5E, as Unicode defines them. */
const FULL_WIDTH_ASCII = /^[\uFF01-\uFF5E]$/u;
/** The half-width katakana and the half-width punctuation of their block, U+FF61 to U+FF9F. */
const HALF_WIDTH_KATAKANA = /[\uFF61-\uFF9F]/u;

/** A kana or an ideograph: a letter or a mark whose scripts include Han, Hiragana or Katakana; the prolonged sound mark counts, the full-width punctuation does not. */
const isKanaOrIdeograph = (char: string | undefined): boolean => char !== undefined && LETTER.test(char) && HAN_OR_KANA.test(char);
/** A full-width bracket of the kind given, opening or closing: one of the scripts of Han and kana, or the full-width variant of an ASCII one. */
const isFullWidthBracket = (char: string | undefined, kind: RegExp): boolean => char !== undefined && kind.test(char) && (HAN_OR_KANA.test(char) || FULL_WIDTH_ASCII.test(char));

/** R2: each half-width mark beside a kana or an ideograph, or on the side of the sentence of a full-width bracket (before an opening one, after a closing one), shown between its two neighbours, the variables masked. */
function marksTouching(text: string): string[] {
  const chars = Array.from(text.replace(VARIABLE, '_'));
  const touches = (index: number): boolean => isKanaOrIdeograph(chars[index - 1]) || isKanaOrIdeograph(chars[index + 1])
    || isFullWidthBracket(chars[index - 1], CLOSING) || isFullWidthBracket(chars[index + 1], OPENING);
  return chars.flatMap((char, index) => (HALF_WIDTH_MARKS.has(char) && touches(index) ? [chars.slice(Math.max(0, index - 1), index + 2).join('')] : []));
}

/** A text passed to another lot with a fault of R2: its file, its key, the marks R2 shows in it, the lot named, the reason. */
interface Passed {
  readonly file: string;
  readonly key: string;
  readonly marks: readonly string[];
  readonly lot: string;
  readonly reason: string;
}

/**
 * R2, the closed list (decision 140, point 2): a text whose key is passed to another lot, named, which retouches it. An
 * entry lifts its marks at its own key only; the test fails when it serves no more, the text retouched or the key gone.
 */
const PASSED_TO_OTHER_LOTS: readonly Passed[] = [];
/** Another lot than the fourth, named by its number. */
const OTHER_LOT = /^lot (?!4$)\d+$/;

/** A text R2 reads: its file, its key, its text. */
type FileText = readonly [string, string, string];

/** R2 over texts: each mark not lifted by an entry of the closed list at its own key, as `file: key: [mark]`. */
const halfWidthFaults = (texts: readonly FileText[], passed: readonly Passed[]): string[] => texts.flatMap(([file, key, text]) => {
  const lifted = passed.find((entry) => entry.file === file && entry.key === key)?.marks ?? [];
  const marks = marksTouching(text).filter((mark) => !lifted.includes(mark));
  return marks.length === 0 ? [] : [`${file}: ${key}: ${marks.map((mark) => `[${mark}]`).join(' ')}`];
});

/** R2, the closed list: each entry whose text is gone or shows its marks no more, that names no other lot or gives no reason, as `file: key: why`. */
const unusedPassed = (texts: readonly FileText[], passed: readonly Passed[]): string[] => passed.flatMap(({ file, key, marks, lot, reason }) => {
  const text = texts.find(([other, otherKey]) => other === file && otherKey === key)?.[2];
  const shown = marksTouching(text ?? '');
  const gone = text === undefined ? ['no such text'] : marks.filter((mark) => !shown.includes(mark)).map((mark) => `[${mark}] no longer found`);
  const why = [...gone, ...(OTHER_LOT.test(lot) ? [] : [`${lot} is not another lot, named`]), ...(reason.trim() === '' ? ['no reason'] : [])];
  return why.map((fault) => `${file}: ${key}: ${fault}`);
});

/** R3, the guard of a reading character for character: a text in its composed form (NFC), a voiced kana one character. */
const isComposed = (text: string): boolean => text === text.normalize('NFC');

// ---- R1 and R4, the data of a glossary of a language (decision 138) ----

/** The four tables a check reads: the title of its section and its exact header, the first table under the title. */
const TABLES = {
  notions: ['Les notions', '| n° | notion en français | terme retenu | formes refusées | sens | source |'],
  uses: ["Les emplois d'un autre sens", '| forme refusée | clé | raison |'],
  endings: ['Les fins de phrase', '| fin de phrase | sort | règle |'],
  governed: ['Les fichiers gouvernés', '| fichier | préfixe des clés | textes |'],
} as const;
const NONE = 'aucune';
const SEPARATOR = ' ; ';
/** The marks that close a sentence in the writings of Han and kana: the ideographic full stop (U+3002), the full-width question mark (U+FF1F). */
const FULL_STOP = '\u3002';
const QUESTION_MARK = '\uFF1F';
/**
 * The pairs between whose two marks no closing mark closes a sentence, by opening mark: the quotations of the family, corner
 * brackets (U+300C, U+300D), white corner brackets (U+300E, U+300F), double (U+201C, U+201D) and single (U+2018, U+2019)
 * quotation marks, and the parentheses of full (U+FF08, U+FF09) and half width.
 */
const PAIRS: ReadonlyMap<string, string> = new Map([['\u300C', '\u300D'], ['\u300E', '\u300F'], ['\u201C', '\u201D'], ['\u2018', '\u2019'], ['\uFF08', '\uFF09'], ['(', ')']]);
/** By closing parenthesis, its opening one, full width (U+FF09, U+FF08) and half width: a final group read away. */
const PARENTHESES: ReadonlyMap<string, string> = new Map([['\uFF09', '\uFF08'], [')', '(']]);
/** The section of the properties of a language in its file (decision 134): data, not sentences, read neither by R1 nor by R4 (decision 138, point 7). */
const LOCALE_SECTION = 'locale.';
/** The fates of an ending: admitted, refused, or the particle of a question, read away before the question mark (decision 140, point 6). */
const ADMITTED = 'admise';
const REFUSED = 'refusée';
const PARTICLE = `retirée avant ${QUESTION_MARK}`;

interface Endings {
  readonly admitted: readonly string[];
  readonly refused: readonly string[];
  /** The particles of a question, read away before the question mark. */
  readonly particles: readonly string[];
}

interface Glossary {
  /** The refused forms of its notions, each with the numbers of the lines that refuse it. */
  readonly refused: ReadonlyMap<string, readonly string[]>;
  /** By refused form, the keys where it keeps another sense: a closed list. */
  readonly uses: ReadonlyMap<string, ReadonlySet<string>>;
  readonly endings: Endings;
  /** The texts of the files it governs, by the prefix of their file and the path of their key, the section of the properties of the language aside. */
  readonly texts: Texts;
  /** What makes it malformed: the checks hold only when there is nothing. */
  readonly problems: readonly string[];
}

/** The rows of the first table under the section of a title, whose header must be the one given; each fault in problems. */
function rowsOf(markdown: string, [title, header]: readonly [string, string], problems: string[]): string[][] {
  const lines = markdown.split('\n');
  const start = lines.indexOf(`## ${title}`);
  const next = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  const section = start < 0 ? [] : lines.slice(start + 1, next < 0 ? lines.length : next);
  const first = section.findIndex((line) => line.startsWith('|'));
  if (start < 0 || section[first] !== header) {
    problems.push(start < 0 ? `no section "${title}"` : `"${title}": its first table is not headed ${header}`);
    return [];
  }
  const cellsOf = (line: string): string[] => line.slice(1, -1).split('|').map((cell) => cell.trim());
  const width = cellsOf(header).length;
  const separator = section[first + 1] ?? '';
  if (!/^\|(?:-+\|)+$/.test(separator) || cellsOf(separator).length !== width) problems.push(`"${title}": no separator under its header`);
  const table = section.slice(first + 2);
  const end = table.findIndex((line) => !line.startsWith('|'));
  const rows = table.slice(0, end < 0 ? table.length : end);
  const wrong = rows.filter((line) => !line.endsWith('|') || cellsOf(line).length !== width);
  problems.push(...wrong.map((line) => `"${title}": a row of another width: ${line}`));
  return rows.filter((line) => !wrong.includes(line)).map(cellsOf);
}

/** The items of a list: none, or items separated by a space, a semicolon and a space, none empty. */
function listOf(cell: string, where: string, problems: string[]): string[] {
  if (cell === NONE) return [];
  const items = cell.split(SEPARATOR);
  if (items.some((item) => item === '' || item.trim() !== item || item.includes(';') || item === NONE)) problems.push(`${where}: a list badly separated: ${cell}`);
  return items.filter((item) => item.trim() !== '');
}

/** The refused forms of the notions, each with the lines that refuse it; a number not an integer or written twice, a form equal to its retained term, in problems. */
function refusedOf(markdown: string, problems: string[]): Map<string, string[]> {
  const [title] = TABLES.notions;
  const rows = rowsOf(markdown, TABLES.notions, problems);
  const numbers = rows.map(([number = '']) => number);
  problems.push(...numbers.filter((number, index) => !/^\d+$/.test(number) || numbers.indexOf(number) !== index)
    .map((number) => `"${title}": the number ${number} is not an integer, or is written twice`));
  const refused = new Map<string, string[]>();
  for (const [number = '', , retained = '', cell = ''] of rows) {
    const forms = listOf(cell, `"${title}" ${number}`, problems);
    // The retained terms: the derived forms between half-width parentheses after their French name aside first, a list of
    // them holding a semicolon, then the cell cut by its separator; a full-width group belongs to its term.
    const terms = retained.replace(/ \([^)]*\)/g, '').split(SEPARATOR);
    problems.push(...forms.filter((form) => terms.includes(form)).map((form) => `"${title}" ${number}: ${form} is both refused and retained`));
    for (const form of forms) refused.set(form, [...(refused.get(form) ?? []), number]);
  }
  return refused;
}

/** The texts of the files a glossary governs, by prefixed key, the section of the properties of the language aside; a file absent, a prefix malformed or taken twice, in problems. */
function governedOf(markdown: string, filesOf: (file: string) => Texts | undefined, problems: string[]): Map<string, string> {
  const [title] = TABLES.governed;
  const rows = rowsOf(markdown, TABLES.governed, problems);
  const texts = new Map<string, string>();
  rows.forEach(([file = '', prefix = ''], index) => {
    const found = filesOf(file);
    if (found === undefined) problems.push(`"${title}": ${file} does not exist`);
    if (!/^[a-z]+:$/.test(prefix) || rows.findIndex(([, other]) => other === prefix) !== index) problems.push(`"${title}": the prefix ${prefix} is malformed or taken twice`);
    for (const [key, text] of found ?? []) if (!key.startsWith(LOCALE_SECTION)) texts.set(`${prefix}${key}`, text);
  });
  return texts;
}

/** The keys where each refused form keeps another sense; a form not refused, a key of no text read, a row twice, in problems. */
function usesOf(markdown: string, refused: ReadonlyMap<string, unknown>, texts: Texts, problems: string[]): Map<string, Set<string>> {
  const [title] = TABLES.uses;
  const uses = new Map<string, Set<string>>();
  for (const [form = '', key = ''] of rowsOf(markdown, TABLES.uses, problems)) {
    const keys = uses.get(form) ?? new Set<string>();
    if (!refused.has(form)) problems.push(`"${title}": ${form} is not a refused form`);
    if (!texts.has(key)) problems.push(`"${title}": ${key} is no text read in a governed file`);
    if (keys.has(key)) problems.push(`"${title}": ${form} at ${key} is written twice`);
    uses.set(form, keys.add(key));
  }
  return uses;
}

/**
 * The endings of a sentence by fate; a fate unknown, an ending empty or twice, endings given without a row of the particle
 * of a question, in problems. The row of the particle holds a particle, or none alone for a language whose question adds none.
 */
function endingsOf(markdown: string, problems: string[]): Endings {
  const [title] = TABLES.endings;
  const endings = { admitted: [] as string[], refused: [] as string[], particles: [] as string[] };
  const byFate = new Map([[ADMITTED, endings.admitted], [REFUSED, endings.refused], [PARTICLE, endings.particles]]);
  const rows = rowsOf(markdown, TABLES.endings, problems);
  rows.forEach(([ending = '', fate = ''], index) => {
    if (!byFate.has(fate)) problems.push(`"${title}": ${fate} is not ${ADMITTED}, ${REFUSED} nor ${PARTICLE}`);
    if (ending === '' || rows.findIndex(([other]) => other === ending) !== index) problems.push(`"${title}": the ending ${ending} is empty or written twice`);
    if (ending !== NONE) byFate.get(fate)?.push(ending);
    else if (fate !== PARTICLE || rows.some(([other, otherFate]) => otherFate === PARTICLE && other !== NONE)) problems.push(`"${title}": ${NONE} stands alone, on the row of the particle`);
  });
  if (rows.length > 0 && !rows.some(([, fate]) => fate === PARTICLE)) problems.push(`"${title}": no row of the particle of a question (${PARTICLE}), a particle or ${NONE}`);
  return endings;
}

/** A glossary of a language read as decision 138 says, the texts of its governed files given by their path. */
function readGlossary(markdown: string, filesOf: (file: string) => Texts | undefined): Glossary {
  const problems: string[] = isComposed(markdown) ? [] : ['not in its composed form (NFC)'];
  const refused = refusedOf(markdown, problems);
  const texts = governedOf(markdown, filesOf, problems);
  return { refused, texts, uses: usesOf(markdown, refused, texts, problems), endings: endingsOf(markdown, problems), problems };
}

/** R1: each refused form found, character for character, in a text whose key is not listed for it, as `key: form (lines)`. */
const refusedForms = (glossary: Glossary): string[] => [...glossary.texts].flatMap(([key, text]) => [...glossary.refused]
  .filter(([form]) => text.includes(form) && glossary.uses.get(form)?.has(key) !== true)
  .map(([form, lines]) => `${key}: ${form} (${lines.length === 1 ? 'line' : 'lines'} ${lines.join(', ')})`));

/** R1, the closed list: each key listed for another sense whose text no longer holds its form, as `key: form`. */
const lostUses = (glossary: Glossary): string[] => [...glossary.uses].flatMap(([form, keys]) => [...keys]
  .filter((key) => glossary.texts.has(key) && glossary.texts.get(key)?.includes(form) !== true)
  .map((key) => `${key}: ${form}`));

interface Sentence {
  readonly body: string;
  /** The mark that closes it, the full stop or the question mark. */
  readonly mark: string;
}

/**
 * The sentences of a text, each closed by the full stop or the question mark; none closes between the two marks of a pair,
 * each opening mark matched by its own closing one, nested pairs counted, an opening mark never closed further aside.
 */
function sentencesOf(text: string): Sentence[] {
  const chars = Array.from(text);
  const closings = [...new Set(PAIRS.values())];
  // By closing mark, how many follow each place: an opening mark with none left for it opens nothing.
  const after = new Map(closings.map((close) => {
    const counts = chars.map(() => 0);
    for (let index = chars.length - 2; index >= 0; index -= 1) counts[index] = (counts[index + 1] ?? 0) + (chars[index + 1] === close ? 1 : 0);
    return [close, counts] as const;
  }));
  const depth = new Map(closings.map((close) => [close, 0]));
  const open = (close: string): number => depth.get(close) ?? 0;
  const sentences: Sentence[] = [];
  let start = 0;
  chars.forEach((char, index) => {
    const close = PAIRS.get(char);
    if (close !== undefined && (after.get(close)?.[index] ?? 0) > open(close)) depth.set(close, open(close) + 1);
    else if (open(char) > 0) depth.set(char, open(char) - 1);
    else if ((char === FULL_STOP || char === QUESTION_MARK) && closings.every((mark) => open(mark) === 0)) {
      sentences.push({ body: chars.slice(start, index).join(''), mark: char });
      start = index + 1;
    }
  });
  return sentences;
}

/** Where the group between parentheses that ends a text opens, matched by its own kind of parenthesis, nested ones counted; -1 when none ends it. */
function finalGroupStart(text: string): number {
  const close = text.slice(-1);
  const open = PARENTHESES.get(close);
  let depth = 0;
  for (let index = text.length - 1; open !== undefined && index >= 0; index -= 1) {
    if (text[index] === close) depth += 1;
    else if (text[index] === open) depth -= 1;
    if (depth === 0) return index;
  }
  return -1;
}

/** What a sentence is read by (decision 138, point 7): its trailing white space aside, then each final group between parentheses, then, before the question mark only, its longest final particle of a question. */
function readOf({ body, mark }: Sentence, particles: readonly string[]): string {
  let read = body.trimEnd();
  for (let start = finalGroupStart(read); start >= 0; start = finalGroupStart(read)) read = read.slice(0, start).trimEnd();
  const particle = mark === QUESTION_MARK ? [...particles].sort((a, b) => b.length - a.length).find((candidate) => read.endsWith(candidate)) : undefined;
  return particle === undefined ? read : read.slice(0, read.length - particle.length).trimEnd();
}

/**
 * R4: each sentence read as decision 138 says, admitted endings first: one that ends by an admitted ending is admitted,
 * even when that ending ends by a refused one; else refused when it ends by a refused ending; else neither. As
 * `key: ending` followed by the mark that closes the sentence.
 */
function refusedEndings(glossary: Glossary): string[] {
  const { admitted, refused, particles } = glossary.endings;
  return [...glossary.texts].flatMap(([key, text]) => sentencesOf(text).flatMap((sentence) => {
    const reading = readOf(sentence, particles);
    if (admitted.some((ending) => reading.endsWith(ending))) return [];
    const ending = refused.find((candidate) => reading.endsWith(candidate));
    return ending === undefined ? [] : [`${key}: ${ending}${sentence.mark}`];
  }));
}

// ---- The files of the repository ----

const LOCALES = 'web/src/shared/i18n/locales';
const HOST = 'src/Topogenia.Host';
const locales = readdirSync(join(root, LOCALES)).filter((name) => name.endsWith('.json')).map((name) => `${LOCALES}/${name}`);
const hostMessages = readdirSync(join(root, HOST)).filter((name) => isFolder(`${HOST}/${name}`)).flatMap((folder) =>
  readdirSync(join(root, HOST, folder)).filter((name) => /^messages\.[a-z]{2}\.json$/.test(name)).map((name) => `${HOST}/${folder}/${name}`));
/** Every text of every language file, as [file, key, text]. */
const languageTexts = [...locales, ...hostMessages].sort()
  .flatMap((file) => [...textsOf(JSON.parse(read(file)) as unknown)].map(([key, text]) => [file, key, text] as const));

const fileTexts = (file: string): Texts | undefined => (file !== '' && existsSync(join(root, file)) && !isFolder(file) ? textsOf(JSON.parse(read(file)) as unknown) : undefined);
/** Each glossary of a language, found by its name in docs, none named here. */
const glossaries = readdirSync(join(root, 'docs')).filter((name) => /^glossaire-.+\.md$/.test(name)).sort()
  .map((name) => [`docs/${name}`, readGlossary(read(`docs/${name}`), fileTexts)] as const);

describe('the rules of a family of writings, over every language file (decision 140, R2 and R3)', () => {
  it('no half-width mark touches a kana, an ideograph, or a full-width bracket on the side of the sentence, in the eighteen files and the thirty-six of the host', () => {
    expect([locales.length, hostMessages.length]).toEqual([18, 36]);
    expect(halfWidthFaults(languageTexts, PASSED_TO_OTHER_LOTS)).toEqual([]);
  });

  it('every text passed to another lot still shows the marks its entry lifts, and names that lot', () => {
    expect(unusedPassed(languageTexts, PASSED_TO_OTHER_LOTS)).toEqual([]);
  });

  it('no half-width katakana, and no text out of its composed form', () => {
    expect(languageTexts.length).toBeGreaterThan(18 * 2000);
    expect(languageTexts.filter(([, , text]) => HALF_WIDTH_KATAKANA.test(text)).map(([file, key]) => `${file}: ${key}`)).toEqual([]);
    expect(languageTexts.filter(([, , text]) => !isComposed(text)).map(([file, key]) => `${file}: ${key}`)).toEqual([]);
  });
});

describe('the rules a glossary of a language gives, over the files it governs (decision 140, R1 and R4)', () => {
  it('each glossary of docs is read as decision 138 says, and governs texts', () => {
    expect(glossaries.length).toBeGreaterThan(0);
    expect(glossaries.map(([file, glossary]) => [file, glossary.problems, glossary.texts.size > 0])).toEqual(glossaries.map(([file]) => [file, [], true]));
  });

  it('no refused form of a glossary outside the keys where it keeps another sense', () => {
    expect(glossaries.flatMap(([file, glossary]) => refusedForms(glossary).map((found) => `${file}: ${found}`))).toEqual([]);
  });

  it('every key listed for another sense still holds its form', () => {
    expect(glossaries.flatMap(([file, glossary]) => lostUses(glossary).map((found) => `${file}: ${found}`))).toEqual([]);
  });

  it('every sentence of a governed file ends as its glossary admits', () => {
    expect(glossaries.flatMap(([file, glossary]) => refusedEndings(glossary).map((found) => `${file}: ${found}`))).toEqual([]);
  });
});

// ---- The examples ----

/** A glossary in the form of decision 138, from the rows of its four tables. */
function glossaryOf(rows: { notions: string[]; uses: string[]; endings: string[]; governed: string[] }): string {
  const table = ([title, header]: readonly [string, string], lines: string[]): string[] => [`## ${title}`, '', header, header.replace(/[^|]+/g, '---'), ...lines, ''];
  return ['# Example', '', ...table(TABLES.notions, rows.notions), ...table(TABLES.uses, rows.uses), ...table(TABLES.endings, rows.endings),
    ...table(TABLES.governed, rows.governed)].join('\n');
}

const JAPANESE_FILES = new Map([
  ['ui.json', textsOf({ ribbon: { link: '接続', unlink: '接続を解除' }, step: { pain: '困りごとを追加します。', saved: '保存しました。', simple: '保存した。',
    two: '保存しました。閉じる。', spaced: 'ウィンドウを閉じる 。', quoted: '「保存する」と表示されます。', open: '開く', none: 'なし。' } })],
  ['err.json', textsOf({ FOLDER: '{{name}} に接続できません。' })],
]);
const JAPANESE = glossaryOf({
  // A retained term: its derived forms between half-width parentheses, a list of two, a full-width group of its own.
  notions: ['| 1 | Irritant | 問題点 | 困りごと ; 課題 | x | x |', '| 2 | Relier | 関連付け (relier : 関連付ける ; délier : 関連付けを解除) | 接続 | x | x |',
    '| 3 | Ranger | （データファイルと）同じフォルダーに ; 枠内を整理する | 横に | x | x |'],
  uses: ['| 接続 | ui:ribbon.link | x |', '| 接続 | ui:step.open | x |'],
  // The refused endings come first: the admitted ones are read first, whatever the order of the table (ます ends by す).
  endings: ['| す | refusée | x |', '| た | refusée | x |', '| る | refusée | x |', '| く | refusée | x |', '| です | admise | x |', '| ます | admise | x |', '| ました | admise | x |',
    '| か | retirée avant ？ | x |'],
  governed: ['| ui.json | ui: | x |', '| err.json | err: | x |'],
});
// A full stop between the double or the single quotation marks of Chinese closes nothing.
const CHINESE_FILES = new Map([['zh.json', textsOf({ home: { create: '新建专案', sample: '专案示例' },
  save: { done: '已保存了。', casual: '保存吧。', asked: '已保存了吗？', ask_casual: '保存吧？', quoted: '提示“保存吧。”已显示了。', nested: '提示‘保存吧。’已显示了。' } })]]);
const CHINESE = glossaryOf({
  notions: ['| 1 | Projet | 项目 | 专案 | x | x |'], uses: ['| 专案 | ui:home.sample | x |'],
  endings: ['| 了 | admise | x |', '| 吧 | refusée | x |', '| 吗 | retirée avant ？ | x |'], governed: ['| zh.json | ui: | x |'],
});

/** Each rule of reading of decision 138, point 7: a faulty text it must refuse, a right text it must spare, by key. */
const READING_FILES = new Map([['reading.json', textsOf({
  // The section of the properties of a language is not read, and only it: a second level, or a first level beginning alike, is.
  locale: { headers: '1 回あたりの困りごと|閉じる。' }, locales: { note: '困りごと' }, sheet: { locale: '困りごとを閉じる。' },
  // A form refused on two lines: named with both, lifted at its own key only.
  notes: { sort: 'メモを振り分けます。', sorted: '振り分け済み' },
  // The question mark closes a sentence; the particle of a question is read away before it, after the final groups, never before the full stop.
  question: { polite: '保存しますか？', simple: '保存するか？', bare: '保存する？', full_stop: 'どれにするか。', group_simple: '削除するか（元に戻せません）？',
    group_polite: '削除しますか（元に戻せません）？' },
  // Each final group between parentheses, of either width and nested, is read away.
  group: { polite: '再読み込みが必要です（If-Match）。', simple: 'ウィンドウを閉じる（Esc）。', half: '閉じる (Esc)。', nested: '閉じる（例：（A））。' },
  // A full stop inside corner brackets closes nothing; the sentence after them is read; a bracket never closed hides nothing.
  quote: { inside: '「保存する。」と表示されます。', after: '「保存します。」と表示する。', unclosed: '「保存します。閉じる。' },
  // Nor inside white corner brackets or parentheses of either width: the sentence that bears them is read whole, by its own ending.
  pair: { white: '『閉じる。』と表示されます。', group_polite: '保存できます（閉じるか？）。', group_simple: '保存する（同期中です。閉じます）。', half: '保存できます (閉じるか？)。' },
})]]);
const READING = glossaryOf({
  notions: ['| 1 | Irritant | 問題点 | 困りごと | x | x |', '| 3 | Proposer | 提案する | 振り分け | x | x |', '| 4 | Proposer les rubriques | 項目を提案 | 振り分け | x | x |'],
  uses: ['| 振り分け | ui:notes.sorted | x |'],
  endings: ['| る | refusée | x |', '| です | admise | x |', '| ます | admise | x |', '| か | retirée avant ？ | x |'],
  governed: ['| reading.json | ui: | x |'],
});

/** Each fault of decision 138 on the Japanese example: what is written, what replaces it, the only problem then found. */
const MALFORMED: readonly (readonly [string, string, string])[] = [
  ['## Les fins de phrase', '## Fins', 'no section "Les fins de phrase"'],
  ['| forme refusée | clé | raison |', '| forme | clé | raison |', `"Les emplois d'un autre sens": its first table is not headed | forme refusée | clé | raison |`],
  ['| clé | raison |\n|---|---|---|', '| clé | raison |\n|---|---|', `"Les emplois d'un autre sens": no separator under its header`],
  ['| 接続 | ui:step.open | x |', '| 接続 | ui:step.open |', `"Les emplois d'un autre sens": a row of another width: | 接続 | ui:step.open |`],
  ['| 2 | Relier', '| 2a | Relier', '"Les notions": the number 2a is not an integer, or is written twice'],
  ['| 2 | Relier', '| 1 | Relier', '"Les notions": the number 1 is not an integer, or is written twice'],
  ['困りごと ; 課題', '困りごと;課題', '"Les notions" 1: a list badly separated: 困りごと;課題'],
  ['困りごと ; 課題', '困りごと ;  ; 課題', '"Les notions" 1: a list badly separated: 困りごと ;  ; 課題'],
  ['困りごと ; 課題', '困りごと ; 問題点', '"Les notions" 1: 問題点 is both refused and retained'],
  ['| 接続 | x | x |', '| 接続 ; 関連付け | x | x |', '"Les notions" 2: 関連付け is both refused and retained'],
  ['| 横に |', '| 横に ; 枠内を整理する |', '"Les notions" 3: 枠内を整理する is both refused and retained'],
  ['| 横に |', '| 横に ; （データファイルと）同じフォルダーに |', '"Les notions" 3: （データファイルと）同じフォルダーに is both refused and retained'],
  ['困りごと ; 課題', '困りこ\u3099と ; 課題', 'not in its composed form (NFC)'],
  ['| 接続 | ui:step.open | x |', '| 問題点 | ui:step.open | x |', `"Les emplois d'un autre sens": 問題点 is not a refused form`],
  ['| 接続 | ui:step.open | x |', '| 接続 | ui:step.closed | x |', `"Les emplois d'un autre sens": ui:step.closed is no text read in a governed file`],
  ['| 接続 | ui:step.open | x |', '| 接続 | ui:step.open | x |\n| 接続 | ui:step.open | y |', `"Les emplois d'un autre sens": 接続 at ui:step.open is written twice`],
  ['| た | refusée | x |', '| た | refusé | x |', '"Les fins de phrase": refusé is not admise, refusée nor retirée avant ？'],
  ['| る | refusée | x |', '| た | refusée | x |', '"Les fins de phrase": the ending た is empty or written twice'],
  ['| か | retirée avant ？ | x |\n', '', '"Les fins de phrase": no row of the particle of a question (retirée avant ？), a particle or aucune'],
  ['| か | retirée avant ？ | x |', '| aucune | refusée | x |\n| か | retirée avant ？ | x |', '"Les fins de phrase": aucune stands alone, on the row of the particle'],
  ['| か | retirée avant ？ | x |', '| か | retirée avant ？ | x |\n| aucune | retirée avant ？ | x |', '"Les fins de phrase": aucune stands alone, on the row of the particle'],
  ['| err.json | err: | x |', '| missing.json | err: | x |', '"Les fichiers gouvernés": missing.json does not exist'],
  ['| err.json | err: | x |', '| err.json | ui: | x |', '"Les fichiers gouvernés": the prefix ui: is malformed or taken twice'],
];

/** Forms a glossary adds on a field, its values and the computer, beside plain words that share their letters; polite questions and a plain one. */
const VALUES_FILES = new Map([['values.json', textsOf({
  menu: { group: '顧客にとっての価値', group_new: '価値区分', necessary: '必要だが価値なし', necessary_new: '付随作業', waste: '無駄', waste_kana: 'むだ',
    place: 'コンピューターに保存しました。' },
  // 必要 and 必須 alone keep their ordinary sense: no form refuses them.
  plain: { rights: '必要な権限がありません。', required: '必須項目です。', place: 'この PC に保存しました。' },
  ask: { desu: 'よろしいですか？', masen: '保存しませんか？', mashita: '保存しましたか？', plain: '保存するか？' },
})]]);
const VALUES = glossaryOf({
  notions: ['| 40 | Gaspillage | ムダ | 無駄 ; むだ ; 非付加価値 | x | x |', '| 70 | Valeur pour le client | 価値区分 | 顧客にとっての価値 | x | x |',
    '| 72 | Poste | PC ; この PC | コンピュータ ; コンピューター | x | x |', '| 74 | Nécessaire sans valeur | 付随作業 | 必要だが価値なし ; 必要非付加価値 | x | x |'],
  uses: [],
  // です and ました end by す and た, refused: only their admission lets the polite questions pass.
  endings: ['| す | refusée | x |', '| た | refusée | x |', '| る | refusée | x |', '| です | admise | x |', '| ます | admise | x |', '| ません | admise | x |', '| ました | admise | x |',
    '| か | retirée avant ？ | x |'],
  governed: ['| values.json | ui: | x |'],
});

describe('the detectors, proven on examples (decision 140)', () => {
  it('detects each fault on examples, and lets pass (F1) after a space, a loopback address and a setting name beside an ideograph, a variable beside a kana', () => {
    // R2, in Japanese and in Chinese: the prolonged sound mark is a kana, a variable masked does not hide the mark beside it nor
    // spans two, and a full-width bracket counts on the side of the sentence, never inside.
    expect(['ファイル名:{{name}}', 'ヘルプ(F1)', '読み込み中...', 'サーバー:', '件数:{{count}}', '标签:{{name}}', '帮助(F1)', '{{a}}テスト:{{b}}', '打开帮助（英语）(F1)',
      '「保存」: 説明', 'ID:「A」を開きます。'].map(marksTouching))
      .toEqual([['名:_'], ['プ(F'], ['中..'], ['ー:'], ['数:_'], ['签:_'], ['助(F'], ['ト:_'], ['）(F'], ['」: '], ['D:「']]);
    expect(['ヘルプ (F1)', '帮助 (F1)', 'アドレスはhttps://localhost/で始まります。', '地址以https://localhost/开头。', '設定Server:AllowedHostsを確認してください。', '请检查Server:AllowedHosts设置。',
      'CODE1 > CODE2 : 标签', '.pmap、.md を開きます。', '打开 .pmap、.md 文件。', '$t(menu.file)を開きます。', '{{count}}件を削除しました。', 'ファイル名：{{name}}', 'ヘルプ（F1）', 'Fichier : {{name}}', 'File: {{name}} (F1).',
      'ファイル（.pmap）', '（例：f(x)）', 'ヘルプ（英語） (F1)', 'Click “Save”.'].flatMap(marksTouching)).toEqual([]);
    // R3: a voiced kana in two code points, never in one; the half-width katakana of a file name, never the full width nor an ideograph.
    expect([isComposed('\u305F\u3099'), isComposed('\u3060')]).toEqual([false, true]);
    expect([HALF_WIDTH_KATAKANA.test('\uFF8C\uFF67\uFF72\uFF99'), HALF_WIDTH_KATAKANA.test('ファイル 文件 Fichier')]).toEqual([true, false]);
    // R1 and R4: the data of the glossary of each language, Japanese and Chinese, never a list of the test.
    const japanese = readGlossary(JAPANESE, (file) => JAPANESE_FILES.get(file));
    // R4: します and しました admitted though they end by す and た; 閉じる refused, a space before the full stop aside; なし neither.
    expect([japanese.problems, refusedForms(japanese), lostUses(japanese), refusedEndings(japanese)]).toEqual([[],
      ['ui:ribbon.unlink: 接続 (line 2)', 'ui:step.pain: 困りごと (line 1)', 'err:FOLDER: 接続 (line 2)'], ['ui:step.open: 接続'],
      ['ui:step.simple: た。', 'ui:step.two: る。', 'ui:step.spaced: る。']]);
    // In Chinese, the particle of a question of its own glossary: 已保存了吗？ is read 已保存了, admitted; 保存吧？ refused.
    const chinese = readGlossary(CHINESE, (file) => CHINESE_FILES.get(file));
    expect([chinese.problems, refusedForms(chinese), lostUses(chinese), refusedEndings(chinese)])
      .toEqual([[], ['ui:home.create: 专案 (line 1)'], [], ['ui:save.casual: 吧。', 'ui:save.ask_casual: 吧？']]);
  });

  it('lifts a fault of R2 at the key of a text passed to another lot only, and refuses an entry that serves no more', () => {
    const texts: FileText[] = [['zh.json', 'kept', '帮助（英语）(F1)'], ['zh.json', 'more', '名:{{x}}（英语）(F1)'], ['zh.json', 'other', '帮助（英语）(F1)'],
      ['zh.json', 'done', '帮助（英语）（F1）']];
    const entry = (key: string, lot = 'lot 8', reason = 'x'): Passed => ({ file: 'zh.json', key, marks: ['）(F'], lot, reason });
    // Lifted at its own key and for its own marks only: another text, another mark of the same text, still fall.
    expect(halfWidthFaults(texts, [entry('kept'), entry('more')])).toEqual(['zh.json: more: [名:_]', 'zh.json: other: [）(F]']);
    // The list is closed: an entry fails once its text is retouched or gone, and when it names no other lot or no reason.
    expect(unusedPassed(texts, [entry('kept'), entry('done'), entry('gone'), entry('more', 'lot 4'), entry('other', 'lot'), entry('kept', 'lot 8', ' ')])).toEqual([
      'zh.json: done: [）(F] no longer found', 'zh.json: gone: no such text', 'zh.json: more: lot 4 is not another lot, named', 'zh.json: other: lot is not another lot, named',
      'zh.json: kept: no reason']);
  });

  it('reads the texts and the sentences as decision 138 says, each rule of reading refusing a faulty text and sparing a right one', () => {
    const reading = readGlossary(READING, (file) => READING_FILES.get(file));
    expect(reading.problems).toEqual([]);
    expect(refusedForms(reading)).toEqual(['ui:locales.note: 困りごと (line 1)', 'ui:sheet.locale: 困りごと (line 1)', 'ui:notes.sort: 振り分け (lines 3, 4)']);
    expect(lostUses(reading)).toEqual([]);
    // Spared: the section locale, the polite question, the full stop after か, the polite sentence before its group, the quotation inside, each pair.
    expect(refusedEndings(reading)).toEqual(['ui:sheet.locale: る。', 'ui:question.simple: る？', 'ui:question.bare: る？', 'ui:question.group_simple: る？', 'ui:group.simple: る。',
      'ui:group.half: る。', 'ui:group.nested: る。', 'ui:quote.after: る。', 'ui:quote.unclosed: る。', 'ui:pair.group_simple: る。']);
    // A language whose question adds no particle writes none on its row: well formed, nothing read away before the question mark.
    const none = readGlossary(READING.replace('| か | retirée avant ？ | x |', '| aucune | retirée avant ？ | x |'), (file) => READING_FILES.get(file));
    expect([none.problems, refusedEndings(none).filter((found) => found.startsWith('ui:question.'))]).toEqual([[], ['ui:question.bare: る？']]);
  });

  it('refuses each form a glossary adds, never a plain word that shares its letters, and admits a polite question in ですか？, ませんか？ or ましたか？', () => {
    const values = readGlossary(VALUES, (file) => VALUES_FILES.get(file));
    expect(values.problems).toEqual([]);
    expect(refusedForms(values)).toEqual(['ui:menu.group: 顧客にとっての価値 (line 70)', 'ui:menu.necessary: 必要だが価値なし (line 74)', 'ui:menu.waste: 無駄 (line 40)',
      'ui:menu.waste_kana: むだ (line 40)', 'ui:menu.place: コンピュータ (line 72)', 'ui:menu.place: コンピューター (line 72)']);
    // Each polite question is read, its particle away, by an admitted ending; the plain one is not, and is refused.
    const asked = [...values.texts].filter(([key]) => key.startsWith('ui:ask.')).flatMap(([key, text]) => sentencesOf(text).map((sentence) => {
      const reading = readOf(sentence, values.endings.particles);
      return [key, reading, values.endings.admitted.some((ending) => reading.endsWith(ending))];
    }));
    expect(asked).toEqual([['ui:ask.desu', 'よろしいです', true], ['ui:ask.masen', '保存しません', true], ['ui:ask.mashita', '保存しました', true], ['ui:ask.plain', '保存する', false]]);
    expect(refusedEndings(values)).toEqual(['ui:ask.plain: る？']);
  });

  it('refuses a malformed glossary before any search, each fault of decision 138 on an example', () => {
    const files = (file: string): Texts | undefined => JAPANESE_FILES.get(file);
    expect(readGlossary(JAPANESE, files).problems).toEqual([]);
    for (const [written, replaced, problem] of MALFORMED) {
      expect(JAPANESE.includes(written)).toBe(true);
      expect(readGlossary(JAPANESE.replace(written, replaced), files).problems).toEqual([problem]);
    }
  });
});
