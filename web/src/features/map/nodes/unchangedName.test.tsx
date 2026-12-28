// unchangedName.test.tsx
// A name left as it was writes nothing (decision 135, point 8): opened by a double click, by F2 (in a translation too) or by a letter, left or validated by Enter, in the original language and in a translation, for a step and for a lane; a name opened by a letter, emptied or typed back to the name saved, writes nothing; changed, it is written.

import { act, cleanup, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { chooseProcessLanguage, processLanguage } from '../../../shared/state/processLanguage.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap } from '../../../test/maps.ts';
import { createMapEditor } from '../state/editor.ts';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  processLanguage.setState({ chosen: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
});

/** Every write a name of the step s2 or of the lane l1 may send, in its own language or as a translation. */
const WRITES = {
  'PATCH /api/steps/s2': { json: replyOf(sampleMap()) },
  'PUT /api/steps/s2/translations': { json: replyOf(sampleMap()) },
  'PATCH /api/lanes/l1': { json: replyOf(sampleMap()) },
};

/** The sample map, in French with some names in English, shown in its language of origin (null) or in English. */
async function shownIn(language: 'en' | null) {
  if (language !== null) chooseProcessLanguage(PROJECT_ID, language);
  const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), languages: ['fr', 'en', 'pt'] });
  const { container } = renderMapScreen({ mapId: MAP_ID, editor });
  const canvas = await within(container).findByTestId('map-canvas');
  return { editor, canvas };
}

const node = (canvas: HTMLElement, id: string) => canvas.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement;

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

/** How a name field is left: validated by Enter, or left by the focus going elsewhere. */
const LEAVINGS = {
  enter: () => userEvent.keyboard('{Enter}'),
  blur: () => {
    act(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
  },
} as const;

/** The name of the step s2 and of the lane l1 as they are typed from, in the language shown. */
const SAVED = { fr: { step: 'Vérifier la demande', lane: 'Commercial' }, en: { step: 'Check the request', lane: 'Visits' } } as const;

describe('a name left as it was (decision 135, point 8)', { timeout: 90_000 }, () => {
  it('a name left as it was writes nothing, left or validated by Enter, in the original language and in a translation, for a step and for a lane', async () => {
    for (const language of [null, 'en'] as const) {
      for (const [how, leave] of Object.entries(LEAVINGS)) {
        const sent = fakeApi(WRITES);
        const { editor, canvas } = await shownIn(language);
        const saved = SAVED[language ?? 'fr'];
        const values: string[] = [];
        fireEvent.doubleClick(node(canvas, 's2'));
        values.push(within(canvas).getByTestId<HTMLTextAreaElement>('step-label-input').value);
        await leave();
        // F2 opens the name for who may change the structure, and its translation for who may translate it (editCommands.ts, `rename`).
        act(() => {
          editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
          node(canvas, 's2').focus();
        });
        await userEvent.keyboard('{F2}');
        values.push(within(canvas).getByTestId<HTMLTextAreaElement>('step-label-input').value);
        await leave();
        fireEvent.doubleClick(within(canvas).getByTestId('lane-head-VIS-C01'));
        values.push(within(canvas).getByTestId<HTMLTextAreaElement>('lane-name-input').value);
        await leave();
        await settle();
        expect([language, how, values, sent]).toEqual([language, how, [saved.step, saved.step, saved.lane], []]);
        cleanup();
      }
    }
  });

  it('a name opened by a letter writes nothing when emptied or typed back to the name saved; changed, it is written', async () => {
    for (const language of [null, 'en'] as const) {
      const sent = fakeApi(WRITES);
      const { editor, canvas } = await shownIn(language);
      const saved = SAVED[language ?? 'fr'].step;
      const typed = async (first: string, rest: string) => {
        act(() => {
          editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
          node(canvas, 's2').focus();
        });
        await userEvent.keyboard(first);
        await userEvent.keyboard(rest);
      };
      await typed('k', '{Backspace}{Enter}');
      await typed(saved.slice(0, 1), `${saved.slice(1)}{Enter}`);
      await settle();
      expect([language, sent]).toEqual([language, []]);
      await typed(saved.slice(0, 1), `${saved.slice(1)} 2{Enter}`);
      await vi.waitFor(() => {
        expect(language === null ? callsTo(sent, 'PATCH', '/api/steps/s2').map((call) => call.body) : callsTo(sent, 'PUT', '/api/steps/s2/translations').map((call) => call.body))
          .toEqual([language === null ? { label: `${saved} 2` } : { translations: { en: `${saved} 2` } }]);
      });
      cleanup();
    }
  });
});
