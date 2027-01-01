// documents.test.ts
// The strip of the documents as its style sheet draws it (3.7, lot A): a track and a head that never scroll, so that a thumbnail focused out of sight cannot shift the cells from under their steps; thumbnails that keep their width in a tray too narrow, whose list scrolls beside a close button that stays; the thumbnail read in the sheet seen in forced colours.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (name: string) => readFileSync(join(import.meta.dirname, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** A property of the rules of a sheet whose selector list holds the selector given, the last one winning; within a media query when one is named. */
function rule(sheet: string, selector: string, property: string): string | undefined {
  let found: string | undefined;
  for (const match of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? '').split(',').map((part) => part.trim().replace(/\s+/g, ' '));
    if (!selectors.includes(selector)) continue;
    for (const declaration of (match[2] ?? '').split(';')) {
      const colon = declaration.indexOf(':');
      if (colon > 0 && declaration.slice(0, colon).trim() === property) found = declaration.slice(colon + 1).trim();
    }
  }
  return found;
}

/** The rules a sheet keeps for the forced colours of the system. */
const FORCED = /@media \(forced-colors: active\)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/;
const forced = (sheet: string): string => FORCED.exec(sheet)?.[1] ?? '';

const strip = read('documents.css').replace(FORCED, '');
const whole = read('sheet.css');
const sheet = whole.replace(FORCED, '');

describe('the track and the head of the strip', () => {
  it('never scroll, by a key nor by a focus: a cell stays right under its step whatever thumbnail holds the focus', () => {
    expect([rule(strip, '.document-strip-track', 'overflow'), rule(strip, '.document-strip-head', 'overflow')]).toEqual(['clip', 'clip']);
  });
});

describe('the tray of a pile too narrow for its images', () => {
  it('keeps each thumbnail at its width and scrolls its list, the close button standing beside the list, out of what scrolls', () => {
    expect([rule(strip, '.document-thumb', 'flex'), rule(strip, '.document-pile', 'flex')]).toEqual(['none', 'none']);
    expect([rule(strip, '.document-tray', 'overflow-x'), rule(strip, '.document-tray-list', 'overflow-x')]).toEqual([undefined, 'auto']);
  });
});

describe('the thumbnail read, in the sheet of a step', () => {
  it('is ringed outside its picture, in the colour the system gives a choice when it forces the colours; the focus rings further out, both seen together; the same in the strip', () => {
    expect(rule(forced(read('documents.css')), '.document-thumb[aria-current="true"] img', 'outline')).toBe('2px solid Highlight');
    expect(rule(sheet, '.sheet-thumb[aria-current="true"] img', 'outline-offset')).toBe('1px');
    expect([rule(forced(whole), '.sheet-thumb[aria-current="true"] img', 'outline'), rule(forced(whole), '.sheet-thumb[aria-current="true"] img', 'outline-offset')]).toEqual(['2px solid Highlight', '2px']);
    expect([rule(sheet, '.sheet-thumb:focus-visible', 'outline-offset'), rule(forced(whole), '.sheet-thumb:focus-visible', 'outline-offset')]).toEqual(['3px', '5px']);
  });
});
