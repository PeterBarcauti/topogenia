// PptxExportDialog.test.tsx
// The dialog of the export of the slides (decision 158, lot 10, 10.7): the number of slides and before and after in or why not, the progress slide by slide and the cancel at once, the message of a failure with nothing downloaded, the export done notified and closed.

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { refusalOf } from '../../../api/errors.ts';
import en from '../../../shared/i18n/fragments/36-lot10-t7.en.json';
import fr from '../../../shared/i18n/fragments/36-lot10-t7.fr.json';
import ja from '../../../shared/i18n/fragments/36-lot10-t7.ja.json';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { KeyboardProvider } from '../../../shared/keyboard/KeyboardContext.tsx';
import { comparisonOf, milestonesOf, oldTargetMilestones, targetMilestones } from '../../../test/milestones.ts';
import { sampleMap } from '../../../test/maps.ts';
import { LOOK_TOKENS } from './pptxParts.ts';
import { ONE_PIXEL_PNG, TEST_LOOK } from '../../../test/pptx.ts';
import type { CommentSource } from '../presenter/comments.ts';
import { tourOf } from '../presenter/model/tour.ts';
import { EditorProvider } from '../state/EditorContext.tsx';
import { createMapEditor } from '../state/editor.ts';
import type { RasterizedScene } from '../video/videoStageCanvas.ts';
import { PptxExportDialog } from './PptxExportDialog.tsx';
import type { PptxRuntimeDeps } from './pptxExporter.ts';

const NO_COMMENTS: CommentSource = { read: () => Promise.resolve([]), write: () => Promise.resolve([]), readFlows: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]) };
const STOPS = tourOf(sampleMap(), null).stops.length;

/** A context of canvas that draws nothing: jsdom has no canvas. */
function quietContext(): CanvasRenderingContext2D {
  const ignore = () => undefined;
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, globalAlpha: 1, font: '', textAlign: 'start', textBaseline: 'alphabetic', lang: '',
    save: ignore, restore: ignore, beginPath: ignore, closePath: ignore, moveTo: ignore, lineTo: ignore, arcTo: ignore, arc: ignore, rect: ignore, clip: ignore,
    fill: ignore, stroke: ignore, fillRect: ignore, clearRect: ignore, strokeRect: ignore, drawImage: ignore, translate: ignore, scale: ignore, setTransform: ignore,
    fillText: ignore, measureText: (text: string) => ({ width: text.length * 7 }) as TextMetrics,
  } as unknown as CanvasRenderingContext2D;
}

interface Run {
  readonly saved: string[];
  readonly notified: string[];
  closed: number;
  rasterized: number;
}

/** The dependencies of an export, all answered; the milestones and the other readings changed by the values given. */
function depsOf(run: Run, overrides: PptxRuntimeDeps = {}): PptxRuntimeDeps {
  return {
    readProject: () => Promise.resolve({ classification: 'internal' }),
    readMilestones: () => Promise.resolve(milestonesOf()),
    compare: () => Promise.resolve(comparisonOf()),
    rasterize: (_svg, frame): Promise<RasterizedScene> => { run.rasterized += 1; return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => undefined }); },
    encodePng: () => Promise.resolve(ONE_PIXEL_PNG),
    save: (_blob, name) => { run.saved.push(name); },
    ...overrides,
  };
}

function open(run: Run, deps: PptxRuntimeDeps) {
  const editor = createMapEditor({ comments: NO_COMMENTS, notify: (text) => { run.notified.push(text); } });
  return render(
    <KeyboardProvider>
      <EditorProvider editor={editor}>
        <PptxExportDialog map={sampleMap()} deps={deps} onClose={() => { run.closed += 1; }} />
      </EditorProvider>
    </KeyboardProvider>,
  );
}

const runOf = (): Run => ({ saved: [], notified: [], closed: 0, rasterized: 0 });
let restore: (() => void) | null = null;

beforeAll(() => {
  for (const [language, fragment] of [['fr', fr], ['en', en], ['ja', ja]] as const) i18next.addResourceBundle(language, 'translation', fragment, true, true);
});

beforeEach(async () => {
  await i18next.changeLanguage('fr');
  for (const [key, name] of Object.entries(LOOK_TOKENS)) document.documentElement.style.setProperty(name, `#${TEST_LOOK[key as keyof typeof LOOK_TOKENS]}`);
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((id: string) => (id === '2d' ? quietContext() : null)) as never);
  restore = () => { spy.mockRestore(); };
});

afterEach(() => {
  cleanup();
  restore?.();
  restore = null;
});

describe('the dialog of the export of the slides (decision 158)', () => {
  it('says the number of slides, and whether before and after is in or why not', async () => {
    const cases = [
      [milestonesOf(), STOPS + 2, 'Sans « Avant et après » : cette carte n’est pas un état cible.'],
      [targetMilestones(), STOPS + 3, 'Avec la diapositive « Avant et après ».'],
      [oldTargetMilestones(), STOPS + 2, i18next.t('target.without_origin')],
    ] as const;
    for (const [milestones, slides, reason] of cases) {
      const view = open(runOf(), depsOf(runOf(), { readMilestones: () => Promise.resolve(milestones) }));
      expect(await screen.findByTestId('export-pptx-slides')).toHaveTextContent(`Diapositives : ${String(slides)}`);
      expect(screen.getByTestId('export-pptx-before-after')).toHaveTextContent(reason);
      expect(screen.getByTestId('export-pptx-confirm')).not.toBeDisabled();
      view.unmount();
    }
    // Nothing is said, and nothing can be started, before the milestones are read.
    open(runOf(), depsOf(runOf(), { readMilestones: () => new Promise(() => undefined) }));
    expect(screen.queryByTestId('export-pptx-slides')).toBeNull();
    expect(screen.getByTestId('export-pptx-confirm')).toBeDisabled();
  });

  it('shows the progress slide by slide and cancels at once', async () => {
    const run = runOf();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    open(run, depsOf(run, { rasterize: async (_svg, frame) => { await gate; return { source: document.createElement('canvas'), frame, close: () => undefined }; } }));
    await waitFor(() => { expect(screen.getByTestId('export-pptx-confirm')).not.toBeDisabled(); });
    fireEvent.click(screen.getByTestId('export-pptx-confirm'));
    // The first image is awaited: the deck is built, the stop of rank 0 is on the second slide.
    await waitFor(() => { expect(screen.getByRole('status')).toHaveTextContent(`Diapositive 2 sur ${String(STOPS + 2)}…`); });
    expect(screen.queryByTestId('export-pptx-confirm')).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('export-pptx-cancel'));
    fireEvent.click(screen.getByTestId('export-pptx-cancel'));
    expect(run.closed).toBe(1);
    release();
    await new Promise((resolve) => { setTimeout(resolve, 30); });
    expect([run.saved, run.notified]).toEqual([[], []]);
  });

  it('shows the message of a failure and downloads nothing', async () => {
    const run = runOf();
    const refusing = depsOf(run, { readProject: () => Promise.reject(refusalOf(404, JSON.stringify({ code: 'INTROUVABLE', message: 'Le projet est introuvable.' }))) });
    const view = open(run, refusing);
    await waitFor(() => { expect(screen.getByTestId('export-pptx-confirm')).not.toBeDisabled(); });
    fireEvent.click(screen.getByTestId('export-pptx-confirm'));
    expect(await screen.findByTestId('export-pptx-error')).toHaveTextContent('Le projet est introuvable.');
    // The dialog stays open, the export can be asked again, and the reading of the offer stays.
    expect([run.saved, run.notified, run.closed, run.rasterized]).toEqual([[], [], 0, 0]);
    expect(screen.getByTestId('export-pptx-confirm')).not.toBeDisabled();
    view.unmount();
    // A failure that is not of the host says the export failed.
    const other = runOf();
    open(other, depsOf(other, { readProject: () => Promise.reject(new Error('lost')) }));
    await waitFor(() => { expect(screen.getByTestId('export-pptx-confirm')).not.toBeDisabled(); });
    fireEvent.click(screen.getByTestId('export-pptx-confirm'));
    expect(await screen.findByTestId('export-pptx-error')).toHaveTextContent(i18next.t('export.failed'));
    expect(other.saved).toEqual([]);
  });

  it('notifies the export done and closes', async () => {
    const run = runOf();
    open(run, depsOf(run));
    await waitFor(() => { expect(screen.getByTestId('export-pptx-confirm')).not.toBeDisabled(); });
    fireEvent.click(screen.getByTestId('export-pptx-confirm'));
    await waitFor(() => { expect(run.closed).toBe(1); });
    expect(run.notified).toEqual([i18next.t('export.done')]);
    expect(run.saved).toHaveLength(1);
    expect(run.saved[0]).toMatch(/\.pptx$/);
    expect(run.rasterized).toBe(STOPS);
  });
});

describe('the progress of the export said to a screen reader (decision 158; audit of 10.7, MIN-1 and MIN-2)', () => {
  it('says the export running until its first slide, never « Diapositive 0 », in a region of status there from the opening', async () => {
    const run = runOf();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    open(run, depsOf(run, { readProject: async () => { await gate; return { classification: 'internal' }; } }));
    // The region of status is there with the dialog, empty, so that the first words it is given are read.
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');
    await waitFor(() => { expect(screen.getByTestId('export-pptx-confirm')).not.toBeDisabled(); });
    fireEvent.click(screen.getByTestId('export-pptx-confirm'));
    // The readings before the first slide: the export said running, the bar without a value, in the same region.
    await waitFor(() => { expect(status).toHaveTextContent(i18next.t('export.running')); });
    expect(screen.getByRole('status')).toBe(status);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('value');
    expect(status.textContent).not.toMatch(/ 0 /);
    release();
    await waitFor(() => { expect(run.closed).toBe(1); });
    expect(run.saved).toHaveLength(1);
  });
});
