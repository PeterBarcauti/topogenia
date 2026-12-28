// help-pages.test.mjs
// Tests of the help pages each package must carry (ADR 159, point 7): on stand-ins, the page of the default language and the English page always, the page of each other value of locale.help, nothing for a language file without the key, a value without its page named; on the sources, the addresses read in help.ts and each page required made in web/public; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { defaultLanguageOf, helpAddresses, helpPages, helpPagesOf, lackingHelpPages } from './help-pages.mjs';

/** The lines of web/src/app/help.ts that write the addresses of the help, as they are written there. */
const HELP_SOURCE = [
  'export const HELP_URL_FR = `${import.meta.env.BASE_URL}aide/index.html`;',
  'export const HELP_URL_EN = `${import.meta.env.BASE_URL}aide/en/index.html`;',
  'export function helpAddress(key: string | null): string {',
  '  if (key === null) return HELP_URL_EN;',
  '  return key === DEFAULT_LANGUAGE ? HELP_URL_FR : `${import.meta.env.BASE_URL}aide/${key}/index.html`;',
  '}',
].join('\n');

const ADDRESSES = helpAddresses(HELP_SOURCE);
const DEFAULT_PAGE = 'wwwroot/aide/index.html';
const ENGLISH_PAGE = 'wwwroot/aide/en/index.html';

/** A language file of the interface, its section locale holding the help key given, or no key at all. */
const file = (name, help) => ({ name, text: JSON.stringify(help === undefined ? { app: { name: 'X' }, locale: { encoding: 'shift_jis' } } : { locale: { help, site: 'en' } }) });

const pagesOf = (files) => helpPages(ADDRESSES, 'fr', files).map(({ page }) => page);

describe('the help pages a package must carry', () => {
  it('always require the help of the default language and the English help', () => {
    assert.deepEqual(pagesOf([]), [DEFAULT_PAGE, ENGLISH_PAGE]);
  });

  it('require the page of each other value of locale.help, the default language at the root of the help', () => {
    const pages = pagesOf([file('fr.json', 'fr'), file('en.json', 'en'), file('ja.json', 'ja'), file('zh.json', 'zh'), file('fr-CA.json', 'fr')]);
    assert.deepEqual(pages, [DEFAULT_PAGE, ENGLISH_PAGE, 'wwwroot/aide/ja/index.html', 'wwwroot/aide/zh/index.html']);
  });

  it('add nothing for a language file without the key, nor for a key that is not a text', () => {
    assert.deepEqual(pagesOf([file('ja.json'), file('zh.json'), { name: 'ko.json', text: '{"locale":{"help":["ko"]}}' }, { name: 'README.md', text: '#' }]),
      [DEFAULT_PAGE, ENGLISH_PAGE]);
  });

  it('require nothing more while the Japanese key is set to en', () => {
    assert.deepEqual(pagesOf([file('fr.json', 'fr'), file('en.json', 'en'), file('ja.json', 'en'), file('zh.json', 'en')]), [DEFAULT_PAGE, ENGLISH_PAGE]);
  });

  it('name a value whose page the package lacks, with its language files', () => {
    const pages = helpPages(ADDRESSES, 'fr', [file('ja.json', 'ja'), file('zh.json', 'zh'), file('zh-TW.json', 'zh')]);
    const names = [DEFAULT_PAGE, ENGLISH_PAGE, 'wwwroot/aide/ja/index.html', 'wwwroot/index.html'];
    assert.deepEqual(lackingHelpPages(names, pages), ['wwwroot/aide/zh/index.html (locale.help "zh" of zh-TW.json, zh.json)']);
    assert.deepEqual(lackingHelpPages([...names, 'wwwroot/aide/zh/index.html'], pages), []);
    assert.deepEqual(lackingHelpPages(['wwwroot/index.html'], helpPages(ADDRESSES, 'fr', [])),
      [`${DEFAULT_PAGE} (the default language)`, `${ENGLISH_PAGE} (a language without a help key)`]);
  });
});

describe('the addresses of the help', () => {
  it('are read in help.ts as it writes them: the default page, the English one, the folder of a key', () => {
    assert.deepEqual([ADDRESSES.defaultPage, ADDRESSES.fallbackPage, ADDRESSES.keyPage('ja')], ['aide/index.html', 'aide/en/index.html', 'aide/ja/index.html']);
  });

  it('read the address of a key in the return of helpAddress, never the same writing met before it', () => {
    const decoys = [
      '// Before 3.6 the address of a key was `${import.meta.env.BASE_URL}help/${key}/page.html`;',
      'function legacy(key: string): string {',
      '  return `${import.meta.env.BASE_URL}manual/${key}/start.html`;',
      '}',
    ].join('\n');
    assert.equal(helpAddresses(`${decoys}\n${HELP_SOURCE}`).keyPage('zh'), 'aide/zh/index.html');
    assert.throws(() => helpAddresses(`${decoys}\n${HELP_SOURCE.replace('helpAddress(', 'helpPage(')}`), /return of helpAddress/);
  });

  it('stop the reading when help.ts no longer writes one of them', () => {
    assert.throws(() => helpAddresses(HELP_SOURCE.replace('HELP_URL_EN', 'HELP_URL_FALLBACK')), /HELP_URL_EN/);
    assert.throws(() => helpAddresses(HELP_SOURCE.replace('`${import.meta.env.BASE_URL}aide/index.html`', 'helpRoot()')), /HELP_URL_FR/);
    assert.throws(() => helpAddresses(HELP_SOURCE.replace('aide/${key}/', 'aide/')), /address of a help key/);
  });

  it('read the default language of i18n.ts between single or double quotes, and stop on any other writing, the cause named', () => {
    assert.equal(defaultLanguageOf("const a = 1;\nexport const DEFAULT_LANGUAGE = 'fr';\n"), 'fr');
    assert.equal(defaultLanguageOf('export const DEFAULT_LANGUAGE = "fr";'), 'fr');
    for (const written of ['export const FALLBACK_LANGUAGE = \'fr\';', 'export const DEFAULT_LANGUAGE = LANGUAGES[0];', 'export const DEFAULT_LANGUAGE = \'fr";',
      '// export const DEFAULT_LANGUAGE = \'fr\';']) {
      assert.throws(() => defaultLanguageOf(written), /i18n\.ts no longer writes DEFAULT_LANGUAGE as a text between quotes/, written);
    }
  });

  it('give, on the sources of the interface, pages that web/public makes, the two always required among them', () => {
    const web = fileURLToPath(new URL('../web/', import.meta.url));
    const pages = helpPagesOf(web).map(({ page }) => page);
    assert.ok(pages.includes(DEFAULT_PAGE) && pages.includes(ENGLISH_PAGE));
    assert.deepEqual(pages.filter((page) => !existsSync(`${web}public/${page.slice('wwwroot/'.length)}`)), []);
  });
});
