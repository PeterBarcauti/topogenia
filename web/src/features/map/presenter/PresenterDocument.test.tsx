// PresenterDocument.test.tsx
// The document of the step presented, on demand (3.7, lot A, decision D11): its button of the bar and the key I, greyed with its reason on a step without document; the image named, its thumbnail while its bytes come, by the route of the images; several documents walked by the arrows, which are those of the story again once it is closed; Échap and I close it, the presentation staying; nothing written, for a reader too; a full screen the browser left on Échap keeps the presentation; its style from the tokens, its entrance cut under reduced motion.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import { memoryComments, showEditor } from '../../../test/editor.tsx';
import { captureDownloads } from '../../../test/downloads.ts';
import { fakeApi, heldReply, type FakeRoutes } from '../../../test/fakeApi.ts';
import { flowOf, laneOf, mapOf, sampleMap, stepOf } from '../../../test/maps.ts';
import { fullScreen, key, onTheSecondStep } from '../../../test/presenterStage.tsx';
import { imageOf, notesInFrench } from '../../../test/workshopNotes.ts';
import { imageApi, type LinkedImage } from '../documents/imageApi.ts';
import { documentsAt, stepDocument } from './stepDocument.ts';
import type { Presentation } from './usePresentation.ts';

// The thumbnail is read by its own route, watched here; the bytes of the image go through the fake host.
vi.mock('../documents/imageApi.ts', async (original) => {
  const real = await original<typeof import('../documents/imageApi.ts')>();
  return { ...real, imageApi: { ...real.imageApi, thumbnail: vi.fn(), writeThumbnail: vi.fn() } };
});

const BYTES = { blob: new Blob(['whole'], { type: 'image/png' }) };
const linked = (id: string, name: string, link: Partial<LinkedImage> = {}): LinkedImage => ({ ...imageOf(id, { name }), has_thumbnail: true, ...link });
const TWO = [linked('a1', 'Bon de commande.png', { step_id: 's2' }), linked('a2', 'Écran de saisie.png', { step_id: 's2' }), linked('a3', 'Plan.png')];
const mapWith = (images: LinkedImage[], overrides: Partial<Schema<'MapView'>> = {}) => sampleMap({ attachments: images, ...overrides });
const CONTENTS: FakeRoutes = { 'GET /api/attachments/a1/content': BYTES, 'GET /api/attachments/a2/content': BYTES, 'GET /api/attachments/a3/content': BYTES };

let addresses: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await notesInFrench();
  // An address of the page says what it holds: `small` for a thumbnail (a WebP), `whole` for anything else.
  addresses = captureDownloads();
  let count = 0;
  URL.createObjectURL = (content: Blob | MediaSource) => `blob:${(content as Blob).type === 'image/webp' ? 'small' : 'whole'}/${String(++count)}`;
  URL.revokeObjectURL = () => undefined;
  vi.mocked(imageApi.thumbnail).mockReset().mockResolvedValue(new Blob(['small'], { type: 'image/webp' }));
  vi.mocked(imageApi.writeThumbnail).mockReset().mockRejectedValue(new Error('never written here'));
  stepDocument.getState().close();
});

afterEach(() => {
  addresses.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = () => screen.getByTestId('presenter-document-button');
const panel = () => screen.queryByTestId('presenter-document');
const picture = () => screen.getByTestId<HTMLImageElement>('presenter-document-image');
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const contentCalls = (sent: readonly { readonly path: string }[]) => sent.filter((call) => /\/content$/.test(call.path)).map((call) => call.path);

describe('the button of the bar and the key I', () => {
  it('the button names the document of the step and its key; I opens a group named by the step, its image named, and I closes it', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    expect([button().getAttribute('aria-label'), button().getAttribute('title'), button().getAttribute('aria-disabled'), button().getAttribute('aria-pressed')])
      .toEqual(['Document de l’étape', 'Document de l’étape (I)', null, 'false']);
    expect(panel()).toBeNull();
    key('i');
    const group = screen.getByRole('group', { name: 'Documents de l’étape VIS-E002 Vérifier la demande' });
    expect(group).toBe(panel());
    expect(document.activeElement).toBe(group);
    await waitFor(() => { expect(picture()).toHaveAttribute('alt', 'Bon de commande.png'); });
    expect(within(group).getByRole('status')).toHaveTextContent('Bon de commande.png1 sur 2');
    expect(button()).toHaveAttribute('aria-pressed', 'true');
    key('i');
    expect([panel(), editor.presenter.getState().active, button().getAttribute('aria-pressed')]).toEqual([null, true, 'false']);
    // The button does the same, and gets the focus back when the document closes.
    act(() => { button().click(); });
    expect(panel()).not.toBeNull();
    act(() => { screen.getByRole('button', { name: 'Refermer le document' }).click(); });
    expect([panel(), document.activeElement]).toEqual([null, button()]);
  });

  it('on a step without document the button is greyed and says why, and neither it nor I opens anything; the story is left as it is', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith([linked('a3', 'Plan.png'), linked('a1', 'Bon.png', { step_id: 's3' })]));
    const scene = editor.presenter.getState().player.scene;
    expect([button().getAttribute('aria-label'), button().getAttribute('aria-disabled'), button().classList.contains('is-unavailable')]).toEqual(['Cette étape n’a pas de document.', 'true', true]);
    key('i');
    act(() => { button().click(); });
    expect([panel(), editor.presenter.getState().player.scene, stepDocument.getState().shown]).toEqual([null, scene, null]);
    // The overview shows no step: the same.
    key('Home');
    expect(button()).toHaveAttribute('aria-disabled', 'true');
  });

  it('I with Ctrl or Alt is not its key, and under a black or a white screen neither I nor anything opens the document', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    key('i', { ctrlKey: true });
    key('i', { altKey: true });
    expect(panel()).toBeNull();
    key('b');
    expect(editor.presenter.getState().screen).toBe('black');
    key('i');
    expect([panel(), stepDocument.getState().shown]).toEqual([null, null]);
  });

  it('the buttons of the document are walked by Tab and pressed by Entrée, which then is not a key of the story; the bar stays shown, the story being paused', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    const at = editor.presenter.getState().player.scene;
    key('i');
    const next = screen.getByRole('button', { name: 'Document suivant' });
    for (let walked = 0; walked < 40 && document.activeElement !== next; walked += 1) key('Tab');
    expect(document.activeElement).toBe(next);
    key('Enter');
    expect(within(panel() as HTMLElement).getByRole('status').textContent).toBe('Écran de saisie.png2 sur 2');
    expect(editor.presenter.getState().player.scene).toBe(at);
    expect(screen.getByTestId('presenter').classList.contains('is-idle')).toBe(false);
  });

  it('the image of a document the step receives is shown too, as the strip shows it under that step', async () => {
    fakeApi(CONTENTS);
    const receiving = sampleMap().steps.map((step) => (step.id === 's2' ? { ...step, markers: { ...step.markers, documents: [{ document_id: 'd1', name: 'Bon', direction: 'input' as const }] } } : step));
    await onTheSecondStep(memoryComments(), mapWith([linked('a1', 'Bon.png', { step_id: 's4', document_id: 'd1' })], { steps: receiving }));
    key('i');
    await waitFor(() => { expect(picture()).toHaveAttribute('alt', 'Bon.png'); });
  });
});

describe('the image shown', () => {
  it('shows the thumbnail while the bytes of the image come, then the image whole, read by the route of the images, once, and only for the document shown', async () => {
    const held = heldReply();
    const sent = fakeApi({ ...CONTENTS, 'GET /api/attachments/a1/content': held.reply });
    await onTheSecondStep(memoryComments(), mapWith(TWO));
    const before = contentCalls(sent).length;
    key('i');
    await waitFor(() => { expect(picture().getAttribute('src')).toMatch(/^blob:small\//); });
    expect(screen.getByText('Lecture de l’image…')).toBeInTheDocument();
    // The thumbnail waits at the size of the image it stands for: no jump when the whole image comes, a small one included (relecture m1).
    expect([picture().getAttribute('width'), picture().getAttribute('height')]).toEqual([String(TWO[0]?.width_px), String(TWO[0]?.height_px)]);
    expect(/\.presenter-document-image\.is-waiting \{[^}]*(width|height): 100%/.test(readFileSync(join(import.meta.dirname, '../../../styles/presenter.css'), 'utf8'))).toBe(false);
    act(() => { held.give(BYTES); });
    await waitFor(() => { expect(picture().getAttribute('src')).toMatch(/^blob:whole\//); });
    expect(screen.queryByText('Lecture de l’image…')).toBeNull();
    expect(contentCalls(sent).slice(before)).toEqual(['/api/attachments/a1/content']);
  });

  it('says that the image could not be read when the host refuses its bytes, the thumbnail left shown; nothing falls', async () => {
    fakeApi({ ...CONTENTS, 'GET /api/attachments/a1/content': { refused: 404, code: 'INTROUVABLE', message: 'Image introuvable.' } });
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    key('i');
    expect(await screen.findByRole('alert')).toHaveTextContent('L’image n’a pas pu être lue.');
    expect(picture().getAttribute('src')).toMatch(/^blob:small\//);
    expect(editor.presenter.getState().active).toBe(true);
  });

  it('writes nothing, for a reader as for a facilitator: only readings go to the host, and no thumbnail is written', async () => {
    const sent = fakeApi(CONTENTS);
    await onTheSecondStep(memoryComments(), mapWith(TWO, { rights: { structure: false, role: 'reader' } }));
    key('i');
    await waitFor(() => { expect(picture().getAttribute('src')).toMatch(/^blob:whole\//); });
    key('ArrowRight');
    await waitFor(() => { expect(picture()).toHaveAttribute('alt', 'Écran de saisie.png'); });
    expect(sent.filter((call) => call.method !== 'GET')).toEqual([]);
    expect(vi.mocked(imageApi.writeThumbnail)).not.toHaveBeenCalled();
  });
});

describe('the keys while the document is open', () => {
  it('the arrows walk the documents of the step, stopping at each end; no key drives the story meanwhile; closed, the arrows are those of the story again', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    const scene = () => editor.presenter.getState().player.scene;
    const at = scene();
    key('i');
    const told = () => within(panel() as HTMLElement).getByRole('status').textContent;
    key('ArrowRight');
    expect(told()).toBe('Écran de saisie.png2 sur 2');
    key('ArrowRight');
    key('ArrowDown');
    key('PageDown');
    expect(told()).toBe('Écran de saisie.png2 sur 2');
    key('ArrowLeft');
    expect(told()).toBe('Bon de commande.png1 sur 2');
    key('ArrowUp');
    key('PageUp');
    expect(told()).toBe('Bon de commande.png1 sur 2');
    key('End');
    expect(told()).toBe('Écran de saisie.png2 sur 2');
    key('Home');
    expect(told()).toBe('Bon de commande.png1 sur 2');
    for (const name of [' ', 'Enter', 'n', 'p', 'Backspace', 'b', 'w', 'd', 'u', 't', 'F5', '1']) key(name);
    expect([scene(), editor.presenter.getState().player.playing, editor.presenter.getState().screen, editor.presenter.getState().writing, panel() !== null]).toEqual([at, false, 'map', null, true]);
    // The buttons do as the arrows, and say where they stop.
    act(() => { screen.getByRole('button', { name: 'Document suivant' }).click(); });
    expect(told()).toBe('Écran de saisie.png2 sur 2');
    expect(screen.getByRole('button', { name: 'Document suivant' })).toHaveAttribute('aria-disabled', 'true');
    key('Escape');
    expect([panel(), editor.presenter.getState().active, scene()]).toEqual([null, true, at]);
    key('ArrowRight');
    expect(scene()).toBeGreaterThan(at);
    key('ArrowLeft');
    expect(scene()).toBe(at);
    // Échap then leaves the presentation, as before.
    key('Escape');
    expect(editor.presenter.getState().active).toBe(false);
  });

  it('a step with one document shows no arrow; the arrows then do nothing, and the story stays', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith([linked('a1', 'Bon de commande.png', { step_id: 's2' })]));
    const at = editor.presenter.getState().player.scene;
    key('i');
    expect([screen.queryByRole('button', { name: 'Document suivant' }), screen.queryByRole('button', { name: 'Document précédent' })]).toEqual([null, null]);
    expect(within(panel() as HTMLElement).getByRole('status').textContent).toBe('Bon de commande.png');
    key('ArrowRight');
    key('ArrowLeft');
    expect([editor.presenter.getState().player.scene, panel() !== null]).toEqual([at, true]);
  });

});

describe('a control of the bar that takes the stage, the document open (relecture A.10, M1)', () => {
  it.each([
    ['the comment written', (editor: Awaited<ReturnType<typeof onTheSecondStep>>['editor']) => { editor.presenter.getState().write('s2'); }],
    ['the question of the voice', (editor: Awaited<ReturnType<typeof onTheSecondStep>>['editor']) => { editor.presenter.getState().ask(true); }],
    ['the settings of the voice', (editor: Awaited<ReturnType<typeof onTheSecondStep>>['editor']) => { editor.presenter.getState().tune(true); }],
  ])('%s closes the document: nothing is opened hidden behind it', async (_what, take) => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    key('i');
    expect(panel()).not.toBeNull();
    act(() => { take(editor); });
    expect([panel(), stepDocument.getState().shown]).toEqual([null, null]);
  });

  it('I opens nothing while a comment is written, nor while the question or the settings of the voice are shown', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    for (const take of [() => { editor.presenter.getState().write('s2'); }, () => { editor.presenter.getState().ask(true); }, () => { editor.presenter.getState().tune(true); }]) {
      act(take);
      key('i');
      expect([panel(), stepDocument.getState().shown]).toEqual([null, null]);
      act(() => { editor.presenter.getState().write(null); });
      act(() => { editor.presenter.getState().ask(false); });
      act(() => { editor.presenter.getState().tune(false); });
    }
    key('i');
    expect(panel()).not.toBeNull();
  });

  it('« Lecture » pressed in the bar closes the document and plays the story; the document opened again pauses it', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    key('i');
    act(() => { screen.getByTestId('presenter-play').click(); });
    expect([panel(), editor.presenter.getState().player.playing]).toEqual([null, true]);
    key('i');
    expect([panel() !== null, editor.presenter.getState().player.playing]).toEqual([true, false]);
  });
});

describe('the story around the document', () => {
  it('opening the document pauses a story that plays; a move of the story by the bar closes it, and it does not come back open on the step', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    key(' ');
    expect(editor.presenter.getState().player.playing).toBe(true);
    key('i');
    expect([editor.presenter.getState().player.playing, panel() !== null]).toEqual([false, true]);
    act(() => { screen.getByTestId('presenter-next').click(); });
    expect([panel(), stepDocument.getState().shown]).toEqual([null, null]);
    act(() => { screen.getByTestId('presenter-previous').click(); });
    expect(panel()).toBeNull();
  });

  it('a full screen the browser left by itself on Échap, the document open, keeps the presentation; the document closed, it ends it as before', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    const full = fullScreen();
    try {
      key('i');
      full.leave();
      expect([editor.presenter.getState().active, panel() !== null]).toEqual([true, true]);
      key('Escape');
      await settle();
      expect([editor.presenter.getState().active, panel()]).toEqual([true, null]);
      full.enter();
      act(() => { vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 60_000); });
      full.leave();
      expect(editor.presenter.getState().active).toBe(false);
    } finally {
      full.restore();
    }
  });

  it('in the detail of a step dived into, the document is the one of the step of the detail, read on the map presented, not on the map of the editor under it', async () => {
    fakeApi({ ...CONTENTS, 'GET /api/attachments/b1/content': BYTES });
    const above = mapWith(TWO);
    const detail = mapOf({
      id: 'sub', name: 'Détail', lanes: [laneOf('m1', 0, { name: 'Contrôle' })], attachments: [linked('b1', 'Liste de contrôle.png', { step_id: 'x2' })] as Schema<'AttachmentView'>[],
      steps: [stepOf('x1', 'm1', 0, { type: 'start', label: 'Dossier reçu' }), stepOf('x2', 'm1', 1, { label: 'Lire le dossier' }), stepOf('x3', 'm1', 2, { type: 'end', label: 'Dossier lu' })],
      flows: [flowOf('g1', 'x1', 'x2'), flowOf('g2', 'x2', 'x3')],
    });
    const { editor } = await showEditor({ ...above, steps: above.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'sub', sub_map_empty: false } : step)) }, detail);
    key('F5');
    fireEvent.doubleClick(screen.getByTestId('presenter-canvas').querySelector('.react-flow__node[data-id="s2"]') as HTMLElement);
    await waitFor(() => { expect(editor.presenter.getState().map?.id).toBe('sub'); });
    for (let moved = 0; moved < 12 && button().getAttribute('aria-disabled') === 'true'; moved += 1) key('ArrowRight');
    key('i');
    await waitFor(() => { expect(picture()).toHaveAttribute('alt', 'Liste de contrôle.png'); });
    expect(screen.getByRole('group', { name: /^Documents de l’étape .*Lire le dossier$/ })).toBe(panel());
  });

  it('the presentation left with the document open, the next one starts with it closed', async () => {
    fakeApi(CONTENTS);
    const { editor } = await onTheSecondStep(memoryComments(), mapWith(TWO));
    key('i');
    act(() => { editor.presenter.getState().stop(); });
    expect(stepDocument.getState().shown).toBeNull();
  });
});

describe('where the document is offered', () => {
  const told = (beforeAfter: boolean): Presentation => ({
    map: mapWith(TWO), scenes: [{ kind: 'opening' }, { kind: 'step', stop: 0 }, { kind: 'passage', stop: 0 }, { kind: 'closing' }], tour: { stops: [{ stepId: 's2', next: null }] },
    ...(beforeAfter ? { beforeAfter: { active: true } } : {}),
  }) as unknown as Presentation;

  it('a scene that shows a step gives its images in the order of the map; the overview, a passage and the summary give none', () => {
    const presentation = told(false);
    expect([0, 1, 2, 3].map((scene) => documentsAt(presentation, scene)?.images.map((shown) => shown.id) ?? null)).toEqual([null, ['a1', 'a2'], null, null]);
  });

  it('not in « Before and after », whose maps are copies with identifiers of their own: no bytes could be read there', () => {
    expect(documentsAt(told(true), 1)).toBeNull();
  });
});

describe('its style', () => {
  const css = readFileSync(join(import.meta.dirname, '../../../styles/presenter.css'), 'utf8');
  const rule = (selector: string): string => new RegExp(`(?:^|\\n)${selector.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';

  it('enters by the animation of the captions, whose duration the charter cuts under reduced motion, and takes its colours from the tokens alone', () => {
    expect(rule('.presenter-document')).toMatch(/animation: presenter-in var\(--duration-caption\) ease-out;/);
    expect(readFileSync(join(import.meta.dirname, '../../../styles/tokens.css'), 'utf8')).toMatch(/prefers-reduced-motion: reduce\) \{\s*:root \{[^}]*--duration-caption: 0ms;/);
    const mine = [...css.matchAll(/\.presenter-document[^{]*\{([^}]*)\}/g)].map((match) => match[1] ?? '').join(' ');
    expect(mine).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|transition/i);
    expect(mine).toMatch(/var\(--presenter-glass\)/);
  });
});
