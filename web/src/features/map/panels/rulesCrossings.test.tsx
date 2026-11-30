// rulesCrossings.test.tsx
// The panel of the rule set crossed with the other panels of the dock (audit I-08): a layer turned on shows its panel over the rules; a rule set loaded from the File menu shows its panel over the one open.

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EMPTY_RULES, openRulesPanel, rulesStore } from '../../rules/rulesStore.ts';
import type { RulesView } from '../../rules/model/rulesTypes.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { chooseFileEntry } from '../../../test/fileMenu.ts';
import { PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { EMPTY_SEARCH, searchStore } from '../search/searchStore.ts';
import { askOf, openSearch } from '../search/useSearch.ts';
import { showRules } from './RulesDock.tsx';

const RULES = `/api/projects/${PROJECT_ID}/rules`;
const EMPTY: RulesView = { project_version: 3, language: 'fr', rule_set: null, rules: [], unknown: [], retired_still_cited: [] };
const LOADED: RulesView = { ...EMPTY, project_version: 4, rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: 'regles.json', generated_at: null, default_language: 'fr', count: 0 } };
const PREVIEW = {
  count: 0, current_count: 0, added: [], modified: [], removed: [], removed_still_cited: [], retired_still_cited: [],
  default_language_before: null, default_language_after: 'fr', generated_at: null,
};

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  rulesStore.setState({ ...EMPTY_RULES });
  searchStore.setState({ ...EMPTY_SEARCH });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const dock = () => screen.getByTestId('side-dock');

describe('the panel of the rule set crossed with the other panels (audit I-08)', () => {
  it('(a) a layer turned on while the rules are open shows its panel: « Analyse », then the value stream', async () => {
    fakeApi({ [`GET ${RULES}`]: { json: EMPTY } });
    const { editor } = await showEditor(sampleMap());
    for (const [layer, panel] of [['showAnalysis', 'analysis'], ['showValueStream', 'stream']] as const) {
      act(() => {
        editor.preferences.getState().set('showAnalysis', false);
        editor.preferences.getState().set('showValueStream', false);
        showRules(editor, PROJECT_ID);
      });
      await waitFor(() => { expect(dock()).toHaveAttribute('data-panel', 'rules'); });
      act(() => {
        editor.preferences.getState().set(layer, true);
      });
      expect([layer, dock().getAttribute('data-panel')]).toEqual([layer, panel]);
    }
    expect(within(dock()).getByTestId('stream-basis')).toBeInTheDocument();
  });

  it('(b) a rule set loaded from the File menu while the sheet or the search is open shows the panel of the rules', async () => {
    fakeApi({
      [`GET ${RULES}`]: { json: EMPTY }, [`POST ${RULES}/preview`]: { json: PREVIEW },
      [`PUT ${RULES}`]: { json: { change: { added: 0, modified: 0, removed: 0 }, rules: LOADED } }, 'GET /api/steps/s2/sheet': { pending: true },
    });
    const { editor } = await showEditor(sampleMap());
    for (const opened of ['sheet', 'search'] as const) {
      act(() => {
        openRulesPanel(null);
        if (opened === 'sheet') editor.store.setState({ openSheet: 's2' });
        else {
          const ask = askOf(editor);
          if (ask !== null) openSearch(ask);
        }
      });
      await waitFor(() => { expect(dock()).toHaveAttribute('data-panel', opened); });
      act(() => {
        editor.floating.getState().open({ kind: 'menu', target: { kind: 'file' }, at: { x: 10, y: 40 } });
      });
      await chooseFileEntry('file.rules');
      const dialog = await screen.findByRole('dialog', { name: 'Charger un fichier de règles' });
      await userEvent.upload(within(dialog).getByTestId('rules-load-file'), new File(['{"formatVersion":"1","rules":[]}'], 'regles.json'));
      await waitFor(() => { expect(within(dialog).getByRole('button', { name: 'Charger' })).toBeEnabled(); });
      await userEvent.click(within(dialog).getByRole('button', { name: 'Charger' }));
      await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
      expect([opened, dock().getAttribute('data-panel')]).toEqual([opened, 'rules']);
    }
  });

  it('(b) loaded from the shortcut of the sheet, the rule set leaves the sheet open, its panel under it', async () => {
    fakeApi({
      [`GET ${RULES}`]: { json: EMPTY }, [`POST ${RULES}/preview`]: { json: PREVIEW },
      [`PUT ${RULES}`]: { json: { change: { added: 0, modified: 0, removed: 0 }, rules: LOADED } }, 'GET /api/steps/s2/sheet': { pending: true },
    });
    const { editor } = await showEditor(sampleMap());
    act(() => {
      editor.store.setState({ openSheet: 's2' });
      editor.floating.getState().open({ kind: 'rules-load' });
    });
    const dialog = await screen.findByRole('dialog', { name: 'Charger un fichier de règles' });
    await userEvent.upload(within(dialog).getByTestId('rules-load-file'), new File(['{"formatVersion":"1","rules":[]}'], 'regles.json'));
    await waitFor(() => { expect(within(dialog).getByRole('button', { name: 'Charger' })).toBeEnabled(); });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Charger' }));
    await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
    expect([dock().getAttribute('data-panel'), rulesStore.getState().open]).toEqual(['sheet', true]);
  });
});
