// exportNoteOptions.test.tsx
// « Masquer les notes » and « N éléments restent à vérifier » in the boxes of the graphic exports (3.6, lot 13): the box starts as the preference says and is driven by the keyboard, the export asked with it and the preference left as it is; the count said to the facilitator alone, never in the way of the export; the box of the PNG, of the PDF, of the workbook and of the Markdown of the map opened only when there is something to choose or to say.

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import enTexts from '../../../shared/i18n/fragments/36-lot13-t27.en.json';
import frTexts from '../../../shared/i18n/fragments/36-lot13-t27.fr.json';
import jaTexts from '../../../shared/i18n/fragments/36-lot13-t27.ja.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { fakeApi } from '../../../test/fakeApi.ts';
import { notedMap, reviewedMap } from '../../../test/mapNotes.ts';
import { MAP_ID, PROJECT_ID, sampleMap } from '../../../test/maps.ts';
import { exportBpmn } from '../bpmn/export/exportBpmn.ts';
import { exportPresentationPptx } from '../pptx/pptxExporter.ts';
import { exportMap } from '../state/actions/exports.ts';
import { exportProjectPdf, type ProjectPdfOutcome } from '../state/actions/projectPdf.ts';
import { runCommand } from '../../../shared/commands/commands.ts';
import { contextOf } from '../state/commands/context.ts';
import { MAP_COMMANDS } from '../state/commands/mapCommands.ts';
import { createMapEditor, type MapEditor } from '../state/editor.ts';

vi.mock('../state/actions/exports.ts', async (importOriginal) => ({ ...await importOriginal<typeof import('../state/actions/exports.ts')>(), exportMap: vi.fn(() => Promise.resolve()) }));
vi.mock('../state/actions/projectPdf.ts', () => ({ exportProjectPdf: vi.fn() }));
vi.mock('../bpmn/export/exportBpmn.ts', () => ({ exportBpmn: vi.fn(() => Promise.resolve()) }));
vi.mock('../pptx/pptxExporter.ts', () => ({ exportPresentationPptx: vi.fn(() => new Promise(() => undefined)), readPptxOffer: () => Promise.resolve({ slides: 6, beforeAfter: { offered: false, reason: 'not_target' } }) }));

let end: (outcome: ProjectPdfOutcome) => void = () => undefined;

beforeAll(() => {
  // The texts of the task, as the language files will carry them once the fragments of the lot are merged.
  for (const [language, fragment] of [['fr', frTexts], ['en', enTexts], ['ja', jaTexts]] as const) i18next.addResourceBundle(language, 'translation', fragment, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  vi.mocked(exportMap).mockClear();
  vi.mocked(exportBpmn).mockClear();
  vi.mocked(exportPresentationPptx).mockClear();
  vi.mocked(exportProjectPdf).mockReset().mockImplementation(() => new Promise((resolve) => { end = resolve; }));
  fakeApi({ [`GET /api/projects/${PROJECT_ID}`]: { json: { id: PROJECT_ID, code: 'VIS', classification: 'internal', version: 4 } } });
});

type Entry = 'file.svg' | 'file.png' | 'file.pdf' | 'file.wall' | 'file.xlsx' | 'file.md' | 'file.bpmn' | 'file.pptx' | 'file.project-pdf';
const TITLES: Record<Entry, string> = {
  'file.svg': 'Exporter en image SVG', 'file.png': 'Exporter en image PNG', 'file.pdf': 'Exporter en PDF (A3 paysage)', 'file.wall': 'Imprimer en grand', 'file.project-pdf': 'Exporter le projet en PDF',
  'file.xlsx': 'Exporter en Excel', 'file.md': 'Exporter en Markdown (Mermaid)', 'file.bpmn': 'Exporter en BPMN 2.0', 'file.pptx': 'Exporter la présentation en PowerPoint',
};
const BUTTONS: Record<Entry, string> = {
  'file.svg': 'Exporter', 'file.png': 'Exporter', 'file.pdf': 'Exporter', 'file.wall': 'Créer le PDF', 'file.project-pdf': 'Créer le PDF',
  'file.xlsx': 'Exporter', 'file.md': 'Exporter', 'file.bpmn': 'Exporter', 'file.pptx': 'Exporter en PowerPoint',
};

/** Runs an entry of the File menu on the map given; gives the editor, and its dialog when one opened. */
async function chosen(entry: Entry, map: Schema<'MapView'>, hidden = false): Promise<{ editor: MapEditor; dialog: HTMLElement | null }> {
  const editor = createMapEditor({ source: sourceOf(map), storage: memoryStorage(hidden ? { 'app.hideNotes': '1' } : {}), admin: true });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('map-canvas');
  act(() => {
    const context = contextOf(editor, null);
    const command = MAP_COMMANDS.find((each) => each.id === entry);
    if (context === null || command === undefined) throw new Error('No map or no command.');
    runCommand(command, context);
  });
  return { editor, dialog: screen.queryByRole('dialog', { name: TITLES[entry] }) };
}

/** What the last export was asked about the notes: nothing said (as the person prefers), or its answer. */
function asked(entry: Entry): unknown {
  if (entry === 'file.project-pdf') return vi.mocked(exportProjectPdf).mock.lastCall?.[1].hideNotes;
  if (entry === 'file.bpmn') return vi.mocked(exportBpmn).mock.lastCall?.[1].hideNotes;
  if (entry === 'file.pptx') return vi.mocked(exportPresentationPptx).mock.lastCall?.[0].hideNotes;
  return vi.mocked(exportMap).mock.lastCall?.[2]?.hideNotes;
}

/** The exports that left, whatever their format. */
const left = (): number => [exportMap, exportBpmn, exportPresentationPptx, exportProjectPdf].reduce((sum, each) => sum + vi.mocked(each).mock.calls.length, 0);

/** The button that makes the file, pressed once it may be: the slides are counted first. */
async function leave(dialog: HTMLElement, entry: Entry): Promise<void> {
  const button = within(dialog).getByRole('button', { name: BUTTONS[entry] });
  await waitFor(() => { expect(button).toBeEnabled(); });
  await userEvent.click(button);
}

const box = (dialog: HTMLElement) => within(dialog).getByRole('checkbox', { name: 'Masquer les notes' });
const ENTRIES = Object.keys(TITLES) as Entry[];
const SINGLE = ENTRIES.filter((entry) => entry !== 'file.project-pdf');
/** The exports without a box of their own: one opens only when there is something to choose or to say. */
const AT_ONCE = ['file.png', 'file.pdf', 'file.xlsx', 'file.md'] as const;
const leavesAtOnce = (entry: Entry): boolean => AT_ONCE.some((each) => each === entry);

describe('« Masquer les notes »', () => {
  it.each(ENTRIES)('%s: starts as the preference says, is reached and changed by the keyboard, and only this export follows it', async (entry) => {
    const { editor, dialog } = await chosen(entry, notedMap(), true);
    if (dialog === null) throw new Error('No dialog.');
    expect(box(dialog)).toBeChecked();
    for (let presses = 0; document.activeElement !== box(dialog) && presses < 20; presses++) await userEvent.tab();
    expect(box(dialog)).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(box(dialog)).not.toBeChecked();
    await leave(dialog, entry);
    expect(left()).toBe(1);
    expect(asked(entry)).toBe(false);
    expect(editor.preferences.getState().hideNotes).toBe(true);
  });

  it.each(ENTRIES)('%s: left as it is, the export follows the preference, and says nothing of the notes', async (entry) => {
    const { dialog } = await chosen(entry, notedMap());
    if (dialog === null) throw new Error('No dialog.');
    expect(box(dialog)).not.toBeChecked();
    await leave(dialog, entry);
    expect(left()).toBe(1);
    expect(asked(entry)).toBeUndefined();
  });

  it.each(SINGLE)('%s: a map without notes has no box to hide them', async (entry) => {
    const { dialog } = await chosen(entry, sampleMap());
    expect(screen.queryByRole('checkbox', { name: 'Masquer les notes' })).toBeNull();
    expect(dialog === null).toBe(leavesAtOnce(entry));
  });

  it('the project PDF always has it: another map of the project may hold notes; greyed while the PDF is made', async () => {
    const { dialog } = await chosen('file.project-pdf', sampleMap());
    if (dialog === null) throw new Error('No dialog.');
    await userEvent.click(box(dialog));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le PDF' }));
    expect(asked('file.project-pdf')).toBe(true);
    expect(box(dialog)).toBeDisabled();
  });

  it('the image SVG says that its editable copy keeps the notes the image hides', async () => {
    const { dialog } = await chosen('file.svg', notedMap());
    if (dialog === null) throw new Error('No dialog.');
    const copy = within(dialog).getByRole('checkbox', { name: 'Inclure une copie modifiable' });
    await waitFor(() => { expect(copy).toBeEnabled(); });
    const said = () => within(dialog).queryByText('La copie modifiable garde les notes.');
    await userEvent.click(copy);
    expect(said()).toBeNull();
    await userEvent.click(box(dialog));
    expect(said()).toBeVisible();
    await userEvent.click(copy);
    expect(said()).toBeNull();
  });

  it('the poster is counted again without its notes', async () => {
    const map = notedMap();
    const { dialog } = await chosen('file.wall', { ...map, notes: (map.notes ?? []).map((note) => (note.id === 'n1' ? { ...note, offset_x: 0, offset_y: 600 } : note)) });
    if (dialog === null) throw new Error('No dialog.');
    const said = () => within(dialog).getByTestId('wall-print-summary').textContent;
    const shown = said();
    await userEvent.click(box(dialog));
    expect(said()).not.toBe(shown);
  });
});

describe('« Masquer les notes » of the .bpmn and of the PowerPoint', () => {
  it('the .bpmn has it while it carries the maps below the one shown, which may hold notes', async () => {
    const map = sampleMap();
    const { dialog } = await chosen('file.bpmn', { ...map, steps: map.steps.map((step) => (step.id === 's2' ? { ...step, sub_map_id: 'below', sub_map_empty: false, needs_review: true } : step)) });
    if (dialog === null) throw new Error('No dialog.');
    expect(box(dialog)).not.toBeChecked();
    // Only the map shown is read: the count is said to be its own.
    expect(within(dialog).getByText('Sur la carte affichée, 1 élément reste à vérifier.')).toBeInTheDocument();
    const carried = within(dialog).getByTestId('export-bpmn-subprocesses');
    await userEvent.click(carried);
    expect(within(dialog).queryByTestId('export-hide-notes')).toBeNull();
    expect(within(dialog).getByText('1 élément reste à vérifier.')).toBeInTheDocument();
    await userEvent.click(carried);
    await userEvent.click(box(dialog));
    await leave(dialog, 'file.bpmn');
    expect(asked('file.bpmn')).toBe(true);
  });

  it('the PowerPoint has its box greyed while the slides are made', async () => {
    const { dialog } = await chosen('file.pptx', notedMap());
    if (dialog === null) throw new Error('No dialog.');
    await userEvent.click(box(dialog));
    await leave(dialog, 'file.pptx');
    expect(asked('file.pptx')).toBe(true);
    expect(box(dialog)).toBeDisabled();
  });
});

describe('the PNG, the PDF, the workbook and the Markdown of the map', () => {
  it.each(AT_ONCE)('%s: nothing to choose nor to say, the export leaves at once as in the 3.5; Cancel leaves without one', async (entry) => {
    const { editor } = await chosen(entry, sampleMap());
    expect(vi.mocked(exportMap).mock.calls).toEqual([[editor, entry.slice(5)]]);
    vi.mocked(exportMap).mockClear();
    act(() => { editor.floating.getState().open({ kind: 'export-image', format: entry === 'file.png' ? 'png' : entry === 'file.pdf' ? 'pdf' : entry === 'file.xlsx' ? 'xlsx' : 'md' }); });
    await userEvent.click(within(screen.getByRole('dialog', { name: TITLES[entry] })).getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(exportMap).not.toHaveBeenCalled();
  });
});

describe('« N éléments restent à vérifier »', () => {
  it.each(SINGLE)('%s: said to the facilitator, in the way of nothing; the notes hidden are not counted', async (entry) => {
    const { dialog } = await chosen(entry, reviewedMap());
    if (dialog === null) throw new Error('No dialog.');
    expect(within(dialog).getByText('4 éléments restent à vérifier.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).toBeNull();
    await userEvent.click(box(dialog));
    expect(within(dialog).getByText('3 éléments restent à vérifier.')).toBeInTheDocument();
    const names = within(dialog).getAllByRole('button').map((button) => button.textContent);
    expect(names.filter((name) => /vérifi/i.test(name))).toEqual([]);
    await leave(dialog, entry);
    expect(left()).toBe(1);
  });

  it('the project PDF says it of the map shown, the only one read; one mark in the singular, in the three languages', async () => {
    const map = sampleMap();
    const { dialog } = await chosen('file.project-pdf', { ...map, steps: map.steps.map((step) => ({ ...step, needs_review: step.id === 's2' })) });
    if (dialog === null) throw new Error('No dialog.');
    expect(within(dialog).getByText('Sur la carte affichée, 1 élément reste à vérifier.')).toBeInTheDocument();
    await act(() => i18next.changeLanguage('en'));
    expect(within(dialog).getByText('1 item still to check on the map shown.')).toBeInTheDocument();
    await act(() => i18next.changeLanguage('ja'));
    expect(within(dialog).getByText('表示中のマップに、要確認の項目が 1 件残っています。')).toBeInTheDocument();
  });

  it.each(['reader', 'contributor'] as const)('nothing of it for a %s: the PNG of a map with marks and no note leaves at once', async (role) => {
    const { dialog } = await chosen('file.svg', reviewedMap({ rights: { structure: false, role } }));
    if (dialog === null) throw new Error('No dialog.');
    // The strip of the map says the marks to every role; the dialog of the export says nothing of them to who cannot lift one.
    expect(within(dialog).queryByText(new RegExp('à vérifier'))).toBeNull();
    act(() => { screen.getByTestId('export-svg-cancel').click(); });
    document.body.replaceChildren();
    const png = await chosen('file.png', reviewedMap({ rights: { structure: false, role }, notes: [] }));
    expect(png.dialog).toBeNull();
    expect(exportMap).toHaveBeenCalledTimes(1);
  });

  it('a map with nothing left to check says nothing', async () => {
    const { dialog } = await chosen('file.svg', notedMap());
    expect(dialog).not.toBeNull();
    expect(screen.queryByText(/à vérifier/)).toBeNull();
  });
});

describe('a refusal of the host in the box of the project PDF', () => {
  it('is said there as an alert, in its words, and the button is given back', async () => {
    const { dialog } = await chosen('file.project-pdf', notedMap());
    if (dialog === null) throw new Error('No dialog.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Créer le PDF' }));
    act(() => { end({ kind: 'failed', message: 'Projet introuvable.' }); });
    await waitFor(() => { expect(within(dialog).getByRole('alert')).toHaveTextContent('Projet introuvable.'); });
    expect(within(dialog).getByRole('button', { name: 'Créer le PDF' })).toBeEnabled();
    expect(box(dialog)).toBeEnabled();
  });
});
