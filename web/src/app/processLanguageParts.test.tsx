// processLanguageParts.test.tsx
// A project translated in its sheets or its notes only (3.6, lot 13): the list of the languages in the header, and the fields the manual translations open, count it as translated, as the dialog of the translations does; the header says how far each part is, without the translations « to review ».

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translatedInto } from '../features/map/state/actions/translations.ts';
import { i18next } from '../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../shared/keyboard/KeyboardContext.tsx';
import type { OpenProject } from '../shared/state/openProject.ts';
import { processLanguage, type ProjectLanguages } from '../shared/state/processLanguage.ts';
import { PROJECT_ID, sampleMap } from '../test/maps.ts';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { ProcessLanguageMenu } from './ProcessLanguageMenu.tsx';
import { ProfileProvider } from './profile/ProfileProvider.tsx';

/** The map in English whole, its sheets not at all; Spanish on the notes alone; Portuguese on the sheets alone; German nowhere. */
const PARTS: ProjectLanguages = {
  origin: 'fr', total: 4, written: { fr: 4, en: 4 }, sheets: { total: 10, written: { fr: 10, pt: 5 } }, notes: { total: 2, written: { fr: 2, es: 2 } }, stale: { en: 3 },
};
const CODES = ['fr', 'en', 'es', 'pt', 'de'];

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  processLanguage.setState({ chosen: {} });
});

/** The list open for a project with the languages given. */
async function openList(languages: ProjectLanguages): Promise<HTMLElement> {
  const { source } = fakeSource([profileOf({ languages: CODES })]);
  const project: OpenProject = { id: PROJECT_ID, code: 'VIS', breadcrumb: [], canEdit: false, openFileMenu: () => undefined, languages };
  render(<KeyboardProvider><ProfileProvider source={source}><ProcessLanguageMenu project={project} /></ProfileProvider></KeyboardProvider>);
  await vi.waitFor(() => { expect(source.read).toHaveBeenCalledTimes(1); });
  await userEvent.click(screen.getByTestId('process-language'));
  return screen.getByTestId('process-language-list');
}

const titleOf = (code: string) => screen.getByTestId(`process-language-${code}`).querySelector('.pl-coverage')?.getAttribute('title')?.replaceAll(/\s/gu, ' ');

describe('a language written in the sheets or the notes alone', () => {
  it('stands among the translated ones in the header, whose hover says how far each part is', async () => {
    const list = await openList(PARTS);
    const inOrder = within(list).getAllByRole('presentation').map((group) => group.textContent);
    expect(inOrder).toEqual(['Langue d’origine', 'Traduit', 'Pas encore traduit']);
    const [, after] = list.textContent.split('Traduit');
    const [translated, untranslated] = [after?.split('Pas encore traduit')[0], after?.split('Pas encore traduit')[1]];
    expect(['English', 'Español', 'Português', 'Deutsch'].map((name) => [translated?.includes(name), untranslated?.includes(name)])).toEqual([[true, false], [true, false], [true, false], [false, true]]);
    expect(['en', 'es', 'pt'].map(titleOf)).toEqual(['Carte : 100 % · Fiches : 0 % · Notes : 0 %', 'Carte : 0 % · Fiches : 0 % · Notes : 100 %', 'Carte : 0 % · Fiches : 50 % · Notes : 0 %']);
  });

  it('a project without a sheet nor a note keeps its one share', async () => {
    await openList({ origin: 'fr', total: 4, written: { fr: 4, en: 3 } });
    expect(titleOf('en')).toBe('75 % des textes traduits');
  });

  it('opens its field at once in the manual translations of the map', () => {
    expect(translatedInto(sampleMap({ languages: { ...PARTS, sheets: PARTS.sheets ?? { total: 0, written: {} }, notes: PARTS.notes ?? { total: 0, written: {} }, stale: {} } }), CODES, undefined)).toEqual(['fr', 'en', 'es', 'pt']);
  });
});
