// assemblyMarks.test.ts
// The punctuation that joins translated texts is written by their language, never in the code (task 2.22, framing sections 5 and 6): read in the syntax tree of every script of the interface, a join by a comma, a semicolon, a colon, a middle dot or a lone space, a middle dot or « : » in a text, a parenthesis against a substitution or glued to the word before it (a call of CSS or SVG and the source of a regular expression set apart), a separator alone of any writing between two substitutions or before the first, a translated text put after another with a space, a text joined to another by + with one of these signs. Each place left is in the closed list of the exceptions with its reason, the places to convert all gone through the module; an entry that serves no more fails.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';

const src = join(import.meta.dirname, '..');

type Rule = 'join' | 'join-middot' | 'middot' | 'colon' | 'paren' | 'list' | 'sentence' | 'concat';

/** A place found: its script, its rule, its line and the text of that line. */
interface Finding {
  readonly file: string;
  readonly rule: Rule;
  readonly line: number;
  readonly text: string;
}

/** A place left: its script, its rule, a piece of its line, its reason, the number of its lines when they are alike. */
type Entry = readonly [file: string, rule: Rule, piece: string, reason: string, lines?: number];

const MIDDLE_DOT = String.fromCodePoint(0xb7);
const JOINED_BY_A_MARK = new RegExp(`[,;:${MIDDLE_DOT}、，；・：]`);

type Text = ts.StringLiteral | ts.NoSubstitutionTemplateLiteral | ts.TemplateHead | ts.TemplateMiddle | ts.TemplateTail | ts.JsxText;

const isText = (node: ts.Node): node is Text =>
  ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node);

const isJoin = (node: ts.Node): node is ts.CallExpression =>
  ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'join';

/** A call of a translation: `t(…)`, `i18n.t(…)`, `tools.t(…)`. */
const isTranslation = (node: ts.Expression | undefined): boolean =>
  node !== undefined && ts.isCallExpression(node) && (ts.isIdentifier(node.expression) ? node.expression.text === 't' : ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 't');

/** Whether a text between two substitutions joins two of them, one at least a translation, by a lone space. */
function joinsBySpace(node: ts.TemplateMiddle): boolean {
  const span = node.parent;
  if (!ts.isTemplateSpan(span)) return false;
  const template = span.parent;
  const next = template.templateSpans[template.templateSpans.indexOf(span) + 1];
  return node.text === ' ' && (isTranslation(span.expression) || isTranslation(next?.expression));
}

/** A separator alone, of any writing: the Western comma and semicolon, the ideographic comma, the full-width comma and semicolon, the Arabic comma. */
const SEPARATOR_ALONE = /^\s*[,;、，；،]\s*$/;

/** A call of CSS or SVG whose argument is a substitution (a transform, a selector): code, not text. */
const CODE_CALL = /(?<![\p{L}\p{N}])(?:translate|scale|is)\($/u;

/** A sign that joins two texts by +: a comma, a semicolon, a colon, a middle dot, a parenthesis, of either width. */
const JOINED_BY_PLUS = new RegExp(`[,;:()${MIDDLE_DOT}、，；・：（）]`);

/** Whether a text is part of the template given to new RegExp: the source of a regular expression, code, not text. */
function inPattern(node: Text): boolean {
  const template = ts.isTemplateHead(node) ? node.parent : ts.isTemplateMiddle(node) || ts.isTemplateTail(node) ? node.parent.parent : node;
  const parent = template.parent;
  return ts.isNewExpression(parent) && ts.isIdentifier(parent.expression) && parent.expression.text === 'RegExp';
}

/** A string joined to another text by + with a sign, or a space alone. */
const joinsByPlus = (side: ts.Expression): boolean => (ts.isStringLiteral(side) || ts.isNoSubstitutionTemplateLiteral(side)) && (JOINED_BY_PLUS.test(side.text) || side.text === ' ');

/** The rules a text breaks: a middle dot, « : », a parenthesis against a substitution, a separator alone between two, a space between two translations. */
function rulesOfText(node: Text): Rule[] {
  const value = ts.isJsxText(node) ? node.text.replace(/\s+/g, ' ') : node.text;
  const before = ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isJsxText(node);
  const after = ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
  const rules: Rule[] = [];
  if (value.includes(MIDDLE_DOT)) rules.push('middot');
  if (value.includes(' : ')) rules.push('colon');
  if ((before && value.endsWith('(') && !CODE_CALL.test(value) && !inPattern(node)) || (after && /^\s*\(/.test(value))) rules.push('paren');
  if ((ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isJsxText(node)) && SEPARATOR_ALONE.test(value)) rules.push('list');
  if (ts.isTemplateMiddle(node) && joinsBySpace(node)) rules.push('sentence');
  return rules;
}

/** The places of a script that join texts by a sign written in the code. */
function findingsOf(file: string, text: string): Finding[] {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = text.split('\n');
  const found: Finding[] = [];
  const push = (rule: Rule, node: ts.Node) => {
    const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line;
    found.push({ file, rule, line: line + 1, text: (lines[line] ?? '').trim() });
  };
  const visit = (node: ts.Node) => {
    const mark = isJoin(node) ? node.arguments[0] : undefined;
    if (mark !== undefined && (ts.isStringLiteral(mark) || ts.isNoSubstitutionTemplateLiteral(mark)) && (JOINED_BY_A_MARK.test(mark.text) || mark.text === ' ')) {
      push(mark.text.includes(MIDDLE_DOT) ? 'join-middot' : 'join', node);
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken && [node.left, node.right].some(joinsByPlus)) push('concat', node);
    if (isText(node) && !(isJoin(node.parent) && node.parent.arguments[0] === node) && !ts.isImportDeclaration(node.parent) && !ts.isExportDeclaration(node.parent)) {
      for (const rule of rulesOfText(node)) push(rule, node);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return found;
}

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

const shipped = filesUnder(src)
  .map((file) => relative(src, file).split(sep).join('/'))
  .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith('test/') && !file.startsWith('api/generated/') && !file.endsWith('.d.ts'));

const CLASSES = 'class names for the browser, joined by a space';
const CODES = 'codes in ASCII (projects, steps, rules, accounts, numbers, languages): no text of a language (framing, section 3.3)';
const DECORATIVE = 'a bullet hidden from screen readers, spaced by the layout (inventory #11)';
const DRAWING = 'the points or the path of a drawing, read by the browser';
const ENGLISH_ERROR = 'the message of an Error for the developer, in English, said on the screen by a key of its own';
const FONTS = 'a stack of fonts for CSS and SVG';
const MACHINE = 'a value read by a machine: an attribute, a namespace, a key of a cache, identifiers of the page';
const MERMAID = 'the syntax of Mermaid, read by its parser (framing, section 3)';
const PRODUCT = 'the space after app.name and before __APP_VERSION__: a name in Latin letters and its number, a space between them in every language; the middle dot between app.home and app.name on the same line goes through facts';
const TOOLS = 'the tools of a sheet as stored, read back by the field (framing, section 3: joinTools)';
const VALUE_UNIT = 'a figure and its unit or its word, a space between them in every language (inventory, section 1 and #144)';
const WALL = 'the place of a sheet of the wall and its rank, in ASCII (inventory #64)';
const WIDTHS = 'a table of the widths of the signs of a font';
const WORDS = 'the words of a name cut at its spaces, joined back by a space';

/** The closed list of the reasons an exception may give. */
const REASONS: readonly string[] = [CLASSES, CODES, DECORATIVE, DRAWING, ENGLISH_ERROR, FONTS, MACHINE, MERMAID, PRODUCT, TOOLS, VALUE_UNIT, WALL, WIDTHS, WORDS];

/** The places that stay: each a sign no language reads, or a format a machine reads. */
const EXCEPTIONS: readonly Entry[] = [
  ['app/AccountMenu.tsx', 'join', 'behind.join(\', \')', CODES],
  ['app/Header.tsx', 'sentence', '`${t(\'app.name\')} ${__APP_VERSION__}`', PRODUCT],
  ['features/assistant/panel/Attachments.tsx', 'join', 'bounds?.extensions.join(\',\')', MACHINE],
  ['features/assistant/panel/ProposalPreview.tsx', 'join', 'raised.join(\', \')', CODES],
  ['features/assistant/panel/ProposalPreview.tsx', 'join', 'moved.join(\', \')', CODES],
  ['features/assistant/panel/ReplyParts.tsx', 'join', 'finding.objects.join(\', \')', CODES],
  ['features/home/ProjectList.tsx', 'middot', '<span aria-hidden="true">·</span>', DECORATIVE, 3],
  ['features/map/bpmn/model/bpmnXml.ts', 'join', 'const NAMESPACES = [', MACHINE],
  ['features/map/bpmn/view/BpmnDrawing.tsx', 'join', 'int.x)} ${String(point.y)}`).joi', DRAWING],
  ['features/map/bpmn/view/BpmnDrawing.tsx', 'join', 'translated\'].filter(Boolean).joi', CLASSES],
  ['features/map/bpmn/view/BpmnShapes.tsx', 'list', '`${String(cx)},${String(y)} ${St', DRAWING],
  ['features/map/canvas/Canvas.tsx', 'join', 'const className = [\'map-', CLASSES],
  ['features/map/chrome/LaneHeaders.tsx', 'join', 'rop-target\'].filter(Boolean).joi', CLASSES],
  ['features/map/edges/EdgeLabel.tsx', 'join', 'is-unknown\'].filter(Boolean).joi', CLASSES],
  ['features/map/edges/RoutedEdge.tsx', 'join', '\'is-faded\'].filter(Boolean).join', CLASSES],
  ['features/map/export/arialWidth.ts', 'middot', '\' ft!,./:;I[\\\\]·\'', WIDTHS],
  ['features/map/export/arialWidth.ts', 'middot', '\' ijl‘’,./\\\\I·\'', WIDTHS],
  ['features/map/export/improvement/sheetPainPoints.ts', 'sentence', '`${hoursText(hours, writing.lan', VALUE_UNIT],
  ['features/map/export/mermaid.ts', 'join', 'marked.join(\',\')', MERMAID],
  ['features/map/export/mermaid.ts', 'join', 'cell.names.join(\' \')', MERMAID],
  ['features/map/export/mermaid.ts', 'list', '`  ${inQuotes(cell.names.join(\' ', MERMAID],
  ['features/map/export/mermaid.ts', 'colon', '`  ${plain(period.title)} : ${pe', MERMAID],
  ['features/map/export/mermaid.ts', 'join', 'map((event) => plain(event)).joi', MERMAID],
  ['features/map/export/mermaid.ts', 'paren', '`${plain(label, SHORT_MAX - 5) |', MERMAID],
  ['features/map/export/mermaid.ts', 'colon', '`  "${unique(part.label)}" : ${S', MERMAID],
  ['features/map/export/pdfFonts.ts', 'paren', 'new Error(`The font file cannot ', ENGLISH_ERROR],
  ['features/map/export/project/sheetBlocks.ts', 'join', 'rules.join(\', \')', CODES],
  ['features/map/export/report.ts', 'join', 'problem.steps.join(\', \')', CODES],
  ['features/map/export/report.ts', 'join', 'er) => `#${String(number)}`).joi', CODES],
  ['features/map/export/svgDraw.ts', 'list', '`${INTER}, ${FALLBACK}`', FONTS],
  ['features/map/export/svgDraw.ts', 'join', ') => `\'${name}\'`), FALLBACK].joi', FONTS],
  ['features/map/export/svgSteps.ts', 'join', '.x + x)},${num(box.y + y)}`).joi', DRAWING],
  ['features/map/export/svgSteps.ts', 'list', '`${num(box.x + x)},${num(box.y +', DRAWING],
  ['features/map/export/wallPdf.ts', 'paren', '`${page.name} (${String(page.num', WALL],
  ['features/map/export/workbook.ts', 'join', 'map.flows', CODES],
  ['features/map/model/snapshots.ts', 'sentence', '`${hoursText(value, language)} $', VALUE_UNIT],
  ['features/map/model/streamPanel.ts', 'sentence', '`${hoursText(totals.charge_hours', VALUE_UNIT],
  ['features/map/model/streamPanel.ts', 'sentence', '`${hoursText(totals.lost_hours_p', VALUE_UNIT],
  ['features/map/nodes/StepNode.tsx', 'list', '`1,${String(STEP_HEIGHT / 2)} ${String(STEP_WIDTH / 2)},1 ${Stri', DRAWING],
  ['features/map/nodes/StepNode.tsx', 'list', '`1,${String(STEP_HEIGHT / 2)} ${String(STEP_WIDTH / 2)},${String', DRAWING],
  ['features/map/nodes/StepNode.tsx', 'join', 'return [\'step\', `step--$', CLASSES],
  ['features/map/nodes/StreamCard.tsx', 'join', '\'is-draft\'].filter(Boolean).join', CLASSES],
  ['features/map/panels/InsertPmapParts.tsx', 'join', 'preview.dropped_languages.join(\'', CODES],
  ['features/map/panels/RemainderPanel.tsx', 'join', 'document.used_by.join(\', \')', CODES],
  ['features/map/panels/RemainderPanel.tsx', 'join', 'element.uses.join(\', \')', CODES],
  ['features/map/presenter/model/documentVoice.ts', 'join', 'kept.slice(0, CONTENT_WORDS).joi', WORDS],
  ['features/map/presenter/PresenterBar.tsx', 'join', 'navailable\'].filter(Boolean).joi', CLASSES],
  ['features/map/presenter/PresenterChapters.tsx', 'join', '\'is-aimed\'].filter(Boolean).join', CLASSES],
  ['features/map/presenter/PresenterLaneNames.tsx', 'join', '\'is-masked\'].filter(Boolean).joi', CLASSES],
  ['features/map/presenter/PresenterRules.tsx', 'join', '& \'is-open\'].filter(Boolean).joi', CLASSES],
  ['features/map/presenter/PresenterStage.tsx', 'join', '\'is-keyed\'].filter(Boolean).join', CLASSES],
  ['features/map/video/videoTimeline.ts', 'join', 'item) => item.at.toFixed(4)).joi', MACHINE],
  ['features/map/video/videoTimeline.ts', 'list', '`${view.x.toFixed(2)},${view.y.t', MACHINE],
  ['features/map/video/videoTypes.ts', 'paren', 'super(`Estimated video duration ', ENGLISH_ERROR],
  ['features/milestones/model/differences.ts', 'join', 'ASS[nature]].filter(Boolean).joi', CLASSES],
  ['features/project/package/PackagePreview.tsx', 'join', 'preview.unknown_logins.join(\', \'', CODES],
  ['features/rules/RulesPreview.tsx', 'join', '<p className="rules-numbers">{numbers.jo', CODES, 2],
  ['features/sheet/documents/InputList.tsx', 'join', 'ilter((name) => name !== \'\').joi', CLASSES],
  ['features/sheet/form/Procedure.tsx', 'join', 'ilter((name) => name !== \'\').joi', CLASSES],
  ['features/sheet/form/RulesField.tsx', 'join', 'unsaved.join(\', \')', CODES],
  ['features/sheet/model/durationText.ts', 'sentence', '`${t(\'sheet.lead_time\')} ${leadT', VALUE_UNIT],
  ['features/sheet/model/tools.ts', 'join', 'tools.join(\', \')', TOOLS],
  ['features/sheet/SheetFoot.tsx', 'join', 'held.rules.join(\', \')', CODES],
  ['features/sheet/SheetHead.tsx', 'middot', '{step.laneName !== \'\' &&', DECORATIVE],
  ['features/translations/model/workbook.ts', 'join', ') => language.toUpperCase()).joi', CODES],
  ['features/translations/model/workbook.ts', 'join', 'list.languages.join(\',\')', CODES],
  ['features/translations/OriginLanguage.tsx', 'join', 'languages.join(\',\')', CODES],
  ['features/translations/useWorkbook.ts', 'join', 'languages.join(\',\')', CODES],
  ['shared/ui/Button.tsx', 'join', 'ilter((name) => name !== \'\').joi', CLASSES],
  ['shared/ui/Field.tsx', 'join', 'part) => part !== undefined).joi', MACHINE],
  ['shared/ui/MenuParts.tsx', 'join', 'const className = [\'menu', CLASSES],
];

/**
 * The places the exceptions cover, counted one by one (two of a rule on one line are two), the places missing from the
 * inventory included: nothing raises the count; the lists of (b) and of (c) emptied, they are gone. Each count is checked exactly, not as a ceiling: a place put in the seat of a place
 * converted fails as well, a second place on a line already in a list too; a new sign goes through the module.
 */
const SIZES = { exceptions: 81 } as const;

const found = shipped.flatMap((file) => findingsOf(file, readFileSync(join(src, file), 'utf8')));
const covers = (entry: Entry, finding: Finding) => entry[0] === finding.file && entry[1] === finding.rule && finding.text.includes(entry[2]);

describe('the punctuation that joins translated texts, never written in the code (task 2.22)', () => {
  it('finds each place in one entry of the closed lists, and only one', () => {
    const astray = found.filter((finding) => EXCEPTIONS.filter((entry) => covers(entry, finding)).length !== 1);
    expect(astray.map((finding) => `${finding.file}:${String(finding.line)} ${finding.rule} ${finding.text}`)).toEqual([]);
  });

  it('every entry still serves, on as many lines as it says: an entry that serves no more is taken out', () => {
    const lines = (entry: Entry) => new Set(found.filter((finding) => covers(entry, finding)).map((finding) => finding.line)).size;
    expect(EXCEPTIONS.filter((entry) => lines(entry) !== (entry[4] ?? 1)).map((entry) => `${entry[0]} ${entry[1]} ${entry[2]}`)).toEqual([]);
  });

  it('each exception gives one of the closed reasons', () => {
    expect(EXCEPTIONS.filter((entry) => !REASONS.includes(entry[3]))).toEqual([]);
  });

  it('the places of the exceptions are counted one by one and only go down: an entry, a place or a line added fails', () => {
    const counted = (list: readonly Entry[]) => found.filter((finding) => list.some((entry) => covers(entry, finding))).length;
    expect({ exceptions: counted(EXCEPTIONS) }).toEqual(SIZES);
  });

  it('the detectors see each mark and leave a call, a selector or a group alone', () => {
    const sample = [
      "a.join(', '); a.join(' '); a.join('-'); a.join(' " + MIDDLE_DOT + " ');",
      'const b = `${x} ' + MIDDLE_DOT + " ${y}`; const c = 'Durée : 10';",
      "const d = `${t('k')} (${n})`; const e = `${n}(x)`; const f = `translate(${x}px)`; const g = `:is(${s})`;",
      "const h = `${x}, ${y}`; const i = `${t('a')} ${t('b')}`; const j = `${x} ${y}`; const k = /(a)/;",
    ].join('\n');
    expect(findingsOf('sample.ts', sample).map((finding) => [finding.line, finding.rule])).toEqual([
      [1, 'join'], [1, 'join'], [1, 'join-middot'], [2, 'middot'], [2, 'colon'], [3, 'paren'], [3, 'paren'], [4, 'list'], [4, 'sentence'],
    ]);
    const markup = 'const l = <h2>{a} ({n})</h2>;\nconst m = <span>{a} ' + MIDDLE_DOT + ' {b}</span>;\nconst o = <p>{a}, {b}</p>;';
    expect(findingsOf('sample.tsx', markup).map((finding) => [finding.line, finding.rule])).toEqual([[1, 'paren'], [2, 'middot'], [3, 'list']]);
  });

  it('see a separator alone before the first substitution, the separators of the other writings, a parenthesis glued to a word, a text joined by + (r2)', () => {
    const sample = [
      'const a = `, ${x}`; const b = `${x}、${y}`; const c = `${x}；${y}`; const d = `${x}，${y}`; const e = `${x}،${y}`;',
      'const f = `name(${id})`; const g = `${x} scale(${s})`; const h = new RegExp(`^/maps/(${id})$`);',
      "const i = a + ', ' + b; const j = a + ' (' + b + ')'; const k = a + ' ' + b; const l = a + b + 'px';",
    ].join('\n');
    expect(findingsOf('sample.ts', sample).map((finding) => [finding.line, finding.rule])).toEqual([
      [1, 'list'], [1, 'list'], [1, 'list'], [1, 'list'], [1, 'list'], [2, 'paren'], [3, 'concat'], [3, 'concat'], [3, 'concat'], [3, 'concat'],
    ]);
    expect(findingsOf('sample.tsx', 'const m = <p>{a}、{b}</p>;').map((finding) => [finding.line, finding.rule])).toEqual([[1, 'list']]);
  });
});
