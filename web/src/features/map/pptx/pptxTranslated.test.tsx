// pptxTranslated.test.tsx
// The PowerPoint of a French project shown in Japanese, asked from its dialog as a person does (lot 13, 13.28): the pain points in Japanese in what the slides say, or as they were written where they are not translated, each in its language; no mark of a translation; the names of the documents translated on the image of a stop; the notes of the workshop on the images alone, on none when the box or the preference hides them.

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Schema } from '../../../api/client.ts';
import en from '../../../shared/i18n/fragments/36-lot10-t7.en.json';
import fr from '../../../shared/i18n/fragments/36-lot10-t7.fr.json';
import ja from '../../../shared/i18n/fragments/36-lot10-t7.ja.json';
import { i18next, loadLanguage } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { milestonesOf } from '../../../test/milestones.ts';
import { ONE_PIXEL_PNG, readPptx, runsOf, structureProblems, TEST_LOOK } from '../../../test/pptx.ts';
import { MARKS, TRANSLATED_MAP } from '../../../test/translatedProject.ts';
import type { CommentSource } from '../presenter/comments.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor } from '../state/editor.ts';
import { PptxExportDialog } from './PptxExportDialog.tsx';
import type { PptxRuntimeDeps } from './pptxExporter.ts';
import { LOOK_TOKENS } from './pptxParts.ts';

type MapView = Schema<'MapView'>;

const NO_COMMENTS: CommentSource = { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };

/** The map with a second pain point nobody translated, in French, on its last step. */
const MAP: MapView = {
  ...TRANSLATED_MAP,
  steps: TRANSLATED_MAP.steps.map((step) => (step.id === 'b'
    ? { ...step, markers: { ...step.markers, pain_points: [...step.markers.pain_points, { pain_point_id: 'p2', code: 'PAI-I002', description: 'Relevé en retard' }], pain_point_languages: { p1: 'fr', p2: 'fr' } } } : step)),
};

/** A context of canvas that draws nothing: jsdom has no canvas. */
const quietContext = (): CanvasRenderingContext2D => new Proxy<Record<string, unknown>>({ lang: '' }, {
  get: (target, name) => (name === 'measureText' ? (text: string) => ({ width: text.length * 7 }) : name in target ? target[String(name)] : () => undefined),
}) as unknown as CanvasRenderingContext2D;

beforeAll(async () => {
  await loadLanguage('ja');
  for (const [language, fragment] of [['fr', fr], ['en', en], ['ja', ja]] as const) i18next.addResourceBundle(language, 'translation', fragment, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? quietContext() : null)) as never);
  for (const [key, name] of Object.entries(LOOK_TOKENS)) document.documentElement.style.setProperty(name, `#${TEST_LOOK[key as keyof typeof LOOK_TOKENS]}`);
});

afterEach(() => {
  vi.restoreAllMocks();
});

/** The slides made from the dialog, the map shown in a language: the runs of their texts and the drawings of their stops. */
async function slidesIn(shown: string, { hidden = false, changed = false }: { readonly hidden?: boolean; readonly changed?: boolean } = {}) {
  const saved: Blob[] = [];
  const drawings: string[] = [];
  const deps: PptxRuntimeDeps = {
    readProject: () => Promise.resolve({ classification: 'internal' }), readMilestones: () => Promise.resolve(milestonesOf()),
    rasterize: (svg, frame) => { drawings.push(svg); return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }); },
    encodePng: () => Promise.resolve(ONE_PIXEL_PNG), save: (blob) => { saved.push(blob); },
  };
  const editor = createMapEditor({ comments: NO_COMMENTS });
  editor.preferences.getState().set('hideNotes', hidden);
  editor.store.getState().show({ language: shown, origin: 'fr', locked: false });
  render(<KeyboardProvider><EditorProvider editor={editor}><PptxExportDialog map={MAP} deps={deps} onClose={() => undefined} /></EditorProvider></KeyboardProvider>);
  await waitFor(() => { expect(screen.getByTestId('export-pptx-confirm')).not.toBeDisabled(); });
  if (changed) fireEvent.click(screen.getByTestId('export-hide-notes'));
  fireEvent.click(screen.getByTestId('export-pptx-confirm'));
  await waitFor(() => { expect(screen.queryByTestId('export-pptx-error')?.textContent ?? null).toBeNull(); expect(saved).toHaveLength(1); }, { timeout: 30_000 });
  const pkg = readPptx(new Uint8Array(await (saved[0] as Blob).arrayBuffer()));
  expect(structureProblems(pkg)).toEqual([]);
  const runs = runsOf(pkg);
  return { runs, whole: runs.map((run) => run.text).join('\n'), drawings: drawings.join('\n') };
}

describe('the slides of a French project shown in Japanese', { timeout: 60_000 }, () => {
  it('say a pain point in Japanese when it is translated, else as it was written, without a mark of a translation', async () => {
    const { runs, whole } = await slidesIn('ja');
    expect(whole).toContain('二重入力');
    expect(whole).not.toContain('Saisie en double');
    expect(whole).toContain('Relevé en retard');
    expect(runs.filter((run) => run.text.includes('二重入力')).map((run) => run.lang)).toEqual(runs.filter((run) => run.text.includes('二重入力')).map(() => 'ja-JP'));
    for (const word of [...MARKS, 'undefined', 'null', '壁の記録', 'Relevé au tableau']) expect(whole, word).not.toContain(word);
  });

  it('shown in French, say it as it was written', async () => {
    const { whole } = await slidesIn('fr');
    expect(whole).toContain('Saisie en double');
    expect(whole).not.toContain('二重入力');
  });

  it('draw the notes on the images unless the box or the preference hides them, the box over the preference', async () => {
    /** The notes drawn, on every image. */
    const drawnIn = async (said: Parameters<typeof slidesIn>[1]) => {
      const { drawings } = await slidesIn('ja', said);
      cleanup();
      return drawings.split('<g class="note').length - 1;
    };
    const shown = await drawnIn({});
    expect(shown).toBeGreaterThan(0);
    expect(await drawnIn({ changed: true })).toBe(0);
    expect(await drawnIn({ hidden: true })).toBe(0);
    expect(await drawnIn({ hidden: true, changed: true })).toBe(shown);
  });
});
