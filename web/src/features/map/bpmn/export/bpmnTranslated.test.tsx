// bpmnTranslated.test.tsx
// The BPMN 2.0 of a French project shown in Japanese, in its view and in the .bpmn asked from its dialog as a person does (lot 13, 13.28): the documentation of a step, its documents, its tools, its pain points and the notes of the workshop in Japanese, or as they were written where they are not translated; no mark of a translation; a file valid for the official schemas; the notes in the view with the details or without, each in its language; hidden by the preference or by the box of the export, neither drawn nor written; what the host gives to a reader and nothing more; a refusal of the host saving nothing.

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next, loadLanguage } from '../../../../shared/i18n/i18n.ts';
import type { PmapDocument } from '../../../../shared/pmap.ts';
import { moddleRead, xsdErrors } from '../../../../test/bpmnChecks.ts';
import { captureDownloads } from '../../../../test/downloads.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../../test/editor.tsx';
import { callsTo, fakeApi, type FakeRoutes } from '../../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID } from '../../../../test/maps.ts';
import { MARKS, TRANSLATED_COPY, TRANSLATED_DETAIL, TRANSLATED_MAP, TRANSLATED_RULES, translatedRoutes, UNTRANSLATED } from '../../../../test/translatedProject.ts';
import { createMapEditor } from '../../state/editor.ts';
import { tellView } from '../../state/viewHandover.ts';
import { bpmnView } from '../bpmnState.ts';

const PMAP = `/api/maps/${MAP_ID}/pmap`;
const RULES = `/api/projects/${PROJECT_ID}/rules`;

let downloads: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  await loadLanguage('ja');
  downloads = captureDownloads();
  tellView('none', 'map', () => null);
  bpmnView.setState({ open: true });
});

afterEach(() => {
  downloads.restore();
  bpmnView.setState({ open: false });
});

/** The view of the map shown in a language, the host answering as asked: the calls sent, the messages said, the editor. */
async function viewIn(shown: string, routes: FakeRoutes = {}) {
  const sent = fakeApi(translatedRoutes(routes));
  const said: string[] = [];
  const editor = createMapEditor({ source: sourceOf(TRANSLATED_MAP), storage: memoryStorage(), navigate: vi.fn(), notify: (text) => { said.push(text); } });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('bpmn-drawing', {}, { timeout: 8000 });
  act(() => { editor.store.getState().show({ language: shown, origin: 'fr', locked: false }); });
  return { sent, said, editor };
}

/** The .bpmn asked from its dialog, its box « Hide the notes » left as it is or changed. */
async function ask(changed = false): Promise<void> {
  await userEvent.click(screen.getByTestId('bpmn-export-open'));
  const dialog = within(await screen.findByTestId('export-bpmn'));
  if (changed) await userEvent.click(dialog.getByTestId('export-hide-notes'));
  await userEvent.click(dialog.getByTestId('export-bpmn-confirm'));
}
async function saved(): Promise<string> {
  await waitFor(() => { expect(downloads.files).toHaveLength(1); }, { timeout: 8000 });
  return (await downloads.files[0]?.content.text()) ?? '';
}
const parsed = (xml: string): Document => new DOMParser().parseFromString(xml, 'application/xml');
/** The documentation of the node of a step in a file. */
const documentationOf = (xml: string, name: string): string[] => {
  const node = [...parsed(xml).getElementsByTagName('*')].find((element) => /Task$/.test(element.tagName) && element.getAttribute('name') === name);
  return (node?.getElementsByTagName('bpmn:documentation')[0]?.textContent ?? '').split('\n');
};
/** The words of a drawing of the view under a test id, its lines joined as its language joins them, with the language each declares. */
const drawn = (testId: string, between = ''): [string, string | null][] => screen.queryAllByTestId(testId).map((group) => {
  const text = group.querySelector('text');
  return [[...(text?.querySelectorAll('tspan') ?? [])].map((line) => line.textContent).join(between), text?.getAttribute('lang') ?? null];
});

describe('the .bpmn of a French project shown in Japanese', { timeout: 30_000 }, () => {
  it('writes its documentation, its documents, its pain points and its notes in Japanese, in French what is not translated', async () => {
    const { sent } = await viewIn('ja');
    await ask();
    const xml = await saved();
    const first = documentationOf(xml, '勤務時間を入力する');
    const line = (key: string, value: string) => i18next.getFixedT('ja')('bpmn.doc.field', { label: i18next.getFixedT('ja')(key), value });
    // The tools cut at the ideographic comma, one translated, the other a name; the purpose left in French.
    expect(first).toEqual(expect.arrayContaining([line('sheet.actor', '担当者'), line('sheet.tools', '給与ソフト、Excel'), line('sheet.purpose', UNTRANSLATED.purpose), line('sheet.outputs', '勤務時間表')]));
    expect(first).toEqual(expect.arrayContaining(['二十五日までに行う。', expect.stringMatching(/^1\. 時間表を開く \[給与ソフト・/)]));
    expect(first.some((text) => text.includes('PAI-I001') && text.includes('二重入力') && text.includes('抽出を読む') && text.includes('Service paie'))).toBe(true);
    expect(xml).toContain('毎月の給与計算。');
    expect(xml).toContain(`PRET-001 ${TRANSLATED_RULES.titles.ja}`);
    const texts = [...parsed(xml).getElementsByTagName('bpmn:textAnnotation')].map((element) => element.textContent.trim());
    expect(texts).toEqual([expect.stringContaining('二重入力'), '壁の記録', '長すぎる', 'Papier perdu']);
    for (const french of ['Gestionnaire', 'Ouvrir le relevé', 'Relevé d’heures', 'Saisie en double', 'Lire l’extraction', 'La paie du mois.', 'Trop long', 'Relevé au tableau']) expect(xml, french).not.toContain(french);
    for (const word of [...MARKS, 'undefined', 'null', '[object']) expect(xml, word).not.toContain(word);
    expect(await xsdErrors(xml)).toEqual([]);
    expect((await moddleRead(xml)).warnings).toEqual([]);
    // The copy asked for the view, then for a .bpmn, never for the 3.5; the rules in the language of the process.
    expect(callsTo(sent, 'GET', PMAP).map((call) => call.query.toString())).toEqual(['purpose=view', 'purpose=bpmn']);
    expect(callsTo(sent, 'GET', RULES).map((call) => call.query.get('language'))).toEqual(['ja']);
  });

  it('writes an Arabic text and an Arabic note as they are', async () => {
    const [first, ...others] = TRANSLATED_COPY.map.steps ?? [];
    const arabic: PmapDocument = { ...TRANSLATED_COPY, map: { ...TRANSLATED_COPY.map, steps: [{ ...first, id: 'PAI-E001', lane: 'c1', label: 'Saisir les heures', sheet: { purpose: 'Payer', purpose_translations: { ar: 'دفع الرواتب' } }, notes: [{ text: 'Trop long', translations: { ar: 'طويل جدا' } }] }, ...others] } };
    await viewIn('ar', { [`GET ${PMAP}`]: { text: JSON.stringify(arabic) } });
    await ask();
    const xml = await saved();
    expect(xml).toContain('دفع الرواتب');
    expect(xml).toContain('<bpmn:text>طويل جدا</bpmn:text>');
    expect(await xsdErrors(xml)).toEqual([]);
  });

  it.each([['the copy', PMAP, 404], ['the project', `/api/projects/${PROJECT_ID}`, 503], ['the rules', RULES, 403]] as const)('%s refused by the host: nothing saved, its message said', async (_, path, status) => {
    const { said, editor } = await viewIn('ja');
    fakeApi(translatedRoutes({ [`GET ${path}`]: { refused: status, code: 'REFUS', message: 'L’hôte a refusé la lecture.' } }));
    await ask();
    await waitFor(() => { expect(said.at(-1)).toBe('L’hôte a refusé la lecture.'); }, { timeout: 8000 });
    expect(downloads.files).toEqual([]);
    // It can be asked again at once.
    expect(editor.store.getState().exporting).toBeNull();
    expect(screen.getByTestId('bpmn-export-open')).toBeEnabled();
  });
});

describe('the notes hidden', { timeout: 30_000 }, () => {
  const BARE: PmapDocument = {
    ...TRANSLATED_COPY, map: { ...TRANSLATED_COPY.map, notes: [], steps: (TRANSLATED_COPY.map.steps ?? []).map((step) => ({ ...step, notes: [] })), flows: (TRANSLATED_COPY.map.flows ?? []).map((flow) => ({ ...flow, notes: [] })) },
  };
  /** The file the browser is given, the map left. */
  async function given(): Promise<string> {
    const xml = await saved();
    downloads.files.length = 0;
    document.body.replaceChildren();
    return xml;
  }

  it.each([['the box', false, true], ['the preference', true, false]] as const)('by %s: no annotation nor association of a note, the file is that of a map without one', async (_, preferred, changed) => {
    const { editor } = await viewIn('ja');
    act(() => { editor.preferences.getState().set('hideNotes', preferred); });
    await ask(changed);
    const hidden = await given();
    const texts = [...parsed(hidden).getElementsByTagName('bpmn:textAnnotation')].map((element) => element.textContent.trim());
    expect(texts).toEqual([expect.stringContaining('二重入力')]);
    for (const word of ['壁の記録', '長すぎる', 'Papier perdu', 'Relevé au tableau', 'Trop long']) expect(hidden, word).not.toContain(word);
    expect(await xsdErrors(hidden)).toEqual([]);
    await viewIn('ja', { [`GET ${PMAP}`]: { text: JSON.stringify(BARE) } });
    await ask();
    expect(hidden).toBe(await given());
  });

  it('shown by the box over the preference, they are in the file and the preference stays', async () => {
    const { editor } = await viewIn('ja');
    act(() => { editor.preferences.getState().set('hideNotes', true); });
    await ask(true);
    expect(await given()).toContain('壁の記録');
    expect(editor.preferences.getState().hideNotes).toBe(true);
  });

  it('the view follows the preference at once, the documents and the pain points staying', async () => {
    const { sent, editor } = await viewIn('ja');
    await waitFor(() => { expect(drawn('bpmn-workshop-note')).toHaveLength(3); });
    act(() => { editor.preferences.getState().set('hideNotes', true); });
    await waitFor(() => { expect(drawn('bpmn-workshop-note')).toHaveLength(0); });
    expect([drawn('bpmn-data').length, drawn('bpmn-note').length]).toEqual([2, 1]);
    act(() => { editor.preferences.getState().set('hideNotes', false); });
    await waitFor(() => { expect(drawn('bpmn-workshop-note')).toHaveLength(3); });
    expect(callsTo(sent, 'GET', PMAP)).toHaveLength(1);
  });
});

describe('what the host gives to a person who may not read a draft, and nothing more', { timeout: 30_000 }, () => {
  /** The copy of the host for a reader after the origin of the project went from French to Japanese: the validated sheet alone. */
  const TURNED: PmapDocument = {
    ...TRANSLATED_COPY, project: { ...TRANSLATED_COPY.project, language: 'ja' },
    map: { lanes: [{ id: 'c1', name: '給与課' }], steps: [{ id: 'PAI-E001', lane: 'c1', label: '勤務時間を入力する', type: 'task', column: 0, sheet: { actor: '担当者', actor_translations: { fr: 'Gestionnaire' } } }] },
  };
  it.each([['reader', 'ja', '担当者'], ['reader', 'fr', 'Gestionnaire'], ['contributor', 'ja', '担当者'], ['contributor', 'fr', 'Gestionnaire']] as const)('a %s of another lane, shown in %s: the validated text, the sheets asked nowhere', async (role, shown, actor) => {
    const { sent } = await viewIn(shown, {
      [`GET ${PMAP}`]: { text: JSON.stringify(TURNED) }, [`GET /api/projects/${PROJECT_ID}`]: { json: { ...TRANSLATED_DETAIL, role, source_language: 'ja' } },
      'GET /api/steps/a/sheet': { json: { content: { actor: 'BROUILLON SECRET' } } },
    });
    await ask();
    const xml = await saved();
    expect(xml).toContain(actor);
    expect(xml).not.toContain('BROUILLON');
    expect(sent.filter((call) => call.path.startsWith('/api/steps/'))).toEqual([]);
  });
});

describe('the view in BPMN 2.0 of a French project shown in Japanese', { timeout: 30_000 }, () => {
  it('draws the documents, the pain points and the notes in Japanese, each in the language it is in, the notes without the details too', async () => {
    await viewIn('ja');
    await waitFor(() => { expect(drawn('bpmn-workshop-note').map(([text]) => text)).toEqual(['壁の記録', '長すぎる', 'Papier perdu']); });
    // The interface is in French: a text in French declares nothing.
    expect(drawn('bpmn-workshop-note').map(([, language]) => language)).toEqual(['ja', 'ja', null]);
    expect(drawn('bpmn-data')).toEqual([['勤務時間表', 'ja'], ['勤務時間表', 'ja']]);
    expect(drawn('bpmn-note')).toEqual([[expect.stringContaining('二重入力'), 'ja']]);
    await userEvent.click(screen.getByTestId('bpmn-toggle-details'));
    await waitFor(() => { expect(screen.queryAllByTestId('bpmn-data')).toHaveLength(0); });
    expect(drawn('bpmn-workshop-note')).toHaveLength(3);
  });

  it('shown in French, writes the texts as they were written', async () => {
    await viewIn('fr');
    await waitFor(() => { expect(drawn('bpmn-workshop-note', ' ')).toEqual([['Relevé au tableau', null], ['Trop long', null], ['Papier perdu', null]]); });
    expect(drawn('bpmn-data', ' ')[0]).toEqual(['Relevé d’heures', null]);
  });
});
