// shortcutTitles.test.tsx
// The tooltips « Name (Shortcut) » of the map, by the language of the screen (task 2.22, reprise b): the buttons of the ribbon, its fold, the assistant, Show all of the map and of the view in BPMN; the French as the 3.5 wrote it; in Japanese the shortcut is a precision like any other, between full-width parentheses without a space, as the texts of the product already write theirs (a key named in words included, an arrow as its language file writes it); the Chinese in the English form until its own.

import { render, screen } from '@testing-library/react';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import ja from '../../../shared/i18n/locales/ja.json';
import { memoryStorage, showMap } from '../../../test/editor.tsx';
import { sampleMap } from '../../../test/maps.ts';
import { BpmnToolbar } from '../bpmn/view/BpmnToolbar.tsx';
import { createMapEditor } from '../state/editor.ts';
import { EditorProvider } from '../state/EditorContext.tsx';

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

const titleOf = (testId: string) => screen.getByTestId(testId).getAttribute('title');

/** The tooltips of the map: two buttons of the ribbon (one key named in words), its fold, the assistant, Show all. */
async function mapTitles(): Promise<(string | null)[]> {
  await showMap(sampleMap());
  return ['ribbon-level.up', 'ribbon-undo', 'ribbon-fold', 'ribbon-assistant', 'map-fit'].map(titleOf);
}

/** The tooltip of Show all in the bar of the view in BPMN. */
function bpmnFitTitle(): string | null {
  render(<EditorProvider editor={createMapEditor({ storage: memoryStorage() })}><BpmnToolbar onExport={vi.fn()} onClose={vi.fn()} onFit={vi.fn()} /></EditorProvider>);
  return titleOf('bpmn-fit');
}

describe('the tooltips of the map in French, as the 3.5 wrote them', () => {
  it('give each shortcut between parentheses after a space', async () => {
    expect(await mapTitles()).toEqual(['Remonter d’un niveau (Alt+Haut)', 'Annuler (Ctrl+Z)', 'Réduire le ruban (Ctrl+F1)', 'Assistant IA (Ctrl+I)', 'Tout voir (Maj+1)']);
    expect(bpmnFitTitle()).toBe('Montrer tout le schéma dans la fenêtre (Maj+1)');
  });
});

describe('the tooltips of the map in Japanese and in Chinese', () => {
  afterEach(async () => {
    await i18next.changeLanguage('fr');
  });

  it('give each shortcut between full-width parentheses in Japanese, without a space, a key named in words as one in letters', async () => {
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    // The arrow as the Japanese file writes it, in words or in signs (decision of the owner of the project, at the merge of the end of the lot).
    expect(await mapTitles()).toEqual([`1 つ上の階層へ（Alt+${ja.keys.ArrowUp}）`, '元に戻す（Ctrl+Z）', 'リボンを折りたたむ（Ctrl+F1）', 'AI アシスタント（Ctrl+I）', '全体を表示（Shift+1）']);
    expect(bpmnFitTitle()).toBe('図全体をウィンドウに表示（Shift+1）');
  });

  it('keep the English form in Chinese until its own: half-width parentheses after a space', async () => {
    await loadLanguage('zh');
    await i18next.changeLanguage('zh');
    expect(await mapTitles()).toEqual(['返回上一层 (Alt+上箭头)', '撤销 (Ctrl+Z)', '折叠功能区 (Ctrl+F1)', 'AI 助手 (Ctrl+I)', '显示全部 (Shift+1)']);
    expect(bpmnFitTitle()).toBe('在窗口中显示整个图 (Shift+1)');
  });
});
