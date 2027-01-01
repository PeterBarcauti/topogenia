// phraseBreaks.test.ts
// The short labels of the interface in a writing without spaces between the words (lot F of the 3.7): broken between two phrases where the engine knows them, the rule dropped whole elsewhere; a menu as wide as its longest entry, an entry on one line; the title of the home broken after its commas; a column of the main path that holds its header; every rule under the language of the page, none on the canvas.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { graphemesOf, isWide } from '../shared/text/lineBreak.ts';

const src = join(import.meta.dirname, '..');
const strip = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');
const SHEETS = readdirSync(import.meta.dirname).filter((name) => name.endsWith('.css'));
const sheets = new Map(SHEETS.map((name) => [name, strip(readFileSync(join(import.meta.dirname, name), 'utf8'))]));
const css = [...sheets.values()].join('\n');

interface Rule { readonly selectors: readonly string[]; readonly declarations: ReadonlyMap<string, string> }

/** The rules of a text of CSS, those written in a block of conditions included: their selectors and their declarations. */
const rulesOf = (text: string): Rule[] => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
  selectors: (match[1] ?? '').split(/,(?![^(]*\))/).map((part) => part.trim().replace(/\s+/g, ' ')),
  declarations: new Map((match[2] ?? '').split(';').map((declaration): [string, string] => {
    const colon = declaration.indexOf(':');
    return [declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim()];
  }).filter(([property]) => property !== '')),
}));

/** The declarations of the rule written for a selector, in a text of CSS; empty when none is. */
const declared = (selector: string, text = css): Record<string, string> =>
  Object.fromEntries(rulesOf(text).filter((rule) => rule.selectors.includes(selector)).flatMap((rule) => [...rule.declarations]));

/** The inside of each block opened by a condition, in a text of CSS. */
function eachBlockOf(condition: string, text = css): string[] {
  const found: string[] = [];
  for (let start = text.indexOf(condition); start >= 0; start = text.indexOf(condition, start + 1)) {
    const open = text.indexOf('{', start);
    let depth = 1;
    let end = open + 1;
    for (; end < text.length && depth > 0; end++) depth += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
    found.push(text.slice(open + 1, end - 1));
  }
  return found;
}

/** The inside of the blocks opened by a condition, in a text of CSS. */
const blocksOf = (condition: string, text = css): string => eachBlockOf(condition, text).join('\n');

/** A text of CSS without the inside of the blocks opened by a condition: what an engine reads that does not meet it. */
const outsideOf = (condition: string, text = css): string => eachBlockOf(condition, text).reduce((rest, block) => rest.replace(block, ''), text);

/** The page shown in the language whose short labels the rules of the lot break. */
const PAGE = ':root:lang(ja)';
const SUPPORTED = '@supports (word-break: auto-phrase)';
/** The title of the home in the other writing without spaces of the product, cut after its commas as well: a cut that needs no phrase. */
const TITLE_ALSO = ':root:lang(zh) .banner h1';
const labelRule = rulesOf(blocksOf(SUPPORTED)).find((rule) => rule.declarations.get('word-break') === 'auto-phrase');
const LABELS = /:is\(([^)]*)\)/.exec(labelRule?.selectors[0] ?? '')?.[1]?.split(',').map((label) => label.trim()) ?? [];

const filesUnder = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? filesUnder(path) : [path];
});

describe('a short label broken between two phrases (lot F of the 3.7)', () => {
  it('titles, headers of tables, terms, labels of fields (the element of the text alone), entries of menus and titles of tiles: one rule, read only by an engine that knows the phrases', () => {
    expect(labelRule?.selectors).toEqual([`${PAGE} :is(h1, h2, h3, th, dt, legend, .field-label, .menu-label, .tile-title)`]);
    // Outside the block, an engine that does not know the value would keep the balance alone, which moves the cut into a word.
    expect(rulesOf(outsideOf(SUPPORTED)).filter((rule) => [...rule.declarations.values()].includes('auto-phrase'))).toEqual([]);
  });

  it('a phrase is the least width of a label, so that a table sized by its content keeps its headers whole and scrolls; cut only where it is wider than its place; the lines balanced by the long property, as the short one would undo the single line of a header', () => {
    expect(Object.fromEntries(labelRule?.declarations ?? [])).toEqual({ 'word-break': 'auto-phrase', 'overflow-wrap': 'break-word', 'text-wrap-style': 'balance' });
    expect(declared('.snapshot-table th')['white-space']).toBe('nowrap');
  });

  it('the first column of the table of the gaps, closed in its panel, is the one place where a phrase is cut anywhere: it takes the width it had', () => {
    expect(declared(`${PAGE} .snapshot-table th:first-child`, blocksOf(SUPPORTED))).toEqual({ 'overflow-wrap': 'anywhere' });
    expect(declared(`${PAGE} .snapshot-table th:first-child`, outsideOf(SUPPORTED))).toEqual({});
    const anywhere = rulesOf(css).filter((rule) => rule.selectors.some((selector) => selector.includes(':lang(')) && rule.declarations.get('overflow-wrap') === 'anywhere');
    expect(anywhere.map((rule) => rule.selectors.join(', '))).toEqual([`${PAGE} .snapshot-table th:first-child`]);
  });

  it('the label of a field is the element that holds its text alone: a label that wraps its control or a long option to tick is none of these labels, what is typed and a sentence keep their lines', () => {
    expect(LABELS).toContain('.field-label');
    expect(LABELS).not.toContain('label');
    const lines = filesUnder(src).filter((file) => /\.tsx$/.test(file) && !/\.test\.tsx$/.test(file)).flatMap((file) => readFileSync(file, 'utf8').split('\n').filter((line) => line.includes('"field-label"')));
    expect(lines.length).toBeGreaterThan(20);
    expect(lines.filter((line) => !/<(?:label htmlFor=(?:"[^"]*"|\{[^>]*\})|legend|span|p) className="field-label">/.test(line) || /<(?:input|textarea|select|small)\b/.test(line))).toEqual([]);
    expect(readFileSync(join(src, 'shared/ui/Field.tsx'), 'utf8')).toContain('<label htmlFor={id} className="field-label">');
  });

  it('none of these labels is drawn on the canvas, whose texts keep the one rule of the lines (decision 147)', () => {
    expect(LABELS.length).toBe(9);
    const tags = LABELS.filter((label) => !label.startsWith('.'));
    const classes = LABELS.filter((label) => label.startsWith('.')).map((label) => label.slice(1));
    const drawn = new RegExp(`<(?:${tags.join('|')})[\\s>]|\\b(?:${classes.join('|')})\\b`);
    const canvas = ['canvas', 'nodes', 'edges', 'chrome'].flatMap((part) => filesUnder(join(src, 'features/map', part))).filter((file) => /\.tsx$/.test(file) && !/\.test\.tsx$/.test(file));
    expect(canvas.length).toBeGreaterThan(20);
    expect(canvas.filter((file) => drawn.test(readFileSync(file, 'utf8')))).toEqual([]);
    expect(['<th scope="col">', '<label htmlFor={id} className="field-label">', 'className="menu-label"'].map((line) => drawn.test(line))).toEqual([true, true, true]);
    expect(['<thead>', '<div className="step-label">', '<header>', '<label className="check">'].map((line) => drawn.test(line))).toEqual([false, false, false, false]);
  });

  it('every rule that reads the language of the page starts from the page, and the cuts of the lot are written in no other rule: the other languages keep their lines, but the title of the home of another writing without spaces', () => {
    const rules = [...sheets].flatMap(([name, text]) => rulesOf(text).map((rule) => ({ name, ...rule })));
    const spoken = rules.filter((rule) => rule.selectors.some((selector) => selector.includes(':lang(')));
    expect(spoken.length).toBeGreaterThanOrEqual(6);
    expect(spoken.flatMap((rule) => rule.selectors.filter((selector) => !selector.startsWith(`${PAGE} `)))).toEqual([TITLE_ALSO]);
    // The phrases are known of one language only: the balance alone, in another one, would move a cut into a word.
    expect(spoken.filter((rule) => rule.selectors.includes(TITLE_ALSO)).map((rule) => Object.fromEntries(rule.declarations))).toEqual([{ 'word-break': 'keep-all', 'overflow-wrap': 'break-word', 'text-wrap': 'balance' }]);
    const cuts = rules.filter((rule) => ['auto-phrase', 'keep-all'].includes(rule.declarations.get('word-break') ?? '') || rule.declarations.has('text-wrap-style') || rule.declarations.get('contain') === 'inline-size');
    expect(cuts.length).toBeGreaterThanOrEqual(3);
    expect(cuts.filter((rule) => !spoken.includes(rule)).map((rule) => `${rule.name} ${rule.selectors.join(', ')}`)).toEqual([]);
  });
});

describe('a menu as wide as its longest entry (lot F of the 3.7)', () => {
  it('between the width of the charter and a bound that stays in the window; the charter keeps its width elsewhere', () => {
    expect(declared(`${PAGE} .menu`)).toEqual({ width: 'max-content', 'min-width': 'var(--menu-width)', 'max-width': 'min(calc(var(--menu-width) * 1.5), calc(100vw - 16px))' });
    expect(declared('.menu').width).toBe('var(--menu-width)');
  });

  it('an entry on one line, abridged at the bound; an entry of two lines and the note of a submenu keep the width of the menu, their help folded', () => {
    expect(declared(`${PAGE} .menu-item:not(.menu-item--lines) .menu-label`)).toEqual({ overflow: 'hidden', 'white-space': 'nowrap', 'text-overflow': 'ellipsis' });
    expect([declared(`${PAGE} .menu-item--lines .menu-label`), declared(`${PAGE} .menu-note`)]).toEqual([{ contain: 'inline-size' }, { contain: 'inline-size' }]);
  });
});

describe('the title of the home and the header of the main path (lot F of the 3.7)', () => {
  it('the title broken after its commas and balanced, in every engine, where the window leaves the room of its longest clause', () => {
    const wide = blocksOf('@media (min-width: 800px)', sheets.get('pages.css') ?? '');
    expect(declared(`${PAGE} .banner h1`, wide)).toEqual({ 'word-break': 'keep-all', 'overflow-wrap': 'break-word', 'text-wrap': 'balance' });
    expect(declared(TITLE_ALSO, wide)).toEqual(declared(`${PAGE} .banner h1`, wide));
    expect([PAGE, TITLE_ALSO.replace(' .banner h1', '')].map((page) => declared(`${page} .banner h1`, strip(sheets.get('pages.css') ?? '').replace(wide, '')))).toEqual([{}, {}]);
  });

  it('a header of the main path written in wide characters holds on one line in its column, in each language', () => {
    const pixels = (value: string | undefined) => Number(/^(\d+)px$/.exec(value ?? '')?.[1]);
    const column = ' .stream-path th:not(:first-child)';
    const size = pixels(/--font-size-small:\s*([^;]+);/.exec(sheets.get('tokens.css') ?? '')?.[1]);
    const padding = pixels(declared('.stream-path th').padding?.split(' ')[1]);
    expect([size, padding, pixels(declared(column.trim()).width)]).toEqual([12, 6, 76]);
    const locales = join(src, 'shared/i18n/locales');
    const tight = readdirSync(locales).flatMap((name) => {
      const code = name.replace(/\.json$/, '');
      const texts = JSON.parse(readFileSync(join(locales, name), 'utf8')) as { stream: { timeline: { lead: string; work: string } } };
      const width = pixels(declared(`:root:lang(${code})${column}`).width ?? declared(column.trim()).width);
      return [texts.stream.timeline.lead, texts.stream.timeline.work]
        .filter((header) => graphemesOf(header).every(isWide) && graphemesOf(header).length * size > width - 2 * padding).map((header) => `${code} ${header}`);
    });
    expect(tight).toEqual([]);
  });
});
