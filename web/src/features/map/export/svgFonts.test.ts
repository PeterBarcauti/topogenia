// svgFonts.test.ts
// The fonts of a language in the image SVG (decision 148, point 3; locale.fonts): read from the data of the language, after Inter and before Segoe UI; a language without fonts, or without a file, keeps today's list; no font enters the styles of the page; the three fragments of the key.

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { laneOf, mapOf, stepOf } from '../../../test/maps.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { mapSvg, type SvgLook } from './svg.ts';
import { fontFamily, languageTag, originTag, rootAttributes, SANS } from './svgDraw.ts';
import { svgIcons, type SvgIcons } from './svgIcons.ts';
import { i18next, type Translate } from '../../../shared/i18n/i18n.ts';
import english from '../../../shared/i18n/fragments/36-lot2-t6.en.json';
import french from '../../../shared/i18n/fragments/36-lot2-t6.fr.json';
import japanese from '../../../shared/i18n/fragments/36-lot2-t6.ja.json';

const FRAGMENTS = join(import.meta.dirname, '..', '..', '..', 'shared', 'i18n', 'fragments');
const STYLES = join(import.meta.dirname, '..', '..', '..', 'styles');
const t: Translate = (key, options) => i18next.t(key, options);
const CHINESE = 'Microsoft YaHei UI|PingFang SC|Noto Sans SC';
const DATA = { fr: french, en: english, ja: japanese, zh: { locale: { fonts: CHINESE } } };
const JAPANESE_LIST = "'Inter Variable', Inter, 'Yu Gothic UI', 'Meiryo', 'Hiragino Sans', 'Noto Sans JP', 'Segoe UI', Arial, sans-serif";

const look: SvgLook = {
  surface: '#ffffff', laneOdd: '#fefefe', laneEven: '#f5f5f5', laneSeparator: '#e8e8ec', border: '#e3e4e8', text: '#1d1d1f', textMuted: '#6b6e76',
  accentStrong: '#4343b8', edge: '#80858e', frameLabelBg: '#eeeefb', dangerMuted: '#b4554d', warningSoft: '#fff3dd', warningText: '#8a5300', warningGraphic: '#c27400',
  raci: { A: '#a00001', S: '#a00002', C: '#a00003', I: '#a00004' },
  pastels: ['#f00001', '#f00002', '#f00003', '#f00004', '#f00005', '#f00006', '#f00007', '#f00008'],
  inks: ['#100001', '#100002', '#100003', '#100004', '#100005', '#100006', '#100007', '#100008'],
};

let icons: SvgIcons;
beforeAll(async () => {
  icons = await svgIcons();
});

const mixed = () => mapOf({
  lanes: [laneOf('l1', 0)],
  steps: [stepOf('s1', 'l1', 0, { label: 'Saisir' }), stepOf('s2', 'l1', 1, { label: '申請を受ける', source_language: 'ja' })],
});

function drawn(shown: string, ui: string, fonts: string | null = null, map = mixed()): Document {
  const layout = layoutMap(map, shown, estimateMeasure);
  const text = mapSvg(layout, {
    look, t, measure: estimateMeasure, icons, codes: false, pictos: false, raci: false, stream: false, title: 'VIS', caption: 'Classification', fonts, copy: null,
    languages: { shown, ui, data: DATA },
  });
  return new DOMParser().parseFromString(text, 'image/svg+xml');
}

describe('the fonts of a language come from its data (locale.fonts)', () => {
  it('the fonts of a language come from its data, after Inter and before Segoe UI', () => {
    expect(fontFamily('ja', DATA)).toBe(JAPANESE_LIST);
    expect(fontFamily('zh', DATA)).toBe("'Inter Variable', Inter, 'Microsoft YaHei UI', 'PingFang SC', 'Noto Sans SC', 'Segoe UI', Arial, sans-serif");
    expect(fontFamily('ja-JP', DATA)).toBe(JAPANESE_LIST);
    expect(drawn('ja', 'fr').documentElement.getAttribute('font-family')).toBe(JAPANESE_LIST);
  });

  it("a language without fonts keeps today's list", () => {
    expect([fontFamily('fr', DATA), fontFamily('en', DATA), fontFamily('fy', DATA), fontFamily('fr', {})]).toEqual([SANS, SANS, SANS, SANS]);
    expect(SANS).toBe("'Inter Variable', Inter, 'Segoe UI', Arial, sans-serif");
    expect(drawn('fr', 'fr').documentElement.getAttribute('font-family')).toBe(SANS);
  });

  it('a text in another language takes the fonts of its own language, a Latin one keeps the list of the root', () => {
    const japanese = drawn('fr', 'fr');
    const own = [...japanese.querySelectorAll('text')].find((element) => element.textContent === '申請を受ける');
    expect([own?.getAttribute('lang'), own?.getAttribute('font-family')]).toEqual(['ja', JAPANESE_LIST]);
    const latin = [...drawn('ja', 'fr').querySelectorAll('text')].find((element) => element.textContent === 'Saisir');
    expect([latin?.getAttribute('lang'), latin?.getAttribute('font-family')]).toEqual(['fr', SANS]);
    expect(languageTag({ shown: 'fr', ui: 'fr', data: DATA }, 'fr')).toBe('');
    expect(languageTag({ shown: 'fr', ui: 'fr', data: DATA }, '')).toBe('');
  });

  it('a name of a font that could close an attribute is left out', () => {
    expect(fontFamily('ja', { ja: { locale: { fonts: 'Meiryo|Bad"Name|Good Font' } } })).toBe("'Inter Variable', Inter, 'Meiryo', 'Good Font', 'Segoe UI', Arial, sans-serif");
  });
});

describe('no font enters the styles of the page', () => {
  it('no font enters the styles of the page', () => {
    const names = (japanese.locale.fonts.split('|')).concat(CHINESE.split('|'));
    const faces = '@font-face{font-family:"Inter Variable";src:local("Inter")}';
    const document = drawn('ja', 'fr', faces);
    const style = document.querySelector('defs style')?.textContent ?? '';
    expect(style).toBe(faces);
    expect(names.filter((name) => style.includes(name))).toEqual([]);
    expect(drawn('ja', 'fr').querySelector('style')).toBeNull();
    const sheets = readdirSync(STYLES).filter((file) => file.endsWith('.css')).map((file) => readFileSync(join(STYLES, file), 'utf8'));
    expect(sheets.length).toBeGreaterThan(0);
    expect(names.filter((name) => sheets.some((sheet) => sheet.includes(name)))).toEqual([]);
  });
});

describe('the fragments of locale.fonts', () => {
  it('hold a plain string in each of the three languages, the list of Japanese fonts in the Japanese one, in English names', () => {
    expect([french.locale.fonts, english.locale.fonts, japanese.locale.fonts]).toEqual(['none', 'none', 'Yu Gothic UI|Meiryo|Hiragino Sans|Noto Sans JP']);
    const files = readdirSync(FRAGMENTS).filter((file) => file.startsWith('36-lot2-t6.'));
    expect(files.sort()).toEqual(['36-lot2-t6.en.json', '36-lot2-t6.fr.json', '36-lot2-t6.ja.json']);
    for (const name of japanese.locale.fonts.split('|').concat(CHINESE.split('|'))) expect(name).toMatch(/^[A-Za-z0-9 ]+$/);
  });
});

describe('an empty or blank language writes no attribute', () => {
  const languages = { shown: 'fr', ui: 'fr', data: DATA };

  it('a language that is empty, blank or the one it is set against, the case ignored, is none; another one is written trimmed', () => {
    expect(['', '   ', 'fr', 'FR', ' Fr '].map((language) => languageTag(languages, language))).toEqual(['', '', '', '', '']);
    expect(languageTag(languages, ' ja ')).toBe(` lang="ja" xml:lang="ja" font-family="${JAPANESE_LIST}"`);
    expect(languageTag(languages, ' en ', 'ja')).toBe(` lang="en" xml:lang="en" font-family="${SANS}"`);
    expect(languageTag(languages, 'JA', 'ja')).toBe('');
    expect(['', ' ', 'fr'].map((origin) => originTag(languages, true, origin))).toEqual(['', '', '']);
  });

  it('a root without a language, or with a blank one, carries none', () => {
    expect([rootAttributes(undefined), rootAttributes({ shown: '', ui: 'fr' }), rootAttributes({ shown: '  ', ui: 'fr' })]).toEqual(['', '', '']);
    expect(rootAttributes({ shown: 'fr', ui: 'fr' })).toBe(' lang="fr" xml:lang="fr"');
  });

  it('a map whose texts are of an empty or blank language draws no empty lang nor xml:lang', () => {
    const map = mapOf({
      lanes: [laneOf('l1', 0, { name: 'Commercial', source_language: '' })],
      steps: [stepOf('s1', 'l1', 0, { label: 'Saisir', source_language: '  ' }), stepOf('s2', 'l1', 1, { label: 'Vérifier', source_language: 'FR' })],
    });
    const text = new XMLSerializer().serializeToString(drawn('en', 'fr', null, map));
    expect(text).not.toMatch(/(xml:)?lang="\s*"/);
    expect(text).not.toMatch(/(xml:)?lang=" /);
  });
});
