// images.test.tsx
// The images of the documents in the sheet of a step (3.7, lot A, task A.9): those of a document produced and of a document received under their line, those of the step without a document apart, an image once; linked, unlinked and asked for by who may change the structure, on a document the step holds only; read by anyone; a refusal said and the sheet read again; the keyboard and the names.

import { act, fireEvent, screen, within } from '@testing-library/react';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { callsTo } from '../../../test/fakeApi.ts';
import { renderSheet } from '../../../test/sheetPanel.tsx';
import { documentOf, documentUseOf, inputOf, sheetViewOf } from '../../../test/sheets.ts';
import { imageOf } from '../../../test/workshopNotes.ts';
import type { LinkedImage } from '../../map/documents/imageApi.ts';
import type { SheetImagesLink } from '../SheetContext.tsx';

const linked = (id: string, name: string, link: { step_id?: string | null; document_id?: string | null }): LinkedImage => ({ ...imageOf(id, { name }), has_thumbnail: true, ...link });

/** The sheet of s2: it produces « Facture », declares the outside input « Relevé », and receives « Bon de commande » from s1. */
const invoice = documentOf('o1', { step_id: 's2', name: 'Facture' });
const statement = documentOf('e1', { step_id: 's2', direction: 'input', name: 'Relevé' });
const order = documentOf('d1', { step_id: 's1', name: 'Bon de commande' });
const view = (overrides: Parameters<typeof sheetViewOf>[0] = {}) => sheetViewOf({
  outputs: [{ document: invoice, used_by: [] }],
  inputs: [inputOf(order, { used: true, use: documentUseOf('d1', 's2') }), inputOf(statement, { producer: null, near: false, used: true })],
  ...overrides,
});

/** One image of the invoice, one of the order received, two of the step alone. */
const SCAN = linked('k1', 'Facture scan.png', { step_id: 's2', document_id: 'o1' });
const FORM = linked('k2', 'Bon.png', { step_id: 's1', document_id: 'd1' });
const SCREEN = linked('k3', 'Écran.png', { step_id: 's2' });
const DESK = linked('k4', 'Poste.png', { step_id: 's2' });

function linkOf(overrides: Partial<SheetImagesLink> = {}) {
  const calls = { read: [] as string[], linked: [] as [string, string | null][], added: [] as string[] };
  const images: SheetImagesLink = {
    shown: [SCAN, FORM, SCREEN, DESK], write: true, read: null,
    onRead: (imageId) => { calls.read.push(imageId); },
    onLink: (imageId, documentId) => {
      calls.linked.push([imageId, documentId]);
      return Promise.resolve(null);
    },
    onAdd: (documentId) => { calls.added.push(documentId); },
    ...overrides,
  };
  return { images, calls };
}

const names = (holder: HTMLElement) => within(holder).queryAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent);
const imagesIn = (holder: HTMLElement) => within(holder).queryAllByTestId('sheet-image').map((thumb) => thumb.dataset.image);
const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 0); }));

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('where the sheet shows the images (cadrage C1, plan lot A point 1)', () => {
  it('a document produced shows its images, a document received those of its document, the images of the step without a document stand apart, each image once', async () => {
    const { images } = linkOf();
    await renderSheet(view(), {}, { images });
    expect([imagesIn(screen.getByTestId('output-o1')), imagesIn(screen.getByTestId('input-d1')), imagesIn(screen.getByTestId('input-e1'))]).toEqual([['k1'], ['k2'], []]);
    const apart = screen.getByRole('group', { name: 'Images de l’étape' });
    expect([imagesIn(apart), screen.getAllByTestId('sheet-image').length]).toEqual([['k3', 'k4'], 4]);
    expect(within(screen.getByTestId('output-o1')).getByRole('group', { name: 'Images de « Facture »' })).toBeInTheDocument();
  });

  it('the sheet read shows them too, to who may not fill it; a sheet that stands alone shows none', async () => {
    const { images } = linkOf({ write: false });
    const read = view({ is_draft: false, permissions: { fill: false, validate: false, request_clarification: false, assign: false } });
    const { unmount } = await renderSheet(read, {}, { images });
    expect([imagesIn(screen.getByTestId('output-o1')), imagesIn(screen.getByTestId('input-d1')), imagesIn(screen.getByRole('group', { name: 'Images de l’étape' }))]).toEqual([['k1'], ['k2'], ['k3', 'k4']]);
    unmount();
    await renderSheet(view());
    expect([screen.queryAllByTestId('sheet-image'), screen.queryByTestId('sheet-step-images')]).toEqual([[], null]);
  });

  it('a step without an image of its own draws no block; a document without image and without right draws nothing', async () => {
    const { images } = linkOf({ shown: [FORM], write: false });
    await renderSheet(view(), {}, { images });
    expect([screen.queryByTestId('sheet-step-images'), within(screen.getByTestId('output-o1')).queryByTestId('document-images')]).toEqual([null, null]);
  });
});

describe('the gestures of who may change the structure', () => {
  it('a document the step holds, an output or an input from outside, offers to link, to unlink and to add; a document received is read only', async () => {
    const { images } = linkOf();
    await renderSheet(view(), {}, { images });
    const held = (testId: string) => names(within(screen.getByTestId(testId)).getByTestId('document-images'));
    expect(held('output-o1')).toEqual(['Ouvrir l’image « Facture scan.png »', 'Délier « Facture scan.png » de « Facture »', 'Lier une image à « Facture »', 'Ajouter une image à « Facture »']);
    expect(held('input-e1')).toEqual(['Lier une image à « Relevé »', 'Ajouter une image à « Relevé »']);
    expect(held('input-d1')).toEqual(['Ouvrir l’image « Bon.png »']);
  });

  it('without the right on the structure the images are seen and no gesture writes, whatever the right to fill the sheet', async () => {
    const { images } = linkOf({ write: false });
    await renderSheet(view(), {}, { images });
    const all = screen.getAllByTestId('sheet-image');
    expect(all.map((thumb) => thumb.getAttribute('aria-label'))).toEqual(['Ouvrir l’image « Bon.png »', 'Ouvrir l’image « Facture scan.png »', 'Ouvrir l’image « Écran.png »', 'Ouvrir l’image « Poste.png »']);
    const body = screen.getByTestId('sheet-body');
    expect(names(body).filter((name) => ['Lier', 'Délier', 'Ajouter une image'].some((word) => name.includes(word)))).toEqual([]);
    expect(within(screen.getByTestId('input-e1')).queryByTestId('document-images')).toBeNull();
  });

  it('« Lier une image » offers the images of the step without a document, those alone; one chosen is linked to the document, the choice closed, the focus kept in the line', async () => {
    const { images, calls } = linkOf();
    await renderSheet(view(), {}, { images });
    const line = screen.getByTestId('output-o1');
    const toggle = within(line).getByRole('button', { name: 'Lier une image à « Facture »' });
    expect([toggle.getAttribute('aria-expanded'), toggle.textContent]).toEqual(['false', 'Lier une image']);
    fireEvent.click(toggle);
    const choice = within(line).getByRole('group', { name: 'Images de l’étape sans document' });
    expect([toggle.getAttribute('aria-expanded'), toggle.getAttribute('aria-controls'), names(choice)]).toEqual(['true', choice.id, ['Lier « Écran.png » à « Facture »', 'Lier « Poste.png » à « Facture »']]);
    fireEvent.click(within(choice).getByRole('button', { name: 'Lier « Poste.png » à « Facture »' }));
    await settle();
    expect(calls.linked).toEqual([['k4', 'o1']]);
    expect(within(line).queryByRole('group', { name: 'Images de l’étape sans document' })).toBeNull();
    expect(document.activeElement).toBe(within(line).getByRole('button', { name: 'Ajouter une image à « Facture »' }));
  });

  it('« Délier » takes the image back from its document and leaves it to the step; « Ajouter une image » asks one for the document', async () => {
    const { images, calls } = linkOf();
    await renderSheet(view(), {}, { images });
    fireEvent.click(screen.getByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une image à « Relevé »' }));
    expect([calls.linked, calls.added]).toEqual([[['k1', null]], ['e1']]);
  });

  it('no image of the step left to link: the document offers to add one only', async () => {
    const { images } = linkOf({ shown: [SCAN, FORM] });
    await renderSheet(view(), {}, { images });
    expect(names(within(screen.getByTestId('output-o1')).getByTestId('document-images'))).toEqual(['Ouvrir l’image « Facture scan.png »', 'Délier « Facture scan.png » de « Facture »', 'Ajouter une image à « Facture »']);
  });

  it('a document being declared has no image yet: its form offers none, only a document saved does', async () => {
    const { images } = linkOf();
    await renderSheet(view(), {}, { images });
    fireEvent.click(screen.getByTestId('output-add'));
    const form = screen.getByTestId('document-form-output');
    expect([within(form).queryByTestId('document-images'), within(form).queryByRole('button', { name: /image/i })]).toEqual([null, null]);
  });

  it('a second gesture waits for the answer of the first', async () => {
    const answers: ((refusal: string | null) => void)[] = [];
    const { images, calls } = linkOf();
    await renderSheet(view(), {}, { images: { ...images, onLink: (imageId, documentId) => {
      calls.linked.push([imageId, documentId]);
      return new Promise((resolve) => { answers.push(resolve); });
    } } });
    const unlink = screen.getByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' });
    fireEvent.click(unlink);
    fireEvent.click(unlink);
    expect([calls.linked.length, unlink.getAttribute('aria-disabled')]).toEqual([1, 'true']);
    await act(async () => {
      answers[0]?.(null);
      await Promise.resolve();
    });
    expect(unlink.getAttribute('aria-disabled')).toBeNull();
  });
});

describe('the images of the sheet after the review (relecture A.9)', () => {
  it('while a write is on its way, « Ajouter une image » and « Lier une image » wait as « Délier » does: said unavailable, they ask nothing and open nothing (relecture m3)', async () => {
    const answers: ((refusal: string | null) => void)[] = [];
    const { images, calls } = linkOf();
    await renderSheet(view(), {}, { images: { ...images, onLink: () => new Promise((resolve) => { answers.push(resolve); }) } });
    const line = screen.getByTestId('output-o1');
    const add = within(line).getByRole('button', { name: 'Ajouter une image à « Facture »' });
    const link = within(line).getByRole('button', { name: 'Lier une image à « Facture »' });
    fireEvent.click(within(line).getByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' }));
    expect([add.getAttribute('aria-disabled'), link.getAttribute('aria-disabled')]).toEqual(['true', 'true']);
    fireEvent.click(add);
    fireEvent.click(link);
    expect([calls.added, link.getAttribute('aria-expanded')]).toEqual([[], 'false']);
    await act(async () => {
      answers[0]?.(null);
      await Promise.resolve();
    });
    expect([add.getAttribute('aria-disabled'), link.getAttribute('aria-disabled')]).toEqual([null, null]);
    fireEvent.click(add);
    expect(calls.added).toEqual(['o1']);
  });

  it('a document proposed by another step and not taken shows no image: unticked, its images leave with its use, before the map is read again (relecture r2)', async () => {
    const { images } = linkOf();
    await renderSheet(view({ inputs: [inputOf(order, { used: false }), inputOf(statement, { producer: null, near: false, used: true })] }), {}, { images });
    expect([within(screen.getByTestId('input-d1')).queryByTestId('document-images'), within(screen.getByTestId('input-e1')).queryByTestId('document-images') === null]).toEqual([null, false]);
  });
});

describe('a refusal of the host (cadrage P2)', () => {
  it('is said in its words and the sheet is read again: a document removed meanwhile leaves the sheet', async () => {
    const { images } = linkOf({ onLink: () => Promise.resolve('Le document n’est plus à cette étape.') });
    const { sent, record } = await renderSheet(view(), { 'GET /api/steps/s2/sheet': [{ json: view() }, { json: view({ outputs: [] }) }] }, { images });
    fireEvent.click(screen.getByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' }));
    await vi.waitFor(() => { expect(screen.queryByTestId('output-o1')).toBeNull(); });
    expect([record.notes, callsTo(sent, 'GET', '/api/steps/s2/sheet').length]).toEqual([[['Le document n’est plus à cette étape.', 'error']], 2]);
  });

  it('nothing is said and the sheet is not read again when the host took the link', async () => {
    const { images } = linkOf();
    const { sent, record } = await renderSheet(view(), {}, { images });
    fireEvent.click(screen.getByRole('button', { name: 'Délier « Facture scan.png » de « Facture »' }));
    await settle();
    expect([record.notes, callsTo(sent, 'GET', '/api/steps/s2/sheet').length]).toEqual([[], 1]);
  });
});

describe('reading, keyboard and names (WCAG 2.2 AA)', () => {
  it('a click on a thumbnail opens the reading on it, under a document as apart; the one read is marked', async () => {
    const { images, calls } = linkOf({ read: 'k3' });
    await renderSheet(view(), {}, { images });
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir l’image « Bon.png »' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir l’image « Écran.png »' }));
    expect(calls.read).toEqual(['k2', 'k3']);
    expect(screen.getAllByTestId('sheet-image').map((thumb) => thumb.getAttribute('aria-current'))).toEqual([null, null, 'true', null]);
  });

  it('every thumbnail and every gesture is a button, reached by Tab, named by its image and its document; Escape closes the choice before the panel, the focus back on its button', async () => {
    const { images } = linkOf();
    const { record } = await renderSheet(view(), {}, { images });
    const line = screen.getByTestId('output-o1');
    const buttons = within(within(line).getByTestId('document-images')).getAllByRole('button');
    expect(buttons.map((button) => [button.tagName, button.getAttribute('type'), button.tabIndex])).toEqual(buttons.map(() => ['BUTTON', 'button', 0]));
    const toggle = within(line).getByRole('button', { name: 'Lier une image à « Facture »' });
    fireEvent.click(toggle);
    const first = within(line).getByRole('button', { name: 'Lier « Écran.png » à « Facture »' });
    act(() => { first.focus(); });
    fireEvent.keyDown(first, { key: 'Escape' });
    expect([within(line).queryByRole('group', { name: 'Images de l’étape sans document' }), document.activeElement === toggle, record.events]).toEqual([null, true, []]);
    fireEvent.keyDown(toggle, { key: 'Escape' });
    expect(record.events).toEqual(['close']);
  });

  it('the names of an image and of a document written in a script of their own stay whole in the names of the buttons', async () => {
    const receipt = documentOf('o1', { step_id: 's2', name: '請求書' });
    const { images } = linkOf({ shown: [linked('k1', '请求单.png', { step_id: 's2', document_id: 'o1' })] });
    await renderSheet(view({ outputs: [{ document: receipt, used_by: [] }] }), {}, { images });
    expect(names(within(screen.getByTestId('output-o1')).getByTestId('document-images'))).toEqual(['Ouvrir l’image « 请求单.png »', 'Délier « 请求单.png » de « 請求書 »', 'Ajouter une image à « 請求書 »']);
  });
});
