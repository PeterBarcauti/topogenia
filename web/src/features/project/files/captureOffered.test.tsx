// captureOffered.test.tsx
// The capture of a whiteboard opened with photos (those joined to a request of the assistant): taken by the direct way once it is known open, shown as chosen here, nothing sent before « Envoyer »; left aside when no AI provider reads a photo, the copy and paste kept (3.7, lot D).

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { fakeImages, fileOf, jpeg } from '../../../test/capturePhotos.ts';
import { callsTo, fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { CaptureDialog } from './CaptureDialog.tsx';

const STATUS = 'GET /api/assistant/capture';

const status = (changes: object = {}): FakeReply => ({
  json: {
    available: true, reason: null, connector: 'anthropic', model: 'claude-opus-5-5', region: null, max_images: 4, image_bytes: 7 * 1024 * 1024,
    total_bytes: 20 * 1024 * 1024, max_output_tokens: 64000, via_server: false, ...changes,
  },
});

const photo = (name: string) => fileOf(name, jpeg(4032, 3024), 'image/jpeg');

function openWith(photos: readonly File[], reply: FakeReply) {
  const sent = fakeApi({ [STATUS]: reply });
  const images = fakeImages({ width: 4032, height: 3024 });
  render(<KeyboardProvider><CaptureDialog onClose={vi.fn()} images={images} photos={photos} /></KeyboardProvider>);
  return { sent, images };
}

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the capture opened with photos', () => {
  it('takes them by the direct way as if chosen here, and sends nothing before « Envoyer »', async () => {
    const { sent, images } = openWith([photo('tableau-1.jpg'), photo('tableau-2.jpg')], status());
    const list = await screen.findByTestId('capture-direct-photos');
    await waitFor(() => { expect(within(list).getAllByRole('listitem')).toHaveLength(2); });
    expect(images.counts.decoded).toBe(2);
    expect(screen.getByTestId('capture-direct-confirm')).toBeInTheDocument();
    expect(screen.getByTestId('capture-direct-send')).toBeEnabled();
    expect(callsTo(sent, 'POST', '/api/assistant/capture')).toHaveLength(0);
    // Taken once: a photo removed does not come back.
    await userEvent.click(screen.getByTestId('capture-direct-remove-1'));
    await waitFor(() => { expect(within(screen.getByTestId('capture-direct-photos')).getAllByRole('listitem')).toHaveLength(1); });
    expect(images.counts.decoded).toBe(2);
  });

  it('keeps to the bound of the host: the photos past it are said, not taken', async () => {
    openWith([photo('a.jpg'), photo('b.jpg'), photo('c.jpg')], status({ max_images: 2 }));
    await waitFor(() => { expect(within(screen.getByTestId('capture-direct-photos')).getAllByRole('listitem')).toHaveLength(2); });
    expect(screen.getByTestId('capture-direct-refusal')).toBeInTheDocument();
  });

  it('leaves them aside when no AI provider reads a photo: the copy and paste stays', async () => {
    const { sent, images } = openWith([photo('tableau.jpg')], status({ available: false, reason: 'no_provider' }));
    expect(await screen.findByTestId('capture-direct-closed')).toBeInTheDocument();
    expect(screen.queryByTestId('capture-direct-photos')).toBeNull();
    expect(images.counts.decoded).toBe(0);
    expect(screen.getByTestId('capture-copy')).toBeEnabled();
    expect(callsTo(sent, 'POST', '/api/assistant/capture')).toHaveLength(0);
  });
});
