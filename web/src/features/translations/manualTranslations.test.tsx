// manualTranslations.test.tsx
// The manual translations of one name at the keyboard (neutral audit ERGO-01): a language added by « Ajouter une langue » gives its new field the focus, the last one too, whose choice leaves with the list.

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../shared/keyboard/KeyboardContext.tsx';
import { ManualTranslationsDialog } from './ManualTranslationsDialog.tsx';

const NAMED = { name: 'Vérifier la demande', sourceLanguage: 'fr', translations: { en: 'Check the request' }, max: 150 };

/** The dialog of a French name, English given at once, Spanish and German by « Ajouter une langue ». */
function openDialog(languages: readonly string[]) {
  render(
    <KeyboardProvider>
      <ManualTranslationsDialog named={NAMED} languages={languages} preferred={['en']} onSave={() => Promise.resolve(true)} onClose={vi.fn()} />
    </KeyboardProvider>,
  );
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('a language added to the manual translations (neutral audit ERGO-01)', () => {
  it('the last language added: the list leaves, its new field takes the focus', async () => {
    openDialog(['fr', 'en', 'es']);
    await userEvent.selectOptions(screen.getByTestId('manual-translations-add'), 'es');
    expect(screen.queryByTestId('manual-translations-add')).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText('Traduction (Español)'));
  });

  it('a language added while others remain: its new field takes the focus too', async () => {
    openDialog(['fr', 'en', 'es', 'de']);
    await userEvent.selectOptions(screen.getByTestId('manual-translations-add'), 'de');
    expect(screen.getByTestId('manual-translations-add')).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByLabelText('Traduction (Deutsch)'));
  });
});
