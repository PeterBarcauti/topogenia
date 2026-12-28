// third-party-notices.test.mjs
// Tests of the notices of the reduced Japanese font (task 3.4 r1): the header sentence of THIRD-PARTY-NOTICES.md gives the version of the font read in its file, its origin and both kinds of package, and every package served reduced has its standalone licence copied by build/package.mjs; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fontVersion } from './font-version.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const FONT_FILE = new URL('../web/node_modules/@expo-google-fonts/noto-sans-jp/400Regular/NotoSansJP_400Regular.ttf', import.meta.url);

/** The paragraph of the notices that names the fonts and the icons that ship, its lines joined. */
const headerSentence = () => {
  const paragraph = read('THIRD-PARTY-NOTICES.md').split('\n\n').find((block) => block.startsWith('La police Inter'));
  assert.ok(paragraph, 'the paragraph that names the fonts is not found');
  return paragraph.replaceAll('\n', ' ');
};

describe('the header sentence of the notices', () => {
  const sentence = headerSentence();
  it('gives the version of the font that its file carries (ADR 139: 2.004)', () => {
    assert.equal(fontVersion(readFileSync(FONT_FILE)), '2.004');
    assert.ok(sentence.includes(`Noto Sans JP ${fontVersion(readFileSync(FONT_FILE))} `), sentence);
  });
  it('links the font to the notice of its licence text: Source Han Sans of Adobe', () => {
    assert.match(sentence, /Source Han Sans/);
    assert.match(sentence, /Adobe/);
  });
  it('says the licence texts ship with the packages (ZIP and Store), not with the ZIP alone', () => {
    assert.match(sentence, /dossier `licenses` des paquets/);
    assert.doesNotMatch(sentence, /des ZIP/);
  });
  it('has no em dash', () => {
    assert.ok(!sentence.includes('\u2014'));
  });
});

describe('the licence of each package served reduced', () => {
  const served = JSON.parse(read('web/served-packages.json')).filter((entry) => entry.reason);
  const copies = read('build/package.mjs');
  it('is copied by build/package.mjs as a standalone file, from a table of the reduced fonts', () => {
    assert.ok(served.length > 0);
    for (const entry of served) {
      const id = entry.path.replace(/^node_modules\//, '');
      assert.ok(copies.includes(`{ id: '${id}', source: `), `build/package.mjs has no row of REDUCED_FONT_LICENCES for ${id}`);
    }
  });
});
