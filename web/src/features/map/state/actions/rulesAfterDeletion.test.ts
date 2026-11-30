// rulesAfterDeletion.test.ts
// A deletion of steps, its undo and its redo read the rule set shown again, so that the steps that cite each rule follow; the rule set of another project, or none read, reads nothing (cross review 1, defect 1, the map side).

import { i18next } from '../../../../shared/i18n/i18n.ts';
import { callsTo, fakeApi } from '../../../../test/fakeApi.ts';
import { editorOf } from '../../../../test/editorStore.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap } from '../../../../test/maps.ts';
import type { RulesView } from '../../../rules/model/rulesTypes.ts';
import { EMPTY_RULES, rulesStore } from '../../../rules/rulesStore.ts';
import { replay } from './history.ts';
import { deleteSelection } from './selection.ts';

const RULES = `/api/projects/${PROJECT_ID}/rules`;
const VIEW: RulesView = { project_version: 3, language: 'fr', rule_set: null, rules: [], unknown: [], retired_still_cited: [] };
const item = { operation_id: 'op-supprimer', kind: 'supprimer', at: '2026-10-28T08:00:00Z' };

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  rulesStore.setState({ ...EMPTY_RULES });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the rule set read again after a deletion of steps', () => {
  it('a deletion, its undo and its redo read the rule set shown again, in its language', async () => {
    const { editor } = await editorOf(sampleMap());
    const sent = fakeApi({
      [`POST /api/maps/${MAP_ID}/deletion`]: { json: replyOf(sampleMap()) }, [`POST /api/maps/${MAP_ID}/undo`]: { json: replyOf(sampleMap(), { code: 'supprimer' }) },
      [`POST /api/maps/${MAP_ID}/redo`]: { json: replyOf(sampleMap(), { code: 'supprimer' }) }, [`GET ${RULES}`]: { json: { ...VIEW, language: 'en' } },
    });
    rulesStore.setState({ projectId: PROJECT_ID, language: 'en', view: VIEW });
    await deleteSelection(editor, ['s2'], []);
    await vi.waitFor(() => {
      expect(callsTo(sent, 'GET', RULES)).toHaveLength(1);
    });
    editor.store.setState({ history: { undo: [item], redo: [item] } });
    await replay(editor, 'undo');
    editor.store.setState({ history: { undo: [], redo: [item] } });
    await replay(editor, 'redo');
    expect([callsTo(sent, 'POST', `/api/maps/${MAP_ID}/undo`).length, callsTo(sent, 'POST', `/api/maps/${MAP_ID}/redo`).length]).toEqual([1, 1]);
    await vi.waitFor(() => {
      expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['en', 'en', 'en']);
    });
  });

  it('the rule set of another project, or none read, reads nothing', async () => {
    const { editor } = await editorOf(sampleMap());
    const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/deletion`]: { json: replyOf(sampleMap()) }, [`GET ${RULES}`]: { json: VIEW } });
    await deleteSelection(editor, ['s2'], []);
    rulesStore.setState({ projectId: 'p2', language: 'fr', view: VIEW });
    await deleteSelection(editor, ['s2'], []);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(callsTo(sent, 'GET', RULES)).toEqual([]);
  });
});
