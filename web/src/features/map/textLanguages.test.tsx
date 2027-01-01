// textLanguages.test.tsx
// The language each text of the map screen declares (B8): the steps, the arrows, the lanes, the presented lanes, the remainder, the sheet, the search and the plan declare their own only when it differs from the page; a screen in one language keeps its markup.

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { ConnectionMode, ReactFlow, type EdgeProps } from '@xyflow/react';
import type { Schema } from '../../api/client.ts';
import { i18next, loadLanguage } from '../../shared/i18n/i18n.ts';
import { chooseProcessLanguage, processLanguage } from '../../shared/state/processLanguage.ts';
import { memoryStorage, openSheetOf, renderMapScreen, settleTexts, showEditor, sourceOf } from '../../test/editor.tsx';
import { fakeApi } from '../../test/fakeApi.ts';
import { frameOf, laneOf, MAP_ID, PROJECT_ID, sampleMap, stepOf } from '../../test/maps.ts';
import { renderSheet } from '../../test/sheetPanel.tsx';
import { contentOf, sheetViewOf } from '../../test/sheets.ts';
import { stepHandles } from './canvas/flowElements.ts';
import { EdgeLabel } from './edges/EdgeLabel.tsx';
import type { LaneBand } from './model/mapLayout.ts';
import { RemainderSheet } from './panels/RemainderSheet.tsx';
import { EMPTY_PLAN, planStore } from './plan/planStore.ts';
import { closePlan } from './plan/usePlan.ts';
import { PresenterLaneNames } from './presenter/PresenterLaneNames.tsx';
import { EMPTY_SEARCH, searchStore } from './search/searchStore.ts';
import { closeSearch } from './search/useSearch.ts';
import { createMapEditor } from './state/editor.ts';
import { EditorProvider } from './state/EditorContext.tsx';

afterEach(() => {
  act(() => {
    closePlan();
    planStore.setState({ ...EMPTY_PLAN });
    closeSearch();
    searchStore.setState({ ...EMPTY_SEARCH });
    processLanguage.setState({ chosen: {} });
  });
  vi.unstubAllGlobals();
});

const langOf = (element: Element | null | undefined) => element?.getAttribute('lang') ?? null;
const stepLabel = (canvas: HTMLElement, id: string) => within(canvas.querySelector(`.react-flow__node[data-id="${id}"]`) as HTMLElement).getByTestId('step-label');
const laneName = (code: string) => screen.getByTestId(`lane-head-${code}`).querySelector('.lane-head-name span:last-child');

/** The map in an editor of three languages, shown in a language, under an interface in another one. */
async function shownIn(page: string, language: string, map: Schema<'MapView'> = sampleMap()) {
  await i18next.changeLanguage(page);
  chooseProcessLanguage(PROJECT_ID, language);
  const editor = createMapEditor({ source: sourceOf(map), storage: memoryStorage(), languages: ['fr', 'en', 'pt'] });
  const { container } = renderMapScreen({ mapId: MAP_ID, editor });
  return within(container).findByTestId('map-canvas');
}

describe('the steps, the arrows and the lanes of the canvas', () => {
  it('a step name shown in its translation declares the language of the translation', async () => {
    const canvas = await shownIn('fr', 'en');
    expect([langOf(stepLabel(canvas, 's2')), langOf(laneName('VIS-C01')), langOf(screen.getByTestId('edge-label-f3').querySelector('.edge-label-text > span'))]).toEqual(['en', 'en', 'en']);
    // Written in the language of the page, left to translate: no mark.
    expect([langOf(stepLabel(canvas, 's1')), langOf(laneName('VIS-C02')), langOf(screen.getByTestId('edge-label-f4').querySelector('.edge-label-text > span'))]).toEqual([null, null, null]);
  });

  it('a step name left in its own language declares it', async () => {
    const canvas = await shownIn('en', 'pt');
    expect([langOf(stepLabel(canvas, 's1')), langOf(stepLabel(canvas, 's2')), langOf(laneName('VIS-C01')), langOf(laneName('VIS-C02'))]).toEqual(['fr', 'fr', 'fr', 'fr']);
  });

  it('a name written in the language shown declares that language when the page speaks another one', async () => {
    const canvas = await shownIn('en', 'fr');
    expect([langOf(stepLabel(canvas, 's1')), langOf(laneName('VIS-C01'))]).toEqual(['fr', 'fr']);
  });

  it('the label of an arrow takes the language of its start step', async () => {
    const map = sampleMap({ steps: [...sampleMap().steps.filter((step) => step.id !== 's3'), stepOf('s3', 'l1', 2, { type: 'decision', label: '適合？', source_language: 'ja' })] });
    await shownIn('fr', 'fr', map);
    const flows = (id: string) => langOf(screen.getByTestId(`edge-label-${id}`).querySelector('.edge-label-text > span'));
    // f4 leaves the Japanese decision; f3 leaves it too, where « oui » is translated into English only.
    expect([flows('f4'), flows('f3')]).toEqual(['ja', 'ja']);
  });

  it('nothing declares a language equal to the page, whatever its case', async () => {
    const map = sampleMap({ lanes: [laneOf('l1', 0, { name: 'Commercial', source_language: 'FR' }), laneOf('l2', 1, { name: 'Comptabilité', type: 'department' })] });
    const canvas = await shownIn('fr', 'fr', map);
    expect(canvas.querySelector('[lang]')).toBeNull();
    expect(screen.getByTestId('lane-headers').querySelector('[lang]')).toBeNull();
    expect(screen.getByTestId('edge-label-f3').querySelector('[lang]')).toBeNull();
  });
});

describe('the lanes of a presentation', () => {
  const band = (id: string, name: string, untranslated: boolean, source: string): LaneBand =>
    ({ lane: { id, source_language: source }, name, untranslated, tint: 1, parity: 'even', top: 0, rows: 1, height: 200, stream: null }) as unknown as LaneBand;

  it('the presented map and its lanes declare theirs', async () => {
    await i18next.changeLanguage('fr');
    render(<PresenterLaneNames lanes={[band('a', 'Visits', false, 'fr'), band('b', 'Comptabilité', true, 'fr'), band('c', '営業', true, 'ja')]} language="en" active={null} dim={false} y={0} zoom={1} />);
    const names = [...screen.getByTestId('presenter-lanes').querySelectorAll('.presenter-lane span')];
    expect(names.map(langOf)).toEqual(['en', null, 'ja']);
  });
});

describe('the sheets', () => {
  const sheet: Schema<'RemainderSheetView'> = {
    status: 'draft', is_draft: true, validated: null, clarification_request: null, language: 'ja',
    content: contentOf({ actor: '担当者', purpose: '請求', tools: 'Calc', frequency: 'weekly', duration_minutes: 90, procedure: [{ text: '入力', tool: null, nature: null }], free_text: 'メモ' }),
  };

  it('the sheet declares the language of the sheet read', async () => {
    await i18next.changeLanguage('fr');
    await renderSheet(sheetViewOf({ language: 'ja', content: contentOf({ free_text: 'メモ' }) }));
    expect(langOf(screen.getByTestId('sheet-free-text'))).toBe('ja');
  });

  it('the remainder declares the language of its sheet on the text written in it, not on the words of the interface', async () => {
    await i18next.changeLanguage('fr');
    render(<RemainderSheet sheet={sheet} />);
    const area = screen.getByTestId('remainder-sheet');
    const marked = [...area.querySelectorAll('[lang]')].map((element) => [element.tagName, element.textContent, langOf(element)]);
    expect(marked).toEqual([['DD', '担当者', 'ja'], ['DD', '請求', 'ja'], ['DD', 'Calc', 'ja'], ['OL', '入力', 'ja'], ['P', 'メモ', 'ja']]);
  });

  it('a sheet in the language of the page, or without a language, declares nothing', async () => {
    await i18next.changeLanguage('fr');
    const { unmount } = render(<RemainderSheet sheet={{ ...sheet, language: 'fr' }} />);
    expect(screen.getByTestId('remainder-sheet').querySelector('[lang]')).toBeNull();
    unmount();
    render(<RemainderSheet sheet={{ ...sheet, language: null }} />);
    expect(screen.getByTestId('remainder-sheet').querySelector('[lang]')).toBeNull();
    expect(screen.getByTestId('remainder-sheet')).toHaveTextContent('担当者');
  });
});

describe('the search and the plan', () => {
  it('a result declares the language it was found in, unless it is the page', async () => {
    await i18next.changeLanguage('fr');
    const named = (text: string, language: string) => ({ text, source_language: language, translations: {} });
    const hit = (text: string, language: string | null, extra = {}) => ({ kind: 'step', step_id: 's2', lane_id: null, text, language, start: 0, length: 1, marks: [{ start: 0, length: 1 }], ...extra });
    const reply = { total: 3, maps: [{ map_id: MAP_ID, depth: 1, name: named('Visites', 'fr'), hits: [
      hit('営業の依頼', 'ja', { step_code: 'VIS-E002', step: named('営業', 'ja') }), hit('Demande', 'fr'), hit('Inconnu', null),
    ] }] };
    fakeApi({ [`POST /api/projects/${PROJECT_ID}/search`]: { json: reply } });
    const { canvas } = await showEditor(sampleMap());
    fireEvent.keyDown(canvas, { key: 'f', ctrlKey: true });
    fireEvent.change(screen.getByTestId('search-field'), { target: { value: 'de' } });
    await vi.waitFor(() => {
      expect(screen.getAllByTestId(/^search-hit-/)).toHaveLength(3);
    });
    const texts = screen.getAllByTestId(/^search-hit-/).map((row) => langOf(row.querySelector('.search-hit-text')));
    expect(texts).toEqual(['ja', null, null]);
    expect(langOf(screen.getByTestId('search-hit-0').querySelector('.search-hit-step [lang]'))).toBe('ja');
  });

  it('a line of the plan declares the language of its pain point and of its step', async () => {
    await i18next.changeLanguage('fr');
    const named = (text: string, language: string) => ({ text, source_language: language, translations: {} });
    const line = (code: string, language: string | null) => ({
      pain_point_id: `p-${code}`, code, description: `Irritant ${code}`, status: 'reported', lost_hours_per_month: null, action: null, owner: null, due_date: null, map_id: MAP_ID,
      map: named('Visites', 'fr'), step_id: 's2', step_code: 'VIS-E002', step: named('営業', 'ja'), lane: named('Commercial', 'fr'), open: true, receiving_step_id: null,
      receiving_map_id: null, document_id: null, can_fill: false, status_step_id: 's2', version: 1, status_changed_at: null, language,
    });
    fakeApi({ [`GET /api/maps/${MAP_ID}/action-plan`]: { json: { lines: [line('VIS-I001', 'ja'), line('VIS-I002', 'fr'), line('VIS-I003', null)], open_lost_hours_per_month: 0 } } });
    await showEditor(sampleMap());
    fireEvent.click(screen.getByTestId('ribbon-plan'));
    await vi.waitFor(() => {
      expect(screen.getAllByTestId(/^plan-line-/)).toHaveLength(3);
    });
    const heads = screen.getAllByTestId(/^plan-line-/).map((row) => langOf(row.querySelector('.plan-line-head')));
    expect(heads).toEqual(['ja', null, null]);
    expect(screen.getAllByTestId(/^plan-line-/).map((row) => langOf(row.querySelector('.plan-line-place [lang]')))).toEqual(['ja', 'ja', 'ja']);
  });
});

describe('the sheet opened from the map', () => {
  it('the head of the sheet declares the language of the step name shown, and of its lane', async () => {
    await i18next.changeLanguage('fr');
    const map = sampleMap({ lanes: [laneOf('l1', 0, { name: '営業', source_language: 'ja' }), laneOf('l2', 1, { name: 'Comptabilité', type: 'department' })] });
    const shown = { ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, label: '確認', source_language: 'ja', translations: {} } : step)) };
    fakeApi({ 'GET /api/steps/s2/sheet': { json: sheetViewOf() }, [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } } });
    const { canvas } = await showEditor(shown);
    openSheetOf(canvas, 's2');
    const title = await screen.findByTestId('sheet-title');
    expect([title.querySelector('[lang]')?.textContent, langOf(title.querySelector('[lang]'))]).toEqual(['確認', 'ja']);
    expect(langOf(screen.getByTestId('sheet-meta').querySelector('[lang]'))).toBe('ja');
  });

  it('a step and a lane written in the language of the page declare nothing in the head of its sheet', async () => {
    await i18next.changeLanguage('fr');
    fakeApi({ 'GET /api/steps/s2/sheet': { json: sheetViewOf() }, [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } } });
    const { canvas } = await showEditor(sampleMap());
    openSheetOf(canvas, 's2');
    const title = await screen.findByTestId('sheet-title');
    expect(title.querySelector('[lang]')).toBeNull();
    expect(screen.getByTestId('sheet-meta').querySelector('[lang]')).toBeNull();
  });
});

describe('the lane of a line of the plan', () => {
  it('the lane of a line of the action plan declares its language', async () => {
    await i18next.changeLanguage('fr');
    const named = (text: string, language: string, translations: Record<string, string> = {}) => ({ text, source_language: language, translations });
    const line = (code: string, lane: ReturnType<typeof named>) => ({
      pain_point_id: `p-${code}`, code, description: `Irritant ${code}`, status: 'reported', lost_hours_per_month: null, action: null, owner: null, due_date: null, map_id: MAP_ID,
      map: named('Visites', 'fr'), step_id: 's2', step_code: 'VIS-E002', step: named('Saisie', 'fr'), lane, open: true, receiving_step_id: null,
      receiving_map_id: null, document_id: null, can_fill: false, status_step_id: 's2', version: 1, status_changed_at: null, language: 'fr',
    });
    fakeApi({ [`GET /api/maps/${MAP_ID}/action-plan`]: { json: { lines: [
      line('VIS-I001', named('営業', 'ja')), line('VIS-I002', named('Commercial', 'fr')), line('VIS-I003', named('営業', 'ja', { fr: 'Guichet' })),
    ], open_lost_hours_per_month: 0 } } });
    await showEditor(sampleMap());
    fireEvent.click(screen.getByTestId('ribbon-plan'));
    await vi.waitFor(() => {
      expect(screen.getAllByTestId(/^plan-line-/)).toHaveLength(3);
    });
    const place = (code: string) => screen.getByTestId(`plan-line-${code}`).querySelectorAll('.plan-line-place [lang]');
    // The lane left in its own language declares it; the sentence round it does not.
    expect([...place('VIS-I001')].map((element) => [element.textContent, langOf(element)])).toEqual([['営業', 'ja']]);
    expect(screen.getByTestId('plan-line-VIS-I001').querySelector('.plan-line-place')).toHaveTextContent('Couloir : 営業');
    expect(place('VIS-I002')).toHaveLength(0);
    expect(place('VIS-I003')).toHaveLength(0);
  });
});

describe('the remainder panel', () => {
  const remainder = {
    documents: [{ id: 'o', name: '見積書', direction: 'output' as const, used_by: [] }, { id: 'i', name: 'Demande', direction: 'input' as const, used_by: [] }],
    usages: [{ document_id: 'u', name: '客户确认', producer_code: 'VIS-E001' }],
    pain_points: [{ id: 'p', code: 'IRR-001', description: 'Retyping', status: 'reported' as const }],
  };
  const framed = (languages: Schema<'RemainderLanguagesView'> | null) => {
    const map = sampleMap({ dissolution: frameOf(['s5', 's2'], { ...remainder, step_label: '受付' }), dissolution_languages: languages });
    return { ...map, steps: [...map.steps, stepOf('s5', 'l2', 1, { code: 'VIS-E005', label: '営業', source_language: 'ja' })] };
  };
  const open = async (languages: Schema<'RemainderLanguagesView'> | null) => {
    await i18next.changeLanguage('fr');
    const shown = await showEditor(framed(languages));
    fireEvent.click(within(shown.canvas).getByTestId('dissolution-label'));
    return within(shown.canvas.closest('.map-workspace') as HTMLElement).getByTestId('remainder-panel');
  };

  it('the remainder panel declares the language of its texts', async () => {
    const panel = await open({ step_label: 'ja', documents: { o: 'ja', i: 'fr', u: 'zh' }, pain_points: { p: 'en' } });
    const title = within(panel).getByRole('heading', { level: 2 });
    expect([title.querySelector('[lang]')?.textContent, langOf(title.querySelector('[lang]')), title.textContent]).toEqual(['受付', 'ja', 'Reliquat de VIS-E009 « 受付 »']);
    const marked = (id: string) => [...within(panel).getByTestId(id).querySelectorAll('.remainder-name [lang]')].map((element) => [element.textContent, langOf(element)]);
    expect(marked('remainder-document-o')).toEqual([['見積書', 'ja']]);
    expect(marked('remainder-document-i')).toEqual([]);
    expect(marked('remainder-usage-u')).toEqual([['客户确认', 'zh']]);
    expect(marked('remainder-pain_point-p')).toEqual([['Retyping', 'en']]);
    // The step the choice offers is written in its own language.
    expect([...within(panel).getByTestId('remainder-assign-o').querySelectorAll('option[lang]')].map((option) => [option.textContent, langOf(option)])).toEqual([['VIS-E005 · 営業', 'ja']]);
  });

  it('declares nothing when the host gives no language, or the language of the page', async () => {
    const without = await open(null);
    expect(without.querySelectorAll('[lang]:not(option)')).toHaveLength(0);
    const same = await open({ step_label: 'FR', documents: { o: 'fr', i: ' ', u: '' }, pain_points: { p: 'fr' } });
    expect(same.querySelectorAll('[lang]:not(option)')).toHaveLength(0);
  });
});

describe('the label of an arrow', () => {
  it('the label of an arrow that starts from a frame takes the language shown', async () => {
    await i18next.changeLanguage('fr');
    const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), languages: ['fr', 'en', 'pt'] });
    // The frame of a dissolution named in Japanese, its arrow written in the language shown, which is the page's: no mark.
    const Probe = ({ id }: EdgeProps) => <EdgeLabel id={id} box={{ x: 0, y: 0, width: 80, height: 20 }} text="受付" untranslated documents={[]} />;
    const node = (id: string, type: string) => ({ id, type, position: { x: 0, y: 0 }, width: 40, height: 40, handles: stepHandles(), data: { frame: { step_label: '営業' } } });
    render(
      <EditorProvider editor={editor}>
        <div style={{ width: 600, height: 400 }}>
          <ReactFlow nodes={[node('dissolution-frame', 'frame'), node('b', 'default')]} edges={[{ id: 'e1', source: 'dissolution-frame', target: 'b', sourceHandle: 'right', targetHandle: 'left', type: 'probe' }]}
            connectionMode={ConnectionMode.Loose}
            nodeTypes={{ frame: () => null }} edgeTypes={{ probe: Probe }} />
        </div>
      </EditorProvider>,
    );
    const label = await screen.findByTestId('edge-label-e1');
    expect(label.querySelectorAll('[lang]')).toHaveLength(0);
  });
});

describe('the head of the sheet keeps the language of the interface, whatever the language the map is shown in (task 2.22, reprise c r1 bis)', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  /** The title of the sheet of s2, its label as given, the interface and the map shown in the languages given. */
  async function titleIn(screenLanguage: string, shown: string, label: { label: string; source_language: string }): Promise<string> {
    await loadLanguage('ja');
    await i18next.changeLanguage(screenLanguage);
    const map = sampleMap();
    fakeApi({ 'GET /api/steps/s2/sheet': { json: sheetViewOf() }, [`GET /api/projects/${PROJECT_ID}`]: { json: { members: [], sharing_group_label: null } } });
    const { canvas, editor } = await showEditor({ ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, ...label, translations: {} } : step)) });
    act(() => {
      editor.store.getState().show({ language: shown, origin: label.source_language, locked: false });
    });
    openSheetOf(canvas, 's2');
    await screen.findByTestId('sheet-title');
    await settleTexts();
    return screen.getByTestId('sheet-title').textContent;
  }

  it('the interface in French, a Japanese label, the map shown in Japanese: the middle dot between spaces', async () => {
    expect(await titleIn('fr', 'ja', { label: '確認', source_language: 'ja' })).toBe('VIS-E002 · 確認');
  });

  it('the interface in Japanese, a French label, the map shown in French: the Japanese middle dot', async () => {
    expect(await titleIn('ja', 'fr', { label: 'Vérifier la demande', source_language: 'fr' })).toBe('VIS-E002・Vérifier la demande');
  });
});
