// rulesEscape.test.tsx
// Escape in the panel of the rule set on the map (audit I-09): it closes the panel as every other panel, from its search too; a rule unfolded folds first, the panel closing at the next press.

import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Rule, RulesView } from '../../rules/model/rulesTypes.ts';
import { EMPTY_RULES, rulesStore } from '../../rules/rulesStore.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { showRules } from './RulesDock.tsx';

const RULE: Rule = {
  id: 'PRET-001', status: 'approved', title: { language: 'fr', text: 'Prêt d’une œuvre' }, text: { language: 'fr', text: 'Un constat d’état.' }, example: null,
  source_version: 2, approved_by: null, approved_on: null, updated_on: null, url: null, steps: [{ step_id: 's2', map_id: MAP_ID, code: 'VIS-E002', label: 'Vérifier la demande' }],
};
const LOADED: RulesView = {
  project_version: 4, language: 'fr', unknown: [], retired_still_cited: [], rules: [RULE],
  rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: 'regles.json', generated_at: null, default_language: 'fr', count: 1 },
};

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  rulesStore.setState({ ...EMPTY_RULES });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The map shown, the panel of the rules open on one rule (or on the view given). */
async function showPanel(view: RulesView = LOADED) {
  fakeApi({ [`GET /api/projects/${PROJECT_ID}/rules`]: { json: view } });
  const { editor } = await showEditor(sampleMap());
  act(() => {
    showRules(editor, PROJECT_ID);
  });
  return { editor, row: view.rules.length === 0 ? null : await screen.findByTestId('rules-row-PRET-001') };
}

describe('Escape in the panel of the rule set (audit I-09)', () => {
  it('closes the panel from a rule of the list', async () => {
    const { row } = await showPanel();
    act(() => {
      row?.focus();
    });
    await userEvent.keyboard('{Escape}');
    expect(rulesStore.getState().open).toBe(false);
    expect(screen.queryByTestId('rules-panel')).not.toBeInTheDocument();
  });

  it('closes the panel from its search field', async () => {
    await showPanel();
    await userEvent.click(screen.getByTestId('rules-search'));
    await userEvent.keyboard('{Escape}');
    expect(rulesStore.getState().open).toBe(false);
    expect(screen.queryByTestId('rules-panel')).not.toBeInTheDocument();
  });

  it('a rule unfolded folds first, the panel staying open; the next Escape closes the panel', async () => {
    const { row } = await showPanel();
    if (row === null) throw new Error('No rule');
    await userEvent.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(row);
    expect(screen.getByTestId('rules-panel')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => { expect(screen.queryByTestId('rules-panel')).not.toBeInTheDocument(); });
  });

  it('opened by the button of the header, the focus left out of it, Escape closes the panel; a rule set empty too (R2-2)', async () => {
    for (const view of [LOADED, { ...LOADED, rule_set: null, rules: [] }]) {
      await showPanel(view);
      await screen.findByTestId('rules-panel');
      act(() => {
        (document.activeElement as HTMLElement | null)?.blur();
      });
      expect(document.activeElement?.closest('[data-testid="rules-panel"]') ?? null).toBeNull();
      await userEvent.keyboard('{Escape}');
      expect([view.rules.length, rulesStore.getState().open]).toEqual([view.rules.length, false]);
      expect(screen.queryByTestId('rules-panel')).not.toBeInTheDocument();
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it('a rule unfolded, the focus out of the panel: Escape folds it first, then closes the panel', async () => {
    const { row } = await showPanel();
    if (row === null) throw new Error('No rule');
    await userEvent.click(row);
    act(() => {
      row.blur();
    });
    await userEvent.keyboard('{Escape}');
    expect([row.getAttribute('aria-expanded'), rulesStore.getState().open]).toEqual(['false', true]);
    await userEvent.keyboard('{Escape}');
    expect(rulesStore.getState().open).toBe(false);
  });

  it('folded to its strip, the panel leaves Escape to the map', async () => {
    const { editor } = await showPanel();
    act(() => {
      editor.dock.getState().fold('rules', true);
    });
    await screen.findByTestId('side-dock-strip');
    await userEvent.keyboard('{Escape}');
    expect(rulesStore.getState().open).toBe(true);
  });
});
