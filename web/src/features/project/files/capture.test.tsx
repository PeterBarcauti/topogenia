// capture.test.tsx
// The whole gesture of a whiteboard capture: from « Ouvrir un fichier », the prompt copied as written, the answer of an AI pasted with the words around it, what it would create shown, the project made and its points to check; a damaged answer told plainly, nothing sent; an answer too long or nested too deep refused in the dialog, which stays whole; a text pasted read once; a refusal of the host shown; the dialog held while the file is sent; two files pasted refused; « Ouvrir un fichier » held and refusing the same way (task 13.30).

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { i18next } from '../../../shared/i18n/i18n.ts';
import french from '../../../shared/i18n/fragments/36-lot13-t30.fr.json';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { callsTo, fakeApi, heldReply } from '../../../test/fakeApi.ts';
import { copyOf, detailed, listed, NOT_PROCESS, PROCESS, spoken } from '../../../test/captureAnswers.ts';
import { CAPTURE_PROMPT, captureFormat } from './capturePrompt.ts';
import { OpenPmapDialog } from './OpenPmapDialog.tsx';

/** The readings of a pasted text the dialog asks for, counted. */
const readings = vi.hoisted(() => ({ count: 0 }));
vi.mock('./captureResponse.ts', async (original) => {
  const actual = await original<{ readCapture: (text: string) => unknown }>();
  return { ...actual, readCapture: (text: string) => { readings.count += 1; return actual.readCapture(text); } };
});

/** The name of the product as the interface says it, never spelled here. */
const PRODUCT = i18next.t('app.name');
const IMPORT = 'POST /api/projects/import-pmap';
const PROPOSAL = 'POST /api/projects/code-proposal';

const created = (uncertainties: readonly string[]) => ({
  json: { id: 'p-new', code: 'PRET', root_map_id: 'm-new', maps: 1, lanes: 2, steps: 4, flows: 3, sheets: 1, uncertainties, remote_locations: 0 }, status: 201,
});

/** The dialog of the capture, reached as a person reaches it: « Ouvrir un fichier », then its button. */
async function openCapture() {
  const close = vi.fn();
  render(<KeyboardProvider><OpenPmapDialog onClose={close} /></KeyboardProvider>);
  await userEvent.click(within(screen.getByRole('dialog', { name: 'Ouvrir un fichier' })).getByRole('button', { name: 'Depuis la photo d’un tableau…' }));
  return { dialog: screen.getByRole('dialog', { name: 'Créer un projet depuis la photo d’un tableau' }), close };
}

const answer = () => screen.getByRole('textbox', { name: 'Réponse de l’IA :' });
const paste = (text: string) => { fireEvent.change(answer(), { target: { value: text } }); };
const create = () => screen.getByRole('button', { name: 'Créer le projet' });
/** What the dialog sent to the host, the state of the direct way it reads when it opens left out (`GET /api/assistant/capture`, which carries nothing of the person). */
const written = (sent: ReturnType<typeof fakeApi>) => sent.filter((call) => `${call.method} ${call.path}` !== 'GET /api/assistant/capture');
const imports = (sent: ReturnType<typeof fakeApi>) => callsTo(sent, 'POST', '/api/projects/import-pmap').map((call) => call.body);

beforeAll(() => {
  // The texts of the task wait in their fragment for the merge into the language files (task 13.31): read here as the merge will write them.
  i18next.addResourceBundle('fr', 'translation', french, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('the capture prompt copied', () => {
  it('the clipboard receives the exact text of the version 7, and the dialog says so', async () => {
    await openCapture();
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    expect(screen.queryByTestId('capture-copied')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Copier la consigne de capture d’un tableau' }));
    expect(await screen.findByTestId('capture-copied')).toHaveTextContent('Consigne copiée : collez-la dans votre IA, avec la photo.');
    expect(writeText.mock.calls).toEqual([[CAPTURE_PROMPT]]);
    expect(CAPTURE_PROMPT).toContain('Ta réponse est **toujours et uniquement un fichier `.pmap` version `1.7`**');
  });

  it('a browser that refuses the clipboard shows the prompt to select and copy by hand', async () => {
    await openCapture();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('refused')) } });
    fireEvent.click(screen.getByRole('button', { name: 'Copier la consigne de capture d’un tableau' }));
    const shown = await screen.findByRole('textbox', { name: 'Le navigateur refuse l’accès au presse-papiers. Sélectionnez la consigne ci-dessous et copiez-la :' });
    expect([(shown as HTMLTextAreaElement).value, shown.hasAttribute('readonly')]).toEqual([CAPTURE_PROMPT, true]);
    expect(screen.queryByTestId('capture-copied')).toBeNull();
  });

  it('the dialog of a proposal of the assistant, which is not a file to choose, has no capture', () => {
    render(<KeyboardProvider><OpenPmapDialog onClose={vi.fn()} content={JSON.stringify(PROCESS)} /></KeyboardProvider>);
    expect(screen.queryByTestId('open-pmap-capture')).toBeNull();
  });
});

describe('an answer pasted, shown, then applied', () => {
  it('a process pasted with the words of a conversation: what it would create, its code proposed, the file alone sent, the project made with its points', async () => {
    const sent = fakeApi({ [PROPOSAL]: { json: { code: 'PRET' } }, [IMPORT]: created(PROCESS.uncertainties) });
    const { dialog } = await openCapture();
    expect(create()).toBeDisabled();
    paste(spoken(PROCESS));
    const preview = within(dialog).getByTestId('capture-preview');
    expect(within(preview).getByRole('status')).toHaveTextContent('Couloirs : 2 · Étapes : 4 · Flèches : 3 · Notes : 4 · À vérifier : 3 · Cartes : 1');
    // The warning holds whatever the answer flags: the reading of a photo can be wrong where no point is listed.
    expect(within(preview).getByTestId('capture-warning')).toHaveTextContent('La lecture d’une photo peut se tromper. Relisez les textes avant de créer le projet, même si aucun point n’est signalé.');
    expect(within(dialog).getByText(/La photo part chez cette IA, hors de/)).toHaveTextContent(`Copiez la consigne, donnez-la avec la photo du tableau à l’IA de votre choix, puis collez sa réponse ici. La photo part chez cette IA, hors de ${PRODUCT}. ${PRODUCT} n’envoie rien sur internet.`);
    expect(within(preview).getAllByRole('listitem').map((item) => item.textContent)).toEqual(PROCESS.uncertainties);
    expect([screen.queryByTestId('capture-not-process'), screen.queryByTestId('capture-error')]).toEqual([null, null]);
    expect(screen.getByRole('textbox', { name: 'Nom du projet' })).toHaveValue('Prêt de matériel');
    await waitFor(() => { expect(screen.getByRole('textbox', { name: 'Code court' })).toHaveValue('PRET'); });
    expect(imports(sent)).toEqual([]);
    await userEvent.click(create());
    const made = await screen.findByRole('dialog', { name: 'Projet créé' });
    // The file is sent as the AI wrote it, a first name of a lane included, without the sentences nor the block around it.
    const body = imports(sent)[0] as { content: string; code: string; name: string };
    expect([body.content, body.code, body.name]).toEqual([JSON.stringify(PROCESS, null, 2), 'PRET', 'Prêt de matériel']);
    expect(body.content).toContain('"name": "Camille"');
    expect(within(made).getByRole('status')).toHaveTextContent('Étapes : 4 · Couloirs : 2 · Liens : 3 · Cartes : 1');
    expect(within(made).getAllByRole('listitem').map((item) => item.textContent)).toEqual(PROCESS.uncertainties);
    await userEvent.click(within(made).getByRole('button', { name: 'Ouvrir la carte' }));
    expect(window.location.pathname).toContain('m-new');
  });

  it('a board that is not a process is said so, and applied all the same: the project made is shown even without point to check', async () => {
    const sent = fakeApi({ [IMPORT]: created([]) });
    await openCapture();
    paste(spoken(NOT_PROCESS));
    expect(screen.getByTestId('capture-not-process')).toHaveTextContent('La réponse dit que ce tableau n’est pas un processus : aucune étape n’est créée, les textes lus deviennent des notes de la carte.');
    expect(within(screen.getByTestId('capture-preview')).getByRole('status')).toHaveTextContent('Couloirs : 1 · Étapes : 0 · Flèches : 0 · Notes : 3 · À vérifier : 1 · Cartes : 1');
    expect([screen.getByRole('textbox', { name: 'Code court' }), screen.getByRole('textbox', { name: 'Nom du projet' })].map((input) => (input as HTMLInputElement).value)).toEqual(['IDE', 'Idées pour la salle de pause']);
    await userEvent.click(create());
    expect(await screen.findByRole('dialog', { name: 'Projet créé' })).toBeInTheDocument();
    expect(imports(sent)).toHaveLength(1);
  });

  it('a name or a code typed is kept when another answer is pasted; an answer emptied leaves nothing to create', async () => {
    fakeApi({ [PROPOSAL]: { json: { code: 'PRET' } } });
    await openCapture();
    paste(JSON.stringify(NOT_PROCESS));
    await userEvent.clear(screen.getByRole('textbox', { name: 'Nom du projet' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom du projet' }), 'Pause');
    paste(spoken(PROCESS));
    expect(screen.getByRole('textbox', { name: 'Nom du projet' })).toHaveValue('Pause');
    paste('');
    expect([create().hasAttribute('disabled'), screen.queryByTestId('capture-preview'), screen.queryByTestId('capture-error')]).toEqual([true, null, null]);
  });

  it('a refusal of the host is shown with its faults, the answer kept to correct', async () => {
    fakeApi({ [IMPORT]: { refused: 400, code: 'FICHIER_INVALIDE', message: 'Le fichier n’est pas valide.', details: { errors: [{ path: 'version', code: 'VERSION', message: 'Version inconnue.' }] } } });
    await openCapture();
    paste(JSON.stringify(NOT_PROCESS));
    await userEvent.click(create());
    const error = await screen.findByTestId('capture-error');
    expect(error).toHaveTextContent('Le fichier n’est pas valide.');
    expect(within(error).getByRole('listitem')).toHaveTextContent('version Version inconnue.');
    expect([screen.queryByRole('dialog', { name: 'Projet créé' }), (answer() as HTMLTextAreaElement).value]).toEqual([null, JSON.stringify(NOT_PROCESS)]);
  });
});

describe('the dialog is held while the file is sent', () => {
  const fields = () => [answer(), screen.getByRole('textbox', { name: 'Code court' }), screen.getByRole('textbox', { name: 'Nom du projet' })];
  const cancel = () => screen.getByRole('button', { name: 'Annuler' });
  const held = (elements: readonly HTMLElement[]) => elements.map((element) => element.hasAttribute('disabled'));

  /** The dialog with an answer pasted and « Créer le projet » pressed, the host not yet answering. */
  async function sending() {
    const reply = heldReply();
    const sent = fakeApi({ [IMPORT]: reply.reply });
    const { dialog, close } = await openCapture();
    paste(JSON.stringify(NOT_PROCESS));
    expect(held([...fields(), cancel()])).toEqual([false, false, false, false]);
    await userEvent.click(create());
    await waitFor(() => { expect(imports(sent)).toHaveLength(1); });
    return { dialog, close, sent, give: reply.give };
  }

  it('the answer, the code, the name and every way out are held, then the project made is shown', async () => {
    const { dialog, close, sent, give } = await sending();
    expect(held([...fields(), cancel(), create()])).toEqual([true, true, true, true, true]);
    // Neither the cross, nor Escape in the dialog, nor Escape from the page leaves a sending under way.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect([close.mock.calls.length, dialog.isConnected, screen.queryByRole('dialog', { name: 'Projet créé' })]).toEqual([0, true, null]);
    give(created([]));
    expect(await screen.findByRole('dialog', { name: 'Projet créé' })).toBeInTheDocument();
    expect([imports(sent).length, close.mock.calls.length]).toEqual([1, 0]);
  });

  it('a refusal of the host frees the dialog: the answer is corrected, or the dialog left', async () => {
    const { close, give } = await sending();
    give({ refused: 400, code: 'FICHIER_INVALIDE', message: 'Le fichier n’est pas valide.' });
    expect(await screen.findByTestId('capture-error')).toHaveTextContent('Le fichier n’est pas valide.');
    expect(held([...fields(), cancel(), create()])).toEqual([false, false, false, false, false]);
    paste(spoken(PROCESS));
    expect(screen.getByTestId('capture-preview')).toBeInTheDocument();
    await userEvent.click(cancel());
    expect(close.mock.calls.length).toBe(1);
  });
});

describe('two files pasted at once', () => {
  it('are refused with the gesture to make, nothing is shown to create and nothing is sent; one of them pasted alone is read', async () => {
    const sent = fakeApi({});
    await openCapture();
    paste(`${spoken(PROCESS)}\n\nEt le second tableau :\n\n${JSON.stringify(NOT_PROCESS, null, 2)}`);
    expect(screen.getByRole('alert')).toHaveTextContent('Ce texte contient plusieurs fichiers. Collez un seul fichier, de son premier { à son dernier }. Rien n’est créé.');
    expect([create().hasAttribute('disabled'), screen.queryByTestId('capture-preview'), written(sent)]).toEqual([true, null, []]);
    expect([screen.getByRole('textbox', { name: 'Code court' }), screen.getByRole('textbox', { name: 'Nom du projet' })].map((input) => (input as HTMLInputElement).value)).toEqual(['', '']);
    paste(JSON.stringify(NOT_PROCESS, null, 2));
    expect([screen.queryByRole('alert'), screen.getByRole('textbox', { name: 'Nom du projet' })].map((element) => (element as HTMLInputElement | null)?.value ?? null)).toEqual([null, 'Idées pour la salle de pause']);
  });
});

describe('a damaged answer is told plainly and nothing is sent', () => {
  it('the fault of the format says the value the prompt asks, which no text spells', () => {
    expect(i18next.t('capture.fault.format', { expected: captureFormat() })).toBe(`ce n’est pas une réponse à la consigne : la valeur attendue est « ${captureFormat()} »`);
    expect(captureFormat()).toBe(PRODUCT.toLowerCase());
  });

  const unknownColour = () => {
    const damaged = copyOf(PROCESS);
    Object.assign(damaged.map.notes[0] ?? {}, { ink_color: 'brown' });
    return JSON.stringify(damaged);
  };
  const unknownField = () => {
    const damaged = copyOf(PROCESS);
    Object.assign(damaged.map.steps[1] ?? {}, { colour: 'red' });
    return spoken(damaged);
  };

  it.each([
    ['a text without file', 'Je ne vois pas de tableau sur cette photo.', 'Ce texte ne contient aucun fichier. Copiez du premier { au dernier }, ou redemandez la réponse à l’IA. Rien n’est créé.'],
    ['an answer cut before its end', spoken(PROCESS).slice(0, 600), 'La réponse est coupée : la fin du fichier manque. Demandez à l’IA de la redonner en entier, puis copiez du premier { au dernier }. Rien n’est créé.'],
    ['a file the browser cannot read', JSON.stringify(PROCESS, null, 2).replace('"version": "1.7",', '"version": "1.7"'), 'Le fichier de la réponse est abîmé à sa ligne 4 et ne peut pas être lu. Copiez du premier { au dernier }, ou redemandez la réponse à l’IA. Rien n’est créé.'],
    ['an unknown field', unknownField(), 'Cette réponse ne suit pas la consigne. Copiez à nouveau la consigne ci-dessus, redonnez-la à l’IA avec la photo, puis collez sa nouvelle réponse. Rien n’est créé.map.steps[1].colour champ inconnu, que la consigne ne prévoit pas'],
    ['a colour out of the list, the list joined as the language joins it', unknownColour(), 'Cette réponse ne suit pas la consigne. Copiez à nouveau la consigne ci-dessus, redonnez-la à l’IA avec la photo, puis collez sa nouvelle réponse. Rien n’est créé.map.notes[0].ink_color valeur non admise ; valeurs possibles : black, blue, red, green, orange, purple, yellow, pink, other'],
    ['an answer to an earlier prompt', JSON.stringify({ ...PROCESS, version: '1.5' }), 'Cette réponse ne suit pas la consigne. Copiez à nouveau la consigne ci-dessus, redonnez-la à l’IA avec la photo, puis collez sa nouvelle réponse. Rien n’est créé.version la consigne demande la version 1.7, la réponse annonce « 1.5 »'],
  ])('%s', async (_, text, message) => {
    const sent = fakeApi({});
    await openCapture();
    paste(text);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect([create().hasAttribute('disabled'), screen.queryByTestId('capture-preview')]).toEqual([true, null]);
    // Neither a code nor a name is read from a refused answer, and no call leaves the page.
    expect([screen.getByRole('textbox', { name: 'Code court' }), screen.getByRole('textbox', { name: 'Nom du projet' })].map((input) => (input as HTMLInputElement).value)).toEqual(['', '']);
    expect(written(sent)).toEqual([]);
  });

  const DEEP = 'Le fichier de la réponse imbrique plus de 256 niveaux et ne peut pas être lu. Redonnez la consigne et la photo à l’IA, puis collez sa nouvelle réponse. Rien n’est créé.';

  it.each([
    ['1 200 detailed steps one in another', `Voici la transcription du tableau :\n\n\`\`\`json\n${detailed(1201)}\n\`\`\`\n\nDites-moi si un point est à reprendre.`, DEEP],
    ['300 levels of lists', listed(299), DEEP],
    ['a text longer than the host accepts', `${JSON.stringify(PROCESS)}${' '.repeat(8_388_608)}`, 'Ce texte est trop long pour être la réponse de l’IA. Collez seulement sa réponse, du premier { au dernier }. Rien n’est créé.'],
  ])('an answer out of bounds is refused and the dialog stays whole: %s', async (_, text, message) => {
    const sent = fakeApi({});
    const { dialog } = await openCapture();
    paste(text);
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect([create().hasAttribute('disabled'), screen.queryByTestId('capture-preview'), dialog.isConnected, written(sent)]).toEqual([true, null, true, []]);
    // The dialog still reads: the right answer pasted over the refused one is shown.
    paste(spoken(NOT_PROCESS));
    expect([screen.queryByRole('alert'), screen.getByTestId('capture-preview').isConnected]).toEqual([null, true]);
  });

  it('a text pasted is read once, whatever the dialog draws again after it', async () => {
    fakeApi({ [PROPOSAL]: { json: { code: 'PRET' } } });
    await openCapture();
    readings.count = 0;
    paste(spoken(PROCESS));
    await waitFor(() => { expect(screen.getByRole('textbox', { name: 'Code court' })).toHaveValue('PRET'); });
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom du projet' }), ' bis');
    expect(readings.count).toBe(1);
    paste('Je ne vois pas de tableau sur cette photo.');
    expect(readings.count).toBe(2);
  });

  it('a long list of faults shows the first twelve and counts the others', async () => {
    const damaged = copyOf(PROCESS);
    damaged.map.notes = Array.from({ length: 15 }, () => ({ text: '', ink_color: 'black' }));
    await openCapture();
    paste(JSON.stringify(damaged));
    const items = within(screen.getByRole('alert')).getAllByRole('listitem').map((item) => item.textContent);
    expect([items.length, items[0], items[12]]).toEqual([13, 'map.notes[0].text texte vide', 'Autres défauts : 3']);
  });
});

describe('a conversation pasted in « Ouvrir un fichier » itself, as the prompt tells', () => {
  it('its code and name are read through the sentence written before the block, and the file alone is sent', async () => {
    const sent = fakeApi({ [IMPORT]: created([]) });
    render(<KeyboardProvider><OpenPmapDialog onClose={vi.fn()} /></KeyboardProvider>);
    fireEvent.change(screen.getByRole('textbox', { name: 'Ou coller son contenu ici, par exemple la réponse d’une IA :' }), { target: { value: spoken(NOT_PROCESS) } });
    expect([screen.getByRole('textbox', { name: 'Code court' }), screen.getByRole('textbox', { name: 'Nom du projet' })].map((input) => (input as HTMLInputElement).value)).toEqual(['IDE', 'Idées pour la salle de pause']);
    await userEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    await waitFor(() => { expect(imports(sent)).toHaveLength(1); });
    expect((imports(sent)[0] as { content: string }).content).toBe(JSON.stringify(NOT_PROCESS, null, 2));
  });
});

const area = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Ou coller son contenu ici, par exemple la réponse d’une IA :' });
const open = () => screen.getByRole('button', { name: 'Ouvrir' });

describe('« Ouvrir un fichier » is held while the file is sent, as the capture is', () => {
  const cancel = () => screen.getByRole('button', { name: 'Annuler' });
  const controls = () => [
    screen.getByRole('button', { name: 'Choisir un fichier…' }), screen.getByTestId('open-pmap-file'), screen.getByRole('button', { name: 'Depuis la photo d’un tableau…' }),
    area(), screen.getByRole('textbox', { name: 'Code court' }), screen.getByRole('textbox', { name: 'Nom du projet' }), cancel(), open(),
  ];
  const held = (elements: readonly HTMLElement[]) => elements.map((element) => element.hasAttribute('disabled'));

  /** The dialog with a file pasted and « Ouvrir » pressed, the host not yet answering. */
  async function sending() {
    const reply = heldReply();
    const sent = fakeApi({ [IMPORT]: reply.reply });
    const close = vi.fn();
    const shown = render(<KeyboardProvider><OpenPmapDialog onClose={close} /></KeyboardProvider>);
    fireEvent.change(area(), { target: { value: spoken(NOT_PROCESS) } });
    expect(held(controls())).toEqual([false, false, false, false, false, false, false, false]);
    await userEvent.click(open());
    await waitFor(() => { expect(imports(sent)).toHaveLength(1); });
    return { dialog: screen.getByRole('dialog', { name: 'Ouvrir un fichier' }), close, sent, give: reply.give, unmount: shown.unmount };
  }

  it('the file, the text, the code, the name and every way out are held, a file dropped is not read, then the map opens', async () => {
    const { dialog, close, sent, give } = await sending();
    expect(held(controls())).toEqual([true, true, true, true, true, true, true, true]);
    fireEvent.drop(area(), { dataTransfer: { files: [new File(['{"format": "pmap"}'], 'autre.pmap')] } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect([close.mock.calls.length, dialog.isConnected, area().value, screen.queryByText('autre.pmap'), window.location.pathname.includes('m-new')]).toEqual([0, true, spoken(NOT_PROCESS), null, false]);
    give(created([]));
    await waitFor(() => { expect(window.location.pathname).toContain('m-new'); });
    expect(imports(sent)).toHaveLength(1);
  });

  it('a refusal of the host frees the dialog', async () => {
    const { close, give } = await sending();
    give({ refused: 400, code: 'FICHIER_INVALIDE', message: 'Le fichier n’est pas valide.' });
    expect(await screen.findByTestId('open-pmap-error')).toHaveTextContent('Le fichier n’est pas valide.');
    expect(held(controls())).toEqual([false, false, false, false, false, false, false, false]);
    await userEvent.click(cancel());
    expect(close.mock.calls.length).toBe(1);
  });

  it('a dialog taken away while the host answers opens no map behind the person', async () => {
    const { give, unmount } = await sending();
    unmount();
    give(created([]));
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(window.location.pathname).not.toContain('m-new');
  });

  it('the lists of the encoding and of the language of a table chosen are held too', async () => {
    const reply = heldReply();
    const sent = fakeApi({ [PROPOSAL]: { json: { code: 'CON' } }, [IMPORT]: reply.reply });
    render(<KeyboardProvider><OpenPmapDialog onClose={vi.fn()} /></KeyboardProvider>);
    const table = 'ID;Étape;Couloir;Suivant\n1;Saisir la demande de congés;Employé;2\n2;Vérifier le solde;Équipe;\n';
    await userEvent.setup({ applyAccept: false }).upload(screen.getByTestId('open-pmap-file'), new File([new Uint8Array(Array.from(table, (char) => char.charCodeAt(0)))], 'conges.csv'));
    await waitFor(() => { expect(area().value).not.toBe(''); });
    const lists = () => [screen.getByTestId('open-pmap-encoding'), screen.getByTestId('open-pmap-language')];
    await waitFor(() => { expect(open()).toBeEnabled(); });
    expect(held(lists())).toEqual([false, false]);
    await userEvent.click(open());
    await waitFor(() => { expect(imports(sent)).toHaveLength(1); });
    expect(held(lists())).toEqual([true, true]);
  });
});

describe('two files pasted in « Ouvrir un fichier »', () => {
  it('two files pasted after a sentence are refused with the gesture to make: none is read nor sent; one of them pasted alone opens', async () => {
    const sent = fakeApi({ [IMPORT]: created([]) });
    render(<KeyboardProvider><OpenPmapDialog onClose={vi.fn()} /></KeyboardProvider>);
    fireEvent.change(area(), { target: { value: `${spoken(PROCESS)}\n\nEt le second tableau :\n\n${JSON.stringify(NOT_PROCESS, null, 2)}` } });
    expect(screen.getByRole('alert')).toHaveTextContent('Ce texte contient plusieurs fichiers. Collez un seul fichier, de son premier { à son dernier }. Rien n’est créé.');
    expect([open().hasAttribute('disabled'), screen.getByRole<HTMLInputElement>('textbox', { name: 'Code court' }).value, screen.getByRole<HTMLInputElement>('textbox', { name: 'Nom du projet' }).value, sent]).toEqual([true, '', '', []]);
    // A code and a name typed by hand do not open the first of them either.
    await userEvent.type(screen.getByRole('textbox', { name: 'Code court' }), 'DEU');
    await userEvent.type(screen.getByRole('textbox', { name: 'Nom du projet' }), 'Deux tableaux');
    expect([open().hasAttribute('disabled'), sent]).toEqual([true, []]);
    fireEvent.change(area(), { target: { value: spoken(NOT_PROCESS) } });
    expect([screen.queryByRole('alert'), open().hasAttribute('disabled')]).toEqual([null, false]);
    await userEvent.click(open());
    await waitFor(() => { expect(imports(sent)).toHaveLength(1); });
    expect((imports(sent)[0] as { content: string }).content).toBe(JSON.stringify(NOT_PROCESS, null, 2));
  });
});
