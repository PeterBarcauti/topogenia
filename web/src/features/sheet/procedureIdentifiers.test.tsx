// procedureIdentifiers.test.tsx
// The operations of the procedure keep their identifiers through the form (3.6, lot 13, task 13.25): two of the same text put in the other order leave each with its own, a line typed takes the one the host gave it, so that a translation follows its operation.

import { act, fireEvent, screen } from '@testing-library/react';
import { i18next } from '../../shared/i18n/i18n.ts';
import { callsTo } from '../../test/fakeApi.ts';
import { renderSheet } from '../../test/sheetPanel.tsx';
import { contentOf, sheetViewOf } from '../../test/sheets.ts';

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const type = (testId: string, value: string) => {
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
};
const task = (id: string, text: string, nature: 'check' | null = null) => ({ id, text, tool: null, nature });
const view = (version: number, procedure: ReturnType<typeof task>[]) => sheetViewOf({ status: 'draft', version, content: contentOf({ procedure }) });

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the identifiers of the operations', () => {
  const sentProcedures = (sent: Awaited<ReturnType<typeof renderSheet>>['sent']) =>
    callsTo(sent, 'PUT', '/api/steps/s2/sheet').map((call) => (call.body as { procedure: unknown }).procedure);

  it('two operations of the same text put in the other order leave each with its own identifier', async () => {
    const { sent } = await renderSheet(view(3, [task('o1', 'Contrôler'), task('o2', 'Contrôler', 'check')]), {
      'PUT /api/steps/s2/sheet': { json: view(4, [task('o2', 'Contrôler', 'check'), task('o1', 'Contrôler')]) },
    });
    fireEvent.click(screen.getByTestId('procedure-up-2'));
    await wait(1200);
    expect(sentProcedures(sent)).toEqual([[task('o2', 'Contrôler', 'check'), task('o1', 'Contrôler')]]);
  });

  it('a line typed leaves without identifier, then with the one the host gave it, its text changed meanwhile or not', async () => {
    const { sent } = await renderSheet(view(3, [task('o1', 'Saisir')]), {
      'PUT /api/steps/s2/sheet': [{ json: view(4, [task('o1', 'Saisir'), task('o2', 'Classer')]) }, { json: view(5, [task('o2', 'Classer le dossier'), task('o1', 'Saisir')]) }],
    });
    fireEvent.click(screen.getByTestId('procedure-add'));
    type('procedure-text-2', 'Classer');
    await wait(1200);
    type('procedure-text-2', 'Classer le dossier');
    fireEvent.click(screen.getByTestId('procedure-up-2'));
    await wait(1200);
    expect(sentProcedures(sent)).toEqual([
      [task('o1', 'Saisir'), { id: null, text: 'Classer', tool: null, nature: null }],
      [task('o2', 'Classer le dossier'), task('o1', 'Saisir')],
    ]);
  });
});
