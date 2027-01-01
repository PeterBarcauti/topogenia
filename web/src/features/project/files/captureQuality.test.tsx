// captureQuality.test.tsx
// The warning on the quality of the photos in the dialog of the capture: a photo small, dark and blurred told in three short sentences before the sending, which stays open and carries nothing more; a good photo told of nothing, the status region waiting empty; several photos, each fault under the rank of its photo, again after one is taken away; a photo the canvas does not give, taken without warning nor error; the same in server mode; the sign apart from its title; the texts in the three languages of their fragment, their length taken as shown (3.7, lot C).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import english from '../../../shared/i18n/fragments/37-lotC-c5.en.json';
import french from '../../../shared/i18n/fragments/37-lotC-c5.fr.json';
import japanese from '../../../shared/i18n/fragments/37-lotC-c5.ja.json';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { fakeImages, fileOf, jpeg, strokes, waves, withPixels, WRITTEN } from '../../../test/capturePhotos.ts';
import { callsTo, fakeApi, type FakeReply } from '../../../test/fakeApi.ts';
import { CaptureDialog } from './CaptureDialog.tsx';
import type { ImageEnv } from './captureImage.ts';
import { QUALITY_FAULTS } from './photoQuality.ts';

const STATUS = 'GET /api/assistant/capture';
const CAPTURE = 'POST /api/assistant/capture';
const TITLE = 'La lecture risque d’être moins bonne. Vous pouvez envoyer quand même.';
const PHONE = { width: 1600, height: 1200 };
const THUMBNAIL = { width: 800, height: 600 };

const status = (changes: object = {}): FakeReply => ({
  json: {
    available: true, reason: null, connector: 'anthropic', model: 'claude-opus-5-5', region: null, max_images: 4, image_bytes: 7 * 1024 * 1024,
    total_bytes: 20 * 1024 * 1024, max_output_tokens: 64000, via_server: false, ...changes,
  },
});

const replied: FakeReply = { text: [{ type: 'started', destination: null }, { type: 'reply', raw_text: 'lu', elapsed_milliseconds: 900 }].map((line) => JSON.stringify(line)).join('\n') };
const photo = (name = 'tableau.jpg') => fileOf(name, jpeg(4032, 3024), 'image/jpeg');

/** The dialog with the browser of the tests given, the direct way open. */
async function openDialog(images: ImageEnv, routes: Record<string, FakeReply> = {}) {
  const sent = fakeApi({ [STATUS]: status(), ...routes });
  render(<KeyboardProvider><CaptureDialog onClose={vi.fn()} images={images} /></KeyboardProvider>);
  await screen.findByTestId('capture-direct-choose');
  return sent;
}

const choose = (...files: File[]) => { fireEvent.change(screen.getByTestId('capture-direct-file'), { target: { files } }); };
const quality = () => screen.getByTestId('capture-quality');
const told = () => within(quality()).queryAllByRole('listitem').map((item) => item.textContent);
/** A sentence as it is shown, its rank written: the last one a dialog can hold, of one figure as the others. */
const shown = (sentence: string): string => sentence.replace('{{number}}', '4');
const taken = async (count: number) => { await waitFor(() => { expect(within(screen.getByTestId('capture-direct-photos')).getAllByRole('listitem')).toHaveLength(count); }); };

beforeAll(() => {
  // The texts of the task wait in their fragment for the merge into the language files: read here as the merge will write them.
  i18next.addResourceBundle('fr', 'translation', french, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the warning on the quality of a photo', () => {
  it('a photo small, dark and blurred is told in three sentences before the sending, which stays open and carries nothing more', async () => {
    const sent = await openDialog(withPixels(fakeImages(THUMBNAIL), waves(120, 20)), { [CAPTURE]: replied });
    // The region is there before any photo, empty: what appears in it is announced.
    expect([quality().getAttribute('role'), quality().textContent]).toEqual(['status', '']);
    choose(photo());
    await taken(1);
    expect(within(quality()).getByText(TITLE)).toBeInTheDocument();
    expect(told()).toEqual(['Photo 1 petite : rapprochez-vous du tableau.', 'Photo 1 sombre : éclairez le tableau.', 'Photo 1 floue : tenez l’appareil immobile.']);
    // A sign beside the words, hidden from the screen readers, which read the sentences.
    expect(quality().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect([screen.queryByTestId('capture-direct-refusal'), callsTo(sent, 'POST', '/api/assistant/capture')]).toEqual([null, []]);
    await userEvent.click(screen.getByRole('button', { name: 'Envoyer' }));
    await waitFor(() => { expect(callsTo(sent, 'POST', '/api/assistant/capture')).toHaveLength(1); });
    // The body is the one of a photo without warning: the image under its neutral name, nothing on its quality.
    expect(callsTo(sent, 'POST', '/api/assistant/capture')[0]?.body).toEqual({ files: [{ name: 'photo-1.jpg', data: btoa(`${WRITTEN} 800x600`) }] });
  });

  it('the sign stands apart from the title, and the sentences are laid out as the other lists of the dialogs of the files', async () => {
    await openDialog(withPixels(fakeImages(PHONE), waves()));
    choose(photo());
    await taken(1);
    const [title, list] = [within(quality()).getByText(TITLE), within(quality()).getByRole('list')];
    expect([quality().className, title.className, list.className]).toEqual(['capture-quality', 'message-warning capture-quality-title', 'message-warning file-faults']);
    // The sheet gives the title its sign beside it, at a gap, and the region its two parts one under the other.
    const sheet = readFileSync(join(import.meta.dirname, '../../../styles/pages.css'), 'utf8');
    expect(sheet).toContain('.capture-quality-title { display: flex; align-items: center; gap: 6px; }');
    expect(sheet).toContain('.capture-quality { display: flex; flex-direction: column; gap: 4px; }');
    expect(sheet).toMatch(/\.file-faults \{ margin: 0; /);
  });

  it('a photo large, light and sharp is told of nothing', async () => {
    await openDialog(withPixels(fakeImages(PHONE), strokes()));
    choose(photo());
    await taken(1);
    expect([quality().textContent, screen.getByRole('button', { name: 'Envoyer' }).hasAttribute('disabled')]).toEqual(['', false]);
  });

  it('several photos: each fault is told under the rank of its photo, and again once a photo is taken away', async () => {
    await openDialog(withPixels(fakeImages(PHONE), strokes(), strokes(92, 8), waves()));
    choose(photo('a.jpg'), photo('b.jpg'), photo('c.jpg'));
    await taken(3);
    expect(told()).toEqual(['Photo 2 sombre : éclairez le tableau.', 'Photo 3 floue : tenez l’appareil immobile.']);
    await userEvent.click(screen.getByTestId('capture-direct-remove-1'));
    await taken(2);
    expect(told()).toEqual(['Photo 1 sombre : éclairez le tableau.', 'Photo 2 floue : tenez l’appareil immobile.']);
    await userEvent.click(screen.getByTestId('capture-direct-remove-1'));
    await userEvent.click(screen.getByTestId('capture-direct-remove-1'));
    await waitFor(() => { expect(quality().textContent).toBe(''); });
  });

  it.each([
    ['a browser that reads no pixels', fakeImages(THUMBNAIL)],
    ['a picture the canvas refuses', { ...fakeImages(THUMBNAIL), pixels: () => Promise.reject(new Error('refused')) }],
  ])('%s: the photo is taken, without warning nor error', async (_, images) => {
    await openDialog(images);
    choose(photo());
    await taken(1);
    expect([quality().textContent, screen.queryByTestId('capture-direct-refusal'), screen.queryByTestId('capture-direct-failure')]).toEqual(['', null, null]);
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled();
  });

  it('in server mode the warning is the same and the sending stays open', async () => {
    await openDialog(withPixels(fakeImages(PHONE), strokes(92, 8)), { [STATUS]: status({ via_server: true }) });
    choose(photo());
    await taken(1);
    expect(told()).toEqual(['Photo 1 sombre : éclairez le tableau.']);
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeEnabled();
  });
});

describe('the texts of the warning', () => {
  it.each([
    ['en', english, ['Photo 1 is small: move closer to the board.', 'Photo 1 is dark: light the board.', 'Photo 1 is blurred: hold the device still.']],
    ['ja', japanese, ['写真 1 は小さすぎます。ホワイトボードに近づいて撮影してください。', '写真 1 は暗すぎます。ホワイトボードを明るくして撮影してください。', '写真 1 はぼやけています。端末を動かさずに撮影してください。']],
  ])('are shown in the language of the interface (%s)', async (language, fragment, sentences) => {
    // The language file is loaded first: a fragment added before it would stand for the whole language.
    await loadLanguage(language);
    await i18next.changeLanguage(language);
    i18next.addResourceBundle(language, 'translation', fragment, true, true);
    await openDialog(withPixels(fakeImages(THUMBNAIL), waves(120, 20)));
    choose(photo());
    await taken(1);
    expect(told()).toEqual(sentences);
    expect(within(quality()).getByText(fragment.capture.quality.title)).toBeInTheDocument();
  });

  it('the length of a sentence is the one shown: the rank counts for its figure, not for the ten characters of its place', () => {
    expect(['Photo {{number}} floue.', `${'x'.repeat(55)} {{number}}`].map((sentence) => shown(sentence).length)).toEqual([14, 57]);
  });

  it('every fault has its sentence in the three languages, each with the rank of the photo, short, without a long dash', () => {
    const here = join(import.meta.dirname, '../../../shared/i18n/fragments');
    for (const [language, fragment] of [['fr', french], ['en', english], ['ja', japanese]] as const) {
      expect([language, Object.keys(fragment.capture.quality)]).toEqual([language, ['title', ...QUALITY_FAULTS]]);
      for (const fault of QUALITY_FAULTS) expect([language, fault, fragment.capture.quality[fault].includes('{{number}}'), shown(fragment.capture.quality[fault]).length <= 60]).toEqual([language, fault, true, true]);
      expect([language, readFileSync(join(here, `37-lotC-c5.${language}.json`), 'utf8').includes('\u2014')]).toEqual([language, false]);
    }
  });
});
