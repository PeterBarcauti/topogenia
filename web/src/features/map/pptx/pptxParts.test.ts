// pptxParts.test.ts
// The parts of a PowerPoint file (decision 157): every part named in the content types and every relation resolved, the notes master with its theme and each notes page linked to its slide and back, a font of the theme for each East Asian script of its table and the same table for every file, no run nor end of paragraph that names a font, the product as creator and last editor with no date nor account.

import fonts from './themeFonts.json';
import { LOOK_TOKENS, lookOf, packageParts, type PptxDeck, type PptxPictures } from './pptxParts.ts';
import type { PptxParagraph } from './pptxXml.ts';
import { PRODUCT_NAME } from '../../../shared/i18n/i18n.ts';
import {
  ONE_PIXEL_PNG, TEST_LOOK, charterColour, elementsOf, nameOf, notesProblems, packageOf, relsOf, shapesOf, slidesOf, structureProblems, testDeck, typeOf, type PptxPackage,
} from '../../../test/pptx.ts';

const encoder = new TextEncoder();
const packageFrom = (deck: PptxDeck, pictures: PptxPictures): PptxPackage =>
  packageOf(Object.fromEntries(packageParts(deck, pictures).map((part) => [part.name, typeof part.content === 'string' ? encoder.encode(part.content) : part.content])));
const tagged = (root: Element, ...names: string[]): Element[] => elementsOf(root).filter((node) => names.includes(node.tagName));
const one = (text: string, language: string): PptxParagraph => ({ portions: [{ text, language }] });

/** A deck of every kind of slide: the title with its notes, a stop with notes, a stop without, the table, the summary; in the languages given. */
function fullDeck(shown = 'ja', ui = 'fr'): { readonly deck: PptxDeck; readonly pictures: PptxPictures } {
  const { deck } = testDeck();
  const [stop, table] = deck.slides;
  if (stop?.kind !== 'stop' || table === undefined) throw new Error('the deck of the tests changed');
  return {
    deck: {
      ...deck, classification: { text: 'Classification : Interne', language: ui },
      slides: [
        { kind: 'title', title: [one('CONGES - 申請の流れ', shown)], subtitle: [one('CONGES', ui)], notes: [one('この流れを説明します。', shown)] },
        stop,
        { kind: 'stop', title: [one('承認', shown)], description: 'Étape 承認. Classification : Interne' },
        table,
        { kind: 'text', title: [one('Bilan', ui)], text: [one('以上です。', shown)], notes: [one('以上です。', shown)] },
      ],
    },
    pictures: { badge: ONE_PIXEL_PNG, stops: [ONE_PIXEL_PNG, ONE_PIXEL_PNG] },
  };
}

describe('the parts and their links (decision 157, point 2)', () => {
  it('names every part in the content types and resolves every relation', () => {
    const { deck, pictures } = fullDeck();
    const parts = packageParts(deck, pictures);
    expect(parts[0]?.name).toBe('[Content_Types].xml');
    const pkg = packageFrom(deck, pictures);
    expect(structureProblems(pkg)).toEqual([]);
    const type = typeOf(pkg);
    expect(Object.keys(pkg.parts).filter((name) => name !== '[Content_Types].xml' && !name.endsWith('.rels') && type(name) === undefined)).toEqual([]);
    expect(slidesOf(pkg).map((slide) => slide.part)).toEqual([1, 2, 3, 4, 5].map((number) => `ppt/slides/slide${String(number)}.xml`));
    expect(Object.keys(pkg.parts).filter((name) => name.startsWith('ppt/media/')).sort()).toEqual(['ppt/media/badge.png', 'ppt/media/image2.png', 'ppt/media/image3.png']);
    const targets = [1, 2, 3, 4, 5].map((number) => Object.values(relsOf(pkg, `ppt/slides/slide${String(number)}.xml`)).filter((rel) => rel.type === 'image').map((rel) => rel.target));
    expect(targets).toEqual([['ppt/media/badge.png'], ['ppt/media/image2.png'], ['ppt/media/image3.png'], ['ppt/media/badge.png'], ['ppt/media/badge.png']]);
    expect(type('ppt/theme/theme1.xml')).toBe('application/vnd.openxmlformats-officedocument.theme+xml');
    expect(type('ppt/media/badge.png')).toBe('image/png');
  });

  it('declares the notes master with its theme and links each notes page to its slide and back', () => {
    const pkg = packageFrom(fullDeck().deck, fullDeck().pictures);
    expect(notesProblems(pkg)).toEqual([]);
    const master = tagged(pkg.xml('ppt/presentation.xml'), 'p:notesMasterId')[0]?.getAttribute('r:id') ?? '';
    expect(relsOf(pkg, 'ppt/presentation.xml')[master]).toEqual({ type: 'notesMaster', target: 'ppt/notesMasters/notesMaster1.xml' });
    expect(Object.values(relsOf(pkg, 'ppt/notesMasters/notesMaster1.xml'))).toEqual([{ type: 'theme', target: 'ppt/theme/theme2.xml' }]);
    const notesOf = (slide: number) => Object.values(relsOf(pkg, `ppt/slides/slide${String(slide)}.xml`)).filter((rel) => rel.type === 'notesSlide').map((rel) => rel.target);
    expect([1, 2, 3, 4, 5].map(notesOf)).toEqual([['ppt/notesSlides/notesSlide1.xml'], ['ppt/notesSlides/notesSlide2.xml'], [], [], ['ppt/notesSlides/notesSlide3.xml']]);
    const back = [1, 2, 3].map((page) => Object.values(relsOf(pkg, `ppt/notesSlides/notesSlide${String(page)}.xml`)).map((rel) => `${rel.type} ${String(rel.target)}`));
    expect(back).toEqual([1, 2, 5].map((slide) => ['notesMaster ppt/notesMasters/notesMaster1.xml', `slide ppt/slides/slide${String(slide)}.xml`]));
  });
});

describe('the fonts of the theme (decision 157, point 7)', () => {
  const SCRIPTS = Object.entries(fonts.scripts);

  it('gives the theme a font for each East Asian script of its table, the same for every file', () => {
    expect(SCRIPTS.map(([script]) => script).sort()).toEqual(['Hang', 'Hans', 'Hant', 'Jpan']);
    expect(SCRIPTS.filter(([, face]) => face.trim() === '' || face !== face.trim())).toEqual([]);
    const japanese = packageFrom(fullDeck('ja', 'fr').deck, fullDeck().pictures);
    for (const theme of ['ppt/theme/theme1.xml', 'ppt/theme/theme2.xml']) {
      const sets = tagged(japanese.xml(theme), 'a:majorFont', 'a:minorFont');
      expect(sets.map((set) => tagged(set, 'a:font').map((font) => [font.getAttribute('script'), font.getAttribute('typeface')]))).toEqual([SCRIPTS, SCRIPTS]);
    }
    const chinese = packageFrom(fullDeck('zh', 'ja').deck, fullDeck().pictures);
    const english = packageFrom(fullDeck('en', 'en').deck, fullDeck().pictures);
    for (const theme of ['ppt/theme/theme1.xml', 'ppt/theme/theme2.xml']) {
      expect([chinese.parts[theme], english.parts[theme]]).toEqual([japanese.parts[theme], japanese.parts[theme]]);
    }
  });

  it('leaves the East Asian font of the theme empty before its scripts, and no run nor end of paragraph names a font', () => {
    const pkg = packageFrom(fullDeck().deck, fullDeck().pictures);
    for (const theme of ['ppt/theme/theme1.xml', 'ppt/theme/theme2.xml']) {
      for (const set of tagged(pkg.xml(theme), 'a:majorFont', 'a:minorFont')) {
        expect(Array.from(set.children).map((child) => child.tagName)).toEqual(['a:latin', 'a:ea', 'a:cs', 'a:font', 'a:font', 'a:font', 'a:font']);
        expect(tagged(set, 'a:ea', 'a:cs').map((font) => font.getAttribute('typeface'))).toEqual(['', '']);
      }
    }
    const texts = Object.keys(pkg.parts).filter((name) => /^ppt\/(slides|slideLayouts|slideMasters|notesSlides|notesMasters)\/[^/]+\.xml$/.test(name) || name === 'ppt/presentation.xml');
    const runs = texts.flatMap((name) => tagged(pkg.xml(name), 'a:rPr', 'a:endParaRPr'));
    expect(runs.length).toBeGreaterThan(30);
    expect(runs.flatMap((node) => tagged(node, 'a:latin', 'a:ea', 'a:cs', 'a:sym'))).toEqual([]);
    const defaults = texts.flatMap((name) => tagged(pkg.xml(name), 'a:defRPr').flatMap((node) => tagged(node, 'a:latin', 'a:ea', 'a:cs')));
    expect(defaults.length).toBeGreaterThan(0);
    expect([...new Set(defaults.map((font) => font.getAttribute('typeface')))].sort()).toEqual(['+mj-cs', '+mj-ea', '+mj-lt', '+mn-cs', '+mn-ea', '+mn-lt']);
  });
});

describe('the properties of the file (decision 157, point 5)', () => {
  it('names the product as creator and last editor, with no date nor account', () => {
    const { deck, pictures } = fullDeck();
    const pkg = packageFrom(deck, pictures);
    const core = pkg.xml('docProps/core.xml');
    expect(Array.from(core.children).map((child) => [child.tagName, child.textContent])).toEqual([['dc:title', deck.title], ['dc:creator', PRODUCT_NAME], ['cp:lastModifiedBy', PRODUCT_NAME]]);
    const app = pkg.xml('docProps/app.xml');
    expect(Array.from(app.children).map((child) => [child.tagName, child.textContent])).toEqual([['Application', PRODUCT_NAME], ['Slides', '5'], ['Notes', '3']]);
    const properties = ['docProps/core.xml', 'docProps/app.xml'].map((name) => new TextDecoder().decode(pkg.parts[name])).join('');
    expect(properties).not.toMatch(/\d{4}-\d{2}-\d{2}|dcterms:created|dcterms:modified|cp:revision|<Company|<Manager|<Template|<TotalTime/);
    expect(PRODUCT_NAME).not.toBe('');
  });
});

describe('the colours of the file (spec 9.2: the charter, no colour written in the code)', () => {
  /** The colour of each slot of the colour scheme of a theme: its colour of the charter, or the colour of the system it falls back to. */
  const schemeOf = (pkg: PptxPackage, theme: string) => Object.fromEntries(Array.from(tagged(pkg.xml(theme), 'a:clrScheme')[0]?.children ?? [])
    .map((slot) => [slot.tagName.slice(2), slot.children[0]?.getAttribute('val') ?? null]));
  const coloursIn = (pkg: PptxPackage): (string | null)[] => Object.keys(pkg.parts).filter((name) => name.endsWith('.xml')).flatMap((name) => tagged(pkg.xml(name), 'a:srgbClr').map((node) => node.getAttribute('val')));
  const fillOf = (node: Element | undefined): string | null => (node === undefined ? null : tagged(node, 'a:srgbClr')[0]?.getAttribute('val') ?? null);
  it('reads every colour of a file in a token of the charter', () => {
    expect(Object.keys(TEST_LOOK).sort()).toEqual(Object.keys(LOOK_TOKENS).sort());
    expect(Object.entries(TEST_LOOK).filter(([, value]) => !/^[0-9A-F]{6}$/.test(value))).toEqual([]);
    // Read as the export reads them, each token by its name: the colours of the charter.
    expect(lookOf((name) => `#${charterColour(name) ?? ''}`)).toEqual(TEST_LOOK);
  });

  it('stops on a token of the charter that cannot be read, naming it, and never writes a colour of the system in its place (second reader of 10.5, point 2)', () => {
    for (const [key, name] of Object.entries(LOOK_TOKENS)) {
      const read = (missing: string) => (token: string) => (token === name ? missing : `#${charterColour(token) ?? ''}`);
      for (const missing of ['', 'var(--nowhere)', 'transparent']) expect(() => lookOf(read(missing))).toThrow(`a colour of the charter that cannot be read: ${name}`);
      const { deck, pictures } = fullDeck();
      expect(() => packageParts({ ...deck, look: { ...TEST_LOOK, [key]: '' } }, pictures)).toThrow('a colour that is not six hexadecimal digits');
    }
  });

  it('draws the classification, the table and the theme in the colours of the look, and in none of its own', () => {
    const { deck, pictures } = fullDeck();
    const pkg = packageFrom({ ...deck, look: TEST_LOOK }, pictures);
    const look = new Set(Object.values(TEST_LOOK));
    expect(coloursIn(pkg).filter((value) => value === null || !look.has(value))).toEqual([]);
    // The classification of each slide in the grey of the charter.
    const slides = slidesOf(pkg).map((slide) => shapesOf(pkg.xml(slide.part)));
    const classification = slides.map((shapes) => shapes.find((shape) => nameOf(shape).name === 'Classification'));
    expect(classification.map((shape) => (shape === undefined ? null : fillOf(tagged(shape, 'a:rPr')[0])))).toEqual(Array(5).fill(TEST_LOOK.muted));
    // The lines of the table in the borders of the charter, its headers on the ground of the headers of a table, its other cells unfilled.
    const cells = tagged(pkg.xml('ppt/slides/slide4.xml'), 'a:tcPr');
    expect([...new Set(cells.flatMap((cell) => tagged(cell, 'a:lnL', 'a:lnR', 'a:lnT', 'a:lnB').map(fillOf)))]).toEqual([TEST_LOOK.line]);
    expect(cells.map((cell) => Array.from(cell.children).at(-1)).map((fill) => (fill?.tagName === 'a:noFill' ? 'none' : fillOf(fill))))
      .toEqual([...Array.from({ length: 4 }, () => TEST_LOOK.header), ...Array.from({ length: 4 }, () => 'none')]);
    const scheme = {
      dk1: 'windowText', lt1: 'window', dk2: TEST_LOOK.text, lt2: TEST_LOOK.ground, accent1: TEST_LOOK.accent, accent2: TEST_LOOK.series1, accent3: TEST_LOOK.series2,
      accent4: TEST_LOOK.series3, accent5: TEST_LOOK.series4, accent6: TEST_LOOK.series5, hlink: TEST_LOOK.accent, folHlink: TEST_LOOK.visited,
    };
    expect(['ppt/theme/theme1.xml', 'ppt/theme/theme2.xml'].map((theme) => schemeOf(pkg, theme))).toEqual([scheme, scheme]);
  });
});

describe('the edge cases of a deck (audit 10.2, MIN-3 and MIN-4)', () => {
  it('refuses an image whose first chunk is not the header of a PNG', () => {
    const { deck, pictures } = fullDeck();
    const broken = Uint8Array.from(ONE_PIXEL_PNG);
    broken.set([0x49, 0x48, 0x44, 0x53], 12);
    expect(() => packageParts(deck, { ...pictures, stops: [ONE_PIXEL_PNG, broken] })).toThrow('an image that is not a PNG');
    expect(() => packageParts(deck, { ...pictures, badge: broken })).toThrow('an image that is not a PNG');
  });

  it('refuses a table without a column, and writes the title of the file on one line', () => {
    const { deck, pictures } = fullDeck();
    const empty = deck.slides.map((slide) => (slide.kind === 'table' ? { ...slide, table: { columns: [], rows: [] } } : slide));
    expect(() => packageParts({ ...deck, slides: empty }, pictures)).toThrow();
    const pkg = packageFrom({ ...deck, title: 'CONGES\u000B- 申請の流れ\r\nfin' }, pictures);
    expect(tagged(pkg.xml('docProps/core.xml'), 'dc:title')[0]?.textContent).toBe('CONGES - 申請の流れ fin');
  });
});
