// layers.test.ts
// The order of the layers of the page (cross audit of the interactions, I-01, I-05, I-13): the head of the application without a layer of its own, so that its menus and dialogs stand over the dock and the toasts as every other one; the view of a comparison over the whole window, the head included, under the toasts, the menus, the dialogs and the guided tour; the presentation over all.

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const css = readdirSync(import.meta.dirname).filter((name) => name.endsWith('.css') && name !== 'tokens.css').map(read).join('\n');

/** A property of the rules whose selector list holds the selector given, the last one winning. */
function rule(selector: string, property: string): string | undefined {
  let found: string | undefined;
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? '').split(',').map((part) => part.trim().replace(/\s+/g, ' '));
    if (!selectors.includes(selector)) continue;
    for (const declaration of (match[2] ?? '').split(';')) {
      const colon = declaration.indexOf(':');
      if (colon > 0 && declaration.slice(0, colon).trim() === property) found = declaration.slice(colon + 1).trim();
    }
  }
  return found;
}

function layerOf(selector: string): number {
  const found = rule(selector, 'z-index');
  if (found === undefined) throw new Error(`No z-index for ${selector}.`);
  return Number(found);
}

describe('the layers of the page', () => {
  it('gives the head of the application no layer of its own: its menus and dialogs stand over the dock and the toasts', () => {
    expect(rule('.app-header', 'z-index')).toBeUndefined();
    for (const own of ['.menu', '.overlay']) {
      for (const below of ['.side-dock', '.toasts']) expect([own, below, layerOf(own) > layerOf(below)]).toEqual([own, below, true]);
    }
  });

  it('keeps the bubble of the summary in the head under the menus, the dialogs and the guided tour', () => {
    for (const above of ['.menu', '.overlay', '.tour-backdrop']) expect(layerOf(above)).toBeGreaterThan(layerOf('.summary-bubble'));
  });

  it('lays the view of a comparison over the whole window, the head included, over the map and its dock', () => {
    expect([rule('.comparison', 'position'), rule('.comparison', 'inset')]).toEqual(['fixed', '0']);
    for (const below of ['.map-screen > .toolbar', '.side-dock']) expect(layerOf('.comparison')).toBeGreaterThan(layerOf(below));
  });

  it('keeps the toasts, the menus, the dialogs of the page and the guided tour over the view', () => {
    for (const above of ['.toasts', '.menu', '.overlay', '.tour-backdrop', '.tour-spotlight', '.tour-card']) {
      expect([above, layerOf(above) > layerOf('.comparison')]).toEqual([above, true]);
    }
  });

  it('puts the toasts left of the panel of the differences while it is open', () => {
    expect(rule('body:has(.comparison-panel:not(.is-folded)) .toasts', 'right')).toBe('calc(var(--side-panel-width) + 16px)');
    expect(rule('.comparison-panel', 'width')).toBe('var(--side-panel-width)');
  });

  it('keeps the presentation over all of them', () => {
    for (const below of ['.comparison', '.overlay', '.tour-card', '.summary-bubble']) expect(layerOf('.presenter')).toBeGreaterThan(layerOf(below));
  });
});
