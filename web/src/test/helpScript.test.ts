// helpScript.test.ts
// The script of the help (public/aide/aide.js, copied from the tools of the manual) run as a browser runs it, in a fresh page of trial each time, with Japanese, French and Latin sections: the fold of the search keeps the length of the text (the two syllabaries and the full width meet, the half width stays), one character of a script without spaces is a word by the closed ranges of the search of the application, the excerpt is centred on the first word its text holds and cut by characters when no space is in reach, each chapter has its entry, a subtitle carries a number, each language link carries the anchor read, a key an input method takes is let through; a French or English search and an ordinary keyboard act as before (plan 3.6 III.F point 6, ADR 159); its fold and its words of one character beside those of the search of the application (shared/text/fold.ts), each difference named with the reason the frame of lot 8 gives.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { BUNDLED_LANGUAGES } from '../shared/i18n/i18n.ts';
import { foldText, foldedTerms, REPLACED } from '../shared/text/fold.ts';

const script = readFileSync(join(import.meta.dirname, '..', '..', 'public', 'aide', 'aide.js'), 'utf8');

type HelpWindow = Window & typeof globalThis;
const { JSDOM } = createRequire(import.meta.url)('jsdom') as {
  readonly JSDOM: new (html: string, options: Readonly<Record<string, unknown>>) => { readonly window: HelpWindow };
};

/** A heading of a chapter: a section has a number, a subtitle has none. */
interface Heading {
  readonly id: string;
  readonly number?: string;
  readonly title: string;
  readonly text: string;
}

interface Chapter {
  readonly id: string;
  readonly number: string;
  readonly name: string;
  readonly opening?: string;
  readonly headings?: readonly Heading[];
  readonly pager?: string;
}

/** What a result shows: its path, its title and its excerpt, a mark written [[so]]. */
interface Found {
  readonly href: string;
  readonly path: string;
  readonly title: string;
  readonly text: string | null;
}

/** The markup of a page made by the tools of the manual, reduced to what the script reads. */
function markup(chapters: readonly Chapter[], others: readonly string[]): string {
  const summary = chapters.map((chapter) => {
    const sections = (chapter.headings ?? []).filter((heading) => heading.number !== undefined);
    return `<li class="toc-chapter"><a href="#${chapter.id}">${chapter.name}</a><ol>${sections.map((heading) => `<li><a href="#${heading.id}">${heading.title}</a></li>`).join('')}</ol></li>`;
  });
  const body = chapters.map((chapter) => {
    const headings = (chapter.headings ?? []).map((heading) => {
      const title = heading.number === undefined ? heading.title : `<span class="num">${heading.number}</span><span class="text">${heading.title}</span>`;
      return `<h3 id="${heading.id}">${title}</h3><p>${heading.text}</p>`;
    });
    const opening = chapter.opening === undefined ? '' : `<p>${chapter.opening}</p>`;
    const pager = chapter.pager === undefined ? '' : `<nav class="pager"><a href="#s1">${chapter.pager}</a></nav>`;
    return `<article class="chapter" id="c${chapter.id}"><header class="chapter-head"><h2 id="${chapter.id}"><span class="num">${chapter.number}</span><span class="text">${chapter.name}</span></h2></header>${opening}${headings.join('')}${pager}</article>`;
  });
  return `<!DOCTYPE html><html><head><title>Help</title></head><body>
<header><button id="nav-toggle" aria-expanded="false">Contents</button><div class="search"><input id="search" type="search" aria-expanded="false"><div id="results" role="listbox" hidden data-empty="No section contains “{q}”."></div></div>
${others.map((address) => `<a class="lang-switch" href="${address}">${address}</a>`).join('')}</header><div id="progress"></div>
<nav id="sidebar"><ol>${summary.join('')}</ol></nav><main>${body.join('')}</main>
<button id="to-top" hidden>Top</button><dialog id="lightbox"><img id="lightbox-img" alt=""><p id="lightbox-caption"></p></dialog></body></html>`;
}

/** The marks of a part of a result written [[so]]. */
const shown = (node: Element): string => Array.from(node.childNodes, (child) => (child.nodeName === 'MARK' ? `[[${child.textContent ?? ''}]]` : (child.textContent ?? ''))).join('');

/** A page of trial with the script run in it as a browser runs it; a link to another page is followed by no navigation. */
function open(chapters: readonly Chapter[], options: { readonly address?: string; readonly others?: readonly string[] } = {}) {
  const page = new JSDOM(markup(chapters, options.others ?? ['en/index.html']), { runScripts: 'dangerously', pretendToBeVisual: true, url: `http://localhost/aide/index.html${options.address ?? ''}` });
  const { window } = page;
  const { document } = window;
  const errors: string[] = [];
  window.addEventListener('error', (event) => errors.push(event.message));
  document.addEventListener('click', (event) => { if (event.target instanceof window.HTMLAnchorElement) event.preventDefault(); });
  const element = document.createElement('script');
  element.textContent = script;
  document.body.append(element);
  expect(errors).toEqual([]);
  const input = document.querySelector<HTMLInputElement>('#search');
  const list = document.querySelector<HTMLElement>('#results');
  if (input === null || list === null) throw new Error('page of trial without its search');
  const results = (): Found[] => Array.from(list.querySelectorAll('.result'), (item) => ({
    href: item.getAttribute('href') ?? '',
    path: item.querySelector('.result-path')?.textContent ?? '',
    title: shown(item.querySelector('.result-title') ?? document.createElement('span')),
    text: item.querySelector('.result-text') === null ? null : shown(item.querySelector('.result-text') ?? document.createElement('span')),
  }));
  return {
    window,
    document,
    input,
    list,
    results,
    search(query: string): Found[] {
      input.value = query;
      input.dispatchEvent(new window.Event('input'));
      return results();
    },
    /** A key going down on a target, as a keyboard sends it; whether something prevented its default. */
    key(target: EventTarget, init: KeyboardEventInit & { readonly keyCode?: number }): boolean {
      const event = new window.KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    },
    /** The address each language link takes once clicked. */
    links(): string[] {
      return Array.from(document.querySelectorAll<HTMLAnchorElement>('.lang-switch'), (link) => {
        link.click();
        return link.getAttribute('href') ?? '';
      });
    },
  };
}

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

/** The Japanese pages of trial: one chapter with an opening, its sections and a subtitle. */
const LONG = `${'あ'.repeat(200)}目標${'い'.repeat(200)}`;
const JAPANESE: readonly Chapter[] = [
  {
    id: 's1', number: '第1章', name: '基本の操作', headings: [
      { id: 's1-1', number: '1.1', title: '開く', text: '保存したデータを開くと、最後の状態に戻ります。F1 でヘルプを開きます。' },
      { id: 's1-2', number: '1.2', title: '案内', text: '画面のｶﾞｲﾄﾞを読みます。' },
      { id: 's1-3', number: '1.3', title: '詩', text: '金子みすゞの詩を引用します。全角のＡＢＣ１２３も書けます。' },
      { id: 's1-4', number: '1.4', title: '手順の概要', text: LONG },
      { id: 's1-5', number: '1.5', title: '印刷', text: 'う'.repeat(300) },
      { id: 's1-6', number: '1.6', title: '承認', text: '承認の前に確認します。' },
      { id: 's1-7', number: '1.7', title: '押印', text: '承認したら印を押します。' },
    ],
  },
];

describe('the fold of the search of the help', () => {
  it('the fold keeps the length: データ counts three characters and is marked whole', () => {
    const help = open(JAPANESE);
    expect('データ'.length).toBe(3);
    expect(help.search('データ')).toEqual([{ href: '#s1-1', path: '1.1 · 基本の操作', title: '開く', text: '保存した[[データ]]を開くと、最後の状態に戻ります。F1 でヘルプを開きます。' }]);
  });

  it('hiragana and katakana meet, full-width letters and digits meet the ordinary ones: でーた finds データ, Ｆ１ finds F1', () => {
    const help = open(JAPANESE);
    expect(help.search('でーた').map((found) => found.text)).toEqual(['保存した[[データ]]を開くと、最後の状態に戻ります。F1 でヘルプを開きます。']);
    expect(help.search('Ｆ１').map((found) => found.text)).toEqual(['保存したデータを開くと、最後の状態に戻ります。[[F1]] でヘルプを開きます。']);
    expect(help.search('abc123').map((found) => found.text)).toEqual(['金子みすゞの詩を引用します。全角の[[ＡＢＣ１２３]]も書けます。']);
  });

  it('half-width katakana is not folded; ヾ becomes ゞ', () => {
    const help = open(JAPANESE);
    expect(help.search('ガイド')).toEqual([]);
    expect(help.search('ｶﾞｲﾄﾞ').map((found) => found.text)).toEqual(['画面の[[ｶﾞｲﾄﾞ]]を読みます。']);
    expect(help.search('ミスヾ').map((found) => found.text)).toEqual(['金子[[みすゞ]]の詩を引用します。全角のＡＢＣ１２３も書けます。']);
  });

  it('what a keyboard types finds the typographic form of the text, marked whole at its place: l\'etape finds l’étape, a hyphen finds a dash, ¥500 finds ￥500', () => {
    const help = open([{ id: 's1', number: 'Chapitre 1', name: 'Typographie', headings: [
      { id: 's1-1', number: '1.1', title: 'Avant de commencer', text: 'Relisez l’étape suivante avant de valider.' },
      { id: 's1-2', number: '1.2', title: 'Calendrier', text: 'Les années 2025\u20132026 et 2027\u20142028 se comparent.' },
      { id: 's1-3', number: '1.3', title: '費用', text: '単価は￥500です。' },
    ] }]);
    expect(help.search("l'etape")).toEqual([{ href: '#s1-1', path: '1.1 · Typographie', title: 'Avant de commencer', text: 'Relisez [[l’étape]] suivante avant de valider.' }]);
    expect(help.search('2025-2026').map((found) => found.text)).toEqual(['Les années [[2025\u20132026]] et 2027\u20142028 se comparent.']);
    expect(help.search('2027-2028').map((found) => found.text)).toEqual(['Les années 2025\u20132026 et [[2027\u20142028]] se comparent.']);
    expect(help.search('¥500')).toEqual([{ href: '#s1-3', path: '1.3 · Typographie', title: '費用', text: '単価は[[￥500]]です。' }]);
  });
});

/** The closed ranges of the scripts without spaces of the search of the application (plan 3.6 III.L), by their two edges. */
const INSIDE = [0x3006, 0x3007, 0x3041, 0x3096, 0x30a1, 0x30fa, 0x31f0, 0x31ff, 0x3400, 0x4dbf, 0x4e00, 0x9fff, 0xf900, 0xfaff, 0x20000, 0x3ffff];
/** Their neighbours, and the signs that make no word alone: the sound marks, ー, ・, the iteration marks. */
const OUTSIDE = [0x3005, 0x3008, 0x3040, 0x3097, 0x3099, 0x309b, 0x309c, 0x309d, 0x309e, 0x30a0, 0x30fb, 0x30fc, 0x30fd, 0x30fe, 0x31ef, 0x3200, 0x33ff, 0x4dc0, 0xa000, 0xf8ff, 0xfb00, 0x61, 0x31, 0xff21];

describe('the words of a search of the help', () => {
  it('one character of a script without spaces is a word, one Latin letter is not', () => {
    const help = open(JAPANESE);
    expect(help.search('印').map((found) => found.href)).toEqual(['#s1-7', '#s1-5']);
    expect(help.search('承認 印').map((found) => found.href)).toEqual(['#s1-7']);
    const asked = (code: number): boolean => {
      help.search(String.fromCodePoint(code));
      return !help.list.hidden;
    };
    expect(INSIDE.filter((code) => !asked(code)).map((code) => code.toString(16))).toEqual([]);
    expect(OUTSIDE.filter((code) => asked(code)).map((code) => code.toString(16))).toEqual([]);
  });
});

describe('the excerpt of a result', () => {
  it('the excerpt is centred on the first word found and cut by characters when no space is in reach', () => {
    const help = open(JAPANESE);
    const around = `… ${'あ'.repeat(60)}[[目標]]${'い'.repeat(118)} …`;
    expect(help.search('目標').map((found) => found.text)).toEqual([around]);
    // The first word asked is in the title alone: the excerpt is centred on the next one, which the text holds.
    expect(help.search('概要 目標')).toEqual([{ href: '#s1-4', path: '1.4 · 基本の操作', title: '手順の[[概要]]', text: around }]);
  });

  it('a section found by its title alone gives the start of its text', () => {
    expect(open(JAPANESE).search('印刷').map((found) => found.text)).toEqual([`${'う'.repeat(120)} …`]);
    const latin = open([{ id: 's1', number: 'Chapter 1', name: 'Files', headings: [{ id: 's1-1', number: '1.1', title: 'Exporting', text: `${'word '.repeat(40)}end` }] }]);
    expect(latin.search('exporting').map((found) => found.text)).toEqual([`${'word '.repeat(23)}word …`]);
  });
});

/** An English page of trial: a chapter with an opening and a subtitle under a section, a chapter of subtitles only, a chapter without any section. */
const ENGLISH: readonly Chapter[] = [
  {
    id: 's1', number: 'Chapter 1', name: 'Presentation', opening: 'The lanes and their owners come first.', headings: [
      { id: 's1-1', number: '1.1', title: 'What it is for', text: 'A map of the process.' },
      { id: 'p1-1', title: 'Where to start', text: 'Open the sample first.' },
    ],
  },
  {
    id: 's2', number: 'Chapter 2', name: 'Troubleshooting', headings: [
      { id: 'p2-1', title: 'It does not start', text: 'Nothing starts at all.' },
    ],
  },
  { id: 's3', number: 'Chapter 3', name: 'Keyboard shortcuts', opening: 'F2 Rename the step chosen. Ctrl+K Search.', pager: 'Previous chapter Troubleshooting' },
];

describe('the entries of the search of the help', () => {
  it('the opening text of a chapter is found, under the chapter number and name; a chapter without any section is found (F2 finds Keyboard shortcuts)', () => {
    const help = open(ENGLISH);
    expect(help.search('owners')).toEqual([{ href: '#s1', path: 'Chapter 1 · Presentation', title: 'Presentation', text: 'The lanes and their [[owners]] come first.' }]);
    expect(help.search('F2')).toEqual([{ href: '#s3', path: 'Chapter 3 · Keyboard shortcuts', title: 'Keyboard shortcuts', text: '[[F2]] Rename the step chosen. Ctrl+K Search.' }]);
    // The opening ends at the first heading, and the pager of a chapter is not its text.
    expect(help.search('sample').map((found) => found.href)).toEqual(['#p1-1']);
    expect(help.search('previous').map((found) => found.href)).toEqual([]);
  });

  it('a subtitle carries the number of its section, or of its chapter: no path starts with ·', () => {
    const help = open(ENGLISH);
    expect(help.search('sample').map((found) => found.path)).toEqual(['1.1 · Presentation']);
    expect(help.search('nothing').map((found) => found.path)).toEqual(['Chapter 2 · Troubleshooting']);
    expect(help.search('the').filter((found) => found.path.trim().startsWith('·'))).toEqual([]);
  });
});

describe('the language links of the help', () => {
  it('each language link carries the current anchor', async () => {
    const help = open(ENGLISH, { address: '#s1-1', others: ['en/index.html', 'ja/index.html'] });
    expect(help.links()).toEqual(['en/index.html#s1-1', 'ja/index.html#s1-1']);
    help.search('nothing');
    help.key(help.input, { key: 'Enter' });
    await settle();
    expect(help.links()).toEqual(['en/index.html#p2-1', 'ja/index.html#p2-1']);
  });
});

describe('the keys of the help', () => {
  /** A key taken by an input method, as each family of systems sends it: the composition open, or the code 229 alone (Safari). */
  const TAKEN = [{ isComposing: true, keyCode: 229 }, { isComposing: true }, { keyCode: 229 }] as const;

  it.each(TAKEN)('a key taken by the input method is let through by the three listeners (%o)', async (taken) => {
    const help = open(ENGLISH, { address: '#s1-1' });
    await settle();
    help.document.querySelector<HTMLElement>('#nav-toggle')?.click();
    help.input.focus();
    help.search('the');
    help.input.setSelectionRange(3, 3);
    const before = help.results();
    // The field: Enter, Escape and the arrows leave the page, the field, the results and the summary as they are.
    expect(['Enter', 'Escape', 'ArrowDown', 'ArrowUp'].map((key) => help.key(help.input, { key, ...taken }))).toEqual([false, false, false, false]);
    expect([help.window.location.hash, help.input.value, help.list.hidden, help.input.getAttribute('aria-activedescendant')]).toEqual(['#s1-1', 'the', false, 'result-0']);
    expect(help.results()).toEqual(before);
    expect(help.document.documentElement.classList.contains('nav-open')).toBe(true);
    // The document: Ctrl+K keeps the text being converted as it is, Escape leaves the summary open.
    expect(help.key(help.input, { key: 'k', ctrlKey: true, ...taken })).toBe(false);
    expect([help.input.selectionStart, help.input.selectionEnd]).toEqual([3, 3]);
    help.key(help.document.body, { key: 'Escape', ...taken });
    expect(help.document.documentElement.classList.contains('nav-open')).toBe(true);
    // The window: the Space and the arrows of a conversion keep the section aimed at, that the language link opens.
    for (const key of [' ', 'ArrowDown', 'PageDown']) help.key(help.input, { key, ...taken });
    expect(help.links()).toEqual(['en/index.html#s1-1']);
  });

  it('the keys of an ordinary keyboard act as before: a scrolling key forgets the section aimed, the arrows choose, Enter opens the result chosen, Escape empties the field, / and Ctrl+K reach the search, Escape closes the summary', async () => {
    const help = open(ENGLISH, { address: '#s1-1' });
    await settle();
    // In a page without layout every heading is at the top: the section read is the last one of the summary.
    expect(help.links()).toEqual(['en/index.html#s1-1']);
    help.key(help.document.body, { key: 'PageDown' });
    expect(help.links()).toEqual(['en/index.html#s3']);
    help.search('the');
    expect(help.key(help.input, { key: 'ArrowDown' })).toBe(true);
    expect(help.input.getAttribute('aria-activedescendant')).toBe('result-1');
    help.key(help.input, { key: 'ArrowUp' });
    help.key(help.input, { key: 'ArrowUp' });
    const last = help.results().length - 1;
    expect(help.input.getAttribute('aria-activedescendant')).toBe(`result-${String(last)}`);
    help.key(help.input, { key: 'Enter' });
    expect([help.window.location.hash, help.list.hidden]).toEqual([help.results()[last]?.href, true]);
    help.search('the');
    help.key(help.input, { key: 'Escape' });
    expect([help.input.value, help.list.hidden]).toEqual(['', true]);
    help.input.blur();
    expect(help.key(help.document.body, { key: '/' })).toBe(true);
    expect(help.document.activeElement).toBe(help.input);
    help.input.value = 'lanes';
    help.input.setSelectionRange(5, 5);
    expect(help.key(help.input, { key: 'k', ctrlKey: true })).toBe(true);
    expect([help.input.selectionStart, help.input.selectionEnd]).toEqual([0, 5]);
    help.document.querySelector<HTMLElement>('#nav-toggle')?.click();
    help.key(help.document.body, { key: 'Escape' });
    expect(help.document.documentElement.classList.contains('nav-open')).toBe(false);
  });
});

/** A French page of trial of today's kind: sections only, words with accents and capitals, long texts with spaces. */
const FILLER = 'Le texte de la section décrit le geste pas à pas, avec ses cas et ses limites, pour la personne qui le découvre.';
const FRENCH: readonly Chapter[] = [
  {
    id: 's9', number: 'Chapitre 9', name: "L'analyse", headings: [
      { id: 's9-1', number: '9.1', title: 'Lire la carte', text: `${FILLER} ${FILLER} Comparer avec l'état cible aide à décider. ${FILLER}` },
      { id: 's9-6', number: '9.6', title: "L'état cible", text: `L'état cible décrit le processus voulu. ${FILLER} Un État CIBLE se compare à la carte. ${FILLER}` },
      { id: 's9-7', number: '9.7', title: 'Les écarts', text: `Chaque écart entre la carte actuelle et la cible se lit ici. ${FILLER}` },
      ...Array.from({ length: 9 }, (_, index) => ({ id: `s9-${String(index + 8)}`, number: `9.${String(index + 8)}`, title: `Étape ${String(index + 1)}`, text: `Une étape décrite. ${FILLER}` })),
    ],
  },
];

describe('a French or English search, as before', () => {
  it('a French or English search finds, orders, marks and cuts its excerpts as before', () => {
    const help = open(FRENCH);
    expect(help.search('etat cible')).toEqual([
      { href: '#s9-6', path: "9.6 · L'analyse", title: "L'[[état]] [[cible]]", text: "L'[[état]] [[cible]] décrit le processus voulu. Le texte de la section décrit le geste pas à pas, avec ses cas et ses limites, …" },
      { href: '#s9-1', path: "9.1 · L'analyse", title: 'Lire la carte', text: "… limites, pour la personne qui le découvre. Comparer avec l'[[état]] [[cible]] aide à décider. Le texte de la section décrit le geste pas à pas, avec ses cas et ses limites, pour la …" },
    ]);
    expect(help.search('ÉTAT CIBLE').map((found) => found.href)).toEqual(['#s9-6', '#s9-1']);
    expect(help.search('écart cible').map((found) => found.href)).toEqual(['#s9-7']);
    // Eight results at most, the first one chosen; a Latin letter alone is no word; nothing found says so in the language of the page.
    expect(help.search('etape')).toHaveLength(8);
    expect([help.list.querySelector('[aria-selected="true"]')?.id, help.input.getAttribute('aria-activedescendant')]).toEqual(['result-0', 'result-0']);
    expect(help.search('cible a').map((found) => found.href)).toEqual(help.search('cible').map((found) => found.href));
    help.search('a');
    expect(help.list.hidden).toBe(true);
    help.search('introuvable');
    expect([help.list.hidden, help.list.textContent]).toEqual([false, 'No section contains “introuvable”.']);
  });
});

describe('the script of the help', () => {
  it('names no language and calls nothing outside the page', () => {
    expect(BUNDLED_LANGUAGES.filter((code) => new RegExp(`['"\`]${code}['"\`]`).test(script))).toEqual([]);
    expect(script.match(/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\(|https?:\/\//g)).toBeNull();
  });
});

/**
 * The characters on which the fold of the help and the fold of the search of the application are compared: every point of
 * the blocks that hold the ranges the two declare (the printable ASCII, the Latin signs and letters of the accents, the
 * ideographic signs, the two syllabaries and their extension, the half-width and full-width forms), blocks of other
 * characters folded one for one (exponents and indices, the radicals of the ideograms, the circled katakana), a letter
 * beyond the basic plane, the edges of each closed range of the scripts without spaces and their neighbours, the letters
 * fold.ts spells otherwise, and each accent of U+0300 to U+036F on a letter.
 */
function comparedCharacters(): readonly string[] {
  const codes = new Set<number>([0x1d400]);
  const blocks = [[0x20, 0x7e], [0xa0, 0xbf], [0xc0, 0x17f], [0x2070, 0x209f], [0x2f00, 0x2fd5], [0x3000, 0x30ff], [0x31f0, 0x31ff], [0x32d0, 0x32fe], [0xff00, 0xffef]] as const;
  for (const [low, high] of blocks) {
    for (let code = low; code <= high; code += 1) codes.add(code);
  }
  for (let at = 0; at + 1 < INSIDE.length; at += 2) {
    const [low, high] = [INSIDE[at] ?? 0, INSIDE[at + 1] ?? 0];
    for (const code of [low - 1, low, high, high + 1]) codes.add(code);
  }
  for (const code of REPLACED.keys()) codes.add(code);
  const accents = Array.from({ length: 0x70 }, (_, at) => `e${String.fromCodePoint(0x300 + at)}`);
  return [...Array.from(codes, (code) => String.fromCodePoint(code)), ...accents];
}

/** The fold of the application, composed again: the help composes and the application does not, so that ヾ, ゞ on both sides, is one point in the help and two in the application (plan 3.6 III.L). */
const applicationFold = (text: string): string => foldText(text).normalize('NFC');

/** A text written by its code points, followed by the fold of the application when given. */
function named(text: string, fold?: string): string {
  const points = (part: string): string => Array.from(part, (character) => `U+${(character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
  return fold === undefined ? points(text) : `${points(text)} folded to ${points(fold)} by the application only`;
}

/** The half-width forms of the block of the half-width and full-width forms: katakana, punctuation, hangul, signs. */
const HALF_WIDTH = [[0xff61, 0xffdc], [0xffe8, 0xffee]] as const;
/**
 * The characters the application folds into another length (in UTF-16 units, composed again), named one by one: ¼ ½ ¾,
 * Æ ß æ Ĳ ĳ Ŀ ŀ ŉ Œ œ ẞ, the sound marks ゛ ゜ (a space and a mark), ゟ ヿ (two kana), ヷ ヸ ヹ ヺ (a kana and a mark),
 * ㈀ ㏿ ﬀ, and a letter beyond the basic plane folded to a letter of the plane.
 */
const LONGER = [0xbc, 0xbd, 0xbe, 0xc6, 0xdf, 0xe6, 0x132, 0x133, 0x13f, 0x140, 0x149, 0x152, 0x153, 0x1e9e, 0x309b, 0x309c, 0x309f, 0x30f7, 0x30f8, 0x30f9, 0x30fa, 0x30ff, 0x3200, 0x33ff, 0xfb00, 0x1d400];
const single = (character: string): number => (Array.from(character).length === 1 ? (character.codePointAt(0) ?? -1) : -1);

/** The differences the frame of lot 8 wants between the two folds (its § 2.4, specified on 20/12), each with its reason; every fold one for one of the application is the help's too. */
const WANTED: readonly { readonly reason: string; readonly holds: (character: string) => boolean }[] = [
  {
    reason: 'the half width is not folded in the help (frame of lot 8, § 2.4)',
    holds: (character) => HALF_WIDTH.some(([low, high]) => single(character) >= low && single(character) <= high),
  },
  {
    reason: 'a fold that would change the length of the text stays out of the help, which marks the word found at its very place (frame of lot 8, § 2.4, specified on 20/12)',
    holds: (character) => LONGER.includes(single(character)),
  },
];
const reasonOf = (character: string): string | undefined => WANTED.find((wanted) => wanted.holds(character))?.reason;

describe('the fold of the help beside the search of the application', () => {
  const characters = comparedCharacters();
  let otherwise: readonly string[] | undefined;
  /** The characters the help does not fold as the application does, found once for the two trials. */
  const foldedOtherwise = (): readonly string[] => (otherwise ??= findFoldedOtherwise());

  /** The characters the help does not fold as the application does, played in the help as a browser plays it. */
  function findFoldedOtherwise(): readonly string[] {
    const folds = [...new Set(characters.map(applicationFold).filter((fold) => fold.trim() !== ''))];
    const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    // One section per fold of the application, between two x so that no word asked is a single character.
    const page = open([{ id: 's1', number: '1', name: '-', headings: folds.map((fold, at) => ({ id: `f${String(at)}`, number: String(at), title: '-', text: escaped(`x${fold}x`) })) }]);
    // A character the application folds to a space must cut the words in the help too.
    const japanese = open(JAPANESE);
    const apart = japanese.search('承認 確認').map((found) => found.href).join();
    return characters.filter((character) => {
      const fold = applicationFold(character);
      if (fold.trim() === '') return japanese.search(`承認${character}確認`).map((found) => found.href).join() !== apart;
      return !page.search(`x${character}x`).some((found) => found.href === `#f${String(folds.indexOf(fold))}`);
    });
  }

  it('the help folds as the application every character it can fold one for one (the two syllabaries, the full width, the accents, the letters spelled otherwise, the forms of compatibility); every other difference is one the frame names, with its reason', () => {
    const found = foldedOtherwise();
    // Each character named for its length is compared, and the application does change its length.
    expect(LONGER.filter((code) => !characters.includes(String.fromCodePoint(code)) || applicationFold(String.fromCodePoint(code)).length === String.fromCodePoint(code).length).map((code) => named(String.fromCodePoint(code)))).toEqual([]);
    // Every difference is named, and every character named that the application folds is a difference.
    expect(found.filter((character) => reasonOf(character) === undefined).map((character) => named(character, applicationFold(character)))).toEqual([]);
    expect(characters.filter((character) => reasonOf(character) !== undefined && applicationFold(character) !== character.normalize('NFC').toLowerCase() && !found.includes(character)).map((character) => named(character))).toEqual([]);
  });

  it('one character is a word alone in the help exactly when the application keeps it beside a longer word, wherever the two folds agree', () => {
    const found = new Set(foldedOtherwise());
    const help = open(JAPANESE);
    expect(characters.filter((character) => !found.has(character)).filter((character) => {
      help.search(character);
      const inApplication = (foldedTerms(`承認 ${character}`) ?? []).length === 2;
      return help.list.hidden === inApplication;
    }).map((character) => named(character))).toEqual([]);
  });
});
