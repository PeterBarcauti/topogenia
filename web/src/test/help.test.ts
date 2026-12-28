// help.test.ts
// The help served beside the interface (public/aide in French, public/aide/en in English, made from the user manual by Manuel/outils/aide.py) holds together: each page is in its language, both are made from one manual (same chapters, same sections, same names of anchors) and lead to each other, every link inside them leads somewhere, every file they name is there, nothing comes from elsewhere, no script nor style is written inline (the policy of the host refuses them), their charter is the one of the application, word for word; each help key of the language files opens one of them (ADR 149).

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { helpAddress } from '../app/help.ts';
import { BUNDLED_LANGUAGES, DEFAULT_LANGUAGE } from '../shared/i18n/i18n.ts';
import { languageValue } from '../shared/i18n/languageData.ts';

const web = join(import.meta.dirname, '..', '..');
const help = join(web, 'public', 'aide');
const script = readFileSync(join(help, 'aide.js'), 'utf8');
const sheet = readFileSync(join(help, 'aide.css'), 'utf8');

/** The help of a language: its folder and its page. */
const PAGES = {
  fr: { folder: help, page: readFileSync(join(help, 'index.html'), 'utf8') },
  en: { folder: join(help, 'en'), page: readFileSync(join(help, 'en', 'index.html'), 'utf8') },
  ja: { folder: join(help, 'ja'), page: readFileSync(join(help, 'ja', 'index.html'), 'utf8') },
};
const LANGUAGES = ['fr', 'en', 'ja'] as const;

/** What a reference written in running text looks like, per language: the word, then the opening quote of a name. */
const CITATION: Record<(typeof LANGUAGES)[number], RegExp> = {
  fr: /(?:chapitre|voir)\s+«/g,
  en: /(?:chapter|see)\s+“/g,
  // Japanese cites the name first: a name still outside a link, before the word that refers to it.
  ja: /」(?:[、または\s]*「[^」]*」)*を参照/g,
};

/** The values of an attribute in a page. */
const values = (page: string, name: string): string[] => [...page.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((match) => match[1] ?? '');

describe('the help beside the interface (aide en ligne)', () => {
  it.each(LANGUAGES)('is in its language (%s), with its summary of every chapter and section, each link inside it leading to its heading', (language) => {
    const { page } = PAGES[language];
    expect(page).toMatch(new RegExp(`^<!DOCTYPE html>\\n<html lang="${language}"[ >]`));
    const ids = new Set(values(page, 'id'));
    const inside = values(page, 'href').filter((href) => href.startsWith('#')).map((href) => href.slice(1));
    expect(inside.filter((id) => !ids.has(id))).toEqual([]);
    expect([...page.matchAll(/<li class="toc-chapter">/g)]).toHaveLength(18);
    expect(inside.filter((id) => /^s\d+-\d+$/.test(id)).length).toBeGreaterThanOrEqual(60);
  });

  it.each(LANGUAGES)('leads each chapter or section it cites to its heading (%s), a line ending between the word and the name too (audit 3.1 V4, A4)', (language) => {
    const outside = PAGES[language].page.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, '');
    expect(outside.match(CITATION[language])).toBeNull();
  });

  it.each(LANGUAGES)('links every name of a list of references (%s): no name left bare beside a name linked', (language) => {
    // « chapitres « A », « B » et « C » », “A”, “B”, and “C”, 「A」、「B」を参照: a name linked, then a separator of the list and a bare name, or the reverse.
    const bare = {
      fr: /<\/a>(?:,| et)\s+«|»(?:,| et)\s+<a href="#[^"]*">«/g,
      en: /<\/a>,?(?: and)?\s+“|”,?(?: and)?\s+<a href="#[^"]*">“/g,
      ja: /」(?:、|または)\s*<a href="#[^"]*">「[^」]*」を参照<\/a>/g,
    }[language];
    expect(PAGES[language].page.match(bare)).toBeNull();
    // The list of the three layers is there, each of its names a link.
    expect(PAGES[language].page).toMatch(/<a href="#s7">[^<]+<\/a>[^<]{1,4}<a href="#s8">[^<]+<\/a>[^<]{1,6}<a href="#s9">[^<]+<\/a>/);
  });

  it('is made from one manual in the three languages: the same anchors in the same order, the same captures, each page leading to the two others', () => {
    const anchors = (page: string) => values(page, 'id').filter((id) => /^s\d+(-\d+)?$/.test(id));
    expect(LANGUAGES.map((language) => anchors(PAGES[language].page))).toEqual(LANGUAGES.map(() => anchors(PAGES.fr.page)));
    expect(LANGUAGES.map((language) => readdirSync(join(PAGES[language].folder, 'images')))).toEqual(LANGUAGES.map(() => readdirSync(join(PAGES.fr.folder, 'images'))));
    const others = (page: string) => [...page.matchAll(/<a class="lang-switch" href="([^"]+)" hreflang="([a-z]+)" lang="\2"/g)].map((match) => match.slice(1));
    expect(LANGUAGES.map((language) => others(PAGES[language].page))).toEqual([
      [['en/index.html', 'en'], ['ja/index.html', 'ja']], [['../index.html', 'fr'], ['../ja/index.html', 'ja']], [['../index.html', 'fr'], ['../en/index.html', 'en']],
    ]);
    // The sentence of a search that finds nothing is the one of the page, given to the script in its markup.
    expect(LANGUAGES.map((language) => values(PAGES[language].page, 'data-empty')))
      .toEqual([['Aucune section ne contient « {q} ». Essayez un autre mot, ou parcourez le sommaire.'], ['No section contains “{q}”. Try another word, or browse the contents.'],
        ['「{q}」を含むセクションはありません。別の語を試すか、目次から探してください。']]);
    expect([script.includes('list.dataset.empty'), /Aucune section|No section|セクション/.test(script)]).toEqual([true, false]);
  });

  it.each(LANGUAGES)('names only files that are there (%s), beside it, nothing taken from another address', (language) => {
    const { folder, page } = PAGES[language];
    const files = [...values(page, 'src'), ...values(page, 'href').filter((href) => !href.startsWith('#'))];
    expect(files.filter((file) => /^(https?:)?\/\//.test(file) || file.startsWith('/'))).toEqual([]);
    expect(files.filter((file) => !existsSync(join(folder, file)))).toEqual([]);
    expect(readdirSync(join(folder, 'images')).length).toBe(files.filter((file) => file.startsWith('images/')).length - 2);
    const sheets = [...sheet.matchAll(/url\('([^']+)'\)/g)].map((match) => match[1] ?? '');
    expect(sheets.filter((file) => /^(https?:)?\/\//.test(file) || file.startsWith('/') || !existsSync(join(help, file)))).toEqual([]);
  });

  it.each(LANGUAGES)('writes no script nor style inline and no handler in its markup (%s): the policy of the host would refuse them', (language) => {
    const { page } = PAGES[language];
    expect(page.match(/<script(?![^>]*\ssrc=)[^>]*>/g)).toBeNull();
    expect(page.match(/<style\b|\sstyle="|\son[a-z]+="/g)).toBeNull();
    // Its script builds the search with nodes: it never writes HTML nor evaluates a text.
    expect(script.match(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/g)).toBeNull();
  });

  it('each help key of the extract is a language whose help is made (ADR 149)', () => {
    const keys = BUNDLED_LANGUAGES.map((language) => languageValue(language, 'locale.help')).filter((key) => key !== null);
    // The default language opens its own help; every key written opens one of the helps made here, whose page is there.
    expect(languageValue(DEFAULT_LANGUAGE, 'locale.help')).toBe(DEFAULT_LANGUAGE);
    const made: readonly string[] = LANGUAGES;
    expect(keys.filter((key) => !made.includes(key) || !existsSync(join(web, 'public', helpAddress(key))))).toEqual([]);
  });

  it('takes the charter of the application as it is: the tokens of the interface, word for word', () => {
    expect(readFileSync(join(help, 'tokens.css'), 'utf8')).toBe(readFileSync(join(web, 'src', 'styles', 'tokens.css'), 'utf8'));
    expect(sheet.startsWith('/* aide.css */')).toBe(true);
    expect(sheet).toContain("@import url('tokens.css');");
    // Every colour of the help comes from a token or is mixed from them.
    expect(sheet.match(/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/g)).toBeNull();
  });
});

/** The text of a piece of a page, without its tags. */
const textOf = (html: string): string => html.replace(/<[^>]*>/g, '').trim();

const piecesOf = (html: string, tag: string): string[] => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((match) => match[1] ?? '');

/** Whether a table is whole: a header of two named columns at least, a row at least, each row of as many cells as the header, none spread over two columns. */
function isWhole(table: string): boolean {
  const names = piecesOf(piecesOf(table, 'thead').join(''), 'th').map(textOf);
  const rows = piecesOf(piecesOf(table, 'tbody').join(''), 'tr');
  return names.length >= 2 && names.every((name) => name !== '') && rows.length > 0
    && rows.every((row) => piecesOf(row, 'td').length === names.length) && !/<t[hd]\b[^>]*\scolspan\b/.test(table);
}

/**
 * The tables a page lost (J-1): a row or the line under a header left as raw bars, which the maker of the help writes
 * without an error when a table of the manual stands under a text with no header; a table without its header or its rows,
 * or whose rows do not have its columns. A bar quoted as code is one of the manual's words.
 */
function brokenTablesOf(html: string): string[] {
  const read = html.replace(/<(code|pre)\b[^>]*>[\s\S]*?<\/\1>/g, 'CODE');
  const lines = read.replace(/<table\b[\s\S]*?<\/table>|<br\b[^>]*>|<\/(?:p|li|h[1-6]|div|figcaption)>/g, '\n').split('\n').map(textOf);
  return [
    ...lines.filter((line) => line.startsWith('|') || /\|[^|]+\|/.test(line)),
    ...(read.match(/\|[\s:-]{2,}\|/g) ?? []),
    ...(read.match(/<table\b[\s\S]*?<\/table>/g) ?? []).filter((table) => !isWhole(table)),
  ];
}

describe('the tables of the help', () => {
  it.each(LANGUAGES)('renders every Markdown table whole (%s), with no raw pipe row left in a paragraph', (language) => {
    const { page } = PAGES[language];
    expect(brokenTablesOf(page)).toEqual([]);
    expect(piecesOf(page, 'table')).toHaveLength(piecesOf(PAGES.fr.page, 'table').length);
    expect(piecesOf(page, 'table').length).toBeGreaterThan(40);
  });

  const table = (head: string, row: string) => `<table><thead><tr>${head}</tr></thead><tbody>${row}</tbody></table>`;
  const HEAD = '<th>Touche</th><th>Action</th>';

  it('a table whole and a bar quoted as code are none of the lost ones', () => {
    expect(brokenTablesOf(`<h2>Alt</h2>${table(HEAD, '<tr><td>Alt+N</td><td>Note</td></tr>')}<p><code>|</code> ou <code>| a | b |</code></p><p>A | B</p>`)).toEqual([]);
  });

  it.each([
    ['a row under a text, with no header (J-1)', '<p><strong>[表示]</strong>\n| Alt+N | メモを追加 |</p>', ['| Alt+N | メモを追加 |']],
    ['the line under a header, alone', '<p>Touche\n|---|---|</p>', ['|---|---|', '|---|']],
    ['a header with an empty name', table('<th></th><th>Action</th>', '<tr><td>Alt+N</td><td>Note</td></tr>'), [table('<th></th><th>Action</th>', '<tr><td>Alt+N</td><td>Note</td></tr>')]],
    ['a header without a row', table(HEAD, ''), [table(HEAD, '')]],
    ['a row that lacks a cell', table(HEAD, '<tr><td>Alt+N</td></tr>'), [table(HEAD, '<tr><td>Alt+N</td></tr>')]],
  ])('%s is found', (_, html, found) => {
    expect(brokenTablesOf(html)).toEqual(found);
  });
});
