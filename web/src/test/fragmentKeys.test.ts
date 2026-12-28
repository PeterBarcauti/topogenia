// fragmentKeys.test.ts
// Every key a fragment of a task declares is in each of the eighteen language files: the page loads locales/ alone, so a key left in its fragment shows itself on the screen, even one the code makes of a value and names nowhere in full (lot 13).

import { declaredKeys, fragmentFiles, languageFiles, notMerged, withoutSections } from './textKeys.ts';
import type { TextFile, Texts } from './textKeys.ts';

const fragments = fragmentFiles();
const languages = languageFiles();

describe('the fragments of the tasks merged in the language files (lot 13)', () => {
  it('every key declared in a fragment is in each language file', () => {
    expect(fragments.length).toBeGreaterThan(100);
    expect(languages.length).toBe(18);
    expect(notMerged(fragments, languages)).toEqual([]);
  });

  it('a section taken out of the eighteen language files is told for each key of its fragments, in each language', () => {
    for (const section of ['attachments', 'left_out', 'note_export', 'notes', 'pmap_copy']) {
      const declared = fragments.flatMap(([name, texts]) => declaredKeys(texts).filter((key) => key.startsWith(`${section}.`)).map((key) => `fragments/${name} '${key}'`));
      expect([section, declared.length > 0]).toEqual([section, true]);
      expect(notMerged(fragments, withoutSections(languages, [section]))).toEqual(languages.flatMap(([language]) => declared.map((place) => `${language}: ${place}`)).sort());
    }
  });
});

describe('the keys of a fragment, on made examples', () => {
  const fragmentOf = (texts: Texts): TextFile => ['t99.fr.json', texts];

  it('a key the code makes of a value, missing in one language alone, is told with its language and its fragment (C5)', () => {
    const texts: Texts = { notes: { kinds: { photo: 'Photo', diagram: 'Schéma' } } };
    expect(notMerged([fragmentOf(texts)], [['fr.json', texts], ['de.json', { notes: { kinds: { photo: 'Foto' } } }]])).toEqual(["de.json: fragments/t99.fr.json 'notes.kinds.diagram'"]);
  });

  it('the forms of a plural are one key, found in a language without the form `_one`; `too_many` stays a plain key (C6)', () => {
    const fragment = fragmentOf({ notes: { count_one: '1', count_other: 'n', too_many: 'Trop' } });
    expect(declaredKeys(fragment[1])).toEqual(['notes.count', 'notes.too_many']);
    expect(notMerged([fragment], [['ja.json', { notes: { count_other: 'n', too_many: '多すぎます' } }]])).toEqual([]);
    expect(notMerged([fragment], [['ja.json', { notes: { count_other: 'n' } }]])).toEqual(["ja.json: fragments/t99.fr.json 'notes.too_many'"]);
  });

  it('a text written again in the language files after its fragment is no fault: the key alone counts (C7)', () => {
    expect(notMerged([['piece-I.fr.json', { video: { help: 'Ancien texte' } }]], [['fr.json', { video: { help: 'Nouveau texte' } }]])).toEqual([]);
  });
});
