// PresenterNotes.test.tsx
// The workshop notes on the stage of a presentation (3.6, lot 13, review C5-01): seen beside what they are about, lit with it, in the language shown; hidden by « Hide the notes »; read only for everyone, the reader first.

import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { showEditorWith } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { noteOf as headerNote, notedMap } from '../../../test/mapNotes.ts';
import { MAP_RIGHTS, NOTE_RIGHTS } from '../../../test/workshopNotes.ts';

type MapView = Schema<'MapView'>;

const key = (name: string) => {
  act(() => {
    fireEvent.keyDown(window, { key: name });
  });
};

/** The presentation of a map opened on its first scene, the whole map; shown in a language when one is given. */
async function presented(map: MapView = notedMap(), shown?: string) {
  fakeApi({});
  const opened = await showEditorWith({}, map);
  if (shown !== undefined) act(() => { opened.editor.store.getState().show({ language: shown, origin: 'fr', locked: false }); });
  key('F5');
  const stage = await screen.findByTestId('presenter');
  return { ...opened, stage };
}

const cards = (stage: HTMLElement): Element[] => [...stage.querySelectorAll('g.note')];
const texts = (stage: HTMLElement): string[] => cards(stage).map((card) => [...card.querySelectorAll('text')].map((line) => line.textContent).join(' '));
const cardOf = (stage: HTMLElement, text: string): Element | undefined => cards(stage).find((card) => card.textContent.includes(text));

beforeAll(async () => {
  await loadLanguage('en');
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the workshop notes on the stage (C5-01)', () => {
  it('shows the note of a step, of a flow and of the map, under the steps, each tied to what it is about', async () => {
    const { stage } = await presented();
    expect(texts(stage)).toEqual(['Ressaisie à chaque demande', 'Par courriel', 'Atelier du 20 décembre']);
    // The note of the map hangs on nothing: two links for three notes.
    expect(stage.querySelectorAll('g.note-link')).toHaveLength(2);
    expect(stage.querySelectorAll('.export-notes--under g.note')).toHaveLength(3);
  });

  it('draws a note a person put over a step above it, so that the step shown never hides it', async () => {
    const { stage } = await presented(notedMap({ notes: [headerNote('n1', { step_id: 's2', text: 'Posée dessus', offset_x: 0, offset_y: 0 })] }));
    expect(stage.querySelector('.export-notes--over')).toHaveTextContent('Posée dessus');
    expect(stage.querySelector('.export-notes--under')).toBeNull();
  });

  it('hides them when the person hides the notes, and shows them again, the presentation still open', async () => {
    const { editor, stage } = await presented();
    act(() => { editor.preferences.getState().set('hideNotes', true); });
    expect(stage.querySelector('.export-notes')).toBeNull();
    expect(stage).not.toHaveTextContent('Ressaisie à chaque demande');
    act(() => { editor.preferences.getState().set('hideNotes', false); });
    expect(texts(stage)).toHaveLength(3);
  });

  it('draws nothing for a map without notes', async () => {
    const { stage } = await presented(notedMap({ notes: [] }));
    expect(stage.querySelector('.export-notes')).toBeNull();
  });

  it('writes them in the language shown, and one nobody translated in its own, which it declares', async () => {
    const { stage } = await presented(notedMap(), 'en');
    await waitFor(() => { expect(texts(stage)).toContain('Typed again for each request'); });
    expect(texts(stage)).not.toContain('Ressaisie à chaque demande');
    expect(stage.querySelector('.export-notes')).toHaveAttribute('lang', 'en');
    const own = cardOf(stage, 'Par courriel');
    expect(own?.querySelector('text')).toHaveAttribute('font-style', 'italic');
    // Its language is told to a screen reader where the page speaks another one.
    await act(async () => { await i18next.changeLanguage('en'); });
    expect(cardOf(stage, 'Par courriel')?.querySelector('[lang="fr"]')).not.toBeNull();
  });

  it('lights the note of the step shown and leaves the others aside with what they are about', async () => {
    const { editor, stage } = await presented();
    expect(cards(stage).map((card) => card.getAttribute('opacity'))).toEqual([null, null, null]);
    key(' ');
    act(() => {
      const { player } = editor.presenter.getState();
      editor.presenter.setState({ player: { ...player, playing: false, scene: 1, elapsed: 0 } });
    });
    const faded = Number(cardOf(stage, 'Atelier du 20 décembre')?.getAttribute('opacity'));
    expect(faded).toBeGreaterThan(0);
    expect(faded).toBeLessThan(1);
    // The scenes go on to the step of the note: whole there, and only there.
    const stepScenes = Array.from({ length: 8 }, (_, scene) => scene).filter((scene) => {
      act(() => { editor.presenter.setState({ player: { ...editor.presenter.getState().player, playing: false, scene, elapsed: 0 } }); });
      return stage.querySelector('.react-flow__node.is-presented')?.getAttribute('data-id') === 's2' && stage.querySelector('.is-lit') === null;
    });
    expect(stepScenes.length).toBeGreaterThan(0);
    act(() => { editor.presenter.setState({ player: { ...editor.presenter.getState().player, playing: false, scene: stepScenes[0] ?? 0, elapsed: 0 } }); });
    expect(cardOf(stage, 'Ressaisie à chaque demande')?.getAttribute('opacity')).toBeNull();
    expect(cardOf(stage, 'Atelier du 20 décembre')?.getAttribute('opacity')).not.toBeNull();
  });
});

describe('the workshop notes on the stage are read only (C5-01)', () => {
  it.each(['reader', 'facilitator'] as const)('gives a %s the same notes, nothing of them to click, to move nor to write', async (role) => {
    const rights = role === 'reader' ? NOTE_RIGHTS.none : NOTE_RIGHTS.facilitator;
    const notes = (notedMap().notes ?? []).map((note) => ({ ...note, permissions: rights }));
    const { stage } = await presented(notedMap({ notes, rights: MAP_RIGHTS[role] }));
    expect(texts(stage)).toHaveLength(3);
    const drawn = stage.querySelector<HTMLElement>('.export-notes') as HTMLElement;
    expect(within(drawn).queryAllByRole('button')).toEqual([]);
    expect(drawn.querySelectorAll('button, a, input, textarea, [tabindex], [contenteditable], [data-note-id], [draggable="true"]')).toHaveLength(0);
    const scene = stage.querySelector('.react-flow__viewport')?.innerHTML;
    for (const card of cards(stage)) {
      fireEvent.click(card);
      fireEvent.doubleClick(card);
      fireEvent.contextMenu(card);
    }
    expect(screen.queryByTestId('note-body')).toBeNull();
    expect(screen.queryByTestId('note-form')).toBeNull();
    expect(screen.queryByTestId('menu-note')).toBeNull();
    expect(stage.querySelector('.react-flow__viewport')?.innerHTML).toBe(scene);
  });
});
