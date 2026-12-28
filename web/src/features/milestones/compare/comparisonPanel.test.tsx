// comparisonPanel.test.tsx
// The panel of the differences of a comparison (contract 4.2 to 4.7, ADR 130): the list by kind with its counts, a line that shows its element, the notes of the head, the reader without any draft, the gap in words, the strip, no difference.

import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { showEditor } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, comparisonApi, comparisonOf, differenceOf, EMPTY_DIFFERENCE, readerComparison } from '../../../test/milestones.ts';
import { CURRENT_STATE, type StateComparisonView, type StateDifference } from '../api/milestonesApi.ts';
import { comparisonView } from '../comparisonView.ts';
import { ComparisonPanel } from './ComparisonPanel.tsx';

const writing = { language: 'fr', workdayHours: 7, t: (key: string) => key };

afterEach(() => {
  act(() => { comparisonView.getState().close(); });
  vi.unstubAllGlobals();
});

const showPanel = (value: StateComparisonView, onShow = vi.fn()) => {
  render(<ComparisonPanel comparison={{ state: 'ready', value }} waiting={false} writing={writing} onShow={onShow} />);
  return onShow;
};

/** Opens a folded group of the list, as a click on its title does. */
const unfold = (object: string) => {
  const group = screen.getByTestId<HTMLDetailsElement>(`comparison-group-${object}`);
  act(() => {
    group.open = true;
    group.dispatchEvent(new Event('toggle'));
  });
  return group;
};

describe('the list of the differences in French, as the 3.5 wrote it (task 2.22)', () => {
  beforeEach(async () => {
    await i18next.changeLanguage('fr');
  });

  afterEach(async () => {
    await i18next.changeLanguage('en');
  });

  it('joins the counts and the fields changed by commas', () => {
    showPanel(comparisonOf());
    expect(screen.getByTestId('comparison-counts-step')).toHaveTextContent('1 Ajout, 1 Modification, 1 Retrait');
    expect(within(unfold('step')).getAllByRole('button')[0]?.textContent).toBe('ModificationACH-E004Commander en ligneLibellé, Automatisation');
  });

  it('joins the sentences of a list cut by a space', () => {
    showPanel(comparisonOf({ difference: differenceOf({ truncated: true, changes: [] }) }));
    expect(screen.getByTestId('comparison-truncated').textContent).toBe(
      'Liste coupée à 2 000 différences. Les comptes restent complets. Les marques des cartes sont donc partielles : un élément sans marque a pu changer.');
  });
});

describe('the list of the differences in Japanese (task 2.22)', () => {
  beforeEach(async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
  });

  afterEach(async () => {
    await i18next.changeLanguage('en');
  });

  it('joins the counts and the fields changed by the ideographic comma, the sentences of a list cut by nothing', () => {
    showPanel(comparisonOf());
    expect(screen.getByTestId('comparison-counts-step').textContent).toContain('追加 1 件、変更 1 件、削除 1 件');
    expect(within(unfold('step')).getAllByRole('button')[0]?.textContent).toMatch(/ラベル、自動化$/);
    cleanup();
    showPanel(comparisonOf({ difference: differenceOf({ truncated: true, changes: [] }) }));
    expect(screen.getByTestId('comparison-truncated').textContent).toBe(
      '一覧は 2,000 件の差分で切れています。件数は完全なままです。そのため、マップ上の印は一部だけです。印のない要素も変更されている可能性があります。');
  });
});

describe('the list of the differences', () => {
  it('lists the changes by kind in the order received with their counts', () => {
    showPanel(comparisonOf());
    const groups = within(screen.getByTestId('comparison-list')).getAllByRole('group');
    expect(groups.map((group) => group.dataset.testid)).toEqual(
      ['project', 'lane', 'step', 'flow', 'sheet', 'document', 'use', 'pain_point'].map((object) => `comparison-group-${object}`));
    expect(screen.getByTestId('comparison-counts-step')).toHaveTextContent('1 Added, 1 Changed, 1 Removed');
    const steps = unfold('step');
    expect(within(steps).getAllByRole('button').map((line) => line.textContent)).toEqual([
      'ChangedACH-E004Commander en ligneLabel, Automation', 'RemovedACH-E007Relancer le fournisseur', 'AddedACH-E012Valider la commande',
    ]);
    expect(within(unfold('flow')).getByRole('button')).toHaveAccessibleName('Show ACH-E004 to ACH-E012 (Added)');
  });

  it('says the list is cut and gives the counts', () => {
    showPanel(comparisonOf({ difference: differenceOf({ truncated: true, changes: [] }) }));
    // The marks of the maps are partial too (review of lots 5 and 6, minor 7).
    expect(screen.getByTestId('comparison-truncated').textContent).toBe(
      'List cut at 2,000 differences. The counts stay complete. The marks on the maps are therefore partial: an element without a mark may have changed.');
    // The kinds whose lines were cut keep their group and their whole counts.
    expect(screen.getByTestId('comparison-counts-pain_point')).toHaveTextContent('1 Changed');
  });

  it('says the texts not compared when the languages differ', () => {
    showPanel(comparisonOf({ difference: differenceOf({ before_language: 'en', texts_not_compared: 3 }) }));
    expect(screen.getByTestId('comparison-languages')).toHaveTextContent('Different source languages: 3 translated texts not compared.');
    showPanel(comparisonOf());
    expect(screen.getAllByTestId('comparison-languages')).toHaveLength(1);
  });

  it('says no difference when is_empty', () => {
    showPanel(comparisonOf({ difference: EMPTY_DIFFERENCE }));
    expect(screen.getByTestId('comparison-none')).toHaveTextContent('No differences.');
    expect(screen.queryByTestId('comparison-list')).toBeNull();
    // The generated contract marks is_empty optional: without it, no count says the same.
    const withoutFlag: StateDifference = { ...EMPTY_DIFFERENCE };
    delete withoutFlag.is_empty;
    showPanel(comparisonOf({ difference: withoutFlag }));
    expect(screen.getAllByTestId('comparison-none')).toHaveLength(2);
  });
});

describe('the roles in the panel', () => {
  it('says to a contributor that the gap is not that of his Analysis panel', () => {
    showPanel({ ...readerComparison(), role: 'contributor' });
    expect(screen.getByTestId('comparison-contributor')).toHaveTextContent('The gap shown follows the validated sheets: it is not the one in your Analysis panel.');
  });

  it('the reader of example 3.2 has no sheet line and no word of a draft', () => {
    showPanel(readerComparison());
    expect(screen.queryByTestId('comparison-group-sheet')).toBeNull();
    expect(screen.queryByTestId('comparison-contributor')).toBeNull();
    expect(screen.getByTestId('comparison-panel').textContent).not.toMatch(new RegExp('brouillon|draft', 'i'));
  });
});

describe('the gap and the strip', () => {
  it('writes unchanged, not comparable and unknown in the gap', () => {
    showPanel(comparisonOf({ indicators: [...(comparisonOf().indicators ?? []), { indicator: 'coverage', before: null, after: null, gain: null, gain_share: null, better: null }] }));
    const gap = (code: string) => screen.getAllByTestId(`comparison-gap-${code}`).at(-1)?.lastElementChild;
    expect(gap('other_wait_hours')).toHaveTextContent(/^unchanged$/);
    expect(gap('rolled_complete_accurate')).toHaveTextContent(/^not comparable$/);
    expect(gap('coverage')).toHaveTextContent(/^unknown$/);
    expect(gap('lead_hours')).toHaveClass('is-better');
    // Better or worse said in words too, not by the colour alone (review of lots 5 and 6, minor 6).
    expect(gap('lead_hours')).toHaveAttribute('title', 'better');
    expect(gap('lead_hours')?.textContent).toMatch(/^−.+ \(−24\s?% relative to before\), better$/);
    expect(gap('open_pain_points')).toHaveAttribute('title', 'worse');
    expect(gap('open_pain_points')).toHaveTextContent(/^\+2, worse$/);
  });

  it('folds to a strip and opens again with the keyboard', async () => {
    showPanel(comparisonOf());
    await userEvent.click(screen.getByTestId('comparison-panel-fold'));
    expect(screen.queryByTestId('comparison-list')).toBeNull();
    const unfoldButton = screen.getByTestId('comparison-panel-unfold');
    expect(unfoldButton).toHaveFocus();
    expect(unfoldButton).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{Enter}');
    expect(screen.getByTestId('comparison-list')).toBeInTheDocument();
    expect(screen.getByTestId('comparison-panel-fold')).toHaveFocus();
  });
});

describe('a line of the list', () => {
  it('a click on a line shows the element on its side and on its map', async () => {
    const detail = { parent_step: 5 };
    const changes = [...differenceOf().changes, {
      object: 'step' as const, nature: 'changed' as const, key: { number: 21, target: null, direction: null, name: null }, fields: ['label'],
      before: { code: 'ACH-E021', target_code: null, step: 21, map: detail, rank: null, text: 'Ranger' },
      after: { code: 'ACH-E021', target_code: null, step: 21, map: detail, rank: null, text: 'Ranger' },
    }];
    comparisonApi({ comparison: { json: comparisonOf({ difference: differenceOf({ changes }) }) } });
    await showEditor(sampleMap({ project_id: ACH_PROJECT_ID }));
    act(() => { comparisonView.getState().open({ projectId: ACH_PROJECT_ID, before: BEFORE_WORKSHOP_ID, after: CURRENT_STATE, mode: 'compare' }); });
    await screen.findByTestId('comparison-list');
    await userEvent.click(within(unfold('step')).getByRole('button', { name: 'Show ACH-E007 (Removed)' }));
    const before = screen.getByTestId('comparison-before-canvas');
    await waitFor(() => { expect(within(before).getByTestId('step-ACH-E007').closest('.react-flow__node')).toHaveFocus(); });
    await userEvent.click(within(screen.getByTestId('comparison-group-step')).getByRole('button', { name: 'Show ACH-E021 (Changed)' }));
    // Both sides go down into the map of the element, which takes the focus on « After ».
    await waitFor(() => { expect(within(screen.getByTestId('comparison-after-canvas')).getByTestId('step-ACH-E021').closest('.react-flow__node')).toHaveFocus(); });
    expect(within(screen.getByTestId('comparison-before-canvas')).getByTestId('step-ACH-E020')).toBeInTheDocument();
  });
});

describe('the keyboard and the large comparisons', () => {
  it('every line of the list is a button reachable by Tab, named by its code and its nature', async () => {
    showPanel(comparisonOf());
    unfold('step');
    screen.getByTestId('comparison-panel-fold').focus();
    const reached: string[] = [];
    for (let press = 0; press < 30 && reached.length < 4; press++) {
      await userEvent.tab();
      const focused = document.activeElement;
      if (focused instanceof HTMLButtonElement && focused.dataset.testid?.startsWith('comparison-line-') === true) reached.push(focused.getAttribute('aria-label') ?? '');
    }
    expect(reached).toEqual(['Show Project (Changed)', 'Show ACH-E004 (Changed)', 'Show ACH-E007 (Removed)', 'Show ACH-E012 (Added)']);
  });

  it('renders 2 000 changes in groups folded beyond the first', () => {
    const side = (code: string, step: number | null) => ({ code, target_code: null, step, map: { parent_step: null }, rank: null, text: code });
    const lanes = Array.from({ length: 10 }, (_, index) => ({
      object: 'lane' as const, nature: 'added' as const, key: { number: index + 1, target: null, direction: null, name: null }, before: null,
      after: side(`ACH-C${String(index + 1).padStart(3, '0')}`, null), fields: [],
    }));
    const steps = Array.from({ length: 1990 }, (_, index) => ({
      object: 'step' as const, nature: 'removed' as const, key: { number: index + 1, target: null, direction: null, name: null },
      before: side(`ACH-E${String(index + 1).padStart(4, '0')}`, index + 1), after: null, fields: [],
    }));
    const counts = [{ object: 'lane' as const, nature: 'added' as const, count: 10 }, { object: 'step' as const, nature: 'removed' as const, count: 4500 }];
    showPanel(comparisonOf({ difference: differenceOf({ changes: [...lanes, ...steps], counts, truncated: true }) }));
    // Counted by the elements of the page: a query by role walks the whole tree for each of 2 000 lines.
    expect(screen.getByTestId('comparison-group-lane').querySelectorAll('li')).toHaveLength(10);
    expect(screen.getByTestId('comparison-group-step').querySelectorAll('li')).toHaveLength(0);
    expect(screen.getByTestId('comparison-counts-step')).toHaveTextContent('4500 Removed');
    expect(unfold('step').querySelectorAll('li')).toHaveLength(1990);
  });
});
