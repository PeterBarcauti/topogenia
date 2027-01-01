// captureDirect.test.tsx
// The direct way of the capture, as a person meets it in the dialog: closed with its reason when no AI provider reads a photo, the copy and paste kept; a photo chosen shown as it will leave; what leaves and where to said before « Envoyer », through the server of the organisation in server mode; the body sent read, which carries the reduced image under a neutral name and never the name of the file; the answer of the model read as one pasted, to the same preview and the same « Créer le projet »; the dialog held while it is sent and « Annuler l'envoi » that cuts the request; a silence too long; the failures and the refusals told with what to do; the texts in three languages. Every picture is a header written in the test (capture directe, lot 13).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import english from '../../../shared/i18n/fragments/36-lot13-t30.en.json';
import french from '../../../shared/i18n/fragments/36-lot13-t30.fr.json';
import japanese from '../../../shared/i18n/fragments/36-lot13-t30.ja.json';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { PROCESS, spoken } from '../../../test/captureAnswers.ts';
import { fakeImages, fileOf, heic, jpeg, png, WRITTEN } from '../../../test/capturePhotos.ts';
import { callsTo, fakeApi, heldReply, type FakeReply, type FakeRoutes } from '../../../test/fakeApi.ts';
import { CaptureDialog } from './CaptureDialog.tsx';
import { sendPhotos, SILENCE_MAX, statusOf } from './captureDirect.ts';

const STATUS = 'GET /api/assistant/capture';
/** The name of the product as the interface says it, never spelled here. */
const PRODUCT = i18next.t('app.name');
/** Whether a text writes the name of the product, the lower-case word between quotation marks left aside. */
function written(text: string): boolean {
  const name = PRODUCT.toLowerCase();
  return text.replaceAll(`« ${name} »`, '').replaceAll(`“${name}”`, '').replaceAll(`「${name}」`, '').toLowerCase().includes(name);
}
const CAPTURE = 'POST /api/assistant/capture';
const IMPORT = 'POST /api/projects/import-pmap';
const PROPOSAL = 'POST /api/projects/code-proposal';

/** The state of the host with a provider that reads photos, on a workstation. */
const open = (changes: object = {}): FakeReply => ({
  json: {
    available: true, reason: null, connector: 'anthropic', model: 'claude-opus-5-5', region: null, max_images: 4, image_bytes: 7 * 1024 * 1024,
    total_bytes: 20 * 1024 * 1024, max_output_tokens: 64000, via_server: false, ...changes,
  },
});

/** The stream of a capture: its start, a progress, then the lines given. */
const stream = (...lines: object[]): FakeReply => ({
  text: [{ type: 'started', destination: null }, { type: 'progress', phase: 'writing', thought: null, characters: 1200, elapsed_milliseconds: 4200 }, ...lines]
    .map((line) => JSON.stringify(line)).join('\n'),
});

const proposal: FakeReply = { json: { code: 'PRET' } };

/** The dialog with a browser of the tests that decodes every picture as a photo of a phone. */
function openDialog(routes: FakeRoutes, decoded = { width: 4032, height: 3024 }) {
  const sent = fakeApi({ [PROPOSAL]: proposal, ...routes });
  const images = fakeImages(decoded);
  render(<KeyboardProvider><CaptureDialog onClose={vi.fn()} images={images} /></KeyboardProvider>);
  return { sent, images };
}

const chooser = () => screen.getByTestId<HTMLInputElement>('capture-direct-file');
const choose = (...files: File[]) => { fireEvent.change(chooser(), { target: { files } }); };
const sendButton = () => screen.getByRole('button', { name: 'Envoyer' });
const answer = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Réponse de l’IA :' });
const create = () => screen.getByRole('button', { name: 'Créer le projet' });
const captures = (sent: ReturnType<typeof fakeApi>) => callsTo(sent, 'POST', '/api/assistant/capture');

/** A photo of a phone, under a name that says a place and a person. */
const photo = (name = 'Atelier Lyon - Camille Martin.jpg') => fileOf(name, jpeg(4032, 3024), 'image/jpeg');

beforeAll(() => {
  // The texts of the task wait in their fragment for the merge into the language files (task 13.31): read here as the merge will write them.
  i18next.addResourceBundle('fr', 'translation', french, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the direct way closed', () => {
  it.each([
    ['no_provider', 'Aucun fournisseur d’IA n’est configuré : l’administrateur le choisit dans les paramètres de l’IA. Utilisez le copier-coller ci-dessous.'],
    ['no_images', 'Le fournisseur d’IA configuré ne lit pas les images. Utilisez le copier-coller ci-dessous.'],
    ['classification_refused', 'Les paramètres de l’IA n’autorisent pas l’envoi d’un projet « Interne ». Utilisez le copier-coller ci-dessous.'],
  ])('says why (%s) and keeps the copy and paste whole', async (reason, text) => {
    openDialog({ [STATUS]: open({ available: false, reason }) });
    expect(await screen.findByTestId('capture-direct-closed')).toHaveTextContent(text);
    expect([screen.queryByTestId('capture-direct-choose'), screen.queryByTestId('capture-direct-file')]).toEqual([null, null]);
    // The other way is whole: its title, the prompt to copy, the answer to paste.
    expect(screen.getByText('Ou par copier-coller, avec l’IA de votre choix')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copier la consigne de capture d’un tableau' })).toBeEnabled();
    fireEvent.change(answer(), { target: { value: spoken(PROCESS) } });
    expect(await screen.findByTestId('capture-preview')).toBeInTheDocument();
    expect(screen.queryByTestId('assistant-reply-report')).toBeNull();
  });

  it('a person who is not the administrator reads the refusal of the host and keeps the copy and paste', async () => {
    openDialog({ [STATUS]: { refused: 403, code: 'ACCES_REFUSE', message: 'Accès refusé.' } });
    expect(await screen.findByTestId('capture-direct-closed')).toHaveTextContent('Accès refusé. Utilisez le copier-coller ci-dessous.');
    expect(screen.queryByTestId('capture-direct-choose')).toBeNull();
    expect(answer()).toBeEnabled();
  });

  it('a reply of the host that is no state closes the way', () => {
    expect(statusOf('<html>')).toMatchObject({ available: false, reason: null, connector: 'none', max_images: 0, via_server: false });
    expect(statusOf({ available: 'true', via_server: 'true' })).toMatchObject({ available: false, via_server: false });
  });

  it('the classification of the project is one of the closed list of the contract, or none', () => {
    expect(['internal', 'confidential', 'strictly_confidential', 'secret', 7, null].map((classification) => statusOf({ classification }).classification))
      .toEqual(['internal', 'confidential', 'strictly_confidential', null, null, null]);
  });
});

describe('a photo chosen', () => {
  it('is shown as it will leave, with what leaves and where to; nothing is sent before « Envoyer »', async () => {
    const { sent, images } = openDialog({ [STATUS]: open() });
    expect(await screen.findByText('Choisissez jusqu’à 4 photos du même tableau (JPEG, PNG ou WebP). Chaque photo est réduite sur ce poste : seule l’image réduite part, sans le nom du fichier, ni le lieu, la date, l’appareil et les commentaires que la photo portait. Rien ne part avant « Envoyer ».'))
      .toBeInTheDocument();
    expect(screen.queryByTestId('capture-direct-confirm')).toBeNull();
    choose(photo());
    expect(await screen.findByText('Photo 1 · 2048 × 1536 px')).toBeInTheDocument();
    expect(screen.getByTestId('capture-direct-confirm'))
      .toHaveTextContent('Destination : Claude par l’API Anthropic (claude-opus-5-5). Ce qui part : la consigne de capture et les images réduites ci-dessus (1).');
    // The name of the file is nowhere on the screen either: only its rank.
    expect(screen.getByRole('dialog').textContent).not.toContain('Camille');
    expect([images.counts, captures(sent)]).toEqual([{ decoded: 1, closed: 1 }, []]);
    expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([STATUS]);
  });

  it('in server mode the sentence says the photo passes through the server of the organisation first', async () => {
    openDialog({ [STATUS]: open({ via_server: true, connector: 'bedrock', model: 'global.anthropic.claude-sonnet-5-5', region: 'eu-central-1' }) });
    await screen.findByTestId('capture-direct-choose');
    choose(photo(), photo('suite.png'));
    expect(await screen.findByTestId('capture-direct-confirm')).toHaveTextContent(
      'Destination : le serveur de votre organisation, puis Claude par AWS Bedrock (eu-central-1) (global.anthropic.claude-sonnet-5-5). Ce qui part : la consigne de capture et les images réduites ci-dessus (2).');
  });

  it('a photo taken away is no longer sent, and the sentence goes with the last one', async () => {
    openDialog({ [STATUS]: open() });
    await screen.findByTestId('capture-direct-choose');
    choose(photo(), photo('suite.jpg'));
    expect(await screen.findByText('Photo 2 · 2048 × 1536 px')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Retirer la photo 1' }));
    expect(within(screen.getByTestId('capture-direct-photos')).getAllByRole('listitem')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Retirer la photo 1' }));
    expect([screen.queryByTestId('capture-direct-photos'), screen.queryByTestId('capture-direct-confirm')]).toEqual([null, null]);
  });

  it.each([
    ['a HEIC photo', () => fileOf('IMG_0042.HEIC', heic()), `« IMG_0042.HEIC » est une photo HEIC, que ${PRODUCT} ne lit pas. Exportez-la en JPEG, ou faites-en une capture d’écran, puis choisissez ce fichier.`],
    ['a HEIC photo renamed', () => fileOf('tableau.jpg', heic()), `« tableau.jpg » est une photo HEIC, que ${PRODUCT} ne lit pas. Exportez-la en JPEG, ou faites-en une capture d’écran, puis choisissez ce fichier.`],
    ['another format', () => fileOf('notes.pdf', new TextEncoder().encode('%PDF-1.7 ...')), '« notes.pdf » n’est ni un JPEG, ni un PNG, ni un WebP.'],
    ['a picture that announces too many pixels', () => fileOf('bombe.png', png(100_000, 70_000)), '« bombe.png » est trop grande : 40 Mo, 16384 px par côté et 100 millions de pixels au plus.'],
    ['a header that says no dimensions', () => fileOf('coupe.png', png(4, 3).subarray(0, 20)), '« coupe.png » ne peut pas être lue comme une image.'],
  ])('%s is refused with what to do, and nothing is decoded', async (_, file, text) => {
    const { images } = openDialog({ [STATUS]: open() });
    await screen.findByTestId('capture-direct-choose');
    choose(file());
    expect(await screen.findByTestId('capture-direct-refusal')).toHaveTextContent(text);
    expect([images.counts.decoded, screen.queryByTestId('capture-direct-photos'), screen.queryByTestId('capture-direct-send')]).toEqual([0, null, null]);
  });

  it('the photos past the bound of the host are not taken, and a photo written heavier than the host takes is refused', async () => {
    openDialog({ [STATUS]: open({ max_images: 2, image_bytes: 12 }) });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    // The browser of the tests writes more than twelve bytes for a photo.
    expect(await screen.findByTestId('capture-direct-refusal')).toHaveTextContent('« Atelier Lyon - Camille Martin.jpg » reste trop lourde, même réduite, pour le fournisseur d’IA configuré. Recadrez-la, ou choisissez une autre photo.');
    expect(screen.queryByTestId('capture-direct-photos')).toBeNull();
  });

  it('more photos than the host takes: the first ones are kept, the others are said not taken', async () => {
    openDialog({ [STATUS]: open({ max_images: 2 }) });
    await screen.findByTestId('capture-direct-choose');
    choose(photo('a.jpg'), photo('b.jpg'), photo('c.jpg'));
    expect(await screen.findByTestId('capture-direct-refusal')).toHaveTextContent('2 photos au plus : les suivantes ne sont pas prises.');
    expect(within(screen.getByTestId('capture-direct-photos')).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByTestId('capture-direct-choose')).toBeDisabled();
  });

  it('a low ceiling of the reply is said before anything is sent', async () => {
    openDialog({ [STATUS]: open({ max_output_tokens: 4096 }) });
    expect(await screen.findByTestId('capture-direct-ceiling')).toHaveTextContent('Le plafond de réponse des paramètres de l’IA est bas : un grand tableau peut être coupé.');
  });
});

describe('the photos sent', () => {
  it('the body carries the reduced images under neutral names, never the name of the file nor its bytes; the answer ends at the same preview and the same button', async () => {
    const made = { json: { id: 'p-new', code: 'PRET', root_map_id: 'm-new', maps: 1, lanes: 2, steps: 4, flows: 3, sheets: 1, uncertainties: [], remote_locations: 0 }, status: 201 };
    const { sent } = openDialog({ [STATUS]: open(), [CAPTURE]: stream({ type: 'reply', raw_text: spoken(PROCESS), elapsed_milliseconds: 9000 }), [IMPORT]: made });
    await screen.findByTestId('capture-direct-choose');
    const original = photo();
    choose(original, fileOf('C:\\Photos\\Réunion direction.png', png(800, 600), 'image/png'));
    await screen.findByText('Photo 2 · 2048 × 1536 px');
    await userEvent.click(sendButton());
    expect(await screen.findByTestId('capture-direct-received')).toHaveTextContent('Réponse reçue : relisez ci-dessous ce qui sera créé.');
    // The body sent, read whole: two files, each a neutral name and the JPEG the page wrote.
    const body = captures(sent).map((call) => call.body);
    expect(body).toEqual([{ files: [
      { name: 'photo-1.jpg', data: btoa(`${WRITTEN} 2048x1536`) },
      { name: 'photo-2.jpg', data: btoa(`${WRITTEN} 2048x1536`) },
    ] }]);
    const whole = JSON.stringify(captures(sent)[0]?.body) + JSON.stringify([...(captures(sent)[0]?.headers ?? [])]) + (captures(sent)[0]?.query.toString() ?? '');
    for (const word of ['Camille', 'Lyon', 'Atelier', 'Réunion', 'direction', 'Photos', 'JFIF']) expect([word, whole.includes(word)]).toEqual([word, false]);
    // The answer is read as one pasted: the same preview, the code and the name proposed, the same button.
    expect(answer().value).toBe(spoken(PROCESS));
    expect(await screen.findByTestId('capture-preview')).toHaveTextContent('Couloirs : 2 · Étapes : 4');
    expect(screen.getByTestId('capture-warning')).toBeInTheDocument();
    // An answer the application asked a model for can be reported, as in the panel of the assistant.
    expect(screen.getByTestId('assistant-reply-report')).toHaveAttribute('href', expect.stringContaining('mailto:'));
    await waitFor(() => { expect(create()).toBeEnabled(); });
    await userEvent.click(create());
    await waitFor(() => { expect(callsTo(sent, 'POST', '/api/projects/import-pmap')).toHaveLength(1); });
    expect(callsTo(sent, 'POST', '/api/projects/import-pmap')[0]?.body).toMatchObject({ content: JSON.stringify(PROCESS, null, 2), code: 'PRET', name: 'Prêt de matériel' });
  });

  it('an answer the person then changes is theirs: the report of a reply of a model is no longer offered', async () => {
    openDialog({ [STATUS]: open(), [CAPTURE]: stream({ type: 'reply', raw_text: spoken(PROCESS) }) });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-confirm');
    await userEvent.click(sendButton());
    expect(await screen.findByTestId('assistant-reply-report')).toBeInTheDocument();
    fireEvent.change(answer(), { target: { value: JSON.stringify(PROCESS) } });
    expect(await screen.findByTestId('capture-preview')).toBeInTheDocument();
    expect(screen.queryByTestId('assistant-reply-report')).toBeNull();
  });

  it('an answer of the model that does not follow the prompt is refused with the gesture of this way, and nothing can be created', async () => {
    openDialog({ [STATUS]: open(), [CAPTURE]: stream({ type: 'reply', raw_text: 'Je ne vois aucun tableau sur cette image.' }) });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-confirm');
    await userEvent.click(sendButton());
    expect(await screen.findByTestId('capture-error')).toHaveTextContent('La réponse de l’IA ne suit pas la consigne. Envoyez à nouveau la photo, ou utilisez le copier-coller. Rien n’est créé.');
    expect([create().hasAttribute('disabled'), screen.queryByTestId('capture-preview')]).toEqual([true, null]);
    // The photo is still there to send again.
    expect(sendButton()).toBeEnabled();
  });

});

describe('a sending held, stopped or failed', () => {
  it('while the photos are sent the dialog is held, and « Annuler l’envoi » cuts the request itself', async () => {
    const held = heldReply();
    const { sent } = openDialog({ [STATUS]: open(), [CAPTURE]: held.reply });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-confirm');
    await userEvent.click(sendButton());
    expect(await screen.findByTestId('capture-direct-progress')).toHaveTextContent('Envoi à Claude par l’API Anthropic (claude-opus-5-5). Le modèle travaille… · 0 s');
    // Nothing in the dialog changes and it is not left; only the button that stops acts.
    expect([answer(), screen.getByRole('button', { name: 'Annuler' }), screen.getByTestId('capture-direct-choose'), chooser(), screen.getByRole('button', { name: 'Retirer la photo 1' }),
      screen.getByRole('textbox', { name: 'Nom du projet' })].map((control) => control.hasAttribute('disabled'))).toEqual([true, true, true, true, true, true]);
    expect([create().hasAttribute('disabled'), screen.queryByTestId('capture-direct-send')]).toEqual([true, null]);
    // The signal the request itself was sent with.
    const signals = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => init?.signal);
    expect([captures(sent).length, signals.length, signals[0]?.aborted]).toEqual([1, 1, false]);
    await userEvent.click(screen.getByRole('button', { name: 'Annuler l’envoi' }));
    expect(await screen.findByTestId('capture-direct-failure')).toHaveTextContent('Envoi annulé. Rien n’est créé.');
    // The request itself is cut, not only its reading; the dialog is free again, the photo still there.
    expect(signals[0]?.aborted).toBe(true);
    expect([answer().hasAttribute('disabled'), sendButton().hasAttribute('disabled'), screen.queryByTestId('capture-direct-progress')]).toEqual([false, false, null]);
    // An answer that comes after the stop is not read.
    held.give(stream({ type: 'reply', raw_text: spoken(PROCESS) }));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect([answer().value, screen.queryByTestId('capture-preview')]).toEqual(['', null]);
  });

  it('« Envoyer » clicked twice before the page is drawn again sends the photos once, and the stop still cuts that request', async () => {
    const { sent } = openDialog({ [STATUS]: open(), [CAPTURE]: { pending: true } });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-confirm');
    const button = sendButton();
    act(() => {
      button.click();
      button.click();
    });
    await screen.findByTestId('capture-direct-progress');
    await waitFor(() => { expect(captures(sent)).toHaveLength(1); });
    const signals = vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST').map(([, init]) => init?.signal);
    await userEvent.click(screen.getByRole('button', { name: 'Annuler l’envoi' }));
    expect(await screen.findByTestId('capture-direct-failure')).toHaveTextContent('Envoi annulé. Rien n’est créé.');
    expect([captures(sent).length, signals.map((signal) => signal?.aborted)]).toEqual([1, [true]]);
  });

});

describe('the end of a sending that gives no answer', () => {
  it('in server mode the sending under way still says the server of the organisation', async () => {
    openDialog({ [STATUS]: open({ via_server: true }), [CAPTURE]: { pending: true } });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-confirm');
    await userEvent.click(sendButton());
    expect(await screen.findByTestId('capture-direct-progress'))
      .toHaveTextContent('Envoi par le serveur de votre organisation à Claude par l’API Anthropic (claude-opus-5-5). Le modèle travaille… · 0 s');
  });

  it('the progress of the model is told as the lines come', async () => {
    const progress: string[] = [];
    fakeApi({ [CAPTURE]: stream({ type: 'reply', raw_text: 'x' }) });
    const outcome = await sendPhotos([{ id: 1, blob: new Blob(['a']), width: 4, height: 3, url: null, faults: [] }], new AbortController(), (told) => { progress.push(`${told.phase} ${String(told.characters)} ${String(told.seconds)}`); });
    expect([outcome, progress]).toEqual([{ text: 'x' }, ['writing 1200 4']]);
  });

  it('a stream silent too long is cut and told as a provider that does not answer', async () => {
    vi.useFakeTimers();
    fakeApi({ [CAPTURE]: { pending: true } });
    const control = new AbortController();
    const outcome = sendPhotos([{ id: 1, blob: new Blob(['a']), width: 4, height: 3, url: null, faults: [] }], control, () => undefined);
    await vi.advanceTimersByTimeAsync(SILENCE_MAX - 1);
    expect(control.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect([await outcome, control.signal.aborted]).toEqual([{ code: 'unreachable', message: null, detail: null }, true]);
  });

  it.each([
    [{ type: 'failure', failure: 'truncated' }, 'La réponse a dépassé le plafond fixé dans les paramètres : demander moins à la fois, ou relever le plafond. Rien n’est créé : réessayez, ou utilisez le copier-coller ci-dessous.', null],
    [{ type: 'failure', failure: 'model_no_images', detail: 'image_url is only supported by certain models.' },
      'Le modèle configuré ne lit pas les images : en choisir un autre dans les paramètres de l’IA. Rien n’est créé : réessayez, ou utilisez le copier-coller ci-dessous.', 'image_url is only supported by certain models.'],
    [{ type: 'failure', failure: 'a_code_of_tomorrow' }, 'L’échange a échoué : réessayer. Rien n’est créé : réessayez, ou utilisez le copier-coller ci-dessous.', null],
    [{ type: 'progress', phase: 'thinking', characters: 0, elapsed_milliseconds: 100 }, 'L’échange a échoué : réessayer. Rien n’est créé : réessayez, ou utilisez le copier-coller ci-dessous.', null],
  ])('a failure of the provider is told with what to do, and nothing is read (%#)', async (line, text, detail) => {
    openDialog({ [STATUS]: open(), [CAPTURE]: stream(line) });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-confirm');
    await userEvent.click(sendButton());
    const failure = await screen.findByTestId('capture-direct-failure');
    expect(within(failure).getAllByRole('paragraph').map((part) => part.textContent)).toEqual(detail === null ? [text] : [text, detail]);
    expect([answer().value, screen.queryByTestId('capture-preview'), sendButton().hasAttribute('disabled')]).toEqual(['', null, false]);
  });

  it('a refusal of the host is told in its own words', async () => {
    openDialog({ [STATUS]: open(), [CAPTURE]: { refused: 400, code: 'IA_FICHIER_TROP_GROS', message: 'Ce fichier dépasse la taille admise.' } });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-confirm');
    await userEvent.click(sendButton());
    expect(await screen.findByTestId('capture-direct-failure')).toHaveTextContent('Ce fichier dépasse la taille admise. Rien n’est créé : réessayez, ou utilisez le copier-coller ci-dessous.');
  });

  it('a refusal that lists the faults of a file is told with them, as the host writes them: no value is read beside the message', async () => {
    const errors = [{ path: 'map', code: 'PMAP_PROFONDEUR', message: 'Trop de niveaux de sous-cartes : 0 au maximum.' }];
    openDialog({ [STATUS]: open(), [CAPTURE]: { refused: 400, code: 'FICHIER_INVALIDE', message: 'Ce fichier n’est pas valide.', details: { count: 1, errors } } });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-confirm');
    await userEvent.click(sendButton());
    expect(await screen.findByTestId('capture-direct-failure'))
      .toHaveTextContent('Ce fichier n’est pas valide. Trop de niveaux de sous-cartes : 0 au maximum. Rien n’est créé : réessayez, ou utilisez le copier-coller ci-dessous.');
  });
});

describe('the texts of the direct way', () => {
  it.each([
    ['en', 'Send the photo to the configured AI', 'Destination: your organisation’s server, then Claude by the Anthropic API (claude-opus-5-5). What leaves: the capture prompt and the reduced images above (1).'],
    ['ja', '設定済みの AI に写真を送信', null],
  ])('are shown in the language of the interface (%s)', async (language, title, sentence) => {
    // The language file is loaded first: a fragment added before it would stand for the whole language.
    await loadLanguage(language);
    await i18next.changeLanguage(language);
    i18next.addResourceBundle(language, 'translation', language === 'en' ? english : japanese, true, true);
    openDialog({ [STATUS]: open({ via_server: true }) });
    expect(await screen.findByText(title)).toBeInTheDocument();
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    const confirm = await screen.findByTestId('capture-direct-confirm');
    if (sentence !== null) expect(confirm).toHaveTextContent(sentence);
    else expect(confirm.textContent).toMatch(/^送信先：組織のサーバーを経由して .+（claude-opus-5-5）。送信する内容：読み取り用の指示文と、上の縮小した画像（1 枚）。$/);
  });

  it('the Japanese has no singular form, no text holds a long dash, and the name of the product is never written', () => {
    const here = join(import.meta.dirname, '../../../shared/i18n/fragments');
    for (const language of ['fr', 'en', 'ja']) {
      const text = readFileSync(join(here, `36-lot13-t30.${language}.json`), 'utf8');
      expect([language, /_one"/.test(text), text.includes('\u2014'), written(text)])
        .toEqual([language, false, false, false]);
    }
  });
});
