// SortNotesButton.test.tsx
// The button that asks the AI to sort the notes of a step into the sections of its sheet (ADR 144 point 1): beside the free text for who fills the sheet, a validated one included, never in the reading nor where the sheet stands alone; inactive on notes empty or made of spaces, in any writing, its tooltip saying why.

import { fireEvent, screen, within } from '@testing-library/react';
import { i18next } from '../../shared/i18n/i18n.ts';
import { mountSheet, renderSheet } from '../../test/sheetPanel.tsx';
import { AUTHOR_ID, contentOf, sheetViewOf } from '../../test/sheets.ts';
import type { SheetPanelProps } from './SheetContext.tsx';

const reader = { fill: false, validate: false, request_clarification: false, assign: false };
const validated = { number: 2, validated_at: '2026-10-21T08:00:00Z', validated_by: AUTHOR_ID };
const saved = { json: sheetViewOf({ status: 'draft', version: 1 }) };

/** The sheet of s2 shown with the way to sort its notes, the free text chosen when the form opens; what the button asked. */
async function sheetWithButton(view = sheetViewOf(), overrides: Partial<SheetPanelProps> = {}) {
  const asked: unknown[] = [];
  const shown = await renderSheet(view, { 'PUT /api/steps/s2/sheet': saved }, {
    onSortNotes: (save) => {
      asked.push(save);
      return Promise.resolve();
    },
    ...overrides,
  });
  if (screen.queryByTestId('sheet-mode-free')?.getAttribute('aria-checked') === 'false') fireEvent.click(screen.getByTestId('sheet-mode-free'));
  return { ...shown, asked };
}

const button = () => screen.queryByTestId('sheet-notes-sort');
const typeNotes = (text: string) => {
  fireEvent.change(screen.getByTestId('sheet-free-text'), { target: { value: text } });
};

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('where the button stands (ADR 144 point 1)', () => {
  it('the button is beside the free text for who fills the sheet, validated sheet included, never in the reading', async () => {
    const notes = contentOf({ free_text: 'Le client appelle.' });
    const draft = await sheetWithButton(sheetViewOf({ status: 'draft', content: notes }));
    const field = screen.getByTestId('sheet-free-text').closest('.field');
    expect(field === null ? null : within(field as HTMLElement).getByTestId('sheet-notes-sort')).toHaveTextContent('Ranger dans les rubriques (IA)…');
    // The form holds no such button: it is where the notes are.
    fireEvent.click(screen.getByTestId('sheet-mode-form'));
    expect(button()).toBeNull();
    draft.unmount();

    // A validated sheet is still filled by who may fill it: its draft and the button.
    const again = await sheetWithButton(sheetViewOf({ status: 'validated', is_draft: true, validated, content: notes }));
    expect(button()).toBeInTheDocument();
    again.unmount();

    // A reader reads the validated version only; beside the view in BPMN 2.0 the sheet is read only; alone, the sheet has no panel of the assistant.
    const read = await sheetWithButton(sheetViewOf({ status: 'validated', is_draft: false, validated, content: notes, permissions: reader }));
    expect([screen.getByTestId('sheet-read'), button()]).toEqual([expect.anything(), null]);
    read.unmount();
    const bpmn = mountSheet({ 'GET /api/steps/s2/sheet': { json: sheetViewOf({ status: 'draft', content: notes }) } }, { readOnly: true, onSortNotes: () => Promise.resolve() });
    await screen.findByTestId('sheet-read');
    expect(button()).toBeNull();
    bpmn.unmount();
    await sheetWithButton(sheetViewOf({ status: 'draft', content: notes }), { onSortNotes: undefined });
    expect([screen.getByTestId('sheet-free-text'), button()]).toEqual([expect.anything(), null]);
  });
});

describe('the button inactive (ADR 144 point 1)', () => {
  it('inactive on empty or blank notes, its tooltip says why', async () => {
    const { asked } = await sheetWithButton();
    const state = () => [button()?.getAttribute('aria-disabled'), button()?.getAttribute('title')];
    const empty = ['true', 'Écrivez d’abord des notes.'];
    const ready = ['false', 'L’IA lit ces notes et propose les rubriques de la fiche. Rien n’est appliqué sans votre accord.'];
    expect(state()).toEqual(empty);
    // Inactive, it is still reached by the keyboard and the mouse, so that its tooltip says why: a click asks nothing.
    fireEvent.click(screen.getByTestId('sheet-notes-sort'));
    // Spaces, tabulations, line breaks and the ideographic space of the writings without spaces between words are no notes.
    typeNotes(' \t\n　　 ');
    expect(state()).toEqual(empty);
    fireEvent.click(screen.getByTestId('sheet-notes-sort'));
    expect(asked).toEqual([]);
    // Notes in French, in Japanese and in Chinese make it active alike.
    for (const notes of ['Le client appelle le lendemain.', '受付で書類を確認する。翌日に返送。', '前台核对文件，次日寄回。']) {
      typeNotes(notes);
      expect(state()).toEqual(ready);
    }
    fireEvent.click(screen.getByTestId('sheet-notes-sort'));
    expect(asked).toHaveLength(1);
  });
});
