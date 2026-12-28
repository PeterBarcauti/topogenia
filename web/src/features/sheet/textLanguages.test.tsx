// textLanguages.test.tsx
// The language each text of the sheet declares (B8): the fields typed in the form, the title of the head, the texts of the sheet read; a text takes the language it is written in, only when it differs from the page, and a sheet in the language of the page keeps its markup.

import { screen } from '@testing-library/react';
import { i18next } from '../../shared/i18n/i18n.ts';
import { renderSheet, STEP } from '../../test/sheetPanel.tsx';
import { contentOf, sheetViewOf } from '../../test/sheets.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const langOf = (element: Element | null | undefined) => element?.getAttribute('lang') ?? null;
const marked = (root: HTMLElement) => [...root.querySelectorAll('[lang]')].map((element) => [element.tagName, langOf(element)]);

const validated = { number: 2, validated_at: '2026-12-01T10:00:00Z', validated_by: '0190a1b2-0000-7000-8000-00000000c001' };
const readOf = (content: ReturnType<typeof contentOf>, language: string | null) => sheetViewOf({ is_draft: false, status: 'validated', language, content, validated });

const japanese = contentOf({
  actor: '担当者', purpose: '請求', tools: 'Calc, 経理', frequency: 'weekly', duration_minutes: 90,
  procedure: [{ text: '入力', tool: '経理', nature: 'check' }], free_text: 'メモ',
});

describe('the form of the sheet', () => {
  it('a field of the sheet form declares the language of the sheet read', async () => {
    await renderSheet(sheetViewOf({ is_draft: true, status: 'draft', language: 'ja', content: japanese }));
    const fields = ['sheet-actor', 'sheet-purpose'].map((id) => langOf(screen.getByTestId(id).querySelector('input, textarea') ?? screen.getByTestId(id)));
    expect(fields).toEqual(['ja', 'ja']);
    expect([langOf(screen.getByTestId('procedure-text-1')), langOf(screen.getByTestId('procedure-tool-1'))]).toEqual(['ja', 'ja']);
    expect(langOf(screen.getByTestId('sheet-tools'))).toBe('ja');
    expect(screen.getAllByTestId(/^sheet-tool-(Calc|経理)$/).map(langOf)).toEqual(['ja', 'ja']);
    // The tools in the head of their section, folded or not.
    expect(marked(screen.getByTestId('sheet-summary-tools'))).toEqual([['SPAN', 'ja']]);
    // The words of the interface stay in the language of the interface: the labels, the buttons, the choices.
    expect(screen.getByTestId('sheet-frequency').hasAttribute('lang')).toBe(false);
    expect(screen.getByTestId('procedure-up-1').hasAttribute('lang')).toBe(false);
  });

});

describe('the head of the sheet', () => {
  it('the head of the sheet declares the language of the step name shown', async () => {
    await renderSheet(sheetViewOf({ is_draft: true, status: 'draft' }), {}, { step: { ...STEP, label: '確認', labelLanguage: 'ja' } });
    const title = screen.getByTestId('sheet-title');
    expect(marked(title)).toEqual([['SPAN', 'ja']]);
    expect(title.querySelector('[lang]')?.textContent).toBe('確認');
    expect(title).toHaveTextContent('VIS-E002 · 確認');
  });

  it('the lane in the line under the title declares its language, the words around it do not', async () => {
    await renderSheet(sheetViewOf({ is_draft: true, status: 'draft' }), {}, { step: { ...STEP, laneName: '営業', laneLanguage: 'ja' } });
    const lane = screen.getByTestId('sheet-meta').querySelector('[lang]');
    expect([lane?.textContent, langOf(lane)]).toEqual(['営業', 'ja']);
    expect(screen.getByTestId('sheet-meta').firstElementChild).toHaveTextContent('Couloir : 営業');
  });
});

describe('the sheet read', () => {
  it('the read view declares the language of each text', async () => {
    await renderSheet(readOf(japanese, 'ja'));
    const read = screen.getByTestId('sheet-read');
    expect(marked(screen.getByTestId('sheet-read-actor'))).toEqual([['DD', 'ja']]);
    expect(marked(screen.getByTestId('sheet-read-purpose'))).toEqual([['DD', 'ja']]);
    // The text of the operation and its tool, but not the nature, which is a word of the interface.
    expect(marked(screen.getByTestId('sheet-read-procedure'))).toEqual([['SPAN', 'ja'], ['SPAN', 'ja']]);
    expect([...screen.getByTestId('sheet-read-procedure').querySelectorAll('[lang]')].map((element) => element.textContent)).toEqual(['入力', '経理']);
    expect(marked(screen.getByTestId('sheet-read-tools'))).toEqual([['SPAN', 'ja']]);
    expect(marked(screen.getByTestId('sheet-read-free'))).toEqual([['P', 'ja']]);
    // The frequency, the duration and the headings are words and numbers of the interface.
    expect(screen.getByTestId('sheet-read-frequency').querySelector('[lang]')).toBeNull();
    expect(screen.getByTestId('sheet-read-duration').querySelector('[lang]')).toBeNull();
    expect(read.querySelector('h2, strong')?.hasAttribute('lang')).toBe(false);
  });

  it('the head of the key facts declares the language of the actor it shows when it is alone', async () => {
    await renderSheet(readOf(contentOf({ actor: '担当者' }), 'ja'));
    expect(marked(screen.getByTestId('sheet-summary-facts'))).toEqual([['SPAN', 'ja']]);
    expect(screen.getByTestId('sheet-summary-facts')).toHaveTextContent('担当者');
  });

  it('nothing declares a language equal to the page', async () => {
    const french = contentOf({ actor: 'Assistante', purpose: 'Vérifier', tools: 'Calc', procedure: [{ text: 'Saisir', tool: 'Calc', nature: null }], free_text: 'Note' });
    const { unmount } = await renderSheet(sheetViewOf({ is_draft: true, status: 'draft', language: 'FR', content: french }), {}, { step: { ...STEP, labelLanguage: 'fr', laneLanguage: 'FR' } });
    expect(screen.getByTestId('sheet-panel').querySelector('[lang]')).toBeNull();
    unmount();
    await renderSheet(readOf(french, 'fr'));
    expect(screen.getByTestId('sheet-panel').querySelector('[lang]')).toBeNull();
  });

  it('a sheet without a language, or with a blank one, declares nothing', async () => {
    const { unmount } = await renderSheet(sheetViewOf({ is_draft: true, status: 'draft', language: '  ', content: japanese }));
    expect(screen.getByTestId('sheet-panel').querySelector('[lang]')).toBeNull();
    unmount();
    await renderSheet(sheetViewOf({ is_draft: true, status: 'draft', language: null, content: japanese }));
    expect(screen.getByTestId('sheet-panel').querySelector('[lang]')).toBeNull();
  });
});
