// textLanguage.test.ts
// The language a text declares on screen: its own, only when it differs from the language of the page; a name takes the language it is written in.

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { nameLanguage, Tagged, textLanguage } from './textLanguage.ts';

describe('the language a text declares', () => {
  it('is none when it is the language of the page, whatever the case', () => {
    expect([textLanguage('fr', 'fr'), textLanguage('FR', 'fr'), textLanguage('en', 'EN'), textLanguage('ja', 'ja')]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('is the language of the text when it differs from the page, for every family of scripts', () => {
    expect([textLanguage('ja', 'fr'), textLanguage('zh', 'fr'), textLanguage('fr', 'ja'), textLanguage('en', 'fr'), textLanguage('ar', 'en')]).toEqual(['ja', 'zh', 'fr', 'en', 'ar']);
  });

  it('is none for an empty, blank or unknown language: nothing is written', () => {
    expect([textLanguage('', 'fr'), textLanguage('   ', 'fr'), textLanguage(null, 'fr'), textLanguage(undefined, 'fr')]).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('does not suppose a short code: a regional form is a language apart from the page', () => {
    expect([textLanguage('ja-JP', 'ja'), textLanguage('ja', 'ja')]).toEqual(['ja-JP', undefined]);
  });
});

describe('the language a name is written in (ADR 083)', () => {
  it('is the language shown when the name is entered in it or translated into it, else its language of origin', () => {
    expect([
      nameLanguage('en', 'fr', { en: 'Check' }), nameLanguage('en', 'en', {}), nameLanguage('en', 'fr', {}), nameLanguage('ja', 'fr', { en: 'Check' }),
    ]).toEqual(['en', 'en', 'fr', 'fr']);
  });

  it('is unknown when the origin is unknown and nothing is translated', () => {
    expect([nameLanguage('en', null, undefined), nameLanguage('en', undefined, { en: 'x' })]).toEqual([null, 'en']);
  });
});

describe('the mark round a text', () => {
  it('wraps the text in an element that declares its language when it differs, and adds nothing otherwise', () => {
    expect(renderToStaticMarkup(createElement(Tagged, { language: 'ja' }, '業務'))).toBe('<span lang="ja">業務</span>');
    expect(renderToStaticMarkup(createElement(Tagged, { language: undefined }, 'Achats'))).toBe('Achats');
  });
});
