// leftOut.test.tsx
// What a file or a copy leaves out, said before it is made and with it (3.6, lot 13, grid of task 13.26, essays 4 and 5): « Compatible 3.5 » of a package and of a .pmap copy, the counts that are not zero alone, the duplication that keeps the notes and leaves the images.

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { toasts } from '../../../shared/ui/toasts.ts';
import { captureDownloads } from '../../../test/downloads.ts';
import { showEditor } from '../../../test/editor.tsx';
import { callsTo, fakeApi, heldReply, type FakeRoutes } from '../../../test/fakeApi.ts';
import { MAP_ID, PROJECT_ID } from '../../../test/maps.ts';
import { milestonesOf } from '../../../test/milestones.ts';
import { notedMap, notesInFrench } from '../../../test/workshopNotes.ts';
import { ExportPackageDialog } from '../package/ExportPackageDialog.tsx';
import { DuplicateDialog } from './DuplicateDialog.tsx';
import { leftOutLines, leftOutText } from './leftOut.ts';

/** The counts of the host, every kind at zero unless told otherwise. */
const counts = (told: Record<string, number>) => ({ notes: 0, attachments: 0, review_marks: 0, translations: 0, stale_marks: 0, tools: 0, milestones: 0, total: 0, ...told });
const linesOf = (testId: string) => within(screen.getByTestId(testId)).getAllByRole('listitem').map((item) => item.textContent);

let saved: ReturnType<typeof captureDownloads>;

beforeEach(async () => {
  await notesInFrench();
  saved = captureDownloads();
});

afterEach(() => {
  saved.restore();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
  toasts.setState({ toasts: [] });
});

describe('the words of what is left out', () => {
  it('one line for each kind that is not zero, never the total, in one sentence for a notification', () => {
    expect(leftOutLines(counts({ notes: 3, attachments: 1, total: 4 }), i18next.t)).toEqual(['3 notes', '1 image jointe']);
    expect(leftOutText(counts({ notes: 3, attachments: 1, total: 4 }), i18next.t)).toBe('Non repris : 3 notes, 1 image jointe.');
    expect([leftOutLines(counts({}), i18next.t), leftOutText(undefined, i18next.t)]).toEqual([[], null]);
  });
});

describe('« Compatible 3.5 » of a package', () => {
  const LEFT = '/api/projects/p-vis/export/left-out';
  const show = (routes: FakeRoutes) => {
    const sent = fakeApi({ 'GET /api/projects/p-vis/milestones': { json: milestonesOf({ milestones: [], count: 0, content_bytes: 0 }) }, ...routes });
    render(<KeyboardProvider><ExportPackageDialog project={{ id: 'p-vis', code: 'VIS', name: 'Visites' }} onClose={vi.fn()} /></KeyboardProvider>);
    return sent;
  };

  it('not ticked at first, nothing asked nor said; ticked, the kinds left out are told before the export, which waits for them', async () => {
    const held = heldReply();
    const sent = show({ [`POST ${LEFT}`]: held.reply, 'POST /api/projects/p-vis/export': { blob: new Blob(['zip']) } });
    const box = screen.getByRole('checkbox', { name: 'Compatible 3.5' });
    expect([(box as HTMLInputElement).checked, screen.queryByTestId('export-package-left-out'), callsTo(sent, 'POST', LEFT).length]).toEqual([false, null, 0]);
    fireEvent.click(box);
    expect(screen.getByTestId('export-package-confirm')).toBeDisabled();
    held.give({ json: { format_version: '1.4', left_out: counts({ notes: 2, review_marks: 1, tools: 4, total: 7 }) } });
    await screen.findByTestId('export-package-left-out');
    expect(linesOf('export-package-left-out')).toEqual(['2 notes', '1 marque « à vérifier »', '4 noms d’outils']);
    fireEvent.click(screen.getByTestId('export-package-confirm'));
    await waitFor(() => { expect(saved.files).toHaveLength(1); });
    const body = { without_people: true, with_milestones: true, compatible_35: true };
    expect([callsTo(sent, 'POST', LEFT)[0]?.body, callsTo(sent, 'POST', '/api/projects/p-vis/export')[0]?.body]).toEqual([body, body]);
  });

  it('nothing left out, nothing said; an image that cannot be read is named by the refusal', async () => {
    show({ [`POST ${LEFT}`]: [{ json: { format_version: '1.4', left_out: counts({}) } }, { refused: 409, code: 'PIECE_JOINTE_ILLISIBLE', message: 'L’image « mur.png » est illisible.' }] });
    fireEvent.click(screen.getByTestId('export-package-compatible-35'));
    await waitFor(() => { expect(screen.getByTestId('export-package-confirm')).toBeEnabled(); });
    expect(screen.queryByTestId('export-package-left-out')).toBeNull();
    fireEvent.click(screen.getByTestId('export-package-without-people'));
    expect(await screen.findByTestId('export-package-left-out-failure')).toHaveTextContent('« mur.png »');
  });
});

describe('« Compatible 3.5 » of a .pmap copy', () => {
  const open = async (scope: 'project' | 'map', routes: FakeRoutes) => {
    const sent = fakeApi(routes);
    const shown = await showEditor(notedMap([]));
    act(() => { shown.editor.floating.getState().open({ kind: 'pmap-copy', scope }); });
    expect(screen.getByTestId('pmap-copy')).toBeInTheDocument();
    return { ...shown, sent };
  };

  it('the project: the images it never holds are told at once, the notes once the box is ticked, then the file is saved', async () => {
    const LEFT = `/api/projects/${PROJECT_ID}/pmap/left-out`;
    const { sent, notes } = await open('project', {
      [`GET ${LEFT}`]: [{ json: counts({ attachments: 2, total: 2 }) }, { json: counts({ attachments: 2, notes: 5, total: 7 }) }], [`GET /api/projects/${PROJECT_ID}/pmap`]: { text: '{}' },
    });
    await screen.findByTestId('pmap-copy-left-out');
    expect(linesOf('pmap-copy-left-out')).toEqual(['2 images jointes']);
    fireEvent.click(screen.getByTestId('pmap-copy-compatible-35'));
    await waitFor(() => { expect(linesOf('pmap-copy-left-out')).toEqual(['5 notes', '2 images jointes']); });
    fireEvent.click(screen.getByTestId('pmap-copy-confirm'));
    await waitFor(() => { expect(screen.queryByTestId('pmap-copy')).toBeNull(); });
    expect([saved.files.length, notes.length, callsTo(sent, 'GET', `/api/projects/${PROJECT_ID}/pmap`)[0]?.query.toString()]).toEqual([1, 1, 'with_sheets=false&compatible_35=true']);
  });

  it('the map shown: what the file left out is read in its header and told with it; a refusal keeps the dialog', async () => {
    const path = `/api/maps/${MAP_ID}/pmap`;
    const { sent, notes } = await open('map', {
      [`GET ${path}`]: [{ refused: 409, code: 'PIECE_JOINTE_ILLISIBLE', message: 'Illisible.' }, { text: '{}', headers: { 'X-Pmap-Left-Out': 'attachments=0, notes=1' } }],
    });
    fireEvent.click(screen.getByTestId('pmap-copy-compatible-35'));
    fireEvent.click(screen.getByTestId('pmap-copy-confirm'));
    expect(await screen.findByTestId('pmap-copy-refusal')).toHaveTextContent('Illisible.');
    fireEvent.click(screen.getByTestId('pmap-copy-confirm'));
    await waitFor(() => { expect(screen.queryByTestId('pmap-copy')).toBeNull(); });
    expect(notes.map(([text]) => text)).toEqual([expect.stringMatching(/Non repris : 1 note\.$/)]);
    expect(callsTo(sent, 'GET', path).map((call) => call.query.toString())).toEqual(['purpose=copy&compatible_35=true', 'purpose=copy&compatible_35=true']);
  });
});

describe('the duplication of a project', () => {
  it('says the notes are kept, how many images stay, and what stays with them; the count of the host is told once done', async () => {
    const sent = fakeApi({
      'GET /api/projects/p-vis/pmap/left-out': { json: counts({ attachments: 3, total: 3 }) },
      'POST /api/projects/p-vis/duplicate': { json: { root_map_id: 'm-new' }, headers: { 'X-Pmap-Left-Out': 'attachments=3' } },
    });
    render(<KeyboardProvider><DuplicateDialog projectId="p-vis" sourceName="Visites" onClose={vi.fn()} /></KeyboardProvider>);
    expect(screen.getByTestId('duplicate-notes')).toHaveTextContent('Les notes sont gardées ; les images jointes restent dans le projet d’origine.');
    expect(screen.getByText(new RegExp('Les fiches, documents et irritants restent dans le projet d’origine\\.'))).toBeInTheDocument();
    expect(await screen.findByTestId('duplicate-images')).toHaveTextContent('3 images jointes ne seront pas copiées.');
    fireEvent.change(screen.getByTestId('duplicate-code'), { target: { value: 'VISC' } });
    fireEvent.click(screen.getByTestId('duplicate-confirm'));
    await waitFor(() => { expect(window.location.pathname).toContain('m-new'); });
    expect(callsTo(sent, 'POST', '/api/projects/p-vis/duplicate')).toHaveLength(1);
    expect(toasts.getState().toasts.map((toast) => toast.text)).toEqual(['Non repris : 3 images jointes.']);
  });

  it('says before the click the marks and the translations the copy would lose, which no image hides', async () => {
    fakeApi({ 'GET /api/projects/p-vis/pmap/left-out': { json: counts({ attachments: 1, stale_marks: 2, translations: 1 }) } });
    render(<KeyboardProvider><DuplicateDialog projectId="p-vis" sourceName="Visites" onClose={vi.fn()} /></KeyboardProvider>);
    expect(await screen.findByTestId('duplicate-left-out')).toHaveTextContent('Non repris : 1 traduction, 2 marques « à revoir » de traductions.');
    expect(screen.getByTestId('duplicate-images')).toHaveTextContent('1 image jointe ne sera pas copiée.');
  });

  it('without an image, no count is said', async () => {
    const sent = fakeApi({ 'GET /api/projects/p-vis/pmap/left-out': { json: counts({}) } });
    render(<KeyboardProvider><DuplicateDialog projectId="p-vis" sourceName="Visites" onClose={vi.fn()} /></KeyboardProvider>);
    await waitFor(() => { expect(sent).toHaveLength(1); });
    expect(screen.queryByTestId('duplicate-images')).toBeNull();
    expect(screen.queryByTestId('duplicate-left-out')).toBeNull();
  });
});
