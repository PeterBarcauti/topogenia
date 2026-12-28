// pptxReader.test.ts
// The strict reader of the tests on its witnesses (audit of task 10.2): a place of the schema taken twice, a choice taken twice, a child the schema requires missing, the theme, the non-visual properties, the fill of a picture, the styles of the master and the view out of their order, an element with children and no rule; a relation or a content type written twice; the identifiers of the shapes of every part, of the slides, of the master and of its layouts; a size of text, an identifier and a spacing out of their range. Each witness is the package of the tests changed in one place, and only its check falls.

import { unzipSync } from 'fflate';
import { writePptx } from '../features/map/pptx/pptxPackage.ts';
import { TEST_CLASSIFICATION, coordinateProblems, orderProblems, packageOf, readingProblems, structureProblems, testDeck, titleProblems, type PptxPackage } from './pptx.ts';

const { deck, pictures } = testDeck();
let parts: Record<string, Uint8Array> = {};
beforeAll(async () => {
  parts = unzipSync(await writePptx(deck, pictures));
});

/** The package of the tests with one part changed; a change that changes nothing is an error of the test. */
function changed(name: string, change: (xml: string) => string): PptxPackage {
  const before = new TextDecoder().decode(parts[name]);
  const after = change(before);
  if (after === before) throw new Error(`the witness changed nothing in ${name}`);
  return packageOf({ ...parts, [name]: new TextEncoder().encode(after) });
}

const checks = { structure: structureProblems, order: orderProblems, coordinates: coordinateProblems };
/** The problems of each check on a package, the checks that hold left out. */
const problemsOf = (pkg: PptxPackage): Record<string, string[]> =>
  Object.fromEntries(Object.entries(checks).map(([name, check]): [string, string[]] => [name, check(pkg)]).filter(([, found]) => found.length > 0));

const SLIDE = 'ppt/slides/slide1.xml';
const TABLE = 'ppt/slides/slide2.xml';
const THEME = 'ppt/theme/theme1.xml';

describe('the package of the tests holds every check', () => {
  it('has no problem of structure, of order or of coordinates', () => {
    expect(problemsOf(packageOf(parts))).toEqual({});
  });
});

describe('the cardinality and the choices of the schema (audit 10.2, MAJ-1, 1)', () => {
  it('sees a place taken twice, a choice taken twice, and a child the schema requires missing', () => {
    const run = /<a:r><a:rPr ([^>]*?)\/>/;
    const witnesses: [PptxPackage, string[]][] = [
      // EG_FillProperties is one choice: no fill, then a fill.
      [changed(SLIDE, (xml) => xml.replace(/<a:rPr ([^>]*?)><a:solidFill>/, '<a:rPr $1><a:noFill/><a:solidFill>')),
        [`${SLIDE}: <a:solidFill> once too often in <a:rPr> (a:noFill a:solidFill)`]],
      [changed(SLIDE, (xml) => xml.replace('<a:p><a:r>', '<a:p><a:pPr/><a:pPr/><a:r>')), [`${SLIDE}: <a:pPr> once too often in <a:p> (a:pPr a:pPr a:r a:endParaRPr)`]],
      [changed(SLIDE, (xml) => xml.replace(/(<a:endParaRPr [^>]*\/>)(<\/a:p>)/, '$1$1$2')), [`${SLIDE}: <a:endParaRPr> once too often in <a:p> (a:r a:endParaRPr a:endParaRPr)`]],
      [changed(SLIDE, (xml) => xml.replace(run, '<a:r><a:rPr $1/><a:rPr $1/>')), [`${SLIDE}: <a:rPr> once too often in <a:r> (a:rPr a:rPr a:t)`]],
      [changed(SLIDE, (xml) => xml.replace(/<a:t>([^<]*)<\/a:t><\/a:r>/, '<a:t>$1</a:t><a:t>$1</a:t></a:r>')), [`${SLIDE}: <a:t> once too often in <a:r> (a:rPr a:t a:t)`]],
      [changed(TABLE, (xml) => xml.replace(/<a:tblGrid>.*?<\/a:tblGrid>/, '')), [`${TABLE}: <a:tbl> without <a:tblGrid>`]],
      [changed('ppt/presentation.xml', (xml) => xml.replace(/<p:notesSz [^>]*\/>/, '')), ['ppt/presentation.xml: <p:presentation> without <p:notesSz>']],
      [changed('ppt/slideMasters/slideMaster1.xml', (xml) => xml.replace(/<p:clrMap [^>]*\/>/, '')), ['ppt/slideMasters/slideMaster1.xml: <p:sldMaster> without <p:clrMap>']],
      [changed('ppt/notesMasters/notesMaster1.xml', (xml) => xml.replace(/<p:clrMap [^>]*\/>/, '')), ['ppt/notesMasters/notesMaster1.xml: <p:notesMaster> without <p:clrMap>']],
      [changed(SLIDE, (xml) => xml.replace(/<p:clrMapOvr>.*?<\/p:clrMapOvr>/, '<p:clrMapOvr></p:clrMapOvr>')), [`${SLIDE}: <p:clrMapOvr> without <a:masterClrMapping|a:overrideClrMapping>`]],
    ];
    expect(witnesses.map(([pkg]) => problemsOf(pkg))).toEqual(witnesses.map(([, order]) => ({ order })));
  });

  it('sees the cardinality on a part without its spTree, the spTree being required', () => {
    const pkg = changed('ppt/slideLayouts/slideLayout2.xml', (xml) => xml.replace(/<p:spTree>.*<\/p:spTree>/, ''));
    expect(orderProblems(pkg)).toEqual(['ppt/slideLayouts/slideLayout2.xml: <p:cSld> without <p:spTree>']);
  });
});

describe('the elements the table of order did not cover (audit 10.2, MAJ-1, 2)', () => {
  it('reads the theme, the non-visual properties, the fill of a picture, the styles of the master and the view in their order', () => {
    const witnesses: [PptxPackage, string[]][] = [
      [changed(THEME, (xml) => xml.replace(/(<a:clrScheme .*?<\/a:clrScheme>)(<a:fontScheme .*?<\/a:fontScheme>)/, '$2$1')),
        [`${THEME}: <a:clrScheme> comes too late in <a:themeElements> (a:fontScheme a:clrScheme a:fmtScheme)`]],
      [changed(THEME, (xml) => xml.replace(/<a:hlink>.*?<\/a:hlink>/, '')), [`${THEME}: <a:clrScheme> without <a:hlink>`]],
      [changed(THEME, (xml) => xml.replace(/<a:themeElements>/, '<a:objectDefaults/><a:themeElements>').replace(/<\/a:themeElements><a:objectDefaults\/>/, '</a:themeElements>')),
        [`${THEME}: <a:themeElements> comes too late in <a:theme> (a:objectDefaults a:themeElements a:extraClrSchemeLst)`]],
      [changed(THEME, (xml) => xml.replace(/<a:fillStyleLst>(<a:solidFill>.*?<\/a:solidFill>)\1\1<\/a:fillStyleLst>/, '<a:fillStyleLst>$1$1</a:fillStyleLst>')),
        [`${THEME}: <a:fillStyleLst> has 2 <a:noFill|a:solidFill|a:gradFill|a:blipFill|a:pattFill|a:grpFill>, 3 at least`]],
      [changed(THEME, (xml) => xml.replace(/<a:majorFont><a:latin ([^>]*)\/><a:ea ([^>]*)\/>/, '<a:majorFont><a:ea $2/><a:latin $1/>')),
        [`${THEME}: <a:latin> comes too late in <a:majorFont> (a:ea a:latin a:cs a:font a:font a:font a:font)`]],
      [changed(SLIDE, (xml) => xml.replace(/<p:nvPicPr>(<p:cNvPr [^>]*\/>)(<p:cNvPicPr>.*?<\/p:cNvPicPr>)/, '<p:nvPicPr>$2$1')),
        [`${SLIDE}: <p:cNvPr> comes too late in <p:nvPicPr> (p:cNvPicPr p:cNvPr p:nvPr)`]],
      [changed(SLIDE, (xml) => xml.replace(/<p:nvSpPr>(<p:cNvPr [^>]*\/>)/, '<p:nvSpPr>')), [`${SLIDE}: <p:nvSpPr> without <p:cNvPr>`]],
      [changed(TABLE, (xml) => xml.replace(/<p:cNvGraphicFramePr>(.*?)<\/p:cNvGraphicFramePr>/, '<p:cNvGraphicFramePr>$1$1</p:cNvGraphicFramePr>')),
        [`${TABLE}: <a:graphicFrameLocks> once too often in <p:cNvGraphicFramePr> (a:graphicFrameLocks a:graphicFrameLocks)`]],
      [changed(SLIDE, (xml) => xml.replace(/<p:blipFill>(<a:blip [^>]*\/>)(<a:stretch>.*?<\/a:stretch>)/, '<p:blipFill>$2$1')),
        [`${SLIDE}: <a:blip> comes too late in <p:blipFill> (a:stretch a:blip)`]],
      [changed('ppt/slideMasters/slideMaster1.xml', (xml) => xml.replace(/(<p:titleStyle>.*?<\/p:titleStyle>)(<p:bodyStyle>.*?<\/p:bodyStyle>)/, '$2$1')),
        ['ppt/slideMasters/slideMaster1.xml: <p:titleStyle> comes too late in <p:txStyles> (p:bodyStyle p:titleStyle p:otherStyle)']],
      [changed('ppt/viewProps.xml', (xml) => xml.replace(/(<p:gridSpacing [^>]*\/>)/, '$1$1')), ['ppt/viewProps.xml: <p:gridSpacing> once too often in <p:viewPr> (p:gridSpacing p:gridSpacing)']],
      // An element with children the table does not know: its order is not read, so the reader says it.
      [changed(SLIDE, (xml) => xml.replace('<a:avLst/>', '<a:avLst><a:gd name="adj" fmla="val 0"/></a:avLst>')), [`${SLIDE}: <a:avLst> has children and no rule of order`]],
    ];
    expect(witnesses.map(([pkg]) => problemsOf(pkg))).toEqual(witnesses.map(([, order]) => ({ order })));
  });
});

describe('the relations and the content types written twice (audit 10.2, MAJ-1, 3)', () => {
  it('sees an identifier of relation, a default and an override written twice', () => {
    const relations = 'ppt/slides/_rels/slide1.xml.rels';
    const witnesses: [PptxPackage, string[]][] = [
      [changed(relations, (xml) => xml.replace(/(<Relationship Id="rId1" [^>]*\/>)/, '$1$1')), [`${relations}: identifier rId1 written twice`]],
      [changed('[Content_Types].xml', (xml) => xml.replace(/(<Default Extension=")png(" [^>]*\/>)/, '$1png$2$1PNG$2')), ['[Content_Types].xml: <Default Extension="PNG"> written twice']],
      [changed('[Content_Types].xml', (xml) => xml.replace(/(<Override PartName="\/ppt\/slides\/slide1\.xml" [^>]*\/>)/, '$1$1')),
        ['[Content_Types].xml: <Override PartName="/ppt/slides/slide1.xml"> written twice']],
    ];
    expect(witnesses.map(([pkg]) => problemsOf(pkg))).toEqual(witnesses.map(([, structure]) => ({ structure })));
  });
});

describe('the identifiers outside the slides (audit 10.2, MAJ-1, 4)', () => {
  it('sees a shape identifier written twice in the master, a layout, the notes master and a notes page', () => {
    const doubled = (name: string): [PptxPackage, string[]] => [changed(name, (xml) => xml.replace(/<p:cNvPr id="3"/, '<p:cNvPr id="2"')), [`${name}: identifiers of shapes written twice`]];
    const witnesses = ['ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/notesMasters/notesMaster1.xml', 'ppt/notesSlides/notesSlide1.xml'].map(doubled);
    expect(witnesses.map(([pkg]) => problemsOf(pkg))).toEqual(witnesses.map(([, structure]) => ({ structure })));
  });

  it('bounds the identifiers of the slides, of the master and of its layouts, and keeps them apart', () => {
    const presentation = 'ppt/presentation.xml';
    const master = 'ppt/slideMasters/slideMaster1.xml';
    const witnesses: [PptxPackage, string[]][] = [
      [changed(presentation, (xml) => xml.replace(/<p:sldId id="256"/, '<p:sldId id="2147483648"')), ['identifiers of the slides wrong']],
      [changed(presentation, (xml) => xml.replace(/<p:sldMasterId id="2147483648"/, '<p:sldMasterId id="2147483647"')), ['identifiers of the master and its layouts wrong']],
      [changed(presentation, (xml) => xml.replace(/<p:sldMasterId id="2147483648"/, '<p:sldMasterId id="4294967296"')), ['identifiers of the master and its layouts wrong']],
      [changed(master, (xml) => xml.replace(/<p:sldLayoutId id="2147483650"/, '<p:sldLayoutId id="2147483648"')), ['identifiers of the master and its layouts wrong']],
      [changed(master, (xml) => xml.replace(/<p:sldLayoutId id="2147483650"/, '<p:sldLayoutId id="2147483649"')), ['identifiers of the master and its layouts wrong']],
    ];
    expect(witnesses.map(([pkg]) => problemsOf(pkg))).toEqual(witnesses.map(([, structure]) => ({ structure })));
  });
});

describe('the order of reading of a slide (audit 10.5, MAJ-1)', () => {
  /** A slide with one of its shapes moved in its tree: to the end, or before the shape of a name. */
  const moved = (part: string, name: string, before: string | null) => changed(part, (xml) => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const tree = doc.getElementsByTagName('p:spTree')[0];
    const shapes = Array.from(tree?.children ?? []).filter((node) => ['p:sp', 'p:pic', 'p:graphicFrame'].includes(node.tagName));
    const named = (wanted: string) => shapes.find((shape) => shape.getElementsByTagName('p:cNvPr')[0]?.getAttribute('name') === wanted) ?? null;
    tree?.insertBefore(named(name) ?? doc.createElement('nothing'), before === null ? null : named(before));
    return new XMLSerializer().serializeToString(doc);
  });

  it('reads the title first and the classification after the content, on every slide', () => {
    expect(readingProblems(packageOf(parts), TEST_CLASSIFICATION.text)).toEqual([]);
    const witnesses: [PptxPackage, string[]][] = [
      [moved(SLIDE, 'Title', 'Text'), ['slide 1: its title not read first']],
      [moved(SLIDE, 'Title', null), ['slide 1: its title not read first', 'slide 1: the classification read before the content']],
      [moved(SLIDE, 'Classification', 'Text'), ['slide 1: the classification read before the content']],
      [moved(TABLE, 'Classification badge', 'Table'), ['slide 2: the classification read before the content']],
      // The content between the title and the classification (audit 10.6, MIN-1): the text before the picture of a stop.
      [moved(SLIDE, 'Text', 'Picture'), ['slide 1: "Text" read before "Picture"']],
    ];
    expect(witnesses.map(([pkg]) => [readingProblems(pkg, TEST_CLASSIFICATION.text), problemsOf(pkg)])).toEqual(witnesses.map(([, reading]) => [reading, {}]));
  });
});

describe('the ranges of a size, an identifier and a spacing (audit 10.2, MIN-1 and MIN-2)', () => {
  it('sees a size of text out of 1 to 4000 points, a negative identifier or margin, and a spacing of the grid not whole', () => {
    const witnesses: [PptxPackage, string[]][] = [
      [changed(SLIDE, (xml) => xml.replace(/<a:rPr lang="([^"]*)" sz="1600"/, '<a:rPr lang="$1" sz="99"')), [`${SLIDE}: <a:rPr sz="99"> out of 100 to 400000`]],
      [changed(SLIDE, (xml) => xml.replace(/<a:rPr lang="([^"]*)" sz="1600"/, '<a:rPr lang="$1" sz="400001"')), [`${SLIDE}: <a:rPr sz="400001"> out of 100 to 400000`]],
      [changed(SLIDE, (xml) => xml.replace(/<p:cNvPr id="3"/, '<p:cNvPr id="-3"')), [`${SLIDE}: <p:cNvPr id="-3"> negative`]],
      [changed(TABLE, (xml) => xml.replace(/<a:tcPr marL="91440"/, '<a:tcPr marL="-91440"')), [`${TABLE}: <a:tcPr marL="-91440"> negative`]],
      [changed('ppt/viewProps.xml', (xml) => xml.replace(/<p:gridSpacing cx="76200"/, '<p:gridSpacing cx="76200.5"')), ['ppt/viewProps.xml: <p:gridSpacing cx="76200.5">']],
    ];
    expect(witnesses.map(([pkg]) => problemsOf(pkg))).toEqual(witnesses.map(([, coordinates]) => ({ coordinates })));
  });
});

describe('the titles of the slides (decision 158, amendment of 20/12/2026)', () => {
  it('sees two non-blank slides of a file with the same title, and none in a file whose titles differ', () => {
    expect(titleProblems(packageOf(parts))).toEqual([]);
    const same = changed(TABLE, (xml) => xml.replace('Avant et après', '申請の受付'));
    expect(titleProblems(same)).toEqual(['slides 1 and 2: the same title "申請の受付"']);
    // A blank title is not a title: two slides without one are not twins.
    const blank = (xml: string) => xml.replace(/(<p:ph type="title"\/>[\s\S]*?<a:t>)[^<]*(<\/a:t>)/, '$1$2');
    expect(titleProblems(packageOf({ ...parts, [SLIDE]: new TextEncoder().encode(blank(new TextDecoder().decode(parts[SLIDE]))), [TABLE]: new TextEncoder().encode(blank(new TextDecoder().decode(parts[TABLE]))) }))).toEqual([]);
  });
});
