// pptxImages.test.ts
// The images of the slides (decision 158, point 6): the still of a scene, the camera at rest on its view, no subtitle, no counters, nothing in flight; one image per stop, the frame of the video at rest without its title box nor its mini-map, the badge and the lane names kept; the badge alone drawn once, in the language of the interface; the abandon heard between two images; played in French, in Japanese, and on a process shown in Chinese under a Japanese interface.

import { flowOf, sampleMap, streamOf } from '../../../test/maps.ts';
import { svgIcons } from '../export/svgIcons.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { estimateMeasure } from '../model/textSize.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { stageInputsOf } from '../video/videoExporter.ts';
import { drawVideoFrame, readVideoPalette, type RasterizedScene, type SceneRasterizer } from '../video/videoStageCanvas.ts';
import { buildVideoTimeline, frameStateAt, type VideoTimeline } from '../video/videoTimeline.ts';
import { VIDEO_FPS } from '../video/videoTypes.ts';
import { deckPictures, stillStateOf, type PptxImageInputs } from './pptxImages.ts';

/** What a canvas was told: its texts, the languages it was set to, its translations and scales, the frames of its mini-map, the images copied on it. */
interface Pen {
  texts: string[];
  langs: string[];
  moves: number[][];
  scales: number[][];
  strokeRects: number;
  images: unknown[][];
}

/** An image encoded: the size of its canvas and what was drawn on it since the image before. */
type Encoded = Readonly<Pen> & { readonly width: number; readonly height: number; readonly canvas: HTMLCanvasElement };

const pens = new Map<HTMLCanvasElement, Pen>();
const blank = (): Pen => ({ texts: [], langs: [], moves: [], scales: [], strokeRects: 0, images: [] });

/** A context of canvas that records what it is told: jsdom has no canvas. */
function penContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const pen = blank();
  pens.set(canvas, pen);
  const ignore = () => undefined;
  return {
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1, font: '', textAlign: 'start', textBaseline: 'alphabetic',
    set lang(value: string) { pen.langs.push(value); },
    get lang() { return pen.langs.at(-1) ?? ''; },
    save: ignore, restore: ignore, beginPath: ignore, closePath: ignore, moveTo: ignore, lineTo: ignore, arcTo: ignore, arc: ignore, rect: ignore,
    clip: ignore, fill: ignore, stroke: ignore, fillRect: ignore, clearRect: ignore, setTransform: ignore,
    translate: (x: number, y: number) => { pen.moves.push([x, y]); },
    scale: (x: number, y: number) => { pen.scales.push([x, y]); },
    strokeRect: () => { pen.strokeRects += 1; },
    drawImage: (...args: unknown[]) => { pen.images.push(args); },
    fillText: (text: string) => { pen.texts.push(text); },
    measureText: (text: string) => ({ width: text.length * 7 }) as TextMetrics,
  } as unknown as CanvasRenderingContext2D;
}

let restore: (() => void) | null = null;

beforeAll(async () => {
  for (const language of ['fr', 'ja', 'zh']) await shownTexts(language);
});

beforeEach(() => {
  pens.clear();
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, id: string) {
    return id === '2d' ? penContext(this) : null;
  } as never);
  restore = () => { spy.mockRestore(); };
});

afterEach(() => {
  restore?.();
  restore = null;
});

/** The sample map with a value stream on its main path: the counters of the video have something to count. */
const countedMap = () => sampleMap({
  flows: [flowOf('f1', 's1', 's2'), flowOf('f2', 's2', 's3', { documents: ['Bon de commande', 'Devis'] }), flowOf('f3', 's3', 's4', { label: 'oui' }), flowOf('f4', 's3', 's2', { label: 'non' })],
  value_stream: streamOf({
    main_path: {
      steps: ['s1', 's2', 's3', 's4'], lead_hours: 23, lead_complete: true, work_minutes: 45, work_complete: true, work_ratio: 0.0326,
      segments: [{ step_id: 's2', lead_hours: 16, work_minutes: 15 }, { step_id: 's3', lead_hours: 7, work_minutes: 30 }],
    },
  }),
});

const SLIDES = { resolution: '1080p', speed: 1, stepMessages: true, flowMessages: true } as const;

async function timelineOf(shown: string): Promise<VideoTimeline> {
  const map = countedMap();
  return buildVideoTimeline({ map, layout: layoutMap(map, shown, estimateMeasure), language: shown, t: await shownTexts(shown), settings: SLIDES });
}

/** What the images of a deck are drawn with, as the export gives it: the stage of the video, the classification in the language of the interface. */
async function inputsOf(shown: string, ui: string, signal = new AbortController().signal): Promise<PptxImageInputs> {
  const timeline = await timelineOf(shown);
  const t = await shownTexts(ui);
  const setup = { preferences: { showCodes: false, alwaysShowPictos: false, showRaci: false, showValueStream: false }, rows: {} };
  const stage = stageInputsOf(countedMap(), timeline, { icons: await svgIcons(), fonts: '', palette: readVideoPalette(), setup, analysis: null });
  return { timeline, stage, classification: t('export.classification', { level: t('classification.internal') }), language: ui, signal };
}

/** A rasterizer that counts the images of the scene it opens and closes. */
function counting(bitmaps: { opened: number; closed: number }): SceneRasterizer {
  return (_svg, frame): Promise<RasterizedScene> => {
    bitmaps.opened += 1;
    let closed = false;
    return Promise.resolve({ source: document.createElement('canvas'), frame, close: () => { if (!closed) { closed = true; bitmaps.closed += 1; } } });
  };
}

/** An encoder that keeps what each canvas showed when it was encoded, then starts its record again; its bytes tell the images apart. */
function encoder(encoded: Encoded[]): (canvas: HTMLCanvasElement) => Promise<Uint8Array> {
  return (canvas) => {
    const pen = pens.get(canvas) ?? blank();
    encoded.push({ ...pen, width: canvas.width, height: canvas.height, canvas });
    pens.set(canvas, Object.assign(pen, blank()));
    return Promise.resolve(Uint8Array.of(encoded.length));
  };
}

const PLAYS = [['fr', 'fr'], ['ja', 'fr'], ['zh', 'ja']] as const;
const stepPlans = (timeline: VideoTimeline) => timeline.scenes.filter((plan) => plan.scene.kind === 'step');
const frameAt = (ms: number) => Math.ceil((ms * VIDEO_FPS) / 1000);

describe('the still of a scene (decision 158, point 6)', () => {
  it('a still of a scene: the camera at rest on its view, no subtitle, no counters, nothing in flight', async () => {
    for (const shown of ['fr', 'ja', 'zh']) {
      const timeline = await timelineOf(shown);
      const stills = timeline.scenes.map((plan) => stillStateOf(timeline, plan.index));
      expect(stills.map((state) => [state.sceneIndex, state.scene, state.view, state.subtitle, state.counters, state.flights]))
        .toEqual(timeline.scenes.map((plan) => [plan.index, plan, plan.toView, '', null, []]));
      // At the moment its camera comes to rest, the video shows a sentence and the counters; in a passage, a document in flight.
      const atRest = timeline.scenes.map((plan) => frameStateAt(timeline, frameAt(plan.startMs + plan.travelDurationMs)));
      expect([atRest.some((state) => state.subtitle !== ''), atRest.some((state) => state.counters !== null)]).toEqual([true, true]);
      const passage = timeline.scenes.find((plan) => plan.scene.kind === 'passage' && plan.flightDurationMs > 0);
      expect(frameStateAt(timeline, frameAt((passage?.startMs ?? 0) + (passage?.flightDurationMs ?? 0) / 2)).flights.length).toBeGreaterThan(0);
      // A camera that travels: the still is where it stops, never where it starts.
      const travelled = timeline.scenes.filter((plan) => plan.travelDurationMs > 0 && JSON.stringify(plan.fromView) !== JSON.stringify(plan.toView));
      expect(travelled.length).toBeGreaterThan(0);
      expect(travelled.map((plan) => stillStateOf(timeline, plan.index).view)).toEqual(travelled.map((plan) => plan.toView));
      expect(() => stillStateOf(timeline, timeline.scenes.length)).toThrow();
    }
  });
});

describe('the image of each stop (decision 158, point 6)', () => {
  it('an image per stop: the frame of the video at rest, without title, mini-map, subtitle nor counters', async () => {
    for (const [shown, ui] of PLAYS) {
      const inputs = await inputsOf(shown, ui);
      const { timeline, classification } = inputs;
      const encoded: Encoded[] = [];
      const bitmaps = { opened: 0, closed: 0 };
      const told: number[][] = [];
      const pictures = await deckPictures({ ...inputs, onStop: (stop, stops) => { told.push([stop, stops]); } }, { rasterize: counting(bitmaps), encodePng: encoder(encoded) });
      const plans = stepPlans(timeline);
      const frames = encoded.filter((image) => image.width === timeline.screen.width);
      expect(frames.map((frame) => [frame.width, frame.height])).toEqual(plans.map(() => [1920, 1080]));
      expect([pictures.stops.length, bitmaps, told]).toEqual([plans.length, { opened: plans.length, closed: plans.length }, plans.map((_, stop) => [stop, plans.length])]);
      expect(pictures.stops).toEqual(frames.map((frame) => Uint8Array.of(encoded.indexOf(frame) + 1)));
      const lanes = timeline.layout.lanes.map((band) => band.name);
      frames.forEach((frame, index) => {
        const plan = plans[index];
        if (plan === undefined) throw new Error('an image without its stop');
        // The camera at rest on the view of the stop, the frame in the language shown.
        expect([frame.moves[0], frame.scales[0], frame.langs[0]]).toEqual([[plan.toView.x, plan.toView.y], [plan.toView.zoom, plan.toView.zoom], shown]);
        // The badge and the lane names kept; nothing else written: no title, no counter, no subtitle; no frame of a mini-map.
        const allowed = new Set([classification, ...lanes, ...plan.forks.map((fork) => String(fork.number))]);
        expect([frame.texts.filter((text) => !allowed.has(text)), frame.texts.filter((text) => text === classification).length, frame.strokeRects]).toEqual([[], 1, 0]);
        expect(frame.texts.some((text) => lanes.includes(text))).toBe(true);
      });
    }
    // What the video draws on a stop that says a sentence, just after its camera came to rest, which the image leaves out:
    // its title, its counters, its subtitle and the frame of its mini-map.
    const { timeline, stage, classification } = await inputsOf('fr', 'fr');
    const plan = stepPlans(timeline).find((each) => each.lines.length > 0 && each.index > 1);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (plan === undefined || ctx === null) throw new Error('no stop that says a sentence');
    const state = frameStateAt(timeline, frameAt(plan.startMs + plan.travelDurationMs + 100));
    drawVideoFrame(ctx, timeline, state, await counting({ opened: 0, closed: 0 })('', { width: 1, height: 1, originX: 0, originY: 0 }, 1), stage.palette, classification);
    const pen = pens.get(canvas) ?? blank();
    expect([state.subtitle !== '', state.counters !== null, pen.strokeRects]).toEqual([true, true, 1]);
    expect(pen.texts).toEqual(expect.arrayContaining([state.subtitle, state.counters?.[0]?.label.toUpperCase(), expect.stringContaining(timeline.map.name)]));
  });
});

describe('the badge alone (decision 158, point 4)', () => {
  it('the other slides carry the badge alone, drawn once', async () => {
    for (const [shown, ui] of PLAYS) {
      const inputs = await inputsOf(shown, ui);
      const encoded: Encoded[] = [];
      const pictures = await deckPictures(inputs, { rasterize: counting({ opened: 0, closed: 0 }), encodePng: encoder(encoded) });
      const badges = encoded.filter((image) => image.width !== inputs.timeline.screen.width);
      expect([badges.length, encoded.length]).toEqual([1, stepPlans(inputs.timeline).length + 1]);
      const [badge] = badges;
      if (badge === undefined) throw new Error('no badge');
      expect(pictures.badge).toEqual(Uint8Array.of(encoded.indexOf(badge) + 1));
      // Copied whole from the canvas it was drawn on, once, at three times the pixel of the stage, in the language of the interface.
      const [source, ...box] = badge.images[0] ?? [];
      const drawn = pens.get(source as HTMLCanvasElement) ?? blank();
      expect([badge.images.length, drawn.texts, drawn.langs, drawn.scales]).toEqual([1, [inputs.classification], [ui], [[3, 3]]]);
      // The box of the badge, a pixel of room around it: as wide as its text and its margins (28 px), 34 px high.
      const width = Math.min(360, inputs.classification.length * 7 + 28);
      expect([badge.width, badge.height]).toEqual([(width + 2) * 3, (34 + 2) * 3]);
      expect(box.slice(2)).toEqual([badge.width, badge.height, 0, 0, badge.width, badge.height]);
    }
  });
});

describe('the abandon (decision 158, point 6)', () => {
  it('stops between two images when cancelled', async () => {
    const control = new AbortController();
    const inputs = await inputsOf('ja', 'fr', control.signal);
    const encoded: Encoded[] = [];
    const record = encoder(encoded);
    const bitmaps = { opened: 0, closed: 0 };
    const encodePng = (canvas: HTMLCanvasElement) => {
      // The person cancels while the first image of a stop is encoded.
      if (canvas.width === inputs.timeline.screen.width) control.abort();
      return record(canvas);
    };
    await expect(deckPictures(inputs, { rasterize: counting(bitmaps), encodePng })).rejects.toMatchObject({ name: 'AbortError' });
    expect([encoded.filter((image) => image.width === inputs.timeline.screen.width).length, bitmaps]).toEqual([1, { opened: 1, closed: 1 }]);
    // Cancelled before: nothing drawn.
    const before = new AbortController();
    before.abort();
    const none: Encoded[] = [];
    const untouched = { opened: 0, closed: 0 };
    await expect(deckPictures({ ...inputs, signal: before.signal }, { rasterize: counting(untouched), encodePng: encoder(none) })).rejects.toMatchObject({ name: 'AbortError' });
    expect([none.length, untouched]).toEqual([0, { opened: 0, closed: 0 }]);
  });
});
