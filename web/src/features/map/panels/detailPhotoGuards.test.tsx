// detailPhotoGuards.test.tsx
// The seams of « Détailler depuis une photo » where a dialog of the map most often fails (3.7, lot B): opened from an element gone since (the command bar) it gives the focus back to its step; a greyed button runs nothing by any key; under it the map hears neither its keys nor a paste; it is not left while a photo is read; the photos kept are those the answer shown was read from, whatever is chosen afterwards; a preview that comes late never stands for the answer shown; the urls of its photos are freed when it goes.

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import french from '../../../shared/i18n/fragments/37-lotB-b2.fr.json';
import short from '../../../shared/i18n/fragments/37-lotB-reprise.fr.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { fakeImages } from '../../../test/capturePhotos.ts';
import { showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi, heldReply } from '../../../test/fakeApi.ts';
import { sampleMap } from '../../../test/maps.ts';
import { ANSWER, CAPTURE, CAPTURE_PATH, choose, closed, confirm, openDialog, paste, photo, previewOf, previewPath, read, shownPreview, status, STATUS, writePath, written } from '../../../test/photoDetails.tsx';
import { runMapCommand } from '../state/EditorContext.tsx';

const PREVIEW = `POST ${previewPath('s2')}`;
const WRITE = `POST ${writePath('s2')}`;
const stepOf = (canvas: HTMLElement, id: string) => canvas.querySelector<HTMLElement>(`.react-flow__node-step[data-id="${id}"]`);

beforeAll(() => {
  i18next.addResourceBundle('fr', 'translation', french, true, true);
  i18next.addResourceBundle('fr', 'translation', short, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('opened from the map', () => {
  it('the menu of a step has no line for it, on a step with a detail or without: the button of the ribbon is its one entry', async () => {
    fakeApi({});
    const map = sampleMap();
    const { editor } = await showEditor({ ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'sub', sub_map_empty: false } : step)) });
    for (const stepId of ['s2', 's3']) {
      act(() => {
        editor.floating.getState().open({ kind: 'menu', target: { kind: 'step', stepId }, at: { x: 10, y: 10 } });
      });
      await screen.findByRole('menu');
      expect(screen.getAllByRole('menuitem').map((line) => line.textContent).filter((text) => text.includes('photo'))).toEqual([]);
      act(() => {
        editor.floating.getState().close();
      });
    }
    expect(screen.getByTestId('ribbon-photo')).toBeInTheDocument();
  });

  it('the command run from an element gone since opens the dialog in the gesture itself; closed without writing, the focus is on the step', async () => {
    fakeApi({ [STATUS]: closed('no_provider') });
    const { editor, canvas } = await showEditor(sampleMap());
    // What ran the command, as a line of the command bar: focused, then gone with its bar when the dialog closes.
    const bar = document.body.appendChild(document.createElement('div'));
    const opener = bar.appendChild(document.createElement('button'));
    act(() => {
      editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
      opener.focus();
    });
    act(() => {
      runMapCommand(editor, 'photo.detail');
    });
    // No wait between the gesture and the dialog: nothing is asked of the host to open it.
    expect(screen.getByRole('dialog', { name: 'Détail de « Vérifier la demande » depuis une photo' })).toBeInTheDocument();
    expect(editor.floating.getState().floating).toEqual({ kind: 'photo-detail', stepId: 's2' });
    bar.remove();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect([stepOf(canvas, 's2') !== null, document.activeElement === stepOf(canvas, 's2')]).toEqual([true, true]);
  });

  it('the step aimed is the one of the opening: what is chosen afterwards changes nothing to it', async () => {
    fakeApi({ [STATUS]: closed('no_provider') });
    const { editor } = await showEditor(sampleMap());
    act(() => {
      editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
    });
    await userEvent.click(screen.getByTestId('ribbon-photo'));
    act(() => {
      editor.store.setState({ selection: { steps: ['s3'], flows: [] } });
    });
    expect(screen.getByRole('dialog', { name: 'Détail de « Vérifier la demande » depuis une photo' })).toBeInTheDocument();
  });
});

describe('opened or not, and what the map hears under it', () => {
  it('a greyed button opens nothing, by Space, by Enter or by its command run from elsewhere', async () => {
    const sent = fakeApi({});
    const { editor } = await showEditor(sampleMap());
    act(() => {
      screen.getByTestId('ribbon-photo').focus();
    });
    await userEvent.keyboard(' ');
    await userEvent.keyboard('{Enter}');
    act(() => {
      runMapCommand(editor, 'photo.detail');
    });
    expect([editor.floating.getState().floating, screen.queryByRole('dialog'), sent]).toEqual([null, null, []]);
  });

  it('under the dialog the map hears nothing: neither Delete on the step chosen, nor an image pasted in the answer', async () => {
    const sent = fakeApi({ [STATUS]: closed('no_provider') });
    const { editor } = await showEditor(sampleMap());
    act(() => {
      editor.store.setState({ selection: { steps: ['s2'], flows: [] } });
    });
    await userEvent.click(screen.getByTestId('ribbon-photo'));
    await screen.findByRole('dialog');
    fireEvent.keyDown(document.body, { key: 'Delete' });
    const image = new File(['png'], 'capture.png', { type: 'image/png' });
    const kept = fireEvent.paste(screen.getByTestId('photo-detail-answer'), { clipboardData: { types: ['Files'], files: [image], getData: () => '' } });
    fireEvent.paste(document.body, { clipboardData: { types: ['Files'], files: [image], getData: () => '' } });
    expect([kept, editor.floating.getState().floating, editor.store.getState().selection.steps]).toEqual([true, { kind: 'photo-detail', stepId: 's2' }, ['s2']]);
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
  });
});

describe('held while a photo is read', () => {
  it('neither Escape, nor the cross, nor « Annuler » leave the dialog; « Annuler l’envoi » stops the reading and the dialog stays', async () => {
    const held = heldReply();
    const { onClose, sent } = await openDialog({ [STATUS]: status(), [CAPTURE]: held.reply });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await userEvent.click(await screen.findByTestId('capture-direct-send'));
    await screen.findByTestId('capture-direct-stop');
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByTestId('photo-detail-close'));
    expect([onClose.mock.calls.length, screen.getByTestId('photo-detail-cancel').hasAttribute('disabled'), screen.getByTestId<HTMLTextAreaElement>('photo-detail-answer').disabled, confirm().disabled]).toEqual([0, true, true, true]);
    await userEvent.click(screen.getByTestId('capture-direct-stop'));
    await waitFor(() => {
      expect(screen.getByTestId('photo-detail-cancel')).toBeEnabled();
    });
    expect([onClose.mock.calls.length, callsTo(sent, 'POST', CAPTURE_PATH).length]).toEqual([0, 1]);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('the photos kept are those of the answer shown', () => {
  /** A browser that writes each photo differently, by its rank. */
  const ranked = () => {
    let rank = 0;
    return { ...fakeImages({ width: 4032, height: 3024 }), encode: () => Promise.resolve(new Blob([`photo-${String(rank += 1)}`], { type: 'image/jpeg' })) };
  };

  it('a photo taken away and another chosen after the reading, never sent: the first one alone goes with the detail, and nothing of the project is asked', async () => {
    const { sent, opened } = await openDialog({ [STATUS]: status(), [CAPTURE]: read, [PREVIEW]: { json: previewOf() }, [WRITE]: { json: written() } }, { images: ranked() });
    await screen.findByTestId('capture-direct-choose');
    choose(photo('une.jpg'));
    await userEvent.click(await screen.findByTestId('capture-direct-send'));
    await shownPreview();
    await userEvent.click(screen.getByTestId('capture-direct-remove-1'));
    choose(photo('deux.jpg'));
    await screen.findByTestId('capture-direct-send');
    expect(screen.getByLabelText('Garder la photo avec le détail')).toBeChecked();
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect(callsTo(sent, 'POST', writePath('s2'))[0]?.body).toEqual({ content: ANSWER, photos: [{ data: btoa('photo-1') }] });
    expect(callsTo(sent, 'POST', CAPTURE_PATH)).toHaveLength(1);
    // Neither the state of the direct way, nor the reading, nor the preview touch the project: the writing alone changes it.
    expect(sent.filter((call) => call.path.startsWith('/api/projects'))).toEqual([]);
  });

  it('the urls of the photos are freed when the dialog goes, the photos already read for the writing', async () => {
    let made = 0;
    const freed: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:photo-${String(made += 1)}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => { freed.push(url); });
    const { sent, opened, editor } = await openDialog({ [STATUS]: status(), [CAPTURE]: read, [PREVIEW]: { json: previewOf() }, [WRITE]: { json: written() } });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await userEvent.click(await screen.findByTestId('capture-direct-send'));
    await shownPreview();
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect((callsTo(sent, 'POST', writePath('s2'))[0]?.body as { photos: unknown[] }).photos).toHaveLength(1);
    // The page that held the dialog goes with the map: its photos are freed then.
    act(() => {
      editor.store.setState({ map: null });
    });
    expect([screen.queryByRole('dialog'), freed]).toEqual([null, ['blob:photo-1']]);
  });
});

describe('a preview that comes late', () => {
  it('never stands for the answer shown: its version is not the one the writing sends', async () => {
    const late = heldReply();
    const other = JSON.stringify({ ...JSON.parse(ANSWER) as object, uncertainties: ['Autre lecture.'] });
    const { sent, opened } = await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: [late.reply, { json: previewOf() }], [WRITE]: { json: written() } });
    paste(other);
    await waitFor(() => {
      expect(callsTo(sent, 'POST', previewPath('s2'))).toHaveLength(1);
    }, { timeout: 3000 });
    paste(ANSWER);
    await shownPreview();
    await act(async () => {
      late.give({ json: previewOf({ structure_version: 99, replaced: { maps: 1, steps: 9, notes: 0, images: 0 } }) });
      await new Promise((resolve) => { setTimeout(resolve, 50); });
    });
    expect([screen.queryByTestId('photo-detail-replaced'), confirm().textContent]).toEqual([null, 'Remplir le détail']);
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    const call = callsTo(sent, 'POST', writePath('s2'))[0];
    expect([call?.headers.get('If-Match'), call?.body]).toEqual(['"7"', { content: ANSWER }]);
  });
});
