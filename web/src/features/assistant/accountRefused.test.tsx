// accountRefused.test.tsx
// The refusal of the account by the AI provider as the page says it: its own sentence in the test of the connection and in the panel of the assistant, never the one of a model unknown, with the sentence of the provider shown under it; its texts in three languages (3.7, lot D).

import { render, screen } from '@testing-library/react';
import { i18next } from '../../shared/i18n/i18n.ts';
import english from '../../shared/i18n/fragments/37-lotD-d2.en.json';
import french from '../../shared/i18n/fragments/37-lotD-d2.fr.json';
import japanese from '../../shared/i18n/fragments/37-lotD-d2.ja.json';
import { TestOutcome } from './AssistantFields.tsx';
import { createAssistantStore } from './panel/assistantStore.ts';
import { FailureCard } from './panel/TurnCards.tsx';

const SAID = 'Error 002: Access to Bedrock models is not allowed for this account.';
const TEXT = 'Le fournisseur refuse l’accès de ce compte au modèle : cela se règle auprès du fournisseur, pas dans les paramètres de l’IA.';

beforeAll(() => {
  // The texts of the task wait in their fragment for the merge into the language files: read here as the merge will write them.
  i18next.addResourceBundle('fr', 'translation', french, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the account refused by the provider', () => {
  it('is said by the test of the connection with the sentence of the provider under it, not as a model unknown', () => {
    render(<TestOutcome profile="" outcome={{ succeeded: false, model: null, duration_milliseconds: 120, input_tokens: null, output_tokens: null, failure: 'account_refused', detail: SAID }} />);
    const failed = screen.getByTestId('assistant-test-failed');
    expect([...failed.querySelectorAll('p')].map((line) => line.textContent)).toEqual([TEXT, SAID]);
    expect(failed).not.toHaveTextContent(i18next.t('assistant.failures.model_unknown'));
  });

  it('is said by the panel of the assistant with the sentence of the provider under it', () => {
    const store = createAssistantStore({ mapId: () => 'map', selection: () => [] });
    render(<FailureCard turn={{ kind: 'failure', id: 1, intent: 'create', failure: 'account_refused', detail: SAID, message: null, retry: null }}
      context={{ store, status: null, home: false, reveal: () => undefined }} />);
    const card = screen.getByTestId('assistant-failure');
    expect(card).toHaveAttribute('data-failure', 'account_refused');
    expect([...card.querySelectorAll('p')].map((line) => line.textContent)).toEqual([TEXT, SAID]);
  });

  it('has its texts in French, English and Japanese under the same keys, without a long dash', () => {
    for (const fragment of [french, english, japanese]) {
      const texts = [fragment.assistant.failures.account_refused, fragment.assistant.panel.failures.account_refused];
      for (const text of texts) {
        expect(text.trim()).not.toBe('');
        expect(text).not.toContain(String.fromCharCode(0x2014));
      }
    }
    expect(japanese.assistant.failures.account_refused).not.toBe(english.assistant.failures.account_refused);
  });
});
