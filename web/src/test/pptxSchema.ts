// pptxSchema.ts
// The part of the schema (ECMA-376, part 1) the strict reader of the tests holds a PowerPoint file to: for each element a text, a shape, a table, a slide, a master, the presentation, the view and the theme are made of, the order of its children, how many times each place may be taken (a choice taken once) and the children it requires; an element with children and no rule said as such; and the coordinates, sizes and identifiers whole, within their range.

/** The element and every element under it, in the order of the document. */
export const elementsOf = (root: Element): Element[] => [root, ...Array.from(root.getElementsByTagName('*'))];

/** A place of a sequence of the schema: the elements that may take it (several for a choice), how many times at least and at most. */
interface Slot {
  readonly names: readonly string[];
  readonly min: number;
  readonly max: number;
}

/** A place written as a name or a choice is optional and taken once at most (minOccurs 0, maxOccurs 1). */
type Entry = string | readonly string[] | Slot;
type Rule = readonly Entry[];

const one = (...names: string[]): Slot => ({ names, min: 1, max: 1 });
const any = (...names: string[]): Slot => ({ names, min: 0, max: Number.POSITIVE_INFINITY });
const some = (min: number, ...names: string[]): Slot => ({ names, min, max: Number.POSITIVE_INFINITY });
const slotOf = (entry: Entry): Slot => (typeof entry === 'string' ? { names: [entry], min: 0, max: 1 } : 'min' in entry ? entry : { names: entry, min: 0, max: 1 });

const COLOURS = ['a:scrgbClr', 'a:srgbClr', 'a:hslClr', 'a:sysClr', 'a:schemeClr', 'a:prstClr'];
const FILLS = ['a:noFill', 'a:solidFill', 'a:gradFill', 'a:blipFill', 'a:pattFill', 'a:grpFill'];
const EFFECTS = ['a:effectLst', 'a:effectDag'];
const RPR: Rule = ['a:ln', FILLS, EFFECTS, 'a:highlight', ['a:uLnTx', 'a:uLn'], ['a:uFillTx', 'a:uFill'], 'a:latin', 'a:ea', 'a:cs', 'a:sym', 'a:hlinkClick', 'a:hlinkMouseOver', 'a:rtl', 'a:extLst'];
const PPR: Rule = ['a:lnSpc', 'a:spcBef', 'a:spcAft', ['a:buClrTx', 'a:buClr'], ['a:buSzTx', 'a:buSzPct', 'a:buSzPts'], ['a:buFontTx', 'a:buFont'], ['a:buNone', 'a:buAutoNum', 'a:buChar', 'a:buBlip'], 'a:tabLst', 'a:defRPr', 'a:extLst'];
const LINE: Rule = [['a:noFill', 'a:solidFill', 'a:gradFill', 'a:pattFill'], ['a:prstDash', 'a:custDash'], ['a:round', 'a:bevel', 'a:miter'], 'a:headEnd', 'a:tailEnd', 'a:extLst'];
const LEVELS = Array.from({ length: 9 }, (_, index) => `a:lvl${String(index + 1)}pPr`);
const LIST: Rule = ['a:defPPr', ...LEVELS, 'a:extLst'];
const SPPR: Rule = ['a:xfrm', ['a:custGeom', 'a:prstGeom'], FILLS, 'a:ln', EFFECTS, 'a:scene3d', 'a:sp3d', 'a:extLst'];
const BODY: Rule = [one('a:bodyPr'), 'a:lstStyle', some(1, 'a:p')];
const SPACING: Rule = [one('a:spcPct', 'a:spcPts')];
const NON_VISUAL = (properties: string): Rule => [one('p:cNvPr'), one(properties), one('p:nvPr')];
const SCHEME = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'].map((name) => `a:${name}`);
const FONTS: Rule = [one('a:latin'), one('a:ea'), one('a:cs'), any('a:font'), 'a:extLst'];

/** The rules of the schema for the elements the files of the exports are made of. */
const ORDER: Readonly<Record<string, Rule>> = {
  'p:txBody': BODY, 'a:txBody': BODY, 'a:p': ['a:pPr', any('a:r', 'a:br', 'a:fld'), 'a:endParaRPr'], 'a:r': ['a:rPr', one('a:t')], 'a:br': ['a:rPr'],
  'a:rPr': RPR, 'a:endParaRPr': RPR, 'a:defRPr': RPR, 'a:pPr': PPR, 'a:defPPr': PPR, ...Object.fromEntries(LEVELS.map((level) => [level, PPR])),
  'a:lnSpc': SPACING, 'a:spcBef': SPACING, 'a:spcAft': SPACING, 'a:solidFill': [COLOURS],
  'a:lstStyle': LIST, 'p:titleStyle': LIST, 'p:bodyStyle': LIST, 'p:otherStyle': LIST, 'p:notesStyle': LIST, 'p:defaultTextStyle': LIST,
  'a:bodyPr': ['a:prstTxWarp', ['a:noAutofit', 'a:normAutofit', 'a:spAutoFit'], 'a:scene3d', ['a:sp3d', 'a:flatTx'], 'a:extLst'],
  'p:spTree': [one('p:nvGrpSpPr'), one('p:grpSpPr'), any('p:sp', 'p:grpSp', 'p:graphicFrame', 'p:cxnSp', 'p:pic', 'p:contentPart'), 'p:extLst'],
  'p:nvGrpSpPr': NON_VISUAL('p:cNvGrpSpPr'), 'p:nvSpPr': NON_VISUAL('p:cNvSpPr'), 'p:nvPicPr': NON_VISUAL('p:cNvPicPr'), 'p:nvGraphicFramePr': NON_VISUAL('p:cNvGraphicFramePr'),
  'p:cNvGrpSpPr': ['a:grpSpLocks', 'a:extLst'], 'p:cNvSpPr': ['a:spLocks', 'a:extLst'], 'p:cNvPicPr': ['a:picLocks', 'a:extLst'], 'p:cNvGraphicFramePr': ['a:graphicFrameLocks', 'a:extLst'],
  'p:nvPr': ['p:ph', ['a:audioCd', 'a:wavAudioFile', 'a:audioFile', 'a:videoFile', 'a:quickTimeFile'], 'p:custDataLst', 'p:extLst'],
  'p:grpSpPr': ['a:xfrm', FILLS, EFFECTS, 'a:scene3d', 'a:extLst'], 'p:spPr': SPPR, 'a:prstGeom': ['a:avLst'],
  'p:sp': [one('p:nvSpPr'), one('p:spPr'), 'p:style', 'p:txBody', 'p:extLst'], 'p:pic': [one('p:nvPicPr'), one('p:blipFill'), one('p:spPr'), 'p:style', 'p:extLst'],
  'p:graphicFrame': [one('p:nvGraphicFramePr'), one('p:xfrm'), one('a:graphic'), 'p:extLst'], 'a:graphic': [one('a:graphicData')],
  'p:blipFill': ['a:blip', 'a:srcRect', ['a:tile', 'a:stretch']], 'a:stretch': ['a:fillRect'],
  'a:xfrm': ['a:off', 'a:ext', 'a:chOff', 'a:chExt'], 'p:xfrm': ['a:off', 'a:ext'], ...Object.fromEntries(['a:ln', 'a:lnL', 'a:lnR', 'a:lnT', 'a:lnB'].map((name) => [name, LINE])),
  'a:tbl': ['a:tblPr', one('a:tblGrid'), any('a:tr')], 'a:tblGrid': [any('a:gridCol')], 'a:tr': [any('a:tc'), 'a:extLst'], 'a:tc': ['a:txBody', 'a:tcPr', 'a:extLst'],
  'a:tcPr': ['a:lnL', 'a:lnR', 'a:lnT', 'a:lnB', 'a:lnTlToBr', 'a:lnBlToTr', 'a:cell3D', FILLS, 'a:headers', 'a:extLst'],
  'p:cSld': ['p:bg', one('p:spTree'), 'p:custDataLst', 'p:controls', 'p:extLst'], 'p:bg': [one('p:bgPr', 'p:bgRef')], 'p:bgRef': [COLOURS],
  'p:clrMapOvr': [one('a:masterClrMapping', 'a:overrideClrMapping')],
  'p:sld': [one('p:cSld'), 'p:clrMapOvr', 'p:transition', 'p:timing', 'p:extLst'], 'p:notes': [one('p:cSld'), 'p:clrMapOvr', 'p:extLst'],
  'p:sldLayout': [one('p:cSld'), 'p:clrMapOvr', 'p:transition', 'p:timing', 'p:hf', 'p:extLst'],
  'p:sldMaster': [one('p:cSld'), one('p:clrMap'), 'p:sldLayoutIdLst', 'p:transition', 'p:timing', 'p:hf', 'p:txStyles', 'p:extLst'],
  'p:notesMaster': [one('p:cSld'), one('p:clrMap'), 'p:hf', 'p:notesStyle', 'p:extLst'],
  'p:sldLayoutIdLst': [any('p:sldLayoutId')], 'p:txStyles': ['p:titleStyle', 'p:bodyStyle', 'p:otherStyle', 'p:extLst'],
  'p:presentation': ['p:sldMasterIdLst', 'p:notesMasterIdLst', 'p:handoutMasterIdLst', 'p:sldIdLst', 'p:sldSz', one('p:notesSz'), 'p:smartTags', 'p:embeddedFontLst', 'p:custShowLst', 'p:photoAlbum', 'p:custDataLst', 'p:kinsoku', 'p:defaultTextStyle', 'p:modifyVerifier', 'p:extLst'],
  'p:sldMasterIdLst': [any('p:sldMasterId')], 'p:notesMasterIdLst': ['p:notesMasterId'], 'p:sldIdLst': [any('p:sldId')],
  'p:viewPr': ['p:normalViewPr', 'p:slideViewPr', 'p:outlineViewPr', 'p:notesTextViewPr', 'p:sorterViewPr', 'p:notesViewPr', 'p:gridSpacing', 'p:extLst'],
  'a:theme': [one('a:themeElements'), 'a:objectDefaults', 'a:extraClrSchemeLst', 'a:custClrLst', 'a:extLst'],
  'a:themeElements': [one('a:clrScheme'), one('a:fontScheme'), one('a:fmtScheme'), 'a:extLst'],
  'a:clrScheme': [...SCHEME.map((name) => one(name)), 'a:extLst'], ...Object.fromEntries(SCHEME.map((name) => [name, [one(...COLOURS)]])),
  'a:fontScheme': [one('a:majorFont'), one('a:minorFont'), 'a:extLst'], 'a:majorFont': FONTS, 'a:minorFont': FONTS,
  'a:fmtScheme': [one('a:fillStyleLst'), one('a:lnStyleLst'), one('a:effectStyleLst'), one('a:bgFillStyleLst')],
  'a:fillStyleLst': [some(3, ...FILLS)], 'a:bgFillStyleLst': [some(3, ...FILLS)], 'a:lnStyleLst': [some(3, 'a:ln')], 'a:effectStyleLst': [some(3, 'a:effectStyle')],
  'a:effectStyle': [one(...EFFECTS), 'a:scene3d', 'a:sp3d'],
};

/** The elements whose children the schema leaves open (xsd:any): the data of a graphic frame. */
const OPEN = new Set(['a:graphicData']);

/** An element with children the table of order does not know, said as such (the reader cannot tell whether they are in order). */
export const ruleless = (node: Element, part: string): string[] =>
  node.children.length > 0 && ORDER[node.tagName] === undefined && !OPEN.has(node.tagName) ? [`${part}: <${node.tagName}> has children and no rule of order`] : [];

/** The problems of the children of one element against its rule: a child out of place, one too late, a place taken too often, a place required not taken. */
function ruleProblems(node: Element, rule: Rule, part: string): string[] {
  const slots = rule.map(slotOf);
  const names = Array.from(node.children).map((child) => child.tagName);
  const counts = slots.map(() => 0);
  const problems: string[] = [];
  let last = -1;
  for (const name of names) {
    const rank = slots.findIndex((slot) => slot.names.includes(name));
    if (rank < 0) {
      problems.push(`${part}: <${name}> has no place in <${node.tagName}>`);
      continue;
    }
    counts[rank] = (counts[rank] ?? 0) + 1;
    if (rank < last) problems.push(`${part}: <${name}> comes too late in <${node.tagName}> (${names.join(' ')})`);
    else if ((counts[rank] ?? 0) > (slots[rank]?.max ?? 1)) problems.push(`${part}: <${name}> once too often in <${node.tagName}> (${names.join(' ')})`);
    last = Math.max(last, rank);
  }
  slots.forEach((slot, rank) => {
    const count = counts[rank] ?? 0;
    if (count >= slot.min) return;
    problems.push(slot.min === 1 ? `${part}: <${node.tagName}> without <${slot.names.join('|')}>` : `${part}: <${node.tagName}> has ${String(count)} <${slot.names.join('|')}>, ${String(slot.min)} at least`);
  });
  return problems;
}

/** Cause 2, under one element: the children of each element in the order the schema sets, each place taken as often as it allows, those it requires present; an element under it with children and no rule said. */
export function orderProblemsIn(root: Element, part: string): string[] {
  return elementsOf(root).flatMap((node) => {
    const rule = ORDER[node.tagName];
    return [...(node === root ? [] : ruleless(node, part)), ...(rule === undefined ? [] : ruleProblems(node, rule, part))];
  });
}

const SIZES = ['sz', 'kern', 'spc', 'baseline'];
const MARGINS = ['marL', 'marR', 'indent', 'defTabSz', 'lvl'];
const WHOLE: Readonly<Record<string, readonly string[]>> = {
  'a:off': ['x', 'y'], 'a:chOff': ['x', 'y'], 'a:ext': ['cx', 'cy'], 'a:chExt': ['cx', 'cy'], 'p:sldSz': ['cx', 'cy'], 'p:notesSz': ['cx', 'cy'], 'p:gridSpacing': ['cx', 'cy'],
  'a:gridCol': ['w'], 'a:tr': ['h'], ...Object.fromEntries(['a:ln', 'a:lnL', 'a:lnR', 'a:lnT', 'a:lnB'].map((name) => [name, ['w']])),
  'a:rPr': SIZES, 'a:endParaRPr': SIZES, 'a:defRPr': SIZES, 'a:bodyPr': ['lIns', 'tIns', 'rIns', 'bIns'],
  'a:tcPr': ['marL', 'marR', 'marT', 'marB'], 'a:pPr': MARGINS, ...Object.fromEntries(LEVELS.map((level) => [level, MARGINS])), 'a:spcPts': ['val'],
  'p:cNvPr': ['id'], 'p:sldId': ['id'], 'p:sldMasterId': ['id'], 'p:sldLayoutId': ['id'],
};
/** The attributes the schema keeps from below zero: a size, a width, an identifier, a kerning, a margin, a tab, a level, a spacing in points. */
const NON_NEGATIVE = new Set(['cx', 'cy', 'w', 'h', 'id', 'kern', 'marL', 'marR', 'marT', 'marB', 'defTabSz', 'lvl', 'val']);

/** Cause 3, under one element: every coordinate, size and identifier a whole number, those the schema keeps from below zero never negative, a size of text within 1 and 4000 points. */
export function coordinateProblemsIn(root: Element, part: string): string[] {
  const problems: string[] = [];
  for (const node of elementsOf(root)) {
    for (const key of WHOLE[node.tagName] ?? []) {
      const value = node.getAttribute(key);
      if (value === null) continue;
      const written = `${part}: <${node.tagName} ${key}="${value}">`;
      if (!/^-?\d+$/.test(value)) problems.push(written);
      else if (NON_NEGATIVE.has(key) && Number(value) < 0) problems.push(`${written} negative`);
      else if (key === 'sz' && (Number(value) < 100 || Number(value) > 400000)) problems.push(`${written} out of 100 to 400000`);
    }
  }
  return problems;
}
