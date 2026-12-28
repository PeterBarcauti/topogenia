// contrast.test.ts
// The texts of the box of a pain point in a sheet on its tinted ground, the levels of classification on the card of a project, the workshop notes: 4.5:1 at least, 3:1 for the border of a note, colours read from the tokens (NF08, WCAG 1.4.3, S-NF-10, F-39).

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { contrastRatio, MIN_TEXT_CONTRAST } from '../shared/theme/laneTints.ts';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const css = readdirSync(import.meta.dirname).filter((name) => name.endsWith('.css') && name !== 'tokens.css').map(read).join('\n');
const tokens = new Map([...read('tokens.css').matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1] ?? '', (match[2] ?? '').trim()]));

/** A property of the rules whose selector list holds the selector given, the last one winning. */
function rule(selector: string, property: string): string | undefined {
  let found: string | undefined;
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!(match[1] ?? '').split(',').map((part) => part.trim().replace(/\s+/g, ' ')).includes(selector)) continue;
    for (const declaration of (match[2] ?? '').split(';')) {
      const colon = declaration.indexOf(':');
      if (colon > 0 && declaration.slice(0, colon).trim() === property) found = declaration.slice(colon + 1).trim();
    }
  }
  return found;
}

/** The colour of a value of the sheets: a token, followed through its aliases, down to its hexadecimal value. */
function colourOf(value: string | undefined): string {
  const name = /^var\((--[\w-]+)\)$/.exec(value ?? '')?.[1];
  const token = name === undefined ? undefined : tokens.get(name);
  if (token === undefined) throw new Error(`No colour token in ${String(value)}.`);
  return token.startsWith('#') ? token : colourOf(token);
}

describe('the box of a pain point in a sheet (S-NF-10, WCAG 1.4.3)', () => {
  it('its title, its help and its line of time lost reach 4.5:1 on its ground, the help in its own rule or else in that of every help', () => {
    const ground = colourOf(rule('.irritant', 'background'));
    const texts: Record<string, string | undefined> = {
      title: rule('.irritant .field-label', 'color'),
      help: rule('.irritant .field-hint', 'color') ?? rule('.field-hint', 'color'),
      lost: rule('.lost', 'color'),
    };
    const ratios = Object.entries(texts).map(([name, value]) => [name, Math.round(contrastRatio(colourOf(value), ground) * 100) / 100] as const);
    expect(ratios.filter(([, ratio]) => ratio < MIN_TEXT_CONTRAST)).toEqual([]);
  });

  it('its help keeps the muted look of a help, a shade darker than --text-muted', () => {
    expect(rule('.irritant .field-hint', 'color')).toBe('var(--text-muted-on-danger-soft)');
    expect(contrastRatio(colourOf('var(--text-muted-on-danger-soft)'), colourOf('var(--text-muted)'))).toBeLessThan(1.1);
  });
});

describe('the workshop notes: one colour of their own, readable on a light ground and on a dark one (3.6, cadrage 2.8, AA)', () => {
  const [paper, ink, line] = ['--note-bg', '--note-text', '--note-border'].map((name) => colourOf(`var(${name})`)) as [string, string, string];

  it('the card is opaque, in its own paper and ink: its text keeps 4.5:1 whatever is under it', () => {
    for (const card of ['.note-card', '.note-body', '.note-map-target.is-aimed'])
      expect([card, rule(card, 'background'), rule(card, 'color')]).toEqual([card, 'var(--note-bg)', 'var(--note-text)']);
    expect(contrastRatio(ink, paper)).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
    expect([rule('.note-card', 'opacity'), rule('.note-layer', 'opacity')]).toEqual([undefined, undefined]);
  });

  it('its border and its line stand out at 3:1 on the paper, on each ground of the map and on black, the one dark ground of the product', () => {
    expect([rule('.note-card', 'border'), rule('.note-link line', 'stroke')]).toEqual(['1px solid var(--note-border)', 'var(--note-border)']);
    const grounds = [paper, ...['--surface', '--lane-odd', '--lane-even', '--bg-app', '--presenter-black'].map((name) => colourOf(`var(${name})`))];
    expect(grounds.filter((ground) => contrastRatio(line, ground) < 3)).toEqual([]);
  });

  it('no lane, no state and no layer has its paper', () => {
    expect([...tokens].filter(([name, value]) => !name.startsWith('--note-') && value.toUpperCase() === paper.toUpperCase())).toEqual([]);
  });
});

describe('the level of classification on the card of a project at home (F-39)', () => {
  const ground = () => colourOf(rule('.project', 'background'));
  const levels = ['confidential', 'strictly_confidential'] as const;

  it('« Confidential » and « Strictly confidential » have each a colour of their own, apart from the muted text of the line and from each other', () => {
    const colours = levels.map((level) => colourOf(rule(`.project-meta .classification--${level}`, 'color')));
    const muted = colourOf(rule('.project-meta', 'color'));
    expect(new Set([muted, ...colours]).size).toBe(3);
  });

  it('both reach 4.5:1 on the card', () => {
    const ratios = levels.map((level) => [level, Math.round(contrastRatio(colourOf(rule(`.project-meta .classification--${level}`, 'color')), ground()) * 100) / 100] as const);
    expect(ratios.filter(([, ratio]) => ratio < MIN_TEXT_CONTRAST)).toEqual([]);
  });
});

describe('the workshop notes, on the canvas and in the exports (3.6, lot 13)', () => {
  const [ground, border, text] = ['--note-bg', '--note-border', '--note-text'].map((name) => `var(${name})`);

  it('the text of a note reaches 4.5:1 on its ground', () => {
    expect(contrastRatio(colourOf(text), colourOf(ground))).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
  });

  it('its border, which alone tells a note from a lane, reaches 3:1 on every ground it stands on (WCAG 1.4.11)', () => {
    const grounds = [ground, 'var(--surface)', 'var(--lane-even)', 'var(--bg-app)'];
    expect(grounds.filter((each) => contrastRatio(colourOf(border), colourOf(each)) < 3)).toEqual([]);
  });

  it('each is a plain value, which an export writes as it is', () => {
    expect(['--note-bg', '--note-border', '--note-text'].filter((name) => !/^#[0-9A-F]{6}$/i.test(tokens.get(name) ?? ''))).toEqual([]);
  });
});
