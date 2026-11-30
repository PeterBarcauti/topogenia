// rulesStore.test.ts
// The store of the rule set of the page: a write puts in it the rules the host read again, the version read goes in If-Match, another project empties it, the language of the interface changed reads the rules again, a reading refused is said, other rules cited by a sheet read it again.

import { act, renderHook, waitFor } from '@testing-library/react';
import { i18next } from '../../shared/i18n/i18n.ts';
import { callsTo, fakeApi } from '../../test/fakeApi.ts';
import type { RulesReply, RulesView } from './model/rulesTypes.ts';
import { EMPTY_RULES, leaveOtherProject, readRulesOf, rulesActions, rulesCitedChanged, rulesStore } from './rulesStore.ts';
import { useFreshRules, useRules } from './useRules.ts';

const PROJECT = 'p1';
const OTHER = 'p2';
const RULES = `/api/projects/${PROJECT}/rules`;

const viewOf = (version: number, language = 'fr'): RulesView => ({ project_version: version, language, rule_set: null, rules: [], unknown: [], retired_still_cited: [] });
const replyOf = (version: number): RulesReply => ({ change: { added: 1, modified: 0, removed: 0 }, rules: viewOf(version) });
const fileOf = (name: string) => new File(['{}'], name);

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  rulesStore.setState({ ...EMPTY_RULES });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the store of the rule set', () => {
  it('a write replaces the view by the rules read again', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: { json: viewOf(12) }, [`PUT ${RULES}`]: { json: replyOf(13) }, [`DELETE ${RULES}`]: { json: replyOf(14) } });
    await readRulesOf(PROJECT, 'fr');
    await rulesActions.load(fileOf('a.json'));
    expect([rulesStore.getState().view?.project_version, callsTo(sent, 'PUT', RULES)[0]?.headers.get('If-Match')]).toEqual([13, '"12"']);
    await rulesActions.remove();
    expect([rulesStore.getState().view?.project_version, callsTo(sent, 'DELETE', RULES)[0]?.headers.get('If-Match')]).toEqual([14, '"13"']);
  });

  it('reading again gives the version read for a preview made again', async () => {
    fakeApi({ [`GET ${RULES}`]: [{ json: viewOf(12) }, { json: viewOf(15) }] });
    await readRulesOf(PROJECT, 'fr');
    expect(await rulesActions.reread()).toBe(15);
    expect(rulesStore.getState().view?.project_version).toBe(15);
  });

  it('another project opened empties the store', async () => {
    fakeApi({ [`GET ${RULES}`]: { json: viewOf(12) } });
    await readRulesOf(PROJECT, 'fr');
    act(() => { rulesStore.setState({ open: true }); });
    leaveOtherProject(OTHER);
    expect(rulesStore.getState()).toEqual(EMPTY_RULES);
  });

  it('a reading refused is said, and the view of another project never comes back', async () => {
    fakeApi({ [`GET ${RULES}`]: { refused: 404, code: 'INTROUVABLE', message: 'Ce projet n’existe pas.' }, [`GET /api/projects/${OTHER}/rules`]: { json: viewOf(3) } });
    await readRulesOf(PROJECT, 'fr');
    expect(rulesStore.getState().error).toBe('Ce projet n’existe pas.');
    await readRulesOf(OTHER, 'fr');
    expect([rulesStore.getState().projectId, rulesStore.getState().error, rulesStore.getState().view?.project_version]).toEqual([OTHER, null, 3]);
  });

  it('other rules cited by a sheet read the rule set shown again, in its language; another project or nothing read reads nothing (cross review 1, defect 1)', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: [{ json: viewOf(12, 'en') }, { json: viewOf(13, 'en') }] });
    rulesCitedChanged(PROJECT);
    expect(callsTo(sent, 'GET', RULES)).toEqual([]);
    await readRulesOf(PROJECT, 'en');
    rulesCitedChanged(OTHER);
    rulesCitedChanged(PROJECT);
    await waitFor(() => {
      expect(rulesStore.getState().view?.project_version).toBe(13);
    });
    expect([callsTo(sent, 'GET', RULES).map((call) => call.query.get('language')), callsTo(sent, 'GET', `/api/projects/${OTHER}/rules`)]).toEqual([['en', 'en'], []]);
  });
});

describe('the rules of a component', () => {
  it('the interface language changed reads the rules again', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: [{ json: viewOf(12, 'fr') }, { json: viewOf(12, 'en') }] });
    const { result } = renderHook(() => useRules(PROJECT));
    await waitFor(() => { expect(result.current.view?.language).toBe('fr'); });
    await act(async () => { await i18next.changeLanguage('en'); });
    await waitFor(() => { expect(result.current.view?.language).toBe('en'); });
    expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['fr', 'en']);
  });

  it('two components shown together share one reading', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: { json: viewOf(12) } });
    const first = renderHook(() => useRules(PROJECT));
    const second = renderHook(() => useRules(PROJECT));
    await waitFor(() => { expect([first.result.current.view?.project_version, second.result.current.view?.project_version]).toEqual([12, 12]); });
    expect(callsTo(sent, 'GET', RULES)).toHaveLength(1);
  });

  it('a dialog of a write reads the rules again as it opens and shows nothing before', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: [{ json: viewOf(12) }, { json: viewOf(15) }] });
    await readRulesOf(PROJECT, 'fr');
    const { result } = renderHook(() => useFreshRules(PROJECT));
    expect([result.current.read, result.current.view]).toEqual([false, null]);
    await waitFor(() => { expect(result.current.view?.project_version).toBe(15); });
    expect(callsTo(sent, 'GET', RULES)).toHaveLength(2);
  });

  it('two components of the same project share one reading', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: { json: viewOf(12) } });
    const first = renderHook(() => useRules(PROJECT));
    await waitFor(() => { expect(first.result.current.view).not.toBeNull(); });
    renderHook(() => useRules(PROJECT));
    expect(callsTo(sent, 'GET', RULES)).toHaveLength(1);
  });
});
