// ribbonFit.test.tsx
// The ribbon fits a narrow window (3.7, lot B): its width that nothing can squeeze, computed from the style sheets and from the zones it really draws for a facilitator, with and without « Matrice », in every language, stays within 1 366 px and 1 280 px; no button under the 24 px of a target; from 1 600 px up, the sizes of the charter.

import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BUNDLED_LANGUAGES, showLanguage } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { memoryStorage } from '../../../test/editor.tsx';
import { MAP_ID, sampleMap } from '../../../test/maps.ts';
import { createMapEditor } from '../state/editor.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { Ribbon } from './Ribbon.tsx';

const STYLES = join(import.meta.dirname, '../../../styles');
const read = (name: string) => readFileSync(join(STYLES, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The declarations of the rules of a sheet whose selector list holds the selector given, the last one winning. */
function declarations(css: string, selector: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!(match[1] ?? '').split(',').map((part) => part.trim().replace(/\s+/g, ' ')).includes(selector)) continue;
    for (const declaration of (match[2] ?? '').split(';')) {
      const colon = declaration.indexOf(':');
      if (colon > 0) found.set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
    }
  }
  return found;
}

/** The parts of a list, cut at each sign given (a comma, a space) outside any parenthesis. */
function parts(list: string, cut = ','): string[] {
  const found: string[] = [];
  let depth = 0;
  let start = 0;
  Array.from({ length: list.length }, (_, index) => list.charAt(index)).forEach((sign, index) => {
    if (sign === '(') depth++;
    if (sign === ')') depth--;
    if (sign === cut && depth === 0) {
      found.push(list.slice(start, index));
      start = index + 1;
    }
  });
  return [...found, list.slice(start)].map((part) => part.trim()).filter((part) => part !== '');
}

/** A length of a style sheet in pixels, in a window of the width given: pixels, parts of the width of the window, a sum, a clamp, a custom property of the scope. */
function px(value: string, width: number, scope: ReadonlyMap<string, string>): number {
  const text = value.trim();
  const inner = (name: string) => (text.startsWith(`${name}(`) && text.endsWith(')') ? text.slice(name.length + 1, -1) : null);
  const property = inner('var');
  if (property !== null) return px(scope.get(property) ?? '', width, scope);
  const clamped = inner('clamp');
  if (clamped !== null) {
    const [least, wished, most] = parts(clamped).map((part) => px(part, width, scope));
    return Math.min(Math.max(wished ?? NaN, least ?? NaN), most ?? NaN);
  }
  const sum = inner('calc');
  if (sum !== null) return sum.split(/\s+(?=[+-]\s)/).reduce((total, term) => total + (term.startsWith('-') ? -1 : 1) * px(term.replace(/^[+-]\s+/, ''), width, scope), 0);
  const length = /^(\d*\.?\d+)(px|vw)$/.exec(text);
  if (length === null) throw new Error(`A length the test cannot read: « ${value} »`);
  return Number(length[1]) * (length[2] === 'vw' ? width / 100 : 1);
}

const components = read('components.css');
const map = read('map.css');
const rule = (css: string, selector: string, property: string) => declarations(css, selector).get(property) ?? '';
/** The custom properties a length of the bar may name: the tokens of the layout, and those of the bar itself. */
const scope = new Map<string, string>([
  ...[...read('tokens.css').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match): [string, string] => [match[1] ?? '', match[2] ?? '']),
  ...[...declarations(components, '.toolbar')].filter(([name]) => name.startsWith('--')),
]);
/** The sides of a padding or a margin written in two or three values: the second is the one of the left and of the right. */
const sides = (value: string) => parts(value, ' ')[1] ?? '';

/** The sizes of the bar in a window of the width given, as the style sheets write them. */
function sizes(width: number) {
  const of = (value: string) => Math.round(px(value, width, scope) * 100) / 100;
  return {
    button: of(rule(components, '.toolbar-button', 'min-width')), height: of(rule(components, '.toolbar-button', 'height')), row: of(rule(components, '.toolbar-buttons', 'height')),
    between: of(rule(components, '.toolbar-buttons', 'gap')), inSlot: of(rule(components, '.toolbar-slot', 'gap')), separator: of(sides(rule(components, '.toolbar-sep', 'margin'))),
    zone: of(sides(rule(components, '.toolbar-group', 'padding'))), gap: of(rule(components, '.toolbar', 'gap')), edge: of(sides(rule(components, '.toolbar', 'padding'))),
    margin: of(rule(map, '.toolbar > .ribbon-photo', 'width')), present: of(rule(map, '.toolbar > .ribbon-present', 'width')), assistant: of(rule(map, '.toolbar > .ribbon-assistant', 'width')),
    fold: of(rule(map, '.toolbar > .ribbon-fold', 'width')), apart: of(rule(map, '.toolbar > .ribbon-photo + .ribbon-present', 'margin-left')),
  };
}

/** The zones the ribbon draws: for each, what stands on its row of buttons (a choice of several buttons, or a button with or without a separator before it). */
type Zone = readonly { readonly buttons: number; readonly separated: boolean }[];
const zonesDrawn = (): Zone[] => [...screen.getByTestId('ribbon').querySelectorAll('.toolbar-group')].map((group) =>
  [...(group.querySelector('.toolbar-buttons')?.children ?? [])].map((child) => ({ buttons: child.querySelectorAll('button').length, separated: child.querySelector('.toolbar-sep') !== null })));

/**
 * The width the bar cannot go under in a window: its buttons, the room between them, its zones with their padding and
 * their line, its four buttons of the margin and its own padding. The name of a zone counts for nothing: it is cut
 * before a button is.
 */
function widthOf(zones: readonly Zone[], width: number): number {
  const size = sizes(width);
  const rows = zones.map((zone) => zone.reduce((total, part) => total + part.buttons * size.button + (part.buttons - 1) * size.between + (part.separated ? 1 + 2 * size.separator + size.inSlot : 0), 0)
    + (zone.length - 1) * size.between);
  const margin = size.margin + size.present + size.assistant + size.fold + 3 * size.apart;
  return Math.round((2 * size.edge + rows.reduce((total, row) => total + row + 2 * size.zone + 1, 0) + (zones.length + 3) * size.gap + margin) * 10) / 10;
}

/** The ribbon of a facilitator on a map read, with or without the RACI layer, which brings « Matrice ». */
async function drawn(raci: boolean): Promise<Zone[]> {
  const sample = sampleMap({ languages: { origin: 'fr', total: 9, written: { fr: 9 } } });
  const editor = createMapEditor({ source: () => Promise.resolve({ map: sample, history: { undo: [], redo: [] } }), storage: memoryStorage(raci ? { 'app.showRaci': '1' } : {}) });
  await editor.store.getState().load(MAP_ID);
  render(<KeyboardProvider><EditorProvider editor={editor}><Ribbon /></EditorProvider></KeyboardProvider>);
  const zones = zonesDrawn();
  const end = [...screen.getByTestId('ribbon').children].slice(-4).map((child) => child.getAttribute('data-testid'));
  expect([end, screen.queryByTestId('ribbon-matrix') !== null]).toEqual([['ribbon-photo', 'ribbon-present', 'ribbon-assistant', 'ribbon-fold'], raci]);
  cleanup();
  return zones;
}

afterAll(async () => {
  await showLanguage('fr');
});

describe('the ribbon in a narrow window (3.7, lot B)', () => {
  it('fits 1 366 px and 1 280 px in every language, with and without « Matrice », no button taken away nor moved', async () => {
    const widths: Record<string, number[]> = {};
    for (const language of BUNDLED_LANGUAGES) {
      await showLanguage(language);
      for (const raci of [false, true]) {
        const zones = await drawn(raci);
        expect(zones.flat().reduce((total, part) => total + part.buttons, 0)).toBe(raci ? 34 : 33);
        widths[`${language} ${raci ? 'with' : 'without'}`] = [1366, 1280].map((width) => widthOf(zones, width));
      }
    }
    expect(Object.keys(widths)).toHaveLength(BUNDLED_LANGUAGES.length * 2);
    // The zones are the same in every language: one width without « Matrice », one with it.
    expect([...new Set(Object.entries(widths).map(([name, [wide, narrow]]) => `${name.split(' ')[1] ?? ''} ${String(wide)} ${String(narrow)}`))]).toEqual(['without 1246.9 1155', 'with 1275.8 1182']);
    expect(Object.values(widths).filter(([wide = Infinity, narrow = Infinity]) => wide > 1366 || narrow > 1280)).toEqual([]);
  }, 60_000);

  it('the name of a zone never widens the bar: it is cut by an ellipsis before a button is, and the four buttons of the margin are never squeezed', () => {
    expect([rule(components, '.toolbar-group', 'display'), rule(components, '.toolbar-group', 'grid-template-columns')]).toEqual(['grid', 'auto']);
    expect(['overflow', 'white-space', 'text-overflow', 'justify-self'].map((property) => rule(components, '.toolbar-caption', property))).toEqual(['hidden', 'nowrap', 'ellipsis', 'stretch']);
    expect(['.toolbar > .ribbon-photo', '.toolbar > .ribbon-present', '.toolbar > .ribbon-assistant', '.toolbar > .ribbon-fold'].map((selector) => rule(map, selector, 'flex'))).toEqual(Array(4).fill('none'));
  });

  it('no button under the 24 px of a target at 1 280 px, nor under it in a narrower window (WCAG 2.5.8)', () => {
    for (const width of [1366, 1280, 1024, 640]) {
      const size = sizes(width);
      expect(Math.min(size.button, size.height, size.margin, size.present, size.assistant, size.fold)).toBeGreaterThanOrEqual(24);
    }
    expect(sizes(1280)).toMatchObject({ button: 26, height: 26, row: 26, margin: 28, present: 28, assistant: 28, fold: 26 });
    expect(sizes(1366)).toMatchObject({ button: 27.61, height: 27.61, margin: 29.61, fold: 26.54 });
  });

  it('from 1 600 px up, the sizes of the charter: 32 px buttons, the margin buttons 34 px wide, the same room between them', () => {
    const charter = { button: 32, height: 32, row: 32, between: 2, inSlot: 2, separator: 4, zone: 8, gap: 4, edge: 12, margin: 34, present: 34, assistant: 34, fold: 28, apart: 8 };
    expect([1600, 1920, 2560, 3840].map(sizes)).toEqual(Array(4).fill(charter));
  });
});
