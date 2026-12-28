// presenterCargo.test.tsx
// The documents a flow carries beside the light of a passage of the presentation, by the language the presentation is shown in (task 2.22, reprise c, and r1): in French a middle dot between spaces as the 3.5 wrote it, in Japanese the middle dot without a space, whatever the language of the interface.

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18next.changeLanguage('fr');
});

/** The documents beside the point of each flow lit, as written. */
const cargoTexts = (): (string | null | undefined)[] => screen.getAllByTestId('presenter-cargo').map((item) => item.querySelector(':scope > span')?.textContent);

/**
 * The documents beside the point of the flow of the sample that carries two, the map shown in the language given (else in
 * the language of the interface), the presentation opened on F5 and set on the passage it lights.
 */
async function cargo(shown?: string): Promise<(string | null | undefined)[]> {
  const { editor } = await showEditor(sampleMap());
  if (shown !== undefined) {
    act(() => {
      editor.store.getState().show({ language: shown, origin: 'fr', locked: false });
    });
  }
  act(() => {
    fireEvent.keyDown(window, { key: 'F5' });
  });
  for (let scene = 0; scene < 12 && screen.queryAllByTestId('presenter-cargo').length === 0; scene++) {
    act(() => {
      editor.presenter.setState({ player: { ...editor.presenter.getState().player, scene, elapsed: 0 } });
    });
  }
  return cargoTexts();
}

describe('the documents of a flow lit in a passage, by the language of the screen (task 2.22, reprise c)', () => {
  it('a middle dot between spaces in French, as the 3.5 wrote it', async () => {
    expect(await cargo()).toEqual(['Bon de commande · Devis']);
  });

  it('the Japanese middle dot without a space in Japanese', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    expect(await cargo()).toEqual(['Bon de commande・Devis']);
  });
});

describe('the documents of a flow lit in a passage, in the language the presentation is shown in (task 2.22, reprise c r1)', () => {
  it('the interface in French, the map shown in Japanese: the Japanese middle dot without a space, as the video of the same presentation', async () => {
    await loadLanguage('ja');
    await cargo('ja');
    await waitFor(() => { expect(cargoTexts()).toEqual(['Bon de commande・Devis']); });
  });

  it('the interface in Japanese, the map shown in French: the middle dot between spaces, as the 3.5 wrote it', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    await cargo('fr');
    await waitFor(() => { expect(cargoTexts()).toEqual(['Bon de commande · Devis']); });
  });
});
