// CaptureOffer.test.tsx
// The offer of the capture of a whiteboard in the field of the assistant: its rule (an image joined, with the practice « create » or with no practice where only a creation can be asked), shown only where the person may create a project, gone with the image or the practice, its button that opens the capture with the images joined as files, and its texts in three languages (3.7, lot D).

import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../../shared/i18n/i18n.ts';
import english from '../../../shared/i18n/fragments/37-lotD-d1.en.json';
import french from '../../../shared/i18n/fragments/37-lotD-d1.fr.json';
import japanese from '../../../shared/i18n/fragments/37-lotD-d1.ja.json';
import { createAssistantStore } from './assistantStore.ts';
import type { JoinedFile } from './attachments.ts';
import { offersCapture, photosOf } from './CaptureOffer.tsx';
import { Composer } from './Composer.tsx';

// The capture itself is tried with its own tests (captureOffered.test.tsx): here, what it is opened with.
vi.mock('../../project/files/CaptureDialog.tsx', () => ({
  CaptureDialog: ({ photos, onClose }: { photos?: readonly File[]; onClose: () => void }) => (
    <div data-testid="capture" data-photos={(photos ?? []).map((photo) => `${photo.name}:${photo.type}:${String(photo.size)}`).join('|')}>
      <button type="button" data-testid="capture-cancel" onClick={onClose} />
    </div>
  ),
}));

const image = (name = 'tableau.jpg'): Omit<JoinedFile, 'id'> => ({ name, size: 5, kind: 'image', data: btoa('PHOTO') });
const pdf: Omit<JoinedFile, 'id'> = { name: 'procedure.pdf', size: 8, kind: 'pdf', data: btoa('%PDF-1.7') };

function field(capture = true, creates = false) {
  const store = createAssistantStore({ mapId: () => 'map', selection: () => [] });
  render(<Composer store={store} placeholder="Votre demande" capture={capture} creates={creates} />);
  return store;
}

const offer = () => screen.queryByTestId('assistant-capture-offer');

beforeAll(() => {
  // The texts of the task wait in their fragment for the merge into the language files: read here as the merge will write them.
  i18next.addResourceBundle('fr', 'translation', french, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('the rule of the offer', () => {
  it('holds for the practice « create » with an image joined, and for nothing else', () => {
    const photo = { name: 'tableau.png', size: 1, kind: 'image' } as const;
    const document = { name: 'notes.docx', size: 1, kind: 'word' } as const;
    expect(offersCapture('create', [photo])).toBe(true);
    expect(offersCapture('create', [document, photo])).toBe(true);
    expect(offersCapture('create', [])).toBe(false);
    expect(offersCapture('create', [document, { name: 'plan.pdf', size: 1, kind: 'pdf' }])).toBe(false);
    for (const intent of [null, 'free', 'modify', 'analyze', 'ask', 'comments'] as const) expect(offersCapture(intent, [photo])).toBe(false);
  });

  it('holds without a practice where only a creation can be asked, and never for another practice chosen', () => {
    const photo = { name: 'tableau.png', size: 1, kind: 'image' } as const;
    expect(offersCapture(null, [photo], true)).toBe(true);
    expect(offersCapture('free', [photo], true)).toBe(true);
    expect(offersCapture('create', [photo], true)).toBe(true);
    expect(offersCapture(null, [], true)).toBe(false);
    expect(offersCapture(null, [{ name: 'plan.pdf', size: 1, kind: 'pdf' }], true)).toBe(false);
    for (const intent of ['modify', 'analyze', 'ask', 'comments'] as const) expect(offersCapture(intent, [photo], true)).toBe(false);
  });

  it('gives the capture the images joined as files, under their names, with their bytes and their type', async () => {
    const photos = photosOf([{ ...image('Mur de notes.PNG'), id: 1 }, { ...pdf, id: 2 }, { ...image('suite.webp'), id: 3 }]);
    expect(photos.map((photo) => [photo.name, photo.type])).toEqual([['Mur de notes.PNG', 'image/png'], ['suite.webp', 'image/webp']]);
    expect(await photos[0]?.text()).toBe('PHOTO');
  });
});

describe('the offer in the field', () => {
  it('appears when an image is joined to « create », and goes with the image or the practice', () => {
    const store = field();
    expect(offer()).toBeNull();
    act(() => { store.getState().choose('create', 'Décris le processus suivant : '); });
    expect(offer()).toBeNull();
    act(() => { store.getState().addFiles([pdf]); });
    expect(offer()).toBeNull();
    act(() => { store.getState().addFiles([image()]); });
    expect(offer()).toHaveTextContent('Photo d’un tableau ? La capture d’un tableau garde aussi les notes écrites hors des cases, sur la carte d’un nouveau projet.');
    expect(screen.getByRole('button', { name: 'Ouvrir la capture d’un tableau' })).toBeEnabled();
    const joined = store.getState().files.find((file) => file.kind === 'image');
    act(() => { store.getState().removeFile(joined?.id ?? -1); });
    expect(offer()).toBeNull();
    act(() => { store.getState().addFiles([image()]); });
    expect(offer()).not.toBeNull();
    act(() => { store.getState().clearIntent(); });
    expect(offer()).toBeNull();
  });

  it('appears without a tile where only a creation can be asked, and not once another practice is chosen', () => {
    const store = field(true, true);
    expect(offer()).toBeNull();
    act(() => { store.getState().addFiles([pdf]); });
    expect(offer()).toBeNull();
    act(() => { store.getState().addFiles([image()]); });
    expect(store.getState().intent).toBeNull();
    expect(offer()).not.toBeNull();
    act(() => { store.getState().choose('ask', 'Que montre cette image ?'); });
    expect(offer()).toBeNull();
    act(() => { store.getState().clearIntent(); });
    expect(offer()).not.toBeNull();
  });

  it('does not appear without a tile on a map that has steps: the image may be anything', () => {
    const store = field(true, false);
    act(() => { store.getState().addFiles([image()]); });
    expect(offer()).toBeNull();
  });

  it('stays at the next requests of the conversation, for the image joined to a former one, and opens the capture with it', async () => {
    const store = field(true, true);
    // The first request was sent with its image: the field is empty again, no practice is chosen, the tiles are gone.
    act(() => { store.setState({ history: [{ request: 'Crée la carte de ce tableau.', reply: '{}', files: [{ ...image('mur.png'), id: 7 }] }], files: [], intent: null }); });
    expect(offer()).not.toBeNull();
    await userEvent.click(screen.getByTestId('assistant-capture-open'));
    expect(screen.getByTestId('capture')).toHaveAttribute('data-photos', 'mur.png:image/png:5');
  });

  it('is not shown where the person may not create a project', () => {
    const store = field(false);
    act(() => {
      store.getState().choose('create', 'Décris le processus suivant : ');
      store.getState().addFiles([image()]);
    });
    expect(offer()).toBeNull();
  });

  it('opens the capture with the images joined, and leaves the request as it is', async () => {
    const store = field();
    act(() => {
      store.getState().choose('create', 'Propose la carte de ce tableau.');
      store.getState().addFiles([image(), pdf]);
    });
    expect(screen.queryByTestId('capture')).toBeNull();
    await userEvent.click(screen.getByTestId('assistant-capture-open'));
    expect(screen.getByTestId('capture')).toHaveAttribute('data-photos', 'tableau.jpg:image/jpeg:5');
    // The capture stands beside the field, not in it: a file dropped on it is not joined to the request.
    expect(screen.getByTestId('assistant-composer')).not.toContainElement(screen.getByTestId('capture'));
    expect([store.getState().draft, store.getState().intent, store.getState().files.length]).toEqual(['Propose la carte de ce tableau.', 'create', 2]);
    await userEvent.click(screen.getByTestId('capture-cancel'));
    expect(screen.queryByTestId('capture')).toBeNull();
    expect(offer()).not.toBeNull();
  });
});

describe('the texts of the offer', () => {
  it('are written in French, English and Japanese under the same keys, without a long dash', () => {
    const keys = (fragment: typeof french) => Object.keys(fragment.assistant.panel.capture_offer).sort();
    expect(keys(english)).toEqual(keys(french));
    expect(keys(japanese)).toEqual(keys(french));
    for (const fragment of [french, english, japanese])
      for (const text of Object.values(fragment.assistant.panel.capture_offer)) {
        expect(text.trim()).not.toBe('');
        expect(text).not.toContain(String.fromCharCode(0x2014));
      }
  });
});
