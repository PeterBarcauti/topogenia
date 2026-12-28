// videoCredits.ts
// The credits that end a presentation video said by a voice of VOICEVOX Nemo (3.6, lot 12, A3), as its terms ask: three seconds of a black screen, two short lines in white in the language of the interface (the product that made it, « Voice: VOICEVOX Nemo »), faded in and out; no sound, no subtitle.

import { i18next } from '../../../shared/i18n/i18n.ts';
import { VIDEO_FPS, VIDEO_KEYFRAME_INTERVAL, VIDEO_QUEUE_LIMIT } from './videoTypes.ts';

/** Three seconds at 24 images a second: 0.4 s to appear, 2.2 s held, 0.4 s to go. */
export const CREDIT_FRAMES = 72;
export const CREDIT_FADE_FRAMES = 10;
export const CREDIT_MS = (CREDIT_FRAMES * 1000) / VIDEO_FPS;

/** The two lines of the credits and the fonts that write them. */
export interface CreditLines {
  readonly made: string;
  readonly voice: string;
  readonly fonts: string;
  /** The black of the image and the two whites of the lines, read from the tokens of the charter: no colour is written here (spec 9.2). */
  readonly colours: CreditColours;
}

export interface CreditColours {
  readonly background: string;
  readonly made: string;
  readonly voice: string;
}

/** The colours of the credits, from the tokens of the presenter on `:root`. */
export function readCreditColours(): CreditColours {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return { background: read('--presenter-black'), made: read('--presenter-glass-text'), voice: read('--presenter-glass-muted') };
}

const LATIN = '"Inter Variable", system-ui, sans-serif';
/** The fonts of Windows for the Japanese and the Chinese scripts, after the font of the interface. */
const FONTS: Readonly<Record<string, string>> = {
  ja: '"Inter Variable", "Yu Gothic UI", "Meiryo", "Noto Sans JP", system-ui, sans-serif',
  zh: '"Inter Variable", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif',
};

/** The lines in the language of the interface; « VOICEVOX Nemo » is written as its terms write it, in every language. */
export function creditLinesOf(language: string = i18next.language): CreditLines {
  const t = i18next.getFixedT(language);
  return { made: t('nemo.credits_made'), voice: t('nemo.credits_voice'), fonts: FONTS[language.slice(0, 2)] ?? LATIN, colours: readCreditColours() };
}

/** How visible the lines are at an image of the credits: rising from nothing, held, falling to nothing at the last image. */
export const creditOpacity = (frame: number): number => Math.max(0, Math.min(1, frame / CREDIT_FADE_FRAMES, (CREDIT_FRAMES - 1 - frame) / CREDIT_FADE_FRAMES));

/** One image of the credits: black, the two lines centred, sized on the short side of the image, never wider than four fifths of it. */
export function drawCredits(ctx: CanvasRenderingContext2D, width: number, height: number, lines: CreditLines, frame: number): void {
  const side = Math.min(width, height);
  const first = side * 0.037;
  const second = side * 0.03;
  const gap = side * 0.017;
  const top = (height - first - gap - second) / 2;
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = lines.colours.background;
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = creditOpacity(frame);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 ${first.toFixed(1)}px ${lines.fonts}`;
  ctx.fillStyle = lines.colours.made;
  ctx.fillText(lines.made, width / 2, top + first / 2, width * 0.8);
  ctx.font = `400 ${second.toFixed(1)}px ${lines.fonts}`;
  ctx.fillStyle = lines.colours.voice;
  ctx.fillText(lines.voice, width / 2, top + first + gap + second / 2, width * 0.8);
  ctx.restore();
}

/** What the credits are encoded with: the canvas of the export, its encoder, and where they start. */
export interface CreditRun {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly queue: () => number;
  readonly encode: (canvas: HTMLCanvasElement, timestampUs: number, durationUs: number, keyFrame: boolean) => void;
  /** The index of the first image of the credits: the one after the last image of the presentation. */
  readonly firstFrame: number;
  readonly lines: CreditLines;
  /** The export cancelled or failed: no image more. */
  readonly stopped: () => boolean;
}

/** The images of the credits after those of the presentation, the first one a key image, the queue of the encoder kept short. */
export async function encodeCredits(run: CreditRun): Promise<void> {
  const frameUs = Math.round(1_000_000 / VIDEO_FPS);
  for (let frame = 0; frame < CREDIT_FRAMES && !run.stopped(); frame++) {
    drawCredits(run.ctx, run.canvas.width, run.canvas.height, run.lines, frame);
    const index = run.firstFrame + frame;
    run.encode(run.canvas, index * frameUs, frameUs, frame === 0 || index % VIDEO_KEYFRAME_INTERVAL === 0);
    while (run.queue() > VIDEO_QUEUE_LIMIT && !run.stopped()) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 1);
      });
    }
  }
}
