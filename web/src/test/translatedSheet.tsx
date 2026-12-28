// translatedSheet.tsx
// A fictitious sheet written in French and translated into Japanese, as the host gives it, and its panel on a map shown in Japanese while the interface stays in French, for the tests of the sheet read, corrected and confirmed in another language (3.6, lot 13, task 13.25).

import { screen } from '@testing-library/react';
import type { Schema } from '../api/client.ts';
import type { SheetPanelProps } from '../features/sheet/SheetContext.tsx';
import frTexts from '../shared/i18n/fragments/36-lot13-t25.fr.json';
import { i18next } from '../shared/i18n/i18n.ts';
import type { FakeRoutes } from './fakeApi.ts';
import { PROJECT_ID } from './maps.ts';
import { mountSheet, STEP } from './sheetPanel.tsx';
import { contentOf, documentOf, documentUseOf, inputOf, painPointOf, sheetViewOf } from './sheets.ts';

type SheetView = Schema<'SheetView'>;

/** The interface in French with the texts of the task, which the fusion writes in the files of the languages. */
export async function inFrench(): Promise<void> {
  await i18next.changeLanguage('fr');
  i18next.addResourceBundle('fr', 'translation', frTexts, true, true);
}

export const translationOf = (text: string, stale = false, automatic = false): Schema<'TextTranslationView'> => ({ text, automatic, stale });

export const EXCEL = { id: 't1', name: 'Excel', version: 2, translations: {} };
export const PORTAL = { id: 't2', name: 'Portail', version: 4, translations: { ja: translationOf('ポータル') } };

/** The rights of the four roles of the grid on this sheet: who fills it reads its draft, the others its validated version. */
export const ROLES = {
  facilitator: { is_draft: true, status: 'draft', can_translate: true, can_translate_tools: true },
  contributor: { is_draft: true, status: 'draft', can_translate: true, can_translate_tools: false },
  otherLane: { is_draft: false, status: 'validated', can_translate: false, can_translate_tools: false },
  reader: { is_draft: false, status: 'validated', can_translate: false, can_translate_tools: false },
} as const satisfies Record<string, Partial<SheetView>>;

export const NO_PERMISSION: Schema<'SheetPermissions'> = { fill: false, validate: false, request_clarification: false, assign: false };

/**
 * The sheet of the step s2 in French: its purpose translated by hand and to review, its actor not translated, its second
 * operation neither, an input of another step with its pain point, an output of its own.
 */
export const frenchSheet = (overrides: Partial<SheetView> = {}): SheetView => sheetViewOf({
  ...ROLES.facilitator, language: 'fr', sheet_id: 'f1', version: 7, completeness: 60,
  content: contentOf({
    actor: 'Assistante', purpose: 'Vérifier la demande', tools: 'Excel, Portail', free_text: null,
    procedure: [{ id: 'o1', text: 'Saisir', tool: 'Portail', nature: null }, { id: 'o2', text: 'Classer', tool: null, nature: 'check' }],
  }),
  translations: {
    ja: {
      actor: null, purpose: translationOf('依頼を確認する', true), tools: translationOf('Excel, ポータル'), free_text: null,
      procedure: [{ text: translationOf('入力する'), tool: translationOf('ポータル') }, { text: null, tool: null }],
    },
  },
  cited_tools: [EXCEL, PORTAL],
  inputs: [inputOf(documentOf('d1', { name: 'Devis', version: 3 }), { used: true, use: documentUseOf('d1', 's2', { pain_point_id: 'p1' }) })],
  outputs: [{ document: documentOf('d2', { name: 'Facture', step_id: 's2', version: 5 }), used_by: [] }],
  pain_points: [painPointOf('p1', { description: 'Ressaisie à la main', action: 'Relier les deux fichiers', version: 6 })],
  document_translations: { d1: { ja: translationOf('見積書') } },
  pain_point_translations: { p1: { description: { ja: translationOf('手入力のやり直し', true) }, action: {} } },
  ...overrides,
});

/** Shows the panel of the sheet on a map shown in Japanese, out of any other language asked; waits for the sheet read. */
export async function readTranslated(view: SheetView, routes: FakeRoutes = {}, overrides: Partial<SheetPanelProps> = {}, language = 'ja') {
  const onShow = vi.fn();
  const shown = mountSheet({ 'GET /api/steps/s2/sheet': { json: view }, ...routes }, {
    step: { ...STEP, laneName: '営業', laneLanguage: 'ja', laneSourceName: 'Commercial' },
    translation: { projectId: PROJECT_ID, language, languages: ['fr', 'en', 'ja'], preferred: ['ja'], onShow }, ...overrides,
  });
  await screen.findByTestId('sheet-read');
  return { ...shown, onShow };
}
