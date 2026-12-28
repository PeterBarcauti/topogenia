// codeTyping.test.tsx
// The nine fields of a project code through one hook, useCodeTyping (decision 153, points 3 to 5): a conversion shows what it composes, without limit, and is filtered at its end; the line of the letters A to Z after a typing that brings no letter, the field empty or not, never after erasing; no length limit; French and English typing unchanged, key by key; a deletion confirmed by its code typed in full width; a composition in the code of a new project counts as a typing. Japanese, Chinese and Korean compositions simulated.

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import type { Schema } from '../../../api/client.ts';
import { App } from '../../../app/App.tsx';
import capture from '../../../shared/i18n/fragments/36-lot13-t30.fr.json';
import { i18next, PACKAGE_EXTENSION } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { PMAP_FORMAT } from '../../../shared/pmap.ts';
import { PROCESS as CAPTURE_ANSWER } from '../../../test/captureAnswers.ts';
import { callsTo, fakeApi, type FakeRoutes } from '../../../test/fakeApi.ts';
import { ACH_PROJECT_ID, BEFORE_WORKSHOP } from '../../../test/milestones.ts';
import { fakeSource, profileOf } from '../../../test/profiles.ts';
import { DeleteProjectDialog } from '../../home/DeleteProjectDialog.tsx';
import type { ProjectItem } from '../../home/focus.ts';
import { OpenMilestoneDialog } from '../../milestones/list/OpenMilestoneDialog.tsx';
import { ImportPackageDialog } from '../package/ImportPackageDialog.tsx';
import { CODE_PROPOSAL_DELAY_MS } from '../useCodeProposal.ts';
import { CaptureDialog } from './CaptureDialog.tsx';
import { CollectionDialog } from './CollectionDialog.tsx';
import { DuplicateDialog } from './DuplicateDialog.tsx';
import { OpenPmapDialog } from './OpenPmapDialog.tsx';
import { PROJECT_CODE } from './pmapText.ts';
import { TargetStateDialog } from './TargetStateDialog.tsx';

/** A field of a project code on the screen: its input, and the button its code makes ready or not. */
interface Shown {
  readonly input: HTMLInputElement;
  readonly confirm: () => HTMLButtonElement;
}

interface CodeField {
  readonly name: string;
  readonly open: () => Promise<Shown>;
  /** Whether a code makes the button of the field ready. */
  readonly valid: (code: string) => boolean;
  /** The confirmation of a deletion put in capitals and kept every sign before 3.6: only its letters are compared with 3.5. */
  readonly signsKeptIn35?: true;
}

const textbox = (name: string) => screen.getByRole<HTMLInputElement>('textbox', { name });
const button = (name: string) => () => screen.getByRole<HTMLButtonElement>('button', { name });
const valid = (code: string) => PROJECT_CODE.test(code);

/** Draws a dialog and finds its field of code and its button. */
async function shown(element: ReactElement, label: string, confirm: string): Promise<Shown> {
  render(<KeyboardProvider>{element}</KeyboardProvider>);
  return { input: await screen.findByRole<HTMLInputElement>('textbox', { name: label }), confirm: button(confirm) };
}

const NO_PROPOSAL: FakeRoutes = { 'POST /api/projects/code-proposal': { json: { code: null } } };

/** The creation of a project, for an administrator, as the application shows it. */
async function startNewProject(routes: FakeRoutes) {
  window.history.replaceState(null, '', '/projects/new');
  const sent = fakeApi(routes);
  render(<App source={fakeSource([profileOf({ is_admin: true })]).source} />);
  await screen.findByRole('textbox', { name: 'Code court' });
  return sent;
}

/** A new project named, the host asked and without proposal: « Créer le projet » waits for the code alone. */
async function openNewProject(): Promise<Shown> {
  const sent = await startNewProject(NO_PROPOSAL);
  fireEvent.change(textbox('Nom en français'), { target: { value: 'Visites' } });
  await waitFor(() => { expect(callsTo(sent, 'POST', '/api/projects/code-proposal')).toHaveLength(1); });
  return { input: textbox('Code court'), confirm: button('Créer le projet') };
}

/** A .pmap pasted with the name of its project and no code: « Ouvrir » waits for the code. */
async function openPmap(): Promise<Shown> {
  const content = JSON.stringify({ format: PMAP_FORMAT, version: '1.1', project: { name: 'Visites' }, maps: [] });
  const found = await shown(<OpenPmapDialog onClose={vi.fn()} />, 'Code court', 'Ouvrir');
  fireEvent.change(textbox('Ou coller son contenu ici, par exemple la réponse d’une IA :'), { target: { value: content } });
  return found;
}

/** The answer to a whiteboard capture pasted, with the name of its project and no code: « Créer le projet » waits for the code (task 13.30). */
async function openCapture(): Promise<Shown> {
  const found = await shown(<CaptureDialog onClose={vi.fn()} />, 'Code court', 'Créer le projet');
  fireEvent.change(textbox('Réponse de l’IA :'), { target: { value: JSON.stringify(CAPTURE_ANSWER) } });
  return found;
}

const PACKAGE_TAKEN: Schema<'ImportPreview'> = {
  package_code: 'VIS', project_code: 'VIS', code_state: 'taken', with_people: true,
  counts: { maps: 2, lanes: 3, steps: 9, flows: 8, sheets: 4, documents: 5, pain_points: 1, translations: 6 },
  unknown_logins: [], members: 3, settlement: { importer_added: false, released_lanes: 0, released_steps: 0 }, trash_code: null,
};

/** A package whose code is taken: the field of the new code appears. */
async function openPackage(): Promise<Shown> {
  fakeApi({ 'POST /api/projects/import/preview': { json: PACKAGE_TAKEN } });
  render(<KeyboardProvider><ImportPackageDialog onClose={vi.fn()} /></KeyboardProvider>);
  await userEvent.upload(screen.getByTestId('import-package-file'), new File([new Uint8Array([80, 75, 3, 4])], `visites${PACKAGE_EXTENSION}`));
  await userEvent.click(screen.getByRole('button', { name: 'Vérifier le paquet' }));
  return { input: await screen.findByRole<HTMLInputElement>('textbox', { name: 'Code du nouveau projet' }), confirm: button('Vérifier le paquet') };
}

const PROCESS: Schema<'CollectionProcessPreview'> = {
  index: 0, name: 'Achats', language: 'fr', file_code: null, proposed_code: null, description: null,
  counts: { maps: 1, lanes: 1, steps: 1, flows: 0, sheets: 0 }, uncertainties: [], remote_locations: 0, faults: [], content: '{}',
};

/** A collection of one process without code proposed. */
async function openCollection(): Promise<Shown> {
  fakeApi({ 'POST /api/projects/import-collection/preview': { json: { name: 'Achats', description: null, processes: [PROCESS] } } });
  const envelope = `{ "format": "${PMAP_FORMAT}-collection", "version": "1.0", "name": "Achats", "processes": [] }`;
  return shown(<CollectionDialog content={envelope} onClose={vi.fn()} />, 'Code court (Achats)', 'Créer les projets');
}

const PROJECT: ProjectItem = {
  id: 'p-vis', code: 'VIS', name: 'Visites', source_language: 'fr', name_translations: {}, description: null, classification: 'internal', root_map_id: 'm-vis', role: 'facilitator',
  step_count: 0, map_count: 1,
};

const deletion = () => shown(<DeleteProjectDialog project={PROJECT} name="Visites" retentionDays={30} onDeleted={vi.fn()} onClose={vi.fn()} />,
  'Pour confirmer, saisir le code du projet : VIS', 'Mettre à la corbeille');

/** The nine fields of a project code (decision 153, point 3). */
const FIELDS: readonly CodeField[] = [
  { name: 'new project', open: openNewProject, valid },
  { name: 'duplication', open: () => shown(<DuplicateDialog projectId="p-vis" sourceName="Visites" onClose={vi.fn()} />, 'Code court', 'Dupliquer'), valid },
  { name: 'opening of a .pmap', open: openPmap, valid },
  { name: 'target state', open: () => shown(<TargetStateDialog projectId="p-vis" sourceName="Visites" onClose={vi.fn()} />, 'Code court', 'Créer'), valid },
  { name: 'milestone opened', open: () => shown(<OpenMilestoneDialog projectId={ACH_PROJECT_ID} milestone={BEFORE_WORKSHOP} onClose={vi.fn()} />, 'Code court', 'Ouvrir'), valid },
  { name: 'import of a package', open: openPackage, valid },
  { name: 'collection', open: openCollection, valid },
  { name: 'whiteboard capture', open: openCapture, valid },
  { name: 'confirmation of a deletion', open: deletion, valid: (code) => code === 'VIS', signsKeptIn35: true },
];

/** The value the browser writes in the field without telling React: a composition that ends before its last input. */
const written = (input: HTMLInputElement, text: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, text);
};

type Ending = 'input-then-end' | 'end-then-input';

/**
 * A composition typed after what the field holds: its start, one input for each state of the text composed, then its
 * end, the last input before it (Chromium, Firefox) or after it (WebKit). Gives what the field shows at each input.
 */
function compose(input: HTMLInputElement, states: readonly string[], ending: Ending = 'input-then-end'): string[] {
  const held = input.value;
  const last = `${held}${states.at(-1) ?? ''}`;
  const seen: string[] = [];
  fireEvent.compositionStart(input);
  for (const state of ending === 'input-then-end' ? states : states.slice(0, -1)) {
    fireEvent.change(input, { target: { value: `${held}${state}` } });
    seen.push(input.value);
  }
  if (ending === 'end-then-input') written(input, last);
  fireEvent.compositionEnd(input, { data: states.at(-1) ?? '' });
  if (ending === 'end-then-input') fireEvent.change(input, { target: { value: last } });
  return seen;
}

/** Compositions state by state: the Japanese method measured (report ime-reel of lot 0, line 70), Chinese and Korean simulated. */
const KANA = ['ｋ', 'か', 'かい', 'かいｚ', 'かいぜ', 'かいぜん'];
const KANA_LONG = [...KANA, 'かいぜんｋ', 'かいぜんか', 'かいぜんかｔ', 'かいぜんかつ', 'かいぜんかつｄ', 'かいぜんかつど', 'かいぜんかつどう'];
const F9 = ['ｋ', 'か', 'かい', 'かいｚ', 'かいぜ', 'かいぜｎ', 'かいぜん', 'ｋａｉｚｅｎｎ'];
const SHIFT = ['Ｋ', 'Ｋａ', 'Ｋａｉ', 'Ｋａｉｚ', 'Ｋａｉｚｅ', 'Ｋａｉｚｅｎ'];
const PINYIN_KEPT = ['k', 'ka', 'kai', 'kaiz', 'kaize', 'kaizen'];
const CHINESE = ['g', 'ga', 'gai', 'gais', 'gaish', 'gaisha', 'gaishan', '改善'];
const KOREAN = ['ㄱ', '개', '갯', '개서', '개선'];

/** The time of a walk of some twenty typings key by key, the screen of a new project drawn whole. */
const LONG_WALK_MS = 40_000;

/** The texts tied to a field for a screen reader, among those shown. */
const described = (input: HTMLElement): string[] => (input.getAttribute('aria-describedby') ?? '').split(' ').filter((id) => id !== '')
  .map((id) => document.getElementById(id)).filter((node): node is HTMLElement => node !== null && !node.hidden).map((node) => node.textContent);

/** Whether the line « Un code ne garde que les lettres A à Z. » is shown under the field and tied to it. */
const lineShown = (input: HTMLElement): boolean => described(input).includes(i18next.t('project.code_letters'));

beforeAll(() => {
  // The texts of the capture wait in their fragment for the merge into the language files (task 13.31).
  i18next.addResourceBundle('fr', 'translation', capture, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('a conversion in a field of a project code (decision 153, points 3 and 4)', () => {
  it.each(FIELDS)('$name: a conversion shows what it composes, the limit lifted, and is filtered at its end', async ({ open }) => {
    const { input } = await open();
    const runs: [readonly string[], Ending, string][] = [
      [KANA_LONG, 'input-then-end', ''], [F9, 'end-then-input', 'KAIZEN'], [SHIFT, 'input-then-end', 'KAIZEN'],
      [PINYIN_KEPT, 'end-then-input', 'KAIZEN'], [CHINESE, 'input-then-end', ''], [KOREAN, 'end-then-input', ''],
    ];
    for (const [states, ending, code] of runs) {
      fireEvent.change(input, { target: { value: '' } });
      const seen = compose(input, states, ending);
      expect([states.at(-1), seen, input.value]).toEqual([states.at(-1), ending === 'input-then-end' ? states : states.slice(0, -1), code]);
    }
  });

  it.each(FIELDS)('$name: no code field carries a length limit that would cut a confirmed text', async ({ open }) => {
    const { input } = await open();
    expect(input).not.toHaveAttribute('maxlength');
    // Seven characters pasted, a full width hyphen among them: a limit of six before the filter would leave KAIZE.
    await userEvent.click(input);
    await userEvent.paste('Ｋａ－ｉｚｅｎ');
    const pasted = input.value;
    fireEvent.change(input, { target: { value: '' } });
    compose(input, F9);
    expect([pasted, input.value]).toEqual(['KAIZEN', 'KAIZEN']);
  });
});

describe('the line of the letters A to Z (decision 153, point 5)', () => {
  // A blank alone has its own test below. Erasing is not a typing: it leaves the line as it was, shown or not.
  it.each(FIELDS)('$name: a typing that adds a character other than a blank without a letter A to Z shows the line of the letters A to Z, the field empty or not; erasing never shows it; a typing that keeps a letter hides it', async ({ open }) => {
    const { input } = await open();
    const seen: [string, string, boolean][] = [];
    const note = (step: string) => { seen.push([step, input.value, lineShown(input)]); };
    note('opened');
    compose(input, KANA); note('kana on an empty field');
    await userEvent.type(input, 'proc'); note('proc');
    compose(input, KANA); note('kana on PROC');
    await userEvent.type(input, 'a'); note('a');
    compose(input, CHINESE); note('Chinese on PROCA');
    await userEvent.type(input, 'b{Backspace}'); note('b then Backspace');
    await userEvent.type(input, '{Backspace}'); note('Backspace on PROCA');
    await userEvent.type(input, '{Backspace}'); note('Backspace on PROC');
    await userEvent.type(input, '2026'); note('2026');
    await userEvent.type(input, '{Backspace}'); note('Backspace after 2026');
    await userEvent.type(input, 'ok'); note('ok');
    await userEvent.type(input, '-'); note('a dash');
    await userEvent.type(input, 'x'); note('x');
    await userEvent.clear(input); note('erased');
    await userEvent.type(input, 'ka'); note('ka');
    compose(input, KANA); note('kana on KA');
    await userEvent.type(input, 's'); note('s');
    compose(input, KOREAN); note('Korean on KAS');
    expect(seen).toEqual([
      ['opened', '', false], ['kana on an empty field', '', true], ['proc', 'PROC', false], ['kana on PROC', 'PROC', true],
      ['a', 'PROCA', false], ['Chinese on PROCA', 'PROCA', true], ['b then Backspace', 'PROCA', false], ['Backspace on PROCA', 'PROC', false],
      ['Backspace on PROC', 'PRO', false], ['2026', 'PRO', true], ['Backspace after 2026', 'PR', true], ['ok', 'PROK', false],
      ['a dash', 'PROK', true], ['x', 'PROKX', false],
      ['erased', '', false], ['ka', 'KA', false], ['kana on KA', 'KA', true], ['s', 'KAS', false], ['Korean on KAS', 'KAS', true],
    ]);
  }, LONG_WALK_MS);

  it.each(FIELDS)('$name: a blank alone brings no letter A to Z and shows the line too, a space or the blank of a method', async ({ open }) => {
    const { input } = await open();
    await userEvent.type(input, ' ');
    const space = [input.value, lineShown(input)];
    await userEvent.type(input, 'a');
    const letter = [input.value, lineShown(input)];
    compose(input, ['\u3000']);
    expect([space, letter, [input.value, lineShown(input)]]).toEqual([['', true], ['A', false], ['A', true]]);
  });
});

describe('who types without a conversion (decision 153, point 3)', () => {
  it.each(FIELDS)('$name: French and English typing is unchanged', async ({ open, valid: ready, signsKeptIn35 }) => {
    const { input, confirm } = await open();
    const seen: [string, string, boolean][] = [];
    const note = (step: string) => { seen.push([step, input.value, confirm().disabled]); };
    const expected: [string, string, boolean][] = [];
    const expect35 = (step: string, code: string) => { expected.push([step, code, !ready(code)]); };
    for (const [index, key] of ['v', 'i', 's', 'a', 'c', 'h'].entries()) {
      await userEvent.type(input, key);
      note(key);
      expect35(key, 'VISACH'.slice(0, index + 1));
    }
    // A full code takes no more letter, at its end or inside it, as the limit of six letters did; a selection typed over is replaced.
    await userEvent.type(input, 'x'); note('x at the end');
    await userEvent.type(input, 'z', { initialSelectionStart: 2, initialSelectionEnd: 2 }); note('z inside');
    await userEvent.type(input, 'v', { initialSelectionStart: 0, initialSelectionEnd: 6 }); note('v over all');
    await userEvent.type(input, 'is'); note('is');
    expect35('x at the end', 'VISACH'); expect35('z inside', 'VISACH'); expect35('v over all', 'V'); expect35('is', 'VIS');
    if (signsKeptIn35 === undefined) {
      // The signs a code does not keep, the dead key of French included (« ê » comes as one input under Windows).
      for (const key of ['-', '2', ' ']) {
        await userEvent.type(input, key);
        note(key);
        expect35(key, 'VIS');
      }
      fireEvent.change(input, { target: { value: 'VISê' } }); note('ê');
      await userEvent.type(input, 'a'); note('a');
      expect35('ê', 'VIS'); expect35('a', 'VISA');
    }
    expect(seen).toEqual(expected);
  }, LONG_WALK_MS);
});

describe('the confirmation of a deletion (decision 153, point 3)', () => {
  it('a deletion is confirmed by its code typed in full width', async () => {
    const sent = fakeApi({ 'GET /api/projects/p-vis': { json: { version: 7 } }, 'DELETE /api/projects/p-vis': { json: null, status: 204 } });
    const { input, confirm } = await deletion();
    // Shift held on each letter: the method types the capitals in full width; F9 after the kana: small letters in full width.
    const capitals = compose(input, ['Ｖ', 'ＶＩ', 'ＶＩＳ']);
    const typedCapitals = [input.value, confirm().disabled];
    await userEvent.clear(input);
    compose(input, ['ｖ', 'ゔぃ', 'ゔぃｓ', 'ｖｉｓ'], 'end-then-input');
    expect([capitals, typedCapitals, input.value, confirm().disabled]).toEqual([['Ｖ', 'ＶＩ', 'ＶＩＳ'], ['VIS', false], 'VIS', false]);
    await userEvent.click(confirm());
    await waitFor(() => { expect(callsTo(sent, 'DELETE', '/api/projects/p-vis')).toHaveLength(1); });
    expect(callsTo(sent, 'DELETE', '/api/projects/p-vis')[0]?.query.get('confirmation')).toBe('VIS');
  });

  it('a sign typed that a code never holds is left out, as in the seven other fields, and the line says why', async () => {
    const { input, confirm } = await deletion();
    await userEvent.type(input, 'vis-');
    expect([input.value, lineShown(input), confirm().disabled]).toEqual(['VIS', true, false]);
  });
});

describe('the code of a new project and its proposal (decision 153, point 3; decision 137)', () => {
  it('kana confirmed on a code proposed show the line, and the code stays the one proposed', async () => {
    await startNewProject({ 'POST /api/projects/code-proposal': { json: { code: 'PROC' } } });
    const code = textbox('Code court');
    fireEvent.change(textbox('Nom en français'), { target: { value: '発注' } });
    await waitFor(() => { expect(code).toHaveValue('PROC'); });
    expect(code).toHaveAccessibleDescription('Proposé d’après le nom.');
    compose(code, KANA);
    expect([code.value, lineShown(code)]).toEqual(['PROC', true]);
  });

  it('a composition begun before the proposal counts as a typing: the proposal waiting never replaces what is composed', async () => {
    const sent = await startNewProject({ 'POST /api/projects/code-proposal': { json: { code: 'PROC' } } });
    const code = textbox('Code court');
    fireEvent.change(textbox('Nom en français'), { target: { value: '受注' } });
    fireEvent.compositionStart(code);
    fireEvent.change(code, { target: { value: 'か' } });
    await new Promise((resolve) => setTimeout(resolve, CODE_PROPOSAL_DELAY_MS + 200));
    expect([code.value, callsTo(sent, 'POST', '/api/projects/code-proposal')]).toEqual(['か', []]);
    fireEvent.compositionEnd(code, { data: 'か' });
    expect([code.value, lineShown(code)]).toEqual(['', true]);
  });
});
