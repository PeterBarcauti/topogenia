// presenterStyles.test.ts
// The style sheet of the stage of a presentation read as a text (relecture 6: R6-06, R6-07): a ring of focus that is a valid declaration, shown while the keyboard walks the controls; the bar hidden at rest whatever button a click left focused; the pointer hidden at rest over the map too, and no hand on a flow that takes no click.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const sheet = (name: string): string => readFileSync(join(import.meta.dirname, '../../../styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The rules of a style sheet: each of their selectors with their declarations. */
const rulesOf = (css: string): { selector: string; body: string }[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((match) => (match[1] ?? '').split(',').map((selector) => ({ selector: selector.trim().replace(/\s+/g, ' '), body: match[2] ?? '' })));

const presenter = rulesOf(sheet('presenter.css'));

/** The value a selector gives a property, null when no rule of it sets it. */
const valueOf = (selector: string, property: string): string | null => {
  const found = presenter.filter((rule) => rule.selector === selector).flatMap((rule) => [...rule.body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)]).filter((match) => match[1] === property);
  return found.at(-1)?.[2]?.trim() ?? null;
};

describe('the ring of the focus in the stage (relecture 6: R6-06)', () => {
  it('is the token of the charter, already a whole outline, never wrapped in another width and style: the declaration would be invalid and no ring drawn', () => {
    expect(sheet('tokens.css')).toMatch(/--focus-outline:\s*2px solid var\(--accent\);/);
    const outlines = presenter.flatMap((rule) => [...rule.body.matchAll(/outline\s*:\s*([^;]+)/g)].map((match) => (match[1] ?? '').trim())).filter((value) => value.includes('--focus-outline'));
    expect(outlines.length).toBeGreaterThan(0);
    expect(outlines.filter((value) => value !== 'var(--focus-outline)')).toEqual([]);
    for (const selector of ['.presenter-fork:focus-visible', '.presenter-button:focus-visible', '.presenter-chapter:focus-visible']) {
      expect([selector, valueOf(selector, 'outline')]).toEqual([selector, 'var(--focus-outline)']);
    }
  });

  it('shows while the keyboard walks the controls only: a button a click left focused, or given the focus back, shows none, Entrée and Espace being then keys of the story', () => {
    expect(valueOf('.presenter:not(.is-keyed) button:focus-visible', 'outline')).toBe('none');
    expect(valueOf('.presenter:focus-visible', 'outline')).toBe('none');
  });
});

describe('the bar and the pointer hidden at rest (relecture 6: R6-07)', () => {
  it('brings the bar back for the focus while the keyboard walks its controls, not for a button a click left focused', () => {
    expect(valueOf('.presenter.is-idle .presenter-bar', 'opacity')).toBe('0');
    expect(valueOf('.presenter.is-idle.is-keyed .presenter-bar:focus-within', 'opacity')).toBe('1');
    expect(presenter.filter((rule) => rule.selector === '.presenter.is-idle .presenter-bar:focus-within')).toEqual([]);
  });

  it('hides the pointer over the map too, whose steps set their own, and shows the hand on a flow and on its label, which take a click as a step does (lot J10)', () => {
    expect([valueOf('.presenter.is-idle', 'cursor'), valueOf('.presenter.is-idle .presenter-flow *', 'cursor')]).toEqual(['none', 'none']);
    expect(['.presenter-flow .react-flow__node', '.presenter-flow .react-flow__edge', '.presenter-flow .edge-label'].map((selector) => valueOf(selector, 'cursor')))
      .toEqual(['pointer', 'pointer', 'pointer']);
  });
});

describe('the notice and the mark of the sentences not read (3.6, lot 13, task 13.29)', () => {
  it('are styled by classes of the sheet, their colours from the tokens alone, never by a style written on the element', () => {
    expect(valueOf('.presenter-alert--calm', 'border-left-color')).toBe('var(--presenter-glass-border)');
    expect(['margin-top', 'padding', 'font-size', 'font-weight'].map((property) => valueOf('.presenter-line--unread', property))).toEqual(['6px', '4px 14px', '15px', '400']);
    expect(presenter.filter((rule) => rule.selector === '.presenter-line--unread').map((rule) => rule.body).join(' ')).not.toMatch(/color|background|#|rgb/);
    const source = (name: string): string => readFileSync(join(import.meta.dirname, name), 'utf8');
    expect(source('PresenterUnread.tsx')).toMatch(/className="presenter-alert presenter-alert--calm"/);
    expect([source('PresenterUnread.tsx'), source('PresenterCaption.tsx')].map((text) => /style=/.test(text))).toEqual([false, false]);
  });
});

describe('the alert of the stage and the field of a comment (F-252, measure 0.15)', () => {
  /** The rules placed by an anchor, read where the browser can do it, and the others. */
  const css = sheet('presenter.css');
  const anchored = /@supports\s*\(anchor-name:\s*--presenter-comment\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/.exec(css);
  const declarations = (rules: { selector: string; body: string }[], selector: string): Record<string, string> =>
    Object.fromEntries(rules.filter((rule) => rule.selector === selector).flatMap((rule) => [...rule.body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map((match) => [match[1] ?? '', (match[2] ?? '').trim()])));
  const pixels = (value: string | undefined): number => Number(/^(\d+(?:\.\d+)?)px$/.exec(value ?? '')?.[1] ?? Number.NaN);

  it('the alert of the stage never covers the field of a comment open: above its panel, or under it where the screen has no room above; under its foot where no anchor places it', () => {
    const open = '.presenter-comment ~ .presenter-alert';
    // The panel of a comment is the anchor of the alert; the rule comes after the one of a banner of before and after, and wins over it.
    expect(declarations(presenter, '.presenter-comment')['anchor-name']).toBe('--presenter-comment');
    expect(css.indexOf(`${open} {`)).toBeGreaterThan(css.indexOf('.presenter-ba ~ .presenter-alert {'));
    // Where the browser places by anchors: its foot over the top of the panel, turned under the panel when it has no room above.
    const placed = declarations(rulesOf(anchored?.[1] ?? ''), open);
    expect([placed['position-anchor'], placed['position-try-fallbacks']]).toEqual(['--presenter-comment', 'flip-block']);
    expect(placed.bottom).toMatch(/^calc\(anchor\(top\) \+ \d+px\)$/);
    // Elsewhere: under the foot of the panel, centred on the stage, never pushed to its right by half of it.
    const elsewhere = declarations(rulesOf(css.replace(anchored?.[0] ?? '', '')), open);
    expect([elsewhere.top, elsewhere.translate, elsewhere['margin-inline']]).toEqual(['auto', 'none', 'auto']);
    expect(pixels(elsewhere.bottom)).toBeLessThan(pixels(declarations(presenter, '.presenter-comment').bottom));
  });
});
