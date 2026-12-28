// languageData.test.ts
// ADR 134, 149: the extract read at once: a value of a language by its short code, a regional or upper-case code included; a language without a file, or a key its file lacks, has none, never the value of another language, and each property reads its written fallback; the extract carries beside the section locale the texts listed, the words that recognise a table.

import extract from 'virtual:language-data';
import { HELP_URL_EN, helpUrl } from '../../app/help.ts';
import { galleryAddress, updateAddress } from '../../app/siteLinks.ts';
import { profileOf } from '../../test/profiles.ts';
import { EXTRACTED_TEXTS, languageValue } from './languageData.ts';

/** An extract of two languages, as the plugin gives it. */
const SAMPLE = { fr: { locale: { help: 'fr', units: { minute: 'none' } } }, ja: { locale: { help: 'en', units: { minute: '分' } } } };

describe('the reading of the extract (ADR 134, point 5)', () => {
  it('a regional or upper-case code reads its short code', () => {
    expect(['fr', 'fr-CA', 'FR', 'ja', 'ja-JP', 'JA'].map((language) => languageValue(language, 'locale.help', SAMPLE))).toEqual(['fr', 'fr', 'fr', 'en', 'en', 'en']);
    expect(languageValue('ja-JP', 'locale.units.minute', SAMPLE)).toBe('分');
  });

  it('a language without a file receives the written fallback of each property', () => {
    // No value: neither the one of the default language nor any other, whatever the name looks like.
    expect(['fy', 'pt-BR', 'constructor', 'toString', '__proto__', ''].map((language) => languageValue(language, 'locale.help', SAMPLE))).toEqual([null, null, null, null, null, null]);
    // A key the file of a language lacks has none either, and a group is not a value.
    expect([languageValue('fr', 'locale.site', SAMPLE), languageValue('fr', 'locale.units', SAMPLE)]).toEqual([null, null]);
    // Each property this version reads writes its fallback: the English help, the English pages of the site, written entire.
    const admin = profileOf({ is_admin: true, desktop: true });
    expect([helpUrl('fy'), updateAddress(admin, 'fy'), galleryAddress(admin, 'fy')])
      .toEqual([HELP_URL_EN, `http://localhost/site/en/versions/#v=${__APP_VERSION__}&d=portable`, 'http://localhost/site/en/templates/']);
  });

  it('the extract carries the texts listed, the words that recognise a table, beside the section locale', () => {
    expect(EXTRACTED_TEXTS).toHaveLength(30);
    expect(new Set(Object.values(extract).flatMap((entry) => Object.keys(entry ?? {})))).toEqual(new Set(['locale', ...EXTRACTED_TEXTS.map((key) => key.split('.')[0])]));
    // A text the extract does not carry is not read from it: a mistake of the code, said at once.
    expect(() => languageValue('fr', 'app.name', SAMPLE)).toThrow('app.name');
  });
});
