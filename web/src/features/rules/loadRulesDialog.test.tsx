// loadRulesDialog.test.tsx
// « Load a rules file » (lot 4, 2.3 and 2.8): the File itself previewed as soon as it is chosen or dropped, the counts and the numbers cited that disappear, « Load » on the preview of the file chosen only, the refusals of the host, the conflict of version, Escape.

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { ApiError } from '../../api/errors.ts';
import { i18next } from '../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../shared/keyboard/KeyboardContext.tsx';
import { LoadRulesDialog, type LoadRulesDialogProps } from './LoadRulesDialog.tsx';
import type { RulesPreview, RulesReply } from './model/rulesTypes.ts';

const PREVIEW: RulesPreview = {
  count: 3, current_count: 2, added: ['PRET-003'], modified: ['PRET-001'], removed: ['ASSUR-1'], removed_still_cited: ['ASSUR-1'],
  retired_still_cited: ['pret-002'], default_language_before: 'fr', default_language_after: 'fr', generated_at: '2026-11-28T08:00:00Z',
};

const REPLY: RulesReply = {
  change: { added: 1, modified: 1, removed: 1 },
  rules: { project_version: 13, language: 'fr', rule_set: null, rules: [], unknown: [], retired_still_cited: [] },
};

const fileOf = (name: string) => new File(['{"formatVersion":"1","rules":[]}'], name, { type: 'application/json' });

function open(change: Partial<LoadRulesDialogProps> = {}) {
  const props: LoadRulesDialogProps = {
    version: 12, preview: vi.fn(() => Promise.resolve(PREVIEW)), load: vi.fn(() => Promise.resolve(REPLY)), reread: vi.fn(() => Promise.resolve(12)),
    onLoaded: vi.fn(), onClose: vi.fn(), ...change,
  };
  const view = render(<KeyboardProvider><LoadRulesDialog {...props} /></KeyboardProvider>);
  return { props, view };
}

const choose = (file: File) => userEvent.upload(screen.getByTestId('rules-load-file'), file);
const loadButton = () => screen.getByRole('button', { name: 'Charger' });

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the choice of the file and its preview', () => {
  it('choosing a file previews it and passes the File itself', async () => {
    const { props } = open();
    const file = fileOf('règles des prêts.json');
    expect(screen.getByTestId('rules-load-file')).toHaveAttribute('accept', '.json');
    await choose(file);
    await screen.findByTestId('rules-preview');
    expect(vi.mocked(props.preview).mock.calls[0]?.[0]).toBe(file);
    expect(screen.getByTestId('rules-load-dialog')).toHaveTextContent('règles des prêts.json');
  });

  it('a file dropped is previewed as one chosen', async () => {
    const { props } = open();
    const file = fileOf('déposé.json');
    fireEvent.drop(screen.getByTestId('rules-load-drop'), { dataTransfer: { files: [file] } });
    await screen.findByTestId('rules-preview');
    expect(vi.mocked(props.preview).mock.calls[0]?.[0]).toBe(file);
  });

  it('the preview shows the counts and the numbers cited that disappear or are retired', async () => {
    open();
    await choose(fileOf('a.json'));
    const preview = await screen.findByTestId('rules-preview');
    expect(preview).toHaveTextContent('3 règles dans le fichier, 2 dans le projet');
    expect(['added', 'modified', 'removed'].map((list) => screen.getByTestId(`rules-preview-${list}`).textContent))
      .toEqual(['Ajoutées : 1PRET-003', 'Modifiées : 1PRET-001', 'Supprimées : 1ASSUR-1']);
    expect(screen.getByTestId('rules-preview-removed-cited')).toHaveTextContent('Supprimées du référentiel alors que des fiches les citentASSUR-1');
    expect(screen.getByTestId('rules-preview-retired-cited')).toHaveTextContent('Passent à l’état retiré alors que des fiches les citentpret-002');
    expect(preview).toHaveTextContent('Un chargement ne s’annule pas par Ctrl+Z.');
  });

  it('a preview that changes nothing says so, and one rule is said in the singular', async () => {
    open({ preview: vi.fn(() => Promise.resolve({ ...PREVIEW, count: 1, current_count: 1, added: [], modified: [], removed: [], removed_still_cited: [], retired_still_cited: [] })) });
    await choose(fileOf('a.json'));
    expect(await screen.findByTestId('rules-note-unchanged')).toHaveTextContent('Rien ne change, sauf la date du chargement.');
    expect(screen.getByTestId('rules-preview')).toHaveTextContent('1 règle dans le fichier, 1 dans le projet');
    expect(screen.queryByTestId('rules-preview-removed-cited')).toBeNull();
  });

  it('an empty file chosen in a project without a rule set says nothing changes, not even the load date', async () => {
    const empty: RulesPreview = {
      ...PREVIEW, count: 0, current_count: 0, added: [], modified: [], removed: [], removed_still_cited: [], retired_still_cited: [],
      default_language_before: null, default_language_after: null,
    };
    open({ preview: vi.fn(() => Promise.resolve(empty)) });
    await choose(fileOf('vide.json'));
    expect((await screen.findByTestId('rules-note-nothing')).textContent).toBe('Rien ne change.');
    expect([screen.queryByTestId('rules-note-unchanged'), screen.queryByTestId('rules-note-removes_all')]).toEqual([null, null]);
    expect(screen.getByTestId('rules-preview')).not.toHaveTextContent('date du chargement');
  });
});

describe('the load', () => {
  it('Load waits for the preview of the file chosen', async () => {
    let give: (preview: RulesPreview) => void = () => undefined;
    const second = new Promise<RulesPreview>((resolve) => { give = resolve; });
    const preview = vi.fn().mockResolvedValueOnce(PREVIEW).mockReturnValueOnce(second);
    const { props } = open({ preview });
    expect(loadButton()).toBeDisabled();
    await choose(fileOf('premier.json'));
    await waitFor(() => { expect(loadButton()).toBeEnabled(); });
    const other = fileOf('second.json');
    await choose(other);
    // The preview of the first file does not stand for the second.
    expect([loadButton().hasAttribute('disabled'), screen.queryByTestId('rules-preview')]).toEqual([true, null]);
    give(PREVIEW);
    await waitFor(() => { expect(loadButton()).toBeEnabled(); });
    await userEvent.click(loadButton());
    expect(vi.mocked(props.load).mock.calls[0]?.[0]).toBe(other);
    expect(props.onLoaded).toHaveBeenCalledWith(REPLY);
  });

  it('a conflict of version reads the rules again and previews again', async () => {
    const load = vi.fn().mockRejectedValueOnce(new ApiError(409, 'CONFLIT_VERSION', 'Modifié par camille.')).mockResolvedValueOnce(REPLY);
    const preview = vi.fn<(file: File) => Promise<RulesPreview>>(() => Promise.resolve(PREVIEW));
    const file = fileOf('a.json');
    function Host() {
      const [version, setVersion] = useState(12);
      const reread = () => { setVersion(13); return Promise.resolve(13); };
      return <LoadRulesDialog version={version} preview={preview} load={load} reread={reread} onLoaded={vi.fn()} onClose={vi.fn()} />;
    }
    render(<KeyboardProvider><Host /></KeyboardProvider>);
    await choose(file);
    await waitFor(() => { expect(loadButton()).toBeEnabled(); });
    await userEvent.click(loadButton());
    expect(await screen.findByTestId('rules-load-conflict')).toHaveTextContent('Le projet a changé depuis l’aperçu.');
    await waitFor(() => { expect(preview).toHaveBeenCalledTimes(2); });
    expect(preview.mock.calls[1]?.[0]).toBe(file);
    await waitFor(() => { expect(loadButton()).toBeEnabled(); });
    await userEvent.click(loadButton());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('a preview made at another version does not stand: Load waits', async () => {
    const { props, view } = open();
    await choose(fileOf('a.json'));
    await waitFor(() => { expect(loadButton()).toBeEnabled(); });
    view.rerender(<KeyboardProvider><LoadRulesDialog {...props} version={13} /></KeyboardProvider>);
    expect(loadButton()).toBeDisabled();
  });

  it('a version read again while the dialog is open previews the same file again and says the project changed (R2-8)', async () => {
    const { props, view } = open();
    const file = fileOf('a.json');
    await choose(file);
    await waitFor(() => { expect(loadButton()).toBeEnabled(); });
    view.rerender(<KeyboardProvider><LoadRulesDialog {...props} version={13} /></KeyboardProvider>);
    expect(await screen.findByTestId('rules-load-conflict')).toHaveTextContent('Le projet a changé depuis l’aperçu.');
    await waitFor(() => { expect(loadButton()).toBeEnabled(); });
    expect(vi.mocked(props.preview).mock.calls.map(([sent]) => sent)).toEqual([file, file]);
    await userEvent.click(loadButton());
    expect(vi.mocked(props.load).mock.calls.map(([sent]) => sent)).toEqual([file]);
  });
});

describe('the refusals of the host and the dialog', () => {
  it('a file too large and a body too large show the message of the host', async () => {
    const preview = vi.fn()
      .mockRejectedValueOnce(new ApiError(400, 'FICHIER_TROP_GROS', 'Le fichier dépasse 5 Mo.', { max: 5 }))
      .mockRejectedValueOnce(new ApiError(413, 'REQUETE_TROP_GROSSE', 'La requête dépasse 6 Mo.', { max: 6, unit: 'MB' }));
    open({ preview });
    await choose(fileOf('gros.json'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le fichier dépasse 5 Mo.');
    await choose(fileOf('plus-gros.json'));
    await waitFor(() => { expect(screen.getByRole('alert')).toHaveTextContent('La requête dépasse 6 Mo.'); });
    expect([loadButton().hasAttribute('disabled'), screen.queryByTestId('rule-faults')]).toEqual([true, null]);
  });

  it('a refused file shows the message and its faults', async () => {
    const errors = [{ path: 'rules[1].id', code: 'VALEUR_INVALIDE', message: 'rules[1].id : numéro déjà donné.', reason: 'duplicate', id: 'PRET-001' }];
    open({ preview: vi.fn(() => Promise.reject(new ApiError(400, 'FICHIER_INVALIDE', 'Le fichier n’a pas pu être ouvert : 1 problème(s) à corriger.', { count: 1, errors }))) });
    await choose(fileOf('abîmé.json'));
    expect(await screen.findByTestId('rule-faults')).toHaveTextContent('rules[1].id : numéro déjà donné.');
    expect(screen.getByRole('alert')).toHaveTextContent('Le fichier n’a pas pu être ouvert');
  });

  it('the dialog closes on Escape and gives the focus back', async () => {
    function Host() {
      const [shown, setShown] = useState(false);
      return (
        <>
          <button type="button" aria-label="opener" data-testid="opener" onClick={() => { setShown(true); }} />
          {shown && <LoadRulesDialog version={1} preview={vi.fn()} load={vi.fn()} reread={vi.fn()} onLoaded={vi.fn()} onClose={() => { setShown(false); }} />}
        </>
      );
    }
    render(<KeyboardProvider><Host /></KeyboardProvider>);
    await userEvent.click(screen.getByTestId('opener'));
    expect(screen.getByRole('dialog', { name: 'Charger un fichier de règles' })).toContainElement(document.activeElement as HTMLElement);
    await userEvent.keyboard('{Escape}');
    expect([screen.queryByRole('dialog'), document.activeElement]).toEqual([null, screen.getByTestId('opener')]);
  });
});
