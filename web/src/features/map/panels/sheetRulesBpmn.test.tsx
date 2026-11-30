// sheetRulesBpmn.test.tsx
// The sheet shown read only beside the view in BPMN 2.0 (second cross review of the rules, R2-6): a rule to define offers no load of a rules file there, the only write the sheet would offer, while the same facilitator is offered it on the map.

import { act, fireEvent, screen } from '@testing-library/react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { openSheetOf, showEditor } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { contentOf, sheetViewOf } from '../../../test/sheets.ts';
import { bpmnView } from '../bpmn/bpmnState.ts';

const reader = { fill: false, validate: false, request_clarification: false, assign: false };
const validated = { number: 1, validated_at: '2026-10-21T08:00:00Z', validated_by: '0190a1b2-0000-7000-8000-00000000c001' };
const LOAD = 'Charger un fichier de règles…';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => { bpmnView.setState({ open: false }); });
  vi.unstubAllGlobals();
});

describe('the rules of a sheet read only in the view in BPMN 2.0', () => {
  it('offer the facilitator no load of a rules file, which the map offers', async () => {
    fakeApi({
      'GET /api/steps/s2/sheet': { json: sheetViewOf({ permissions: reader, status: 'validated', is_draft: false, validated, content: contentOf({ rule_ids: ['ASSUR-7'] }) }) },
      [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } },
      [`GET /api/projects/${PROJECT_ID}/rules`]: {
        json: { project_version: 12, language: 'fr', rule_set: null, rules: [], unknown: [{ id: 'ASSUR-7', steps: [] }], retired_still_cited: [] },
      },
    });
    const shown = await showEditor(sampleMap({ rights: { structure: true, role: 'facilitator' } }));
    openSheetOf(shown.canvas, 's2');
    fireEvent.click(await screen.findByRole('button', { name: 'Règle ASSUR-7, à définir' }));
    expect(screen.getByRole('button', { name: LOAD })).toBeInTheDocument();
    // The same sheet beside the view in BPMN 2.0, read only there.
    act(() => {
      shown.editor.store.setState({ openSheet: null });
      bpmnView.setState({ open: true });
    });
    act(() => { shown.editor.store.setState({ openSheet: 's2' }); });
    fireEvent.click(await screen.findByRole('button', { name: 'Règle ASSUR-7, à définir' }));
    expect(await screen.findByTestId('sheet-rule-unknown')).toHaveTextContent('ASSUR-7 Règle à définir');
    expect(screen.queryByRole('button', { name: LOAD })).toBeNull();
  });
});
