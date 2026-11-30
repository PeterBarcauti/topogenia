// processLanguageKeys.test.tsx
// The list of the languages of the process open over a map with a step chosen: its keys stay its own, none reaches the canvas (audit I-03), Tab closes it as a menu does, Shift+Tab goes back from « Traduire »; Escape closes it and a menu even when a click put the focus out of them (neutral audit ERGO-01).

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MapScreen } from '../features/map/MapScreen.tsx';
import { createMapEditor } from '../features/map/state/editor.ts';
import { i18next } from '../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../shared/keyboard/KeyboardContext.tsx';
import type { OpenProject } from '../shared/state/openProject.ts';
import { processLanguage } from '../shared/state/processLanguage.ts';
import { Menu } from '../shared/ui/Menu.tsx';
import { memoryComments, memoryStorage, memoryVoices, sourceOf } from '../test/editor.tsx';
import { fakeApi } from '../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID, replyOf, sampleMap } from '../test/maps.ts';
import { fakeSource, profileOf } from '../test/profiles.ts';
import { ProcessLanguageMenu } from './ProcessLanguageMenu.tsx';
import { ProfileProvider } from './profile/ProfileProvider.tsx';

const DELETION = `POST /api/maps/${MAP_ID}/deletion`;

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  processLanguage.setState({ chosen: {} });
});

afterEach(() => {
  processLanguage.setState({ chosen: {} });
  vi.unstubAllGlobals();
});

/** The map shown with the list of the languages of its project beside it, under one keyboard manager, the step s2 chosen. */
async function showWithLanguages(openTranslations?: () => void) {
  const { source } = fakeSource([profileOf({ languages: ['fr', 'en'] })]);
  const editor = createMapEditor({ source: sourceOf(sampleMap()), storage: memoryStorage(), notify: () => undefined, navigate: () => undefined,
    comments: memoryComments().source, onlineVoices: () => Promise.resolve(true), voices: memoryVoices().source });
  const project: OpenProject = { id: PROJECT_ID, code: 'VIS', breadcrumb: [], canEdit: true, openFileMenu: () => undefined, languages: sampleMap().languages,
    ...(openTranslations === undefined ? {} : { openTranslations }) };
  const { container } = render(
    <KeyboardProvider>
      <ProfileProvider source={source}>
        <ProcessLanguageMenu project={project} />
        <MapScreen mapId={MAP_ID} editor={editor} />
      </ProfileProvider>
    </KeyboardProvider>,
  );
  await within(container).findByTestId('map-canvas');
  await waitFor(() => {
    expect(source.read).toHaveBeenCalledTimes(1);
  });
  act(() => {
    editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
  });
  return { editor };
}

const stepIds = (editor: ReturnType<typeof createMapEditor>) => editor.store.getState().map?.steps.map((step) => `${step.id}@${String(step.column)}`);

describe('the list of the languages of the process over a map (audit I-03)', () => {
  it('a step chosen, the list open: Suppr, the arrows and Ctrl+Z change nothing on the map; the arrows walk the list', async () => {
    // Were the key heard by the map, the host would answer the map without the step s2.
    const sent = fakeApi({ [DELETION]: { json: replyOf(sampleMap({ steps: sampleMap().steps.filter((step) => step.id !== 's2') })) } });
    const { editor } = await showWithLanguages();
    const before = stepIds(editor);
    await userEvent.click(screen.getByTestId('process-language'));
    expect(document.activeElement).toBe(screen.getByTestId('process-language-fr'));
    await userEvent.keyboard('{Delete}');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stepIds(editor)).toEqual(before);
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([]);
    await userEvent.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(screen.getByTestId('process-language-en'));
    await userEvent.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(screen.getByTestId('process-language-fr'));
    await userEvent.keyboard('{Control>}z{/Control}');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([]);
    expect(stepIds(editor)).toEqual(before);
    expect(screen.getByTestId('process-language-list')).toBeInTheDocument();
  });

  it('Espace chooses the language focused, not the Hand of the map', async () => {
    fakeApi({});
    const { editor } = await showWithLanguages();
    await userEvent.click(screen.getByTestId('process-language'));
    await userEvent.keyboard('{ArrowDown}{ }');
    expect(editor.store.getState().spaceHand).toBe(false);
    expect(processLanguage.getState().chosen[PROJECT_ID]).toBe('en');
    expect(screen.queryByTestId('process-language-list')).not.toBeInTheDocument();
  });

  it('Tab closes the list, its button focused again; closed, the keys are the map’s again', async () => {
    const sent = fakeApi({ [DELETION]: { json: replyOf(sampleMap()) } });
    await showWithLanguages();
    await userEvent.click(screen.getByTestId('process-language'));
    await userEvent.keyboard('{Tab}');
    expect(screen.queryByTestId('process-language-list')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByTestId('process-language'));
    await userEvent.keyboard('{Delete}');
    await waitFor(() => {
      expect(sent.map((call) => `${call.method} ${call.path}`)).toContain(`POST /api/maps/${MAP_ID}/deletion`);
    });
  });

  it('with its button « Traduire », Tab goes from a language to it, then closes the list', async () => {
    fakeApi({});
    const openTranslations = vi.fn();
    await showWithLanguages(openTranslations);
    await userEvent.click(screen.getByTestId('process-language'));
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(screen.getByTestId('process-language-translate'));
    await userEvent.keyboard('{Tab}');
    expect(screen.queryByTestId('process-language-list')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByTestId('process-language'));
    expect(openTranslations).not.toHaveBeenCalled();
  });
});

describe('the list of the languages whose focus moved (neutral audit ERGO-01)', () => {
  it('Shift+Tab from « Traduire » goes back to the language chosen, the list kept open (neutral audit ERGO-01)', async () => {
    fakeApi({});
    await showWithLanguages(vi.fn());
    await userEvent.click(screen.getByTestId('process-language'));
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await userEvent.click(screen.getByTestId('process-language'));
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByTestId('process-language-translate'));
    await userEvent.tab({ shift: true });
    expect(screen.getByTestId('process-language-list')).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByTestId('process-language-en'));
  });

  it('a click on the title of a group: Escape still closes the list, its button focused again (neutral audit ERGO-01)', async () => {
    fakeApi({});
    await showWithLanguages();
    await userEvent.click(screen.getByTestId('process-language'));
    await userEvent.click(within(screen.getByTestId('process-language-list')).getByText('Langue d’origine'));
    expect(document.activeElement).toBe(document.body);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByTestId('process-language-list')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByTestId('process-language'));
  });
});

describe('a menu whose focus fell out of it (neutral audit ERGO-01)', () => {
  it('a click on the title of a group: Escape still closes the menu', async () => {
    const onClose = vi.fn();
    const item = (id: string, label: string, checked: boolean) => ({ id, label, icon: undefined, shortcut: undefined, disabled: false, checked });
    render(
      <KeyboardProvider>
        <Menu label="Menu de l’étape" testId="step-menu" at={{ x: 40, y: 60 }} onRun={vi.fn()} onClose={onClose}
          items={[item('task', 'Tâche', true), item('decision', 'Décision', false)]} groups={[{ ids: ['task', 'decision'], name: 'Type', titled: true, look: 'radio-icon' }]} />
      </KeyboardProvider>,
    );
    await userEvent.click(screen.getByText('Type'));
    expect(document.activeElement).toBe(document.body);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
