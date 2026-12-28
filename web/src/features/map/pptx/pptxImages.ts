// pptxImages.ts
// The images of the slides (decision 158, points 4 and 6): the still of a scene, the camera at rest on its view at the end of its travel, no subtitle, no counters, nothing in flight; the picture of each stop drawn by the frame of the video without its title box nor its mini-map, at the size of the stage (1920 x 1080), one after the other, the abandon heard between two; the badge of the classification alone, drawn once in the language of the interface and copied on a small canvas.

import { pngOf } from '../export/capture.ts';
import { buildSceneBitmap, defaultSceneRasterizer, drawClassificationBadge, drawVideoFrame, type SceneRasterizer, type SceneSvgInputs } from '../video/videoStageCanvas.ts';
import type { VideoFrameState, VideoTimeline } from '../video/videoTimeline.ts';
import { VIDEO_FPS } from '../video/videoTypes.ts';
import type { PptxPictures } from './pptxParts.ts';

/**
 * What the images of a deck are drawn with: the timeline of the slides, the stage of the video, the classification in the
 * language of the interface, that language (the badge alone is drawn in it), the abandon, and the stop about to be drawn
 * (its rank from 0, the number of the stops).
 */
export interface PptxImageInputs {
  readonly timeline: VideoTimeline;
  readonly stage: SceneSvgInputs;
  readonly classification: string;
  readonly language: string;
  readonly signal: AbortSignal;
  readonly onStop?: (stop: number, stops: number) => void;
}

/** What the drawing of the images may be given instead of the browser's: the rasterizer of the scene, the encoder of a canvas into a PNG. */
export interface PptxImageDeps {
  readonly rasterize?: SceneRasterizer;
  readonly encodePng?: (canvas: HTMLCanvasElement) => Promise<Uint8Array>;
}

/** A slide draws neither the title box nor the mini-map of the video: its title is a native text, and it shows one stop. */
const STILL = { titleBox: false, miniMap: false } as const;

/**
 * The scale the badge alone is drawn at, three pixels for one of the stage: about the resolution of the image of a stop on
 * its slide (1920 px over the 8 inches of its frame), the badge filling the 0.4 inch of its own.
 */
const BADGE_SCALE = 3;

/** The room kept around the box of the badge, in pixels of the stage: its line of one pixel is drawn half outside its box. */
const BADGE_ROOM = 1;

/** A context of the canvas told the language of its text: `lang` is not yet in the types of the DOM. */
type LanguagePen = CanvasRenderingContext2D & { lang: string };

/**
 * The still of a scene: the camera at rest on the view it travels to (`toView`), at the end of its travel; no subtitle,
 * no counters, nothing in flight. It reads only the plan of the scene.
 */
export function stillStateOf(timeline: VideoTimeline, sceneIndex: number): VideoFrameState {
  const plan = timeline.scenes[sceneIndex];
  if (plan === undefined) throw new Error(`no scene ${String(sceneIndex)} in the timeline`);
  const timeMs = plan.startMs + plan.travelDurationMs;
  return {
    frameIndex: Math.ceil((timeMs * VIDEO_FPS) / 1000), timeMs, sceneIndex: plan.index, scene: plan, view: plan.toView,
    subtitle: '', counters: null, flights: [], redrawKey: `${String(plan.index)}#still`,
  };
}

/** A canvas of a size and its context; the browser that has no context of two dimensions stops the drawing. */
function canvasOf(width: number, height: number): { readonly canvas: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Canvas 2D context is unavailable.');
  return { canvas, ctx };
}

/** A canvas given back: its memory freed. */
function release(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** The PNG of a canvas, as the browser encodes it. */
const encodeCanvas = async (canvas: HTMLCanvasElement): Promise<Uint8Array> => new Uint8Array(await (await pngOf(canvas)).arrayBuffer());

/**
 * The badge of the classification alone: drawn once by the drawing of the video, at the top right of a stage of the size of
 * the image of a stop, in the language of the interface; then its box, with its room, copied whole on a canvas of its size.
 */
async function badgeOf(inputs: PptxImageInputs, encode: (canvas: HTMLCanvasElement) => Promise<Uint8Array>): Promise<Uint8Array> {
  const { width, height } = inputs.timeline.screen;
  const stage = canvasOf(width, height);
  try {
    stage.ctx.scale(BADGE_SCALE, BADGE_SCALE);
    (stage.ctx as LanguagePen).lang = inputs.language;
    const box = drawClassificationBadge(stage.ctx, width / BADGE_SCALE, inputs.stage.palette, inputs.classification);
    const left = Math.floor((box.x - BADGE_ROOM) * BADGE_SCALE);
    const top = Math.floor((box.y - BADGE_ROOM) * BADGE_SCALE);
    const badge = canvasOf(Math.ceil((box.x + box.width + BADGE_ROOM) * BADGE_SCALE) - left, Math.ceil((box.y + box.height + BADGE_ROOM) * BADGE_SCALE) - top);
    try {
      const { width: cut, height: high } = badge.canvas;
      badge.ctx.drawImage(stage.canvas, left, top, cut, high, 0, 0, cut, high);
      return await encode(badge.canvas);
    } finally {
      release(badge.canvas);
    }
  } finally {
    release(stage.canvas);
  }
}

/**
 * The images of a deck: the badge alone, then the picture of each stop in the order of the scenes of the stops (that of
 * their slides), each the frame of the video at rest on its stop without the title box nor the mini-map, encoded before the
 * next is drawn; the abandon heard before each image.
 */
export async function deckPictures(inputs: PptxImageInputs, deps: PptxImageDeps = {}): Promise<PptxPictures> {
  const { timeline, stage, classification, signal } = inputs;
  const encode = deps.encodePng ?? encodeCanvas;
  const rasterize = deps.rasterize ?? defaultSceneRasterizer;
  signal.throwIfAborted();
  const badge = await badgeOf(inputs, encode);
  const plans = timeline.scenes.filter((plan) => plan.scene.kind === 'step');
  const frame = canvasOf(timeline.screen.width, timeline.screen.height);
  const stops: Uint8Array[] = [];
  try {
    for (const [rank, plan] of plans.entries()) {
      signal.throwIfAborted();
      inputs.onStop?.(rank, plans.length);
      const scene = await buildSceneBitmap(stage, plan, rasterize);
      try {
        drawVideoFrame(frame.ctx, timeline, stillStateOf(timeline, plan.index), scene, stage.palette, classification, STILL);
      } finally {
        scene.close();
      }
      stops.push(await encode(frame.canvas));
    }
  } finally {
    release(frame.canvas);
  }
  return { badge, stops };
}
