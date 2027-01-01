// detailPhotoWrite.test.tsx
// The writing of « Détailler depuis une photo » (3.7, lot B): the photos of the reading kept with the detail unless the box is unticked, never by the copy and paste; the version of the preview sent; a refusal of the photos that keeps the reading and lets the detail be filled without them; a stale preview read again without losing the reading; then the page opens the new detail, from the map of the step as from inside the former detail, which is never read again, with the line that says how to undo and the notice of depth. The host is simulated as the frozen contract writes it.

import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import french from '../../../shared/i18n/fragments/37-lotB-b2.fr.json';
import english from '../../../shared/i18n/fragments/37-lotB-b2.en.json';
import japanese from '../../../shared/i18n/fragments/37-lotB-b2.ja.json';
import short from '../../../shared/i18n/fragments/37-lotB-reprise.fr.json';
import shortEnglish from '../../../shared/i18n/fragments/37-lotB-reprise.en.json';
import shortJapanese from '../../../shared/i18n/fragments/37-lotB-reprise.ja.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { WRITTEN } from '../../../test/capturePhotos.ts';
import { callsTo, heldReply, type FakeRoutes } from '../../../test/fakeApi.ts';
import { sampleMap } from '../../../test/maps.ts';
import { ANSWER, answerField, CAPTURE, choose, closed, confirm, openDialog, paste, photo, previewOf, previewPath, read, shownPreview, status, STATUS, writePath, written } from '../../../test/photoDetails.tsx';

const PREVIEW = `POST ${previewPath('s2')}`;
const WRITE = `POST ${writePath('s2')}`;
const keep = () => screen.queryByTestId<HTMLInputElement>('photo-detail-keep');
const DATA = btoa(`${WRITTEN} 2048x1536`);
const DONE = 'Détail rempli. Étapes : 4. Pour annuler : remontez sur la carte de l’étape (Alt+Haut), puis Ctrl+Z.';

/** The dialog with the answer of the direct way read from the photos given and previewed. */
async function readPhotos(routes: FakeRoutes, count = 1, options: Parameters<typeof openDialog>[1] = {}) {
  const opened = await openDialog({ [STATUS]: status(), [CAPTURE]: read, [PREVIEW]: { json: previewOf() }, ...routes }, options);
  await screen.findByTestId('capture-direct-choose');
  choose(...Array.from({ length: count }, (_, index) => photo(`tableau-${String(index)}.jpg`)));
  await userEvent.click(await screen.findByTestId('capture-direct-send'));
  await shownPreview();
  return opened;
}

/** The dialog with an answer pasted and previewed. */
async function pasted(routes: FakeRoutes, options: Parameters<typeof openDialog>[1] = {}) {
  const opened = await openDialog({ [STATUS]: closed('no_provider'), [PREVIEW]: { json: previewOf() }, ...routes }, options);
  paste(ANSWER);
  await shownPreview();
  return opened;
}

beforeAll(() => {
  i18next.addResourceBundle('fr', 'translation', french, true, true);
  i18next.addResourceBundle('fr', 'translation', short, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the photo kept with the detail (B5)', () => {
  it('the box is ticked by default and the photos of the reading go with the writing, in their order, without any name, under the version of the preview', async () => {
    const { sent } = await readPhotos({ [WRITE]: { json: written() } }, 2);
    expect([keep()?.checked, screen.getByLabelText('Garder les photos avec le détail')]).toEqual([true, keep()]);
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(1);
    });
    const call = callsTo(sent, 'POST', writePath('s2'))[0];
    expect(call?.body).toEqual({ content: ANSWER, photos: [{ data: DATA }, { data: DATA }] });
    expect(call?.headers.get('If-Match')).toBe('"7"');
  });

  it('one photo: the box says it in the singular; unticked, the writing carries no photo at all', async () => {
    const { sent } = await readPhotos({ [WRITE]: { json: written() } });
    expect(screen.getByLabelText('Garder la photo avec le détail')).toBe(keep());
    await userEvent.click(screen.getByLabelText('Garder la photo avec le détail'));
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(1);
    });
    expect(callsTo(sent, 'POST', writePath('s2'))[0]?.body).toEqual({ content: ANSWER });
  });

  it('by the copy and paste the page holds no photo: no box, and no photo sent', async () => {
    const { sent } = await pasted({ [WRITE]: { json: written() } });
    expect(keep()).toBeNull();
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(1);
    });
    expect(callsTo(sent, 'POST', writePath('s2'))[0]?.body).toEqual({ content: ANSWER });
  });

  it('an answer of the direct way then written again by hand is the person’s: its photos are no longer those of the answer shown', async () => {
    const { sent } = await readPhotos({ [WRITE]: { json: written() } });
    paste(`${ANSWER} `);
    await shownPreview();
    expect(keep()).toBeNull();
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(1);
    });
    expect(Object.keys(callsTo(sent, 'POST', writePath('s2'))[0]?.body as object)).toEqual(['content']);
  });

  it('the photos refused (PIECES_LIMITE) refuse the whole writing: the reading and the photos are kept, the refusal says to untick the box, and the same answer is then written without photo', async () => {
    const { sent, opened, onClose } = await readPhotos({ [WRITE]: [{ refused: 409, code: 'PIECES_LIMITE', message: 'Le projet tient déjà 60 images.' }, { json: written() }] });
    await userEvent.click(confirm());
    const alert = await screen.findByTestId('photo-detail-error');
    expect([alert.getAttribute('role'), alert.textContent]).toEqual(['alert', 'Le projet tient déjà 60 images.Décochez la case pour remplir le détail sans la photo.']);
    expect([opened, onClose.mock.calls.length, answerField().value, keep()?.checked, screen.queryByTestId('photo-detail-preview') !== null, confirm().disabled]).toEqual([[], 0, ANSWER, true, true, false]);
    await userEvent.click(screen.getByTestId('photo-detail-keep'));
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect(callsTo(sent, 'POST', writePath('s2')).map((call) => Object.keys(call.body as object))).toEqual([['content', 'photos'], ['content']]);
  });

  it('a refusal that is not about the photos does not speak of the box', async () => {
    await readPhotos({ [WRITE]: { refused: 400, code: 'ETAPE_NON_DETAILLABLE', message: 'Cette étape ne se détaille pas.' } });
    await userEvent.click(confirm());
    expect((await screen.findByTestId('photo-detail-error')).textContent).toBe('Cette étape ne se détaille pas.');
  });
});

describe('a preview gone stale (B10)', () => {
  it('a 409 reads the map again and asks the preview again, the reading and the photos kept; the writing then goes under the new version', async () => {
    const { sent, reads, opened } = await readPhotos({
      [PREVIEW]: [{ json: previewOf() }, { json: previewOf({ structure_version: 9 }) }],
      [WRITE]: [{ refused: 409, code: 'CONFLIT_VERSION', message: 'Le projet a changé entre-temps.' }, { json: written() }],
    });
    expect(reads).toHaveLength(1);
    await userEvent.click(confirm());
    expect(await screen.findByTestId('photo-detail-error')).toHaveTextContent('Le projet a changé entre-temps.');
    await waitFor(() => {
      expect([reads.length, callsTo(sent, 'POST', previewPath('s2')).length]).toEqual([2, 2]);
    }, { timeout: 3000 });
    expect([answerField().value, keep()?.checked, callsTo(sent, 'POST', '/api/maps/0190a1b2-0000-7000-8000-00000000a001/assistant/capture').length]).toEqual([ANSWER, true, 1]);
    await waitFor(() => {
      expect(confirm()).toBeEnabled();
    });
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    const calls = callsTo(sent, 'POST', writePath('s2'));
    expect(calls.map((call) => call.headers.get('If-Match'))).toEqual(['"7"', '"9"']);
    expect(calls[1]?.body).toEqual({ content: ANSWER, photos: [{ data: DATA }] });
  });

  it.each([
    [{ refused: 404, code: 'INTROUVABLE', message: 'Cet élément est introuvable.' }, 'Cet élément est introuvable.'],
    [{ refused: 409, code: 'REMONTEE_EN_COURS_DESSOUS', message: 'Un cadre est ouvert sous ce détail.' }, 'Un cadre est ouvert sous ce détail.'],
  ])('the step deleted or a frame opened by a colleague meanwhile: the refusal of the preview asked again takes the place of the conflict, and the button is held', async (refusal, text) => {
    const { sent } = await readPhotos({
      [PREVIEW]: [{ json: previewOf() }, refusal],
      [WRITE]: { refused: 409, code: 'CONFLIT_VERSION', message: 'Le projet a changé entre-temps.' },
    });
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(callsTo(sent, 'POST', previewPath('s2'))).toHaveLength(2);
    }, { timeout: 3000 });
    // The true reason is the one shown: the conflict it comes after would say to try again, before a button that no longer writes.
    await waitFor(() => {
      expect(screen.getByTestId('photo-detail-error').textContent).toBe(text);
    });
    expect([screen.queryByTestId('photo-detail-preview'), confirm().disabled, answerField().value]).toEqual([null, true, ANSWER]);
    expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(1);
  });
});

describe('a refusal the same click would get again (review of B.4, m1)', () => {
  it.each([
    [{ refused: 403, code: 'ACCES_REFUSE', message: 'Votre rôle ne permet pas ce geste.' }],
    [{ refused: 403, code: 'INSERTION_PROJET_PLUS_STRICT', message: 'Ce fichier nomme un projet plus strict.' }],
  ])('the role taken away or the project made stricter meanwhile (%o) moves no version: the preview is asked again, its refusal holds the button', async (refusal) => {
    const { sent, reads } = await readPhotos({ [PREVIEW]: [{ json: previewOf() }, refusal], [WRITE]: refusal });
    await userEvent.click(confirm());
    await waitFor(() => {
      expect([reads.length, callsTo(sent, 'POST', previewPath('s2')).length]).toEqual([2, 2]);
    }, { timeout: 3000 });
    await waitFor(() => {
      expect(screen.queryByTestId('photo-detail-preview')).toBeNull();
    });
    expect([screen.getByTestId('photo-detail-error').textContent, confirm().disabled, answerField().value, keep()?.checked]).toEqual([refusal.message, true, ANSWER, true]);
    expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(1);
  });

  it.each([
    [400, 'NOTES_PROJET_LIMITE', 'Ce projet tient déjà 2 000 notes.'],
    [400, 'VALEUR_INVALIDE', 'Cette valeur est refusée.'],
  ])('a rule that only the writing meets (%i %s): the preview stays true, the reason is read, and the button is held for this answer, with or without the photo', async (refused, code, message) => {
    const { sent } = await readPhotos({ [WRITE]: { refused, code, message } });
    await userEvent.click(confirm());
    expect((await screen.findByTestId('photo-detail-error')).textContent).toBe(message);
    expect([confirm().disabled, screen.queryByTestId('photo-detail-preview') !== null, answerField().value]).toEqual([true, true, ANSWER]);
    // The photo is not what is refused: leaving it out changes nothing, and the button stays held.
    await userEvent.click(screen.getByTestId('photo-detail-keep'));
    expect([confirm().disabled, screen.getByTestId('photo-detail-error').textContent]).toEqual([true, message]);
    expect([callsTo(sent, 'POST', writePath('s2')).length, callsTo(sent, 'POST', previewPath('s2')).length]).toEqual([1, 1]);
  });

  it('another answer is another file: once it is previewed, the button writes again', async () => {
    const { sent, opened } = await pasted({ [WRITE]: [{ refused: 400, code: 'NOTES_PROJET_LIMITE', message: 'Ce projet tient déjà 2 000 notes.' }, { json: written() }] });
    await userEvent.click(confirm());
    await screen.findByTestId('photo-detail-error');
    expect(confirm()).toBeDisabled();
    paste(ANSWER.replace('Prêt de matériel', 'Prêt de matériel, suite'));
    await waitFor(() => {
      expect(confirm()).toBeEnabled();
    }, { timeout: 3000 });
    expect(screen.queryByTestId('photo-detail-error')).toBeNull();
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(2);
  });

  it.each([
    [{ refused: 503, code: 'HTTP_503', message: '' }],
    [{ refused: 401, code: 'NON_AUTHENTIFIE', message: 'La session a expiré.' }],
  ])('a breakdown or a session ended (%o) is no verdict on the file: the button stays, and the same click writes once the host answers', async (refusal) => {
    const { sent, opened } = await readPhotos({ [WRITE]: [refusal, { json: written() }] });
    await userEvent.click(confirm());
    await screen.findByTestId('photo-detail-error');
    expect([confirm().disabled, screen.queryByTestId('photo-detail-preview') !== null]).toEqual([false, true]);
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(2);
  });
});

describe('after the writing the page opens the new detail (B8)', () => {
  it('from the map of the step: the way to the first identifier of the reply, the line that says how to undo, the dialog closed, the map never read again', async () => {
    const { opened, notes, reads, onClose, sent } = await pasted({ [WRITE]: { json: written() } });
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect([notes, reads.length, onClose.mock.calls.length]).toEqual([[[DONE, 'success']], 1, 1]);
    expect(sent.filter((call) => call.method === 'GET' && call.path.startsWith('/api/maps/') && !call.path.endsWith('/assistant/capture'))).toEqual([]);
  });

  it('from inside the former detail, deleted by the writing: straight to the new detail, the map shown never read again', async () => {
    const inside = sampleMap({ parent_step_id: 'p1', depth: 2 });
    const above = sampleMap({ id: 'above', depth: 1 });
    const { opened, reads, notes } = await pasted({
      'POST /api/steps/p1/photo-detail/preview': { json: previewOf({ step: { id: 'p1', code: 'VIS-E009', label: 'Traiter la visite' }, replaced: { maps: 1, steps: 4, notes: 0, images: 0 } }) },
      'POST /api/steps/p1/photo-detail': { json: written(above, { id: 'p1', code: 'VIS-E009' }) },
    }, { map: inside, stepId: 'p1' });
    expect(confirm().textContent).toBe('Remplacer le détail');
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect([reads.length, notes]).toEqual([1, [[DONE, 'success']]]);
  });

  it('a detail deeper than advised is filled with its notice, the level read on the map of the step the reply gives', async () => {
    const inside = sampleMap({ parent_step_id: 'p1', depth: 5 });
    const above = sampleMap({ id: 'above', depth: 4, recommended_depth: 4 });
    const { notes, opened } = await pasted({
      'POST /api/steps/p1/photo-detail/preview': { json: previewOf({ step: { id: 'p1', code: 'VIS-E009', label: 'Traiter la visite' } }) },
      'POST /api/steps/p1/photo-detail': { json: written(above, { warnings: ['PROFONDEUR_DEPASSEE'] }) },
    }, { map: inside, stepId: 'p1' });
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect(notes).toEqual([[DONE, 'success'], ['Cette carte est au niveau 5. Au-delà de 4 niveaux, la lecture devient difficile.', undefined]]);
  });

  it('while the detail is written the dialog is held: neither Escape nor the buttons leave it, and one writing alone goes', async () => {
    const held = heldReply();
    const { sent, onClose, opened } = await pasted({ [WRITE]: held.reply });
    await userEvent.click(confirm());
    await waitFor(() => {
      expect(confirm()).toBeDisabled();
    });
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByTestId('photo-detail-close'));
    expect([onClose.mock.calls.length, screen.getByTestId('photo-detail-cancel').hasAttribute('disabled'), answerField().disabled]).toEqual([0, true, true]);
    held.give({ json: written() });
    await waitFor(() => {
      expect(opened).toEqual(['/maps/new-detail']);
    });
    expect(callsTo(sent, 'POST', writePath('s2'))).toHaveLength(1);
  });
});

describe('the texts of the task', () => {
  const keysOf = (tree: object, path = ''): string[] => Object.entries(tree).flatMap(([key, value]) => (typeof value === 'object' && value !== null ? keysOf(value as object, `${path}${key}.`) : [`${path}${key}`]));

  it('each key is in the three fragments, French, English and Japanese; the line of the menu of a step has left them', () => {
    expect(keysOf(english)).toEqual(keysOf(french));
    // Japanese has one form of a plural where French and English have two.
    expect(keysOf(japanese).map((key) => key.replace(/_other$/, ''))).toEqual([...new Set(keysOf(french).map((key) => key.replace(/_(one|other)$/, '')))]);
    expect(keysOf(french)).toEqual([
      'photo_detail.button', 'photo_detail.reason.no_step', 'photo_detail.reason.max_depth', 'photo_detail.reason.frame_open', 'photo_detail.title', 'photo_detail.warning',
      'photo_detail.target', 'photo_detail.lanes', 'photo_detail.lane_matched', 'photo_detail.lane_new', 'photo_detail.lane_review', 'photo_detail.replaced', 'photo_detail.keep_photo_one',
      'photo_detail.keep_photo_other', 'photo_detail.photo_refused', 'photo_detail.fill', 'photo_detail.replace', 'photo_detail.done', 'history.actions.detailler_photo',
    ]);
  });

  it('the short texts of the dialog are a task apart, in the three languages, until the fifteen others are written', () => {
    expect([keysOf(shortEnglish), keysOf(shortJapanese)]).toEqual([keysOf(short), keysOf(short)]);
    expect(keysOf(short)).toEqual(['capture.brief.help', 'capture.brief.details', 'capture.brief.closed.no_provider', 'capture.brief.closed.no_images', 'capture.brief.closed.classification_refused', 'capture.brief.paste_help']);
  });

  it('the dialog speaks English with the English fragments', async () => {
    i18next.addResourceBundle('en', 'translation', english, true, true);
    i18next.addResourceBundle('en', 'translation', shortEnglish, true, true);
    await i18next.changeLanguage('en');
    await pasted({});
    expect(screen.getByRole('dialog', { name: 'Detail of “Check the request” from a photo' })).toBeInTheDocument();
    expect(screen.getByTestId('photo-detail-preview')).toHaveTextContent('Step: VIS-E002 · Vérifier la demande');
    expect(screen.getByTestId('photo-detail-preview')).toHaveTextContent('Magasin: new lane · to check');
    expect(confirm().textContent).toBe('Fill the detail');
  });
});
