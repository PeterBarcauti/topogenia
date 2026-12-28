// pptxPackage.test.ts
// The file of a deck (decision 157): stopped without a classification, or with one of blanks, or on a portion without a language, and no package; the XML deflated and the PNG stored as they are; the same bytes twice, every entry dated 1 January 1980; nothing of fflate but zipSync, loaded on demand, no worker; the package read back by the strict reader of the tests without an error, and each known cause of a repair seen by that reader on its witness.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { writePptx } from './pptxPackage.ts';
import type { PptxDeck } from './pptxParts.ts';
import {
  ONE_PIXEL_PNG, PASSAGE, TEST_CLASSIFICATION, TRAPPED, coordinateProblems, characterProblems, expectedLanguages, fontProblems, languageProblems, nameOf,
  notesProblems, orderProblems, packageOf, pptxProblems, readPptx, shapeText, shapesOf, structureProblems, testDeck, weightOf, zipEntriesOf,
} from '../../../test/pptx.ts';

// The zip of fflate watched, the real one doing the work: a refusal never reaches it.
vi.mock('fflate', async (importOriginal) => {
  const real = await importOriginal<typeof import('fflate')>();
  return { ...real, zipSync: vi.fn(real.zipSync) };
});

const zip = vi.mocked(zipSync);
beforeEach(() => {
  zip.mockClear();
});

const { deck, pictures } = testDeck();
const withSlides = (slides: PptxDeck['slides']): PptxDeck => ({ ...deck, slides });
const [stop, table] = deck.slides;
if (stop?.kind !== 'stop' || table?.kind !== 'table') throw new Error('the deck of the tests changed');

describe('the refusals of the writing (decision 157, point 9)', () => {
  it('stops without a classification, or with one of blanks, and writes no package', async () => {
    const texts: unknown[] = ['', '   ', '\u3000\t', undefined, null];
    for (const text of texts) {
      const classification = { ...TEST_CLASSIFICATION, text } as unknown as PptxDeck['classification'];
      await expect(writePptx({ ...deck, classification }, pictures)).rejects.toThrow(/classification/);
    }
    await expect(writePptx({ ...deck, classification: undefined } as unknown as PptxDeck, pictures)).rejects.toThrow(/classification/);
    expect(zip).not.toHaveBeenCalled();
    await writePptx(deck, pictures);
    expect(zip).toHaveBeenCalledTimes(1);
  });

  it('stops on a portion without a language and writes no package', async () => {
    const without = (language: unknown) => ({ portions: [{ text: '受付', language }] }) as unknown as PptxDeck['slides'][number]['title'][number];
    const decks: PptxDeck[] = [undefined, ''].flatMap((language) => [
      withSlides([{ ...stop, title: [without(language)] }, table]),
      withSlides([{ ...stop, notes: [...(stop.notes ?? []), without(language)] }, table]),
      withSlides([stop, { ...table, table: { ...table.table, rows: [...table.table.rows, [[without(language)], [without(language)], [without(language)], [without(language)]]] } }]),
      { ...deck, classification: { text: TEST_CLASSIFICATION.text, language } as unknown as PptxDeck['classification'] },
    ]);
    for (const each of decks) await expect(writePptx(each, pictures)).rejects.toThrow(/language/);
    expect(zip).not.toHaveBeenCalled();
  });
});

describe('the archive (decision 157, point 4)', () => {
  it('compresses the XML and stores the PNG as they are', async () => {
    const entries = zipEntriesOf(await writePptx(deck, pictures));
    expect(entries[0]?.name).toBe('[Content_Types].xml');
    const xml = entries.filter((entry) => entry.name.endsWith('.xml') || entry.name.endsWith('.rels'));
    expect(xml.length).toBeGreaterThan(20);
    expect(xml.filter((entry) => entry.method !== 8)).toEqual([]);
    const master = entries.find((entry) => entry.name === 'ppt/slideMasters/slideMaster1.xml');
    expect(master?.stored.length).toBeLessThan((master?.size ?? 0) / 2);
    const png = entries.filter((entry) => entry.name.endsWith('.png'));
    expect(png.map((entry) => [entry.name, entry.method, entry.size])).toEqual([['ppt/media/image1.png', 0, ONE_PIXEL_PNG.length], ['ppt/media/badge.png', 0, ONE_PIXEL_PNG.length]]);
    expect(png.map((entry) => [...entry.stored])).toEqual([[...ONE_PIXEL_PNG], [...ONE_PIXEL_PNG]]);
  });

  it('writes the same bytes twice: every entry dated 1 January 1980', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-12-20T08:00:00Z'));
      const first = await writePptx(deck, pictures);
      vi.setSystemTime(new Date('2031-06-15T17:45:30Z'));
      const second = await writePptx(deck, pictures);
      expect(second).toEqual(first);
      // The date of an entry of a ZIP archive is (year - 1980) << 9 | month << 5 | day, its time 0 at midnight.
      expect([...new Set(zipEntriesOf(first).map((entry) => `${String(entry.date)} ${String(entry.time)}`))]).toEqual([`${String((0 << 9) | (1 << 5) | 1)} 0`]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes nothing from fflate but zipSync: no worker', async () => {
    const folder = import.meta.dirname;
    const code = (name: string) => readFileSync(join(folder, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const shipped = readdirSync(folder).filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));
    const mentions = shipped.flatMap((name) => code(name).split('\n').filter((line) => line.includes('fflate')).map((line) => `${name}: ${line.trim()}`));
    expect(mentions).toEqual(["pptxPackage.ts: const { zipSync } = await import('fflate');"]);
    const worker = vi.fn();
    vi.stubGlobal('Worker', worker);
    try {
      await writePptx(deck, pictures);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(worker).not.toHaveBeenCalled();
    expect(zip).toHaveBeenCalledTimes(1);
  });
});

describe('read back by the strict reader of the tests (controler-pptx.mjs)', () => {
  it('a package read back by the strict reader of the tests has no error', async () => {
    const pkg = readPptx(await writePptx(deck, pictures));
    const none = { structure: [], notes: [], order: [], coordinates: [], characters: [], classification: [], reading: [], titles: [], languages: [], fonts: [] };
    expect(pptxProblems(pkg, { text: TEST_CLASSIFICATION.text, language: 'fr-FR' }, expectedLanguages(deck))).toEqual(none);
    expect(weightOf(pkg)).toMatchObject({ slides: 2, images: 2, imageBytes: 2 * ONE_PIXEL_PNG.length });
    // The traps of cause 4 (lot 0): what XML refuses gone, the text kept, the vertical tab a line break, the marks escaped.
    const text = shapesOf(pkg.xml('ppt/slides/slide1.xml')).find((shape) => shapeText(shape).startsWith(TRAPPED.lines[0]));
    expect(text === undefined ? null : shapeText(text)).toBe([...TRAPPED.lines, '审批流程'].join('\n'));
    const notes = shapesOf(pkg.xml('ppt/notesSlides/notesSlide1.xml')).map(shapeText).find((each) => each.startsWith(TRAPPED.lines[0]));
    expect(notes).toBe([...TRAPPED.lines, 'Étape suivante', PASSAGE].join('\n'));
    expect(shapesOf(pkg.xml('ppt/slides/slide2.xml')).map((shape) => nameOf(shape).name)).toContain('Table');
  });

  it('the strict reader sees each known cause of a repair on its witness, and that cause alone', async () => {
    const parts = unzipSync(await writePptx(deck, pictures));
    const edit = (copy: Map<string, Uint8Array>, name: string, change: (xml: string) => string): void => {
      const before = new TextDecoder().decode(copy.get(name));
      const after = change(before);
      if (after === before) throw new Error(`the witness changed nothing in ${name}`);
      copy.set(name, new TextEncoder().encode(after));
    };
    const witnesses: Record<string, (copy: Map<string, Uint8Array>) => void> = {
      notes: (copy) => {
        for (const name of ['ppt/notesMasters/notesMaster1.xml', 'ppt/notesMasters/_rels/notesMaster1.xml.rels', 'ppt/theme/theme2.xml']) copy.delete(name);
        edit(copy, '[Content_Types].xml', (xml) => xml.replace(/<Override PartName="\/ppt\/notesMasters\/notesMaster1\.xml"[^>]*\/>/, '').replace(/<Override PartName="\/ppt\/theme\/theme2\.xml"[^>]*\/>/, ''));
        edit(copy, 'ppt/presentation.xml', (xml) => xml.replace(/<p:notesMasterIdLst>.*?<\/p:notesMasterIdLst>/, ''));
        edit(copy, 'ppt/_rels/presentation.xml.rels', (xml) => xml.replace(/<Relationship Id="rId2" [^>]*\/>/, ''));
        edit(copy, 'ppt/notesSlides/_rels/notesSlide1.xml.rels', (xml) => xml.replace(/<Relationship Id="rId1" [^>]*\/>/, ''));
      },
      order: (copy) => {
        edit(copy, 'ppt/slides/slide1.xml', (xml) => xml.replace(/<a:r>(<a:rPr[^>]*\/>)(<a:t>[^<]*<\/a:t>)<\/a:r>/, '<a:r>$2$1</a:r>'));
      },
      coordinates: (copy) => {
        edit(copy, 'ppt/slides/slide1.xml', (xml) => xml.replace(/<a:off x="(\d+)"/, '<a:off x="$1.5"'));
      },
      characters: (copy) => {
        edit(copy, 'ppt/slides/slide1.xml', (xml) => xml.replace('<a:t>', '<a:t>\u0001'));
      },
    };
    const checks = { structure: structureProblems, notes: notesProblems, order: orderProblems, coordinates: coordinateProblems, characters: characterProblems };
    const red = Object.fromEntries(Object.entries(witnesses).map(([cause, mutate]) => {
      const copy = new Map(Object.entries(parts));
      mutate(copy);
      const pkg = packageOf(Object.fromEntries(copy));
      return [cause, Object.entries(checks).filter(([, check]) => check(pkg).length > 0).map(([name]) => name)];
    }));
    // The parser of the DOM refuses the forbidden character itself: the part does not read, so the structure is red with it.
    expect(red).toEqual({ notes: ['notes'], order: ['order'], coordinates: ['coordinates'], characters: ['structure', 'characters'] });
  });

  it('the strict reader sees a line break without a language, and a font named on a portion of a slide or of a notes page', async () => {
    const parts = unzipSync(await writePptx(deck, pictures));
    const changed = (name: string, change: (xml: string) => string): ReturnType<typeof packageOf> => {
      const before = new TextDecoder().decode(parts[name]);
      const after = change(before);
      if (after === before) throw new Error(`the witness changed nothing in ${name}`);
      return packageOf({ ...parts, [name]: new TextEncoder().encode(after) });
    };
    const clean = packageOf(parts);
    expect([languageProblems(clean), fontProblems(clean)]).toEqual([[], []]);
    // The vertical tab of the trapped text is a line break: its properties without a language.
    const loose = changed('ppt/slides/slide1.xml', (xml) => xml.replace(/<a:br><a:rPr lang="[^"]*"/, '<a:br><a:rPr'));
    expect(languageProblems(loose)).toEqual(['ppt/slides/slide1.xml: a line break without a language']);
    expect(pptxProblems(loose, { text: TEST_CLASSIFICATION.text, language: 'fr-FR' }).languages).toEqual(['ppt/slides/slide1.xml: a line break without a language']);
    // A line break that declares another language than the portion it cuts (second reader of 10.5, point 3).
    const foreign = changed('ppt/slides/slide1.xml', (xml) => xml.replace(/<a:br><a:rPr lang="ja-JP"/, '<a:br><a:rPr lang="en-US"'));
    expect(languageProblems(foreign)).toEqual(['ppt/slides/slide1.xml: a line break declared en-US in a portion declared ja-JP']);
    // Only the theme names a font: each element that names one, on a run of a slide, then at the end of a paragraph of a notes page.
    for (const font of ['a:latin', 'a:ea', 'a:cs', 'a:sym']) {
      const named = changed('ppt/slides/slide1.xml', (xml) => xml.replace(/(<a:r><a:rPr [^>]*?)\/>/, `$1><${font} typeface="Arial"/></a:rPr>`));
      expect(fontProblems(named)).toEqual([`ppt/slides/slide1.xml: <${font} typeface="Arial"> on a portion`]);
      expect(pptxProblems(named, { text: TEST_CLASSIFICATION.text, language: 'fr-FR' }).fonts).toEqual(fontProblems(named));
    }
    const notes = changed('ppt/notesSlides/notesSlide1.xml', (xml) => xml.replace(/(<a:endParaRPr [^>]*?)\/>/, '$1><a:ea typeface="Arial"/></a:endParaRPr>'));
    expect(fontProblems(notes)).toEqual(['ppt/notesSlides/notesSlide1.xml: <a:ea typeface="Arial"> on a portion']);
  });
});
