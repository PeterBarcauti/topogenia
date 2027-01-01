// detailPhoto.test.tsx
// « Détailler depuis une photo » as a person meets it (3.7, lot B): the button of the ribbon in its states (hidden, greyed with its reason and reached by the keyboard, active without any AI provider), then the dialog: the direct way closed with its reason and the classification of the project named, the copy and paste kept, the sending that names the step to the route of the map, the preview of the host in its three cases with the step, the lanes one by one and what is replaced; nothing is written without a preview. The host is simulated as the frozen contract writes it.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import quality from '../../../shared/i18n/fragments/37-lotC-c5.fr.json';
import french from '../../../shared/i18n/fragments/37-lotB-b2.fr.json';
import short from '../../../shared/i18n/fragments/37-lotB-reprise.fr.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { NOT_PROCESS } from '../../../test/captureAnswers.ts';
import { fakeImages, waves, withPixels } from '../../../test/capturePhotos.ts';
import { showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { frameOf, MAP_ID, sampleMap } from '../../../test/maps.ts';
import { ANSWER, answerField, CAPTURE, CAPTURE_PATH, choose, closed, confirm, openDialog, paste, photo, previewOf, previewPath, read, shownPreview, status, STATUS, writePath } from '../../../test/photoDetails.tsx';
import { CaptureDialog } from '../../project/files/CaptureDialog.tsx';
import { bpmnView } from '../bpmn/bpmnState.ts';

const PREVIEW = `POST ${previewPath('s2')}`;
const button = () => screen.getByTestId('ribbon-photo');
const choosing = (editor: Awaited<ReturnType<typeof showEditor>>['editor'], ...steps: string[]) => {
  act(() => {
    editor.store.setState({ selection: { steps, flows: [] } });
  });
};

beforeAll(() => {
  // The texts of the task wait in their fragment for the merge into the language files: read here as the merge will write them.
  i18next.addResourceBundle('fr', 'translation', french, true, true);
  i18next.addResourceBundle('fr', 'translation', short, true, true);
  i18next.addResourceBundle('fr', 'translation', quality, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  act(() => {
    bpmnView.getState().setOpen(false);
  });
  vi.unstubAllGlobals();
});

describe('the button of the ribbon (B9)', () => {
  it('stands just before « Présenter », which it keeps at its right by the rule of its sheet', async () => {
    await showEditor(sampleMap());
    expect(button().nextElementSibling).toBe(screen.getByTestId('ribbon-present'));
    expect([button().classList.contains('ribbon-photo'), button().getAttribute('aria-label'), button().querySelector('svg') !== null]).toEqual([true, 'Détailler depuis une photo', true]);
    const css = readFileSync(join(import.meta.dirname, '../../../styles/photoDetail.css'), 'utf8');
    expect(css).toMatch(/\.ribbon-photo \{[^}]*margin-left: auto;/);
    expect(css).toMatch(/\.ribbon-photo \+ \.ribbon-present \{ margin-left: 8px; \}/);
  });

  it('is not shown to a reader, who keeps « Présenter »', async () => {
    await showEditor(sampleMap({ rights: { structure: false, role: 'reader' } }));
    expect([screen.queryByTestId('ribbon-photo'), screen.getByTestId('ribbon-present')]).toEqual([null, expect.anything()]);
  });

  it('is not shown to a contributor', async () => {
    await showEditor(sampleMap({ rights: { structure: false, role: 'contributor' } }));
    expect(screen.queryByTestId('ribbon-photo')).toBeNull();
  });

  it('is not shown over the view in BPMN 2.0, nor on the ribbon folded, where « Présenter » stays', async () => {
    const { editor } = await showEditor(sampleMap());
    expect(button()).toBeInTheDocument();
    act(() => {
      bpmnView.getState().setOpen(true);
    });
    expect([screen.queryByTestId('ribbon-photo'), screen.queryByTestId('ribbon-present') !== null]).toEqual([null, true]);
    act(() => {
      bpmnView.getState().setOpen(false);
      editor.preferences.getState().set('ribbonCollapsed', true);
    });
    expect([screen.queryByTestId('ribbon-photo'), within(screen.getByTestId('ribbon-folded')).queryByTestId('ribbon-present') !== null]).toEqual([null, true]);
  });

});

describe('the button of the ribbon, greyed or active (B9)', () => {
  it('greyed, it says why in its tooltip and its description, is never disabled, is reached by the arrows of the bar, and neither a click nor Enter does anything', async () => {
    const sent = fakeApi({});
    const { editor } = await showEditor(sampleMap());
    expect([button().getAttribute('aria-disabled'), button().hasAttribute('disabled'), button().getAttribute('aria-description'), button().getAttribute('title')])
      .toEqual(['true', false, 'Choisissez une seule étape détaillable.', 'Détailler depuis une photo\nChoisissez une seule étape détaillable.']);
    act(() => {
      screen.getByTestId('ribbon-present').focus();
    });
    fireEvent.keyDown(screen.getByTestId('ribbon-present'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(button());
    await userEvent.click(button());
    await userEvent.keyboard('{Enter}');
    expect([editor.floating.getState().floating, screen.queryByRole('dialog'), sent]).toEqual([null, null, []]);
  });

  it.each([
    ['two steps chosen', sampleMap(), ['s2', 's3'], 'Choisissez une seule étape détaillable.'],
    ['a start chosen', sampleMap(), ['s1'], 'Choisissez une seule étape détaillable.'],
    ['a step chosen on a map at the maximal level', sampleMap({ parent_step_id: 'p1', depth: 12 }), ['s2'], 'Niveau maximal atteint : cette étape ne peut pas être détaillée.'],
    ['a detail shown with a frame open', sampleMap({ parent_step_id: 'p1', depth: 2, dissolution: frameOf(['s3']) }), [], 'Terminez d’abord le cadre ouvert sur ce détail.'],
  ])('greyed with its reason: %s', async (_, map, steps, reason) => {
    const { editor } = await showEditor(map);
    choosing(editor, ...steps);
    expect([button().getAttribute('aria-disabled'), button().getAttribute('aria-description')]).toEqual(['true', reason]);
    expect(button().getAttribute('title')).toContain(reason);
    // Greyed for whatever reason, the click opens nothing.
    await userEvent.click(button());
    expect([editor.floating.getState().floating, screen.queryByRole('dialog')]).toEqual([null, null]);
  });

  it('active with one step chosen, whatever the AI provider: the host is asked nothing before the dialog opens, then the state of the direct way of the map', async () => {
    const sent = fakeApi({ [STATUS]: closed('no_provider') });
    const { editor } = await showEditor(sampleMap());
    choosing(editor, 's2');
    expect([button().getAttribute('aria-disabled'), button().getAttribute('aria-description'), button().getAttribute('title')]).toEqual([null, null, 'Détailler depuis une photo']);
    expect(sent).toEqual([]);
    await userEvent.click(button());
    expect(await screen.findByRole('dialog', { name: 'Détail de « Vérifier la demande » depuis une photo' })).toBeInTheDocument();
    await waitFor(() => {
      expect(sent.map((call) => `${call.method} ${call.path}`)).toEqual([STATUS]);
    });
  });

  it('Escape closes the dialog alone, the step stays chosen and the focus comes back to the button', async () => {
    fakeApi({ [STATUS]: closed('no_provider') });
    const { editor } = await showEditor(sampleMap());
    choosing(editor, 's2');
    await userEvent.click(button());
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    expect([screen.queryByRole('dialog'), editor.store.getState().selection.steps, document.activeElement === button()]).toEqual([null, ['s2'], true]);
  });

  it('from inside a detail with nothing chosen, the dialog names the detail shown, the one of its parent step', async () => {
    fakeApi({ [STATUS]: closed('no_provider') });
    await showEditor(sampleMap({ parent_step_id: 'p1', depth: 2, name: 'Traiter la visite' }));
    await userEvent.click(button());
    expect(await screen.findByRole('dialog', { name: 'Détail de « Traiter la visite » depuis une photo' })).toBeInTheDocument();
  });
});

describe('the dialog without an AI provider (B10)', () => {
  it('says why the direct way is closed and keeps the copy and paste whole, up to the preview of the host', async () => {
    const { sent } = await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: { json: previewOf() } });
    // One short sentence: the copy and paste stands open just under it.
    expect((await screen.findByTestId('capture-direct-closed')).textContent).toBe('Aucun fournisseur d’IA n’est configuré (paramètres de l’IA).');
    expect(screen.queryByTestId('capture-direct-choose')).toBeNull();
    // The dialog learns the state of the way one render after the sentence is shown: the opening is waited for.
    await waitFor(() => {
      expect(screen.getByTestId<HTMLDetailsElement>('photo-detail-paste-way').open).toBe(true);
    });
    // The warning about the reading waits for something read: it heads the preview, never an empty dialog.
    expect(screen.queryByTestId('photo-detail-warning')).toBeNull();
    expect(screen.getByRole('button', { name: 'Copier la consigne de capture d’un tableau' })).toBeEnabled();
    paste(ANSWER);
    expect(within(await shownPreview()).getByTestId('photo-detail-warning')).toHaveTextContent('La lecture d’une photo peut se tromper. Relisez l’aperçu avant d’écrire.');
    expect(callsTo(sent, 'POST', previewPath('s2'))[0]?.body).toEqual({ content: ANSWER });
    // No photo is known to the page by this way: nothing to keep.
    expect(screen.queryByTestId('photo-detail-keep')).toBeNull();
  });

  it('a project whose classification the settings refuse is named by its classification', async () => {
    await openDialog({ [STATUS]: closed('classification_refused', 'confidential') });
    expect((await screen.findByTestId('capture-direct-closed')).textContent).toBe('Les paramètres de l’IA n’autorisent pas l’envoi d’un projet « Confidentiel ».');
  });

  it('the dialog of a new project, whose state names no classification, still says « Interne »', async () => {
    fakeApi({ 'GET /api/assistant/capture': status({ available: false, reason: 'classification_refused', classification: null }) });
    render(<KeyboardProvider><CaptureDialog onClose={vi.fn()} /></KeyboardProvider>);
    expect(await screen.findByTestId('capture-direct-closed')).toHaveTextContent('Les paramètres de l’IA n’autorisent pas l’envoi d’un projet « Interne ». Utilisez le copier-coller ci-dessous.');
  });
});

describe('short texts, and what leaves still said (3.7, lot B, rework)', () => {
  const way = () => screen.getByTestId<HTMLDetailsElement>('photo-detail-paste-way');

  it('the direct way open: one line says how many photos, that they are reduced here and that nothing leaves before « Envoyer »; the whole of what leaves waits folded under it', async () => {
    await openDialog({ [STATUS]: status(), [PREVIEW]: { json: previewOf() } });
    await screen.findByTestId('capture-direct-choose');
    expect(screen.getByTestId('capture-direct-help').textContent).toBe('Jusqu’à 4 photos du même tableau (JPEG, PNG ou WebP), réduites sur ce poste. Rien ne part avant « Envoyer ».');
    const more = screen.getByTestId<HTMLDetailsElement>('capture-direct-more');
    expect([more.open, more.querySelector('summary')?.textContent]).toEqual([false, 'Ce qui part d’une photo']);
    expect(more).toHaveTextContent('seule l’image réduite part, sans le nom du fichier, ni le lieu, la date, l’appareil et les commentaires que la photo portait');
  });

  it('where the photos go and what leaves stays whole on the screen, just above « Envoyer »', async () => {
    await openDialog({ [STATUS]: status({ via_server: true }), [PREVIEW]: { json: previewOf() } });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-send');
    const said = screen.getByTestId('capture-direct-confirm');
    expect(said.textContent).toBe('Destination : le serveur de votre organisation, puis Claude par l’API Anthropic (claude-opus-5-5). Ce qui part : la consigne de capture et les images réduites ci-dessus (1).');
    expect(said.compareDocumentPosition(screen.getByTestId('capture-direct-send')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(said.closest('details')).toBeNull();
  });

  it('the copy and paste is folded while the direct way is open, opened by its title, and says in two sentences that the photo goes to another AI', async () => {
    await openDialog({ [STATUS]: status(), [PREVIEW]: { json: previewOf() } });
    await screen.findByTestId('capture-direct-choose');
    expect([way().open, way().querySelector('summary')?.textContent]).toEqual([false, 'Ou par copier-coller, avec l’IA de votre choix']);
    await userEvent.click(within(way()).getByText('Ou par copier-coller, avec l’IA de votre choix'));
    expect(way().open).toBe(true);
    expect(within(way()).getByTestId('photo-detail-paste-help').textContent).toMatch(/^Copiez la consigne, donnez-la avec la photo à l’IA de votre choix, puis collez sa réponse\. La photo part chez cette IA ; \S+ n’envoie rien\.$/);
    expect(within(way()).getByTestId('photo-detail-answer')).toBeInTheDocument();
    await userEvent.click(within(way()).getByText('Ou par copier-coller, avec l’IA de votre choix'));
    expect(way().open).toBe(false);
  });

  it('the copy and paste opens by itself when the state of the direct way cannot be read', async () => {
    await openDialog({ [STATUS]: { refused: 500, code: 'ERREUR', message: 'Indisponible.' } });
    await screen.findByTestId('capture-direct-closed');
    await waitFor(() => {
      expect(way().open).toBe(true);
    });
  });

  it('an answer received is announced to a screen reader and shown by its preview alone, the copy and paste still folded', async () => {
    await openDialog({ [STATUS]: status(), [CAPTURE]: read, [PREVIEW]: { json: previewOf() } });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await userEvent.click(await screen.findByTestId('capture-direct-send'));
    const shown = await shownPreview();
    expect([way().open, answerField().value]).toEqual([false, ANSWER]);
    const received = screen.getByTestId('capture-direct-received');
    expect([received.getAttribute('role'), received.classList.contains('said-apart')]).toEqual(['status', true]);
    expect(within(shown).getByTestId('photo-detail-warning')).toBeInTheDocument();
  });

  it('the dialog of a new project keeps its own texts', async () => {
    fakeApi({ 'GET /api/assistant/capture': status() });
    render(<KeyboardProvider><CaptureDialog onClose={vi.fn()} /></KeyboardProvider>);
    await screen.findByTestId('capture-direct-choose');
    expect(screen.getByTestId('capture-direct-help')).toHaveTextContent('Choisissez jusqu’à 4 photos du même tableau (JPEG, PNG ou WebP). Chaque photo est réduite sur ce poste');
    expect([screen.queryByTestId('capture-direct-more'), screen.queryByTestId('photo-detail-paste-way')]).toEqual([null, null]);
  });
});

describe('the reading of the photo by the direct way (B1, B10)', () => {
  it('the sending names the step to the route of the map, under neutral names; the quality of the photo is told before', async () => {
    const { sent } = await openDialog({ [STATUS]: status(), [CAPTURE]: read, [PREVIEW]: { json: previewOf() } }, { images: withPixels(fakeImages({ width: 800, height: 600 }), waves(120, 20)) });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await screen.findByTestId('capture-direct-send');
    expect(screen.getByTestId('capture-quality')).toHaveTextContent('La lecture risque d’être moins bonne. Vous pouvez envoyer quand même.');
    expect(callsTo(sent, 'POST', CAPTURE_PATH)).toEqual([]);
    await userEvent.click(screen.getByTestId('capture-direct-send'));
    await shownPreview();
    const body = callsTo(sent, 'POST', CAPTURE_PATH)[0]?.body as { step_id: string; files: { name: string; data: string }[] };
    expect([Object.keys(body), body.step_id, body.files.map((file) => file.name)]).toEqual([['step_id', 'files'], 's2', ['photo-1.jpg']]);
    expect(JSON.stringify(body)).not.toContain('Camille');
    // The capture of a new project is asked nothing.
    expect(sent.filter((call) => call.path === '/api/assistant/capture')).toEqual([]);
  });

  it('from inside a detail the map shown is asked, and the step named is its parent step', async () => {
    const map = sampleMap({ parent_step_id: 'p1', depth: 2 });
    const { sent } = await openDialog({ [STATUS]: status(), [CAPTURE]: read, 'POST /api/steps/p1/photo-detail/preview': { json: previewOf({ step: { id: 'p1', code: 'VIS-E009', label: 'Traiter la visite' } }) } }, { map, stepId: 'p1' });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await userEvent.click(await screen.findByTestId('capture-direct-send'));
    expect(await shownPreview()).toHaveTextContent('Étape : VIS-E009 · Traiter la visite');
    expect((callsTo(sent, 'POST', CAPTURE_PATH)[0]?.body as { step_id: string }).step_id).toBe('p1');
  });
});

describe('the preview before anything is written (B2, B4, B10)', () => {
  it('a step without detail: the step with its code, the counts, each lane with its match, the points to check; « Remplir le détail », no block of replacement', async () => {
    await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: { json: previewOf() } });
    paste(ANSWER);
    const shown = await shownPreview();
    expect(shown).toHaveTextContent('Étape : VIS-E002 · Vérifier la demande');
    expect(shown).toHaveTextContent('Étapes : 4 · Couloirs : 2 · Liens : 3 · Cartes : 1 · Fiches : 1');
    const lanes = within(within(shown).getByRole('list', { name: 'Couloirs' })).getAllByRole('listitem');
    expect(lanes.map((lane) => lane.textContent)).toEqual(['COMMERCIAL : couloir « Commercial » de la carte', 'Magasin : nouveau couloir · à vérifier']);
    // The mark does not rest on its colour: a sign stands before its words.
    expect([lanes[0]?.querySelector('svg'), lanes[1]?.querySelector('svg') !== null]).toEqual([null, true]);
    expect(shown).toHaveTextContent('Étape e3 : graphie conservée telle quelle.');
    expect(screen.queryByTestId('photo-detail-replaced')).toBeNull();
    expect([confirm().textContent, confirm().classList.contains('btn--danger'), confirm().disabled]).toEqual(['Remplir le détail', false, false]);
  });

  it('a detail made by « Détailler » and left empty is previewed as a detail absent', async () => {
    const map = sampleMap({ steps: sampleMap().steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'sub', sub_map_empty: true } : step)) });
    await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: { json: previewOf({ replaced: { maps: 0, steps: 0, notes: 0, images: 0 } }) } }, { map });
    paste(ANSWER);
    await shownPreview();
    expect([screen.queryByTestId('photo-detail-replaced'), confirm().textContent, confirm().classList.contains('btn--danger')]).toEqual([null, 'Remplir le détail', false]);
  });

  it.each([
    ['a full detail', { maps: 2, steps: 3, notes: 1, images: 0 }, 'Le détail actuel sera remplacé. Étapes : 3 · Cartes : 2 · Notes : 1 · Images : 0. Ctrl+Z le rétablit, depuis la carte de l’étape.'],
    ['a detail that holds one image and no step', { maps: 1, steps: 0, notes: 0, images: 1 }, 'Le détail actuel sera remplacé. Étapes : 0 · Cartes : 1 · Notes : 0 · Images : 1. Ctrl+Z le rétablit, depuis la carte de l’étape.'],
  ])('%s is said replaced, with a sign and words, and the button turns to « Remplacer le détail » in the style of danger', async (_, replaced, text) => {
    await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: { json: previewOf({ replaced }) } });
    paste(ANSWER);
    await shownPreview();
    const block = screen.getByTestId('photo-detail-replaced');
    expect([block.textContent, block.querySelector('svg') !== null]).toEqual([text, true]);
    expect([confirm().textContent, confirm().classList.contains('btn--danger'), confirm().disabled]).toEqual(['Remplacer le détail', true, false]);
  });

});

describe('what holds the writing (B2, B10)', () => {
  it('an answer without any step is said « not a process », above the block of replacement', async () => {
    await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: { json: previewOf({ steps: 0, flows: 0, lanes: 1, lane_matches: [], replaced: { maps: 1, steps: 5, notes: 0, images: 0 } }) } });
    paste(JSON.stringify(NOT_PROCESS));
    await shownPreview();
    const alert = screen.getByTestId('photo-detail-not-process');
    expect(alert).toHaveTextContent('La réponse dit que ce tableau n’est pas un processus : aucune étape n’est créée, les textes lus deviennent des notes de la carte.');
    expect(alert.querySelector('svg')).not.toBeNull();
    expect(alert.compareDocumentPosition(screen.getByTestId('photo-detail-replaced')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('nothing is written without a preview: the button waits for it, and an answer with faults never reaches the host', async () => {
    const { sent } = await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: { pending: true } });
    expect(confirm()).toBeDisabled();
    paste('{"format": "autre"}');
    expect(await screen.findByTestId('capture-error')).toBeInTheDocument();
    await new Promise((resolve) => { setTimeout(resolve, 600); });
    expect([callsTo(sent, 'POST', previewPath('s2')), confirm().disabled]).toEqual([[], true]);
    // An answer read without fault is asked of the host; while the host has not answered, nothing can be written.
    paste(ANSWER);
    await waitFor(() => {
      expect(callsTo(sent, 'POST', previewPath('s2'))).toHaveLength(1);
    }, { timeout: 3000 });
    expect(confirm()).toBeDisabled();
    await userEvent.click(confirm());
    expect(callsTo(sent, 'POST', writePath('s2'))).toEqual([]);
  });

  it.each([
    [{ refused: 409, code: 'REMONTEE_EN_COURS_DESSOUS', message: 'Un cadre est ouvert sous ce détail.' }, 'Un cadre est ouvert sous ce détail.'],
    [{ refused: 400, code: 'ETAPE_NON_DETAILLABLE', message: 'Cette étape ne se détaille pas.' }, 'Cette étape ne se détaille pas.'],
    [{ refused: 403, code: 'INSERTION_PROJET_PLUS_STRICT', message: 'Le fichier nomme un projet plus strict.' }, 'Le fichier nomme un projet plus strict.'],
    [{ refused: 400, code: 'FICHIER_INVALIDE', message: 'Fichier invalide.', details: { count: 1, errors: [{ path: 'map', code: 'PMAP_PROFONDEUR', message: 'Trop de niveaux.' }] } }, 'Fichier invalide.maptrop de niveaux.'],
  ])('a refusal of the preview is told as an alert and holds the button', async (refusal, text) => {
    const { sent } = await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: refusal });
    paste(ANSWER);
    const alert = await screen.findByTestId('photo-detail-error', {}, { timeout: 3000 });
    expect([alert.getAttribute('role'), alert.textContent.toLowerCase().replaceAll(' ', '')]).toEqual(['alert', text.toLowerCase().replaceAll(' ', '')]);
    expect([screen.queryByTestId('photo-detail-preview'), confirm().disabled]).toEqual([null, true]);
    await userEvent.click(confirm());
    expect(callsTo(sent, 'POST', writePath('s2'))).toEqual([]);
  });

  it('a preview that does not say what it replaces is no preview: the button stays held', async () => {
    const partial: Record<string, unknown> = { ...previewOf() };
    delete partial.replaced;
    await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: { json: partial } });
    paste(ANSWER);
    expect(await screen.findByTestId('photo-detail-error', {}, { timeout: 3000 })).toBeInTheDocument();
    expect([screen.queryByTestId('photo-detail-preview'), confirm().disabled]).toEqual([null, true]);
  });

  it('the answer of the direct way is previewed as one pasted, and the answer field shows it', async () => {
    await openDialog({ [STATUS]: status(), [CAPTURE]: read, [PREVIEW]: { json: previewOf() } });
    await screen.findByTestId('capture-direct-choose');
    choose(photo());
    await userEvent.click(await screen.findByTestId('capture-direct-send'));
    expect(await shownPreview()).toHaveTextContent('Étape : VIS-E002 · Vérifier la demande');
    expect([answerField().value, MAP_ID.length > 0]).toEqual([ANSWER, true]);
  });
});
