// taggedValue.test.ts
// A sentence of the interface that holds a name typed in another language: the sentence as the translation says it, the name alone wrapped in its language; nothing changes when there is no language to declare; an element in the place of a value.

import { createElement, Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { sentenceAround, taggedValue } from './taggedValue.ts';

/** A translation function with two sentences, one that holds the name twice. */
const t = (key: string, options: Record<string, unknown> = {}): string => {
  const name = String(options.name);
  if (key === 'lane') return `Couloir : ${name}`;
  if (key === 'move') return `${name} → ${String(options.code)} (${name})`;
  return key;
};

const markup = (node: ReactNode): string => renderToStaticMarkup(createElement(Fragment, null, node));

describe('a name inside a sentence of the interface', () => {
  it('is wrapped in its language, the words of the sentence left outside', () => {
    expect(markup(taggedValue(t, 'lane', 'name', '営業', 'ja'))).toBe('Couloir : <span lang="ja">営業</span>');
  });

  it('is wrapped each time the sentence holds it, with the other values kept', () => {
    expect(markup(taggedValue(t, 'move', 'name', '営業', 'zh', { code: 'VIS-E001' }))).toBe('<span lang="zh">営業</span> → VIS-E001 (<span lang="zh">営業</span>)');
  });

  it('is the sentence itself, as a string, when there is no language to declare', () => {
    expect(taggedValue(t, 'lane', 'name', 'Comptabilité', undefined)).toBe('Couloir : Comptabilité');
  });

  it('gives its place to an element, each time the sentence holds it', () => {
    expect(markup(sentenceAround((name) => t('move', { name, code: 'VIS-E001' }), createElement('bdi', null, '営業')))).toBe('<bdi>営業</bdi> → VIS-E001 (<bdi>営業</bdi>)');
  });
});
