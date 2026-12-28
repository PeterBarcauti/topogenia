// openSource.test.tsx
// The file kept by the dialogs of the opening and of the insertion (plan III.C, C1 and C2): the list « Codage » when the automatic reading is not UTF-8, a refusal included, and at an insertion, never for a .pmap; the language of the content preselected and said, chosen, or declared by the file and fixed, none for a .pmap that declares none; the conversion read again on a change; a file chosen or a hand edit that replaces the file kept at once; a refused table that empties the text; the configured languages read without the provider, and once the profile arrives; a table inserted in the origin language of its host map.

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../../../api/client.ts';
import { ProfileProvider } from '../../../app/profile/ProfileProvider.tsx';
import type { Profile } from '../../../app/profile/profileStore.ts';
import t15en from '../../../shared/i18n/fragments/36-lot2-t15.en.json';
import t15fr from '../../../shared/i18n/fragments/36-lot2-t15.fr.json';
import t15ja from '../../../shared/i18n/fragments/36-lot2-t15.ja.json';
import { i18next, loadLanguage, type Translate } from '../../../shared/i18n/i18n.ts';
import { languageValue } from '../../../shared/i18n/languageData.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { memoryStorage, renderMapScreen, sourceOf } from '../../../test/editor.tsx';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { chooseFileEntry } from '../../../test/fileMenu.ts';
import { laneOf, MAP_ID, sampleMap } from '../../../test/maps.ts';
import { fakeSource, profileOf } from '../../../test/profiles.ts';
import { createMapEditor } from '../../map/state/editor.ts';
import { pmapOfFile } from './fileConversion.ts';
import { mermaidToPmap } from './mermaidImport.ts';
import { OpenPmapDialog } from './OpenPmapDialog.tsx';
import { copyMetadata } from './svgCopy.ts';
import { tableToPmap } from './tableImport.ts';
import { csvRows } from './tableRead.ts';
import { useOpenSource } from './useOpenSource.ts';

// The reading of a file, followed: what the dialog gives it (registry of the second reader, packet 371).
vi.mock('./fileConversion.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./fileConversion.ts')>();
  return { ...real, pmapOfFile: vi.fn(real.pmapOfFile) };
});

const t: Translate = (key, options) => i18next.t(key, options);

interface Pmap {
  readonly project: { readonly name: string; readonly language?: string };
  readonly map: { readonly lanes: readonly { name: string }[]; readonly steps: readonly { label: string; type?: string }[] };
}

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index);

/** The bytes of a text in Shift_JIS, by the decoder read backwards: every pair of bytes it reads, the first reading of each character kept; ASCII as is. */
function shiftJis(text: string): Uint8Array<ArrayBuffer> {
  const decoder = new TextDecoder('shift_jis');
  const codes = new Map<string, number[]>();
  for (const lead of [...range(0x81, 0x9f), ...range(0xe0, 0xfc)]) {
    for (const trail of range(0x40, 0xfc)) {
      const char = decoder.decode(new Uint8Array([lead, trail]));
      if (char.length === 1 && char !== '\uFFFD' && !codes.has(char)) codes.set(char, [lead, trail]);
    }
  }
  return new Uint8Array(Array.from(text, (char) => (char.charCodeAt(0) < 0x80 ? [char.charCodeAt(0)] : codes.get(char) ?? [])).flat());
}

/** The bytes of a French text in Windows-1252, as Excel writes a CSV in Western Europe: its letters are those of Latin-1. */
const western = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(Array.from(text, (char) => char.charCodeAt(0)));

/** The bytes of a text in UTF-16, its mark first, in an order: the Unicode text of Excel. */
const unicodeText = (text: string, little = true): Uint8Array<ArrayBuffer> =>
  new Uint8Array([...(little ? [0xff, 0xfe] : [0xfe, 0xff]), ...Array.from(text, (char) => char.charCodeAt(0)).flatMap((unit) => (little ? [unit & 0xff, unit >> 8] : [unit >> 8, unit & 0xff]))]);

/** A Japanese inventory of tasks: its headers are aliases of the Japanese (`No.`, `業務名`, `係名`). */
const INVENTORY = 'No.;業務名;係名\n1;貸出受付;L1\n2;書類確認;L1\n';

/** A table read English, whose types are Japanese: read without them, it gives them back once Japanese is chosen (plan C2). */
const MIXED = 'Code;Step;Type;Next\n1;貸出受付;開始;2\n2;確認;判断;3\n3;押印;待ち;\n';

const PMAP_JA = JSON.stringify({ format: 'pmap', version: '1.1', project: { code: 'VIS', name: '休暇申請', language: 'ja' }, maps: [] });

/** The same file, which declares no language. */
const PMAP_NONE = PMAP_JA.replace(',"language":"ja"', '');

/** The dialog of the opening; with the provider of the profile when a configuration is given, read before anything is chosen. */
async function openDialog(languages?: string[]) {
  const dialog = <KeyboardProvider><OpenPmapDialog onClose={vi.fn()} /></KeyboardProvider>;
  const shown = render(languages === undefined ? dialog : <ProfileProvider source={fakeSource([profileOf({ languages })]).source}>{dialog}</ProfileProvider>);
  await act(async () => {
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  });
  return shown;
}

const choose = async (file: File) => {
  await userEvent.setup({ applyAccept: false }).upload(screen.getByTestId('open-pmap-file'), file);
};
const area = () => screen.getByTestId<HTMLTextAreaElement>('open-pmap-content');
const filled = async () => {
  await waitFor(() => { expect(area().value).not.toBe(''); });
};
const pmapShown = () => JSON.parse(area().value) as Pmap;
const typesOf = (pmap: Pmap) => pmap.map.steps.map((step) => step.type ?? 'task');
const list = (testId: string) => screen.getByTestId<HTMLSelectElement>(testId);
const chosenText = (testId: string) => list(testId).selectedOptions[0]?.textContent;
const offered = (testId: string) => [...list(testId).options].map((option) => option.value);

const PREVIEW = `POST /api/maps/${MAP_ID}/insert-pmap/preview`;
const preview = (): Schema<'PmapInsertionPreview'> => ({
  project_code: null, project_name: 'pret', language: 'ja', maps: 1, lanes: 2, steps: 3, flows: 2, sheets: 0, depth: 1, room: 11,
  uncertainties: [], remote_locations: 0, dropped_languages: [], shared_tools: [], label: 'pret', structure_version: 7,
});

/** The dialog of the insertion, opened from the File menu of a map shown by an editor of a facilitator. */
async function insertion(map: Schema<'MapView'>) {
  const editor = createMapEditor({ source: sourceOf(map), storage: memoryStorage(), notify: () => undefined });
  renderMapScreen({ mapId: MAP_ID, editor });
  await screen.findByTestId('map-canvas');
  act(() => {
    editor.floating.getState().open({ kind: 'menu', target: { kind: 'file' }, at: { x: 10, y: 40 } });
  });
  await chooseFileEntry('file.insert');
  return screen.getByRole('dialog', { name: 'Insérer un fichier comme étape détaillée' });
}

beforeAll(async () => {
  // The texts of the task, as the language files will carry them once its fragments are merged; English and Japanese read first, which a later reading keeps.
  await loadLanguage('en');
  await loadLanguage('ja');
  for (const [language, fragment] of [['fr', t15fr], ['en', t15en], ['ja', t15ja]] as const) i18next.addResourceBundle(language, 'translation', fragment, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  vi.mocked(pmapOfFile).mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the list « Codage » of a file of text (plan III.C, C1)', () => {
  it('a Shift_JIS CSV refused is corrected by the encoding list and opens', async () => {
    await openDialog();
    await choose(new File([shiftJis('No.,業務名,係名\r\n1,休暇申請,L1\r\n2,書類確認,L1\r\n')], 'conges.csv'));
    // Read in the encoding of the French interface, its headers are not recognised: refused, the list offered with the automatic choice.
    expect(await screen.findByRole('alert')).toHaveTextContent('Aucun tableau reconnu');
    expect([area().value, list('open-pmap-encoding').value, chosenText('open-pmap-encoding')]).toEqual(['', '', 'windows-1252 (choix automatique)']);
    expect(offered('open-pmap-encoding').slice(0, 4)).toEqual(['', 'utf-8', 'utf-16le', 'utf-16be']);
    expect(offered('open-pmap-encoding')).toEqual(expect.arrayContaining(['shift_jis', 'gb18030', 'windows-1252']));
    await userEvent.selectOptions(list('open-pmap-encoding'), 'shift_jis');
    await filled();
    expect([pmapShown().map.steps.map((step) => step.label), pmapShown().project.language, screen.queryByRole('alert')]).toEqual([['休暇申請', '書類確認'], 'ja', null]);
    expect([list('open-pmap-encoding').value, list('open-pmap-language').value]).toEqual(['shift_jis', 'ja']);
  });

  it('an accented Windows CSV under a French interface shows the list with Windows-1252 chosen and opens', async () => {
    await openDialog();
    await choose(new File([western('ID;Étape;Couloir;Suivant\n1;Saisir la demande de congés;Employé;2\n2;Vérifier le solde;Équipe;\n')], 'conges.csv'));
    await filled();
    expect([list('open-pmap-encoding').value, chosenText('open-pmap-encoding'), pmapShown().map.steps.map((step) => step.label)])
      .toEqual(['', 'windows-1252 (choix automatique)', ['Saisir la demande de congés', 'Vérifier le solde']]);
    expect(screen.getByText('Fichier hors UTF-8 : si le texte montré est faux, choisissez son codage.')).toBeInTheDocument();
  });

  it('a Unicode text of Excel shows the list with the order of its mark chosen', async () => {
    const text = 'ID\tÉtape\tCouloir\tSuivant\r\n1\tCommander les fournitures\tDemandeur\t2\r\n2\t発注\t审批\t\r\n';
    for (const [little, order] of [[true, 'utf-16le'], [false, 'utf-16be']] as const) {
      const shown = await openDialog();
      await choose(new File([unicodeText(text, little)], 'fournitures.txt'));
      await filled();
      expect([order, chosenText('open-pmap-encoding'), pmapShown().map.steps.map((step) => step.label)]).toEqual([order, `${order} (choix automatique)`, ['Commander les fournitures', '発注']]);
      shown.unmount();
    }
  });

  it('a .pmap offers no list', async () => {
    await openDialog();
    await choose(new File([shiftJis('{"format":"pmap","version":"1.1","project":{"code":"VIS","name":"休暇"},"maps":[]}')], 'visites.pmap', { type: 'application/json' }));
    await filled();
    expect(screen.queryByTestId('open-pmap-encoding')).toBeNull();
  });

  it('a UTF-8 file offers no list and opens under the French and English interfaces as the 3.5 opened it, its language declared', async () => {
    const mark = String.fromCharCode(0xfeff);
    const files = [
      ['ID;Étape;Couloir;Suivant\n1;Saisir la demande;Demandeur;2\n2;Valider;Manager;\n', 'tableau.csv', 'fr'],
      [`${mark}ID;Étape;Couloir;Durée\r\n1;Contrôler;Équipe;12`, 'tableau.csv', 'fr'],
      ['flowchart LR\n  A([Demande]) --> B[Vérifier]\n', 'flux.mmd', null],
    ] as const;
    await loadLanguage('en');
    for (const language of ['fr', 'en']) {
      await i18next.changeLanguage(language);
      for (const [text, name, declared] of files) {
        const shown = await openDialog();
        await choose(new File([text], name));
        await filled();
        const of35 = JSON.parse(name.endsWith('.csv') ? tableToPmap([{ name: 'tableau', rows: csvRows(text.replace(mark, '')) }], 'tableau', t) : mermaidToPmap(text, false, 'flux', t)) as Pmap;
        expect([name, language, screen.queryByTestId('open-pmap-encoding'), pmapShown()]).toEqual([name, language, null, { ...of35, project: { ...of35.project, language: declared ?? language } }]);
        shown.unmount();
      }
    }
  });
});

describe('the list « Codage » at an insertion and on a refusal (plan III.C, C1)', () => {
  it('the list shows at insertion and on a refusal', async () => {
    // A Unicode text cut in the middle of a character: refused with its message, the list shows the order of its mark.
    const shown = await openDialog();
    await choose(new File([new Uint8Array([0xff, 0xfe, 0x49, 0x00, 0x44])], 'coupe.txt'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de lire ce fichier.');
    expect([area().value, chosenText('open-pmap-encoding')]).toEqual(['', 'utf-16le (choix automatique)']);
    shown.unmount();
    // At an insertion, a Windows CSV: the list, read again in the encoding chosen, a refusal said; the automatic choice reads it again.
    fakeApi({ [PREVIEW]: { json: preview() } });
    const dialog = await insertion(sampleMap());
    await userEvent.upload(within(dialog).getByTestId('insert-pmap-file'), new File([western('ID;Étape;Couloir;Suivant\n1;Vérifier le solde;Équipe;\n')], 'conges.csv'));
    const encoding = await within(dialog).findByTestId<HTMLSelectElement>('insert-pmap-encoding');
    expect([encoding.selectedOptions[0]?.textContent, within(dialog).getByTestId<HTMLTextAreaElement>('insert-pmap-content').value]).toEqual(['windows-1252 (choix automatique)', expect.stringContaining('Vérifier le solde')]);
    await userEvent.selectOptions(encoding, 'utf-8');
    expect(await within(dialog).findByTestId('insert-pmap-error')).toHaveTextContent('Impossible de lire ce fichier.');
    await userEvent.selectOptions(encoding, '');
    await waitFor(() => { expect(within(dialog).queryByTestId('insert-pmap-error')).toBeNull(); });
    expect(within(dialog).queryByTestId('insert-pmap-language')).toBeNull();
  });
});

describe('the language of the content (plan III.C, C2)', () => {
  it('the language that recognised the headers is preselected and said, to check on a tie, the interface language for a mixed table', async () => {
    let shown = await openDialog();
    await choose(new File([INVENTORY], 'pret.csv'));
    await filled();
    expect([list('open-pmap-language').value, list('open-pmap-language').disabled, pmapShown().project.language]).toEqual(['ja', false, 'ja']);
    expect(screen.getByText('Reconnue d’après les en-têtes.')).toBeInTheDocument();
    shown.unmount();
    // Czech and Polish tied, the interface neither of them: the first configured, said to check.
    shown = await openDialog();
    await choose(new File([`Kod;Krok;Typ\n1;Przyjęcie;${languageValue('pl', 'map.step_types.decision') ?? ''}\n`], 'krok.csv'));
    await filled();
    expect([list('open-pmap-language').value, screen.getByText('À vérifier : plusieurs langues sont possibles.').tagName]).toEqual(['cs', 'SPAN']);
    shown.unmount();
    // Mixed under a Japanese interface: the interface preselected, said to check.
    await loadLanguage('ja');
    await i18next.changeLanguage('ja');
    await openDialog();
    await choose(new File([MIXED], 'pret.csv'));
    await filled();
    expect([list('open-pmap-language').value, screen.getByText('要確認：表に複数の言語が混在しています。').tagName]).toEqual(['ja', 'SPAN']);
  });

  it('a file that carries its language shows it without letting it change', async () => {
    await openDialog();
    await choose(new File([PMAP_JA], 'conges.pmap', { type: 'application/json' }));
    await filled();
    expect([list('open-pmap-language').value, list('open-pmap-language').disabled, area().value]).toEqual(['ja', true, PMAP_JA]);
    expect(screen.getByText('Langue déclarée par le fichier.')).toBeInTheDocument();
    // Pasted without a language, no list: the host gives it the default language of the installation, which the page does not know (r1, major 1).
    fireEvent.change(area(), { target: { value: PMAP_NONE } });
    expect([screen.queryByTestId('open-pmap-language'), screen.queryByText('Langue déclarée par le fichier.'), area().value]).toEqual([null, null, PMAP_NONE]);
  });

  it('changing the language converts the kept file again; a hand edit forgets it', async () => {
    await openDialog();
    await choose(new File([MIXED], 'pret.csv'));
    await filled();
    expect([list('open-pmap-language').value, typesOf(pmapShown()), pmapShown().project.language]).toEqual(['en', ['task', 'task', 'task'], 'en']);
    expect(screen.getByText('Reconnue d’après les en-têtes.')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Code court' }), 'pret');
    // Japanese chosen: the kept file converted again, its types given back; the preselection not computed again, nor said.
    await userEvent.selectOptions(list('open-pmap-language'), 'ja');
    await waitFor(() => { expect(typesOf(pmapShown())).toEqual(['start', 'decision', 'wait']); });
    expect([pmapShown().project.language, screen.getByRole('textbox', { name: 'Code court' }), screen.queryByText('Reconnue d’après les en-têtes.')]).toEqual(['ja', expect.anything(), null]);
    expect(screen.getByRole('textbox', { name: 'Code court' })).toHaveValue('PRET');
    // A hand edit forgets the file: a language chosen then writes the language alone in the text.
    fireEvent.change(area(), { target: { value: `${area().value} ` } });
    await userEvent.selectOptions(list('open-pmap-language'), 'fr');
    expect([typesOf(pmapShown()), pmapShown().project.language]).toEqual([['start', 'decision', 'wait'], 'fr']);
  });
});

describe('the file kept and the languages configured (plan III.C, C2)', () => {
  it('a refused table empties the text area and replaces the previous file name', async () => {
    await openDialog();
    await choose(new File([PMAP_JA], 'conges.pmap', { type: 'application/json' }));
    await waitFor(() => { expect(list('open-pmap-language')).toBeDisabled(); });
    await choose(new File(['Colonne;Autre\n1;x\n'], 'notes.csv'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Aucun tableau reconnu');
    expect([area().value, screen.queryByText('conges.pmap'), screen.getByText('notes.csv').tagName, list('open-pmap-language').disabled]).toEqual(['', null, 'SPAN', false]);
    expect(screen.getByRole('button', { name: 'Ouvrir' })).toBeDisabled();
  });

  it('the dialog reads the configured languages without the provider', async () => {
    // Without the provider, as seven tests render it: the languages of the extract, the Japanese recognised.
    const alone = await openDialog();
    await choose(new File([INVENTORY], 'pret.csv'));
    await filled();
    expect([list('open-pmap-language').value, offered('open-pmap-language')]).toEqual(['ja', expect.arrayContaining(['fr', 'en', 'ja', 'zh'])]);
    alone.unmount();
    // With the configuration of the profile: Japanese not configured, the interface preselected and said to check, the list bounded to it.
    await openDialog(['fr', 'en']);
    await choose(new File([INVENTORY], 'pret.csv'));
    await filled();
    expect([list('open-pmap-language').value, offered('open-pmap-language'), pmapShown().project.language]).toEqual(['fr', ['fr', 'en'], 'fr']);
    expect(screen.getByText('À vérifier : plusieurs langues sont possibles.')).toBeInTheDocument();
  });

  it('the reading of a file receives the configured languages (registry, packet 371)', async () => {
    await openDialog(['fr', 'en', 'ja']);
    await choose(new File([MIXED], 'pret.csv'));
    await waitFor(() => { expect(list('open-pmap-language')).toHaveValue('en'); });
    expect(vi.mocked(pmapOfFile).mock.calls.map((call) => call[4])).toEqual([{ chosen: 'en', configured: ['fr', 'en', 'ja'] }]);
  });

  it('the file is read again with the language chosen on the second pass (registry, packet 371)', async () => {
    await openDialog(['fr', 'en', 'ja']);
    const file = new File([MIXED], 'pret.csv');
    await choose(file);
    await waitFor(() => { expect(list('open-pmap-language')).toHaveValue('en'); });
    await userEvent.selectOptions(list('open-pmap-language'), 'ja');
    await waitFor(() => { expect(vi.mocked(pmapOfFile)).toHaveBeenCalledTimes(2); });
    expect([vi.mocked(pmapOfFile).mock.calls[1]?.[0], vi.mocked(pmapOfFile).mock.calls[1]?.[4]]).toEqual([file, { chosen: 'ja', configured: ['fr', 'en', 'ja'] }]);
  });

  it('an inserted table without language takes the origin language of the host map', async () => {
    const sent = fakeApi({ [PREVIEW]: { json: preview() } });
    const dialog = await insertion(sampleMap({ source_language: 'ja' }));
    await userEvent.upload(within(dialog).getByTestId('insert-pmap-file'), new File(['Code;Step;担当;Type;Next\n1;貸出受付;L1;開始;2\n2;確認;L2;判断;3\n3;押印;L1;待ち;\n'], 'pret.csv'));
    await waitFor(() => { expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/insert-pmap/preview`)).toHaveLength(1); }, { timeout: 3000 });
    const body = callsTo(sent, 'POST', `/api/maps/${MAP_ID}/insert-pmap/preview`)[0]?.body as { content: string };
    const inserted = JSON.parse(body.content) as Pmap;
    expect([inserted.project.language, inserted.map.lanes.map((lane) => lane.name), typesOf(inserted)]).toEqual(['ja', ['L1', 'L2'], ['start', 'decision', 'wait']]);
    expect([within(dialog).queryByTestId('insert-pmap-encoding'), within(dialog).queryByTestId('insert-pmap-language')]).toEqual([null, null]);
  });
});

/** The next reading of a file held until released: `pmapOfFile` waits, then reads as it would have. */
function heldReading(): () => void {
  let release: () => void = () => undefined;
  const real = vi.mocked(pmapOfFile).getMockImplementation();
  vi.mocked(pmapOfFile).mockImplementationOnce(async (...args) => {
    await new Promise<void>((resolve) => { release = resolve; });
    return real === undefined ? null : real(...args);
  });
  return () => { release(); };
}

/** A SVG of the export that carries the copy of a .pmap. */
const image = (pmap: string) => new File([`<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">${copyMetadata(pmap)}</svg>`], 'conges.svg', { type: 'image/svg+xml' });

const COPY = JSON.stringify({ format: 'pmap', version: '1.2', project: { name: '休暇申請', language: 'ja' }, map: { lanes: [{ id: 'c1', name: 'L1' }], steps: [], flows: [] } });

describe('r1, the language a file declares or not (second reader and audit)', () => {
  it('a .pmap that declares no language shows no list and is sent as it was, under an interface other than the configuration (major 1)', async () => {
    const sent = fakeApi({ 'POST /api/projects/import-pmap': { json: { id: 'p-new', code: 'VIS', root_map_id: 'm-new', maps: 1, lanes: 0, steps: 0, flows: 0, sheets: 0, uncertainties: [], remote_locations: 0 }, status: 201 } });
    await i18next.changeLanguage('ja');
    await openDialog(['fr', 'ja']);
    await choose(new File([PMAP_NONE], 'conges.pmap', { type: 'application/json' }));
    await filled();
    expect(screen.queryByTestId('open-pmap-language')).toBeNull();
    await userEvent.click(screen.getByTestId('open-pmap-confirm'));
    await waitFor(() => { expect(callsTo(sent, 'POST', '/api/projects/import-pmap')).toHaveLength(1); });
    expect((callsTo(sent, 'POST', '/api/projects/import-pmap')[0]?.body as { content: string }).content).toBe(PMAP_NONE);
  });

  it('the copy of a .pmap an image carries keeps the language it declares, at the opening and at an insertion (major 3)', async () => {
    const opened = await openDialog();
    await choose(image(COPY));
    await filled();
    expect([area().value, list('open-pmap-language').value, list('open-pmap-language').disabled, screen.getByText('Langue déclarée par le fichier.').tagName]).toEqual([COPY, 'ja', true, 'SPAN']);
    opened.unmount();
    // A copy that declares none is a .pmap that declares none: no list, nothing written.
    const none = await openDialog();
    await choose(image(COPY.replace(',"language":"ja"', '')));
    await filled();
    expect([area().value, screen.queryByTestId('open-pmap-language')]).toEqual([COPY.replace(',"language":"ja"', ''), null]);
    none.unmount();
    const sent = fakeApi({ [PREVIEW]: { json: preview() } });
    const dialog = await insertion(sampleMap());
    await userEvent.upload(within(dialog).getByTestId('insert-pmap-file'), image(COPY));
    await waitFor(() => { expect(callsTo(sent, 'POST', `/api/maps/${MAP_ID}/insert-pmap/preview`)).toHaveLength(1); }, { timeout: 3000 });
    expect((callsTo(sent, 'POST', `/api/maps/${MAP_ID}/insert-pmap/preview`)[0]?.body as { content: string }).content).toBe(COPY);
  });

  it('a change of encoding reads the headers again, a language chosen by hand dropped (audit)', async () => {
    await openDialog();
    await choose(new File([shiftJis(INVENTORY)], 'pret.csv'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await userEvent.selectOptions(list('open-pmap-language'), 'en');
    await waitFor(() => { expect(vi.mocked(pmapOfFile)).toHaveBeenCalledTimes(2); });
    await userEvent.selectOptions(list('open-pmap-encoding'), 'shift_jis');
    await filled();
    expect([list('open-pmap-language').value, pmapShown().project.language, pmapShown().map.steps.map((step) => step.label)]).toEqual(['ja', 'ja', ['貸出受付', '書類確認']]);
  });

  it('a change of language that changes the name by default asks the code again (second reader)', async () => {
    const sent = fakeApi({ 'POST /api/projects/code-proposal': { json: { code: 'PROC' } } });
    await openDialog();
    await choose(new File([MIXED], ' .csv'));
    await waitFor(() => { expect(callsTo(sent, 'POST', '/api/projects/code-proposal')).toHaveLength(1); });
    await userEvent.selectOptions(list('open-pmap-language'), 'ja');
    await waitFor(() => { expect(callsTo(sent, 'POST', '/api/projects/code-proposal')).toHaveLength(2); });
    expect(callsTo(sent, 'POST', '/api/projects/code-proposal').map((call) => call.body)).toEqual([{ name: 'Imported process' }, { name: 'インポートしたプロセス' }]);
  });
});

describe('r1, the file chosen and the file forgotten at once (second reader)', () => {
  it('a file chosen while another is read becomes the file kept at once: no list reads the first again (major 2)', async () => {
    await openDialog();
    await choose(new File([western('ID;Étape;Couloir;Suivant\n1;Vérifier le solde;Équipe;\n')], 'premier.csv'));
    await waitFor(() => { expect(list('open-pmap-encoding')).toBeInTheDocument(); });
    const release = heldReading();
    await choose(new File([western('ID;Étape;Couloir;Suivant\n1;Clôturer le dossier;Équipe;\n')], 'second.csv'));
    await waitFor(() => { expect(vi.mocked(pmapOfFile)).toHaveBeenCalledTimes(2); });
    expect([screen.queryByTestId('open-pmap-encoding'), screen.queryByTestId('open-pmap-language')]).toEqual([null, null]);
    release();
    await waitFor(() => { expect(pmapShown().map.steps.map((step) => step.label)).toEqual(['Clôturer le dossier']); });
    expect([list('open-pmap-encoding').value, screen.getByText('second.csv').tagName]).toEqual(['', 'SPAN']);
  });

  it('a file chosen empties the text at once: neither « Ouvrir » nor « Insérer » sends the file chosen before (minor 3)', async () => {
    const opened = await openDialog();
    await choose(new File([PMAP_JA], 'conges.pmap', { type: 'application/json' }));
    await waitFor(() => { expect(screen.getByTestId('open-pmap-confirm')).toBeEnabled(); });
    const release = heldReading();
    await choose(new File(['ID;Étape;Couloir;Suivant\n1;Saisir;Équipe;\n'], 'tableau.csv'));
    expect(area().value).toBe('');
    expect(screen.getByTestId('open-pmap-confirm')).toBeDisabled();
    release();
    await filled();
    opened.unmount();
    fakeApi({ [PREVIEW]: { json: preview() } });
    const dialog = await insertion(sampleMap({ lanes: [laneOf('c1', 0)] }));
    await userEvent.upload(within(dialog).getByTestId('insert-pmap-file'), new File([PMAP_JA], 'conges.pmap', { type: 'application/json' }));
    await waitFor(() => { expect(within(dialog).getByTestId('insert-pmap-confirm')).toBeEnabled(); }, { timeout: 3000 });
    const inserting = heldReading();
    await userEvent.upload(within(dialog).getByTestId('insert-pmap-file'), new File(['ID;Étape;Couloir;Suivant\n1;Saisir;Équipe;\n'], 'tableau.csv'));
    expect(within(dialog).getByTestId<HTMLTextAreaElement>('insert-pmap-content').value).toBe('');
    expect(within(dialog).getByTestId('insert-pmap-confirm')).toBeDisabled();
    inserting();
  });

  it('a hand edit forgets the file at once: a language chosen before the next render writes it in the text edited (minor 2)', async () => {
    await openDialog();
    await choose(new File([MIXED], 'pret.csv'));
    await filled();
    const edited = area().value.replace('"name": "pret"', '"name": "retouche"');
    act(() => {
      fireEvent.change(area(), { target: { value: edited } });
      fireEvent.change(list('open-pmap-language'), { target: { value: 'ja' } });
    });
    await waitFor(() => { expect(pmapShown().project.language).toBe('ja'); });
    expect([pmapShown().project.name, typesOf(pmapShown())]).toEqual(['retouche', ['task', 'task', 'task']]);
  });

  it('the recognition is read again in the configured order once the profile arrives, unless a language was chosen (minor 4)', async () => {
    for (const byHand of [false, true]) {
      let arrive: (profile: Profile) => void = () => undefined;
      const source = { ...fakeSource([]).source, read: () => new Promise<Profile>((resolve) => { arrive = resolve; }) };
      const shown = render(<ProfileProvider source={source}><KeyboardProvider><OpenPmapDialog onClose={vi.fn()} /></KeyboardProvider></ProfileProvider>);
      await choose(new File([INVENTORY], 'pret.csv'));
      await waitFor(() => { expect(list('open-pmap-language')).toHaveValue('ja'); });
      if (byHand) await userEvent.selectOptions(list('open-pmap-language'), 'en');
      await waitFor(() => { expect(list('open-pmap-language')).toHaveValue(byHand ? 'en' : 'ja'); });
      act(() => { arrive(profileOf({ languages: ['fr', 'en'] })); });
      await waitFor(() => { expect([list('open-pmap-language').value, offered('open-pmap-language')]).toEqual([byHand ? 'en' : 'fr', ['fr', 'en']]); });
      expect([byHand, pmapShown().project.language]).toEqual([byHand, byHand ? 'en' : 'fr']);
      shown.unmount();
    }
  });
});

/** The hook alone: a reading, then a forgetting and a choice of language, or a second file and a choice of encoding, in one and the same event. */
function KeptProbe({ first, second }: { first: File; second: File }) {
  const source = useOpenSource({}, () => undefined);
  return (
    <>
      <button type="button" onClick={() => { source.read(first); }}>first</button>
      <button type="button" onClick={() => { source.forget(); source.chooseLanguage('ja'); }}>forget and choose</button>
      <button type="button" onClick={() => { source.read(second); source.chooseEncoding('utf-8'); }}>second and encoding</button>
      <span data-testid="kept">{source.kept?.file.name ?? ''}</span>
    </>
  );
}

describe('r1, the file kept replaced before the next render (second reader)', () => {
  it('a file forgotten or replaced is no longer read again by a choice made in the same event (minor 2, major 2)', async () => {
    const files = { first: new File([western('ID;Étape;Couloir;Suivant\n1;Vérifier le solde;Équipe;\n')], 'premier.csv'), second: new File(['ID;Étape\n1;Clôturer\n'], 'second.csv') };
    render(<KeptProbe {...files} />);
    await userEvent.click(screen.getByRole('button', { name: 'first' }));
    await waitFor(() => { expect(screen.getByTestId('kept')).toHaveTextContent('premier.csv'); });
    await userEvent.click(screen.getByRole('button', { name: 'forget and choose' }));
    expect(screen.getByTestId('kept').textContent).toBe('');
    // A following reading, delivered: the file forgotten was not read again before it, in Japanese or otherwise.
    await userEvent.click(screen.getByRole('button', { name: 'first' }));
    await waitFor(() => { expect(screen.getByTestId('kept')).toHaveTextContent('premier.csv'); });
    expect([vi.mocked(pmapOfFile).mock.calls.length, vi.mocked(pmapOfFile).mock.calls.some((call) => call[4]?.chosen === 'ja')]).toEqual([2, false]);
    await userEvent.click(screen.getByRole('button', { name: 'second and encoding' }));
    await waitFor(() => { expect(screen.getByTestId('kept')).toHaveTextContent('second.csv'); });
    expect(vi.mocked(pmapOfFile).mock.calls.map((call) => call[0].name)).toEqual(['premier.csv', 'premier.csv', 'second.csv']);
  });
});
