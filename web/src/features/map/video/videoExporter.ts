// videoExporter.ts
// End-to-end orchestrator of the presentation video export (ADR 097, ADR 131, S-4.1-08, lot 13): synchronises project classification, comments, fonts and translated texts before computing the timeline, enforces the 30-minute ceiling, with the voice asked times the scenes on the sentences said and gives the assembler their sound track between the frames (silent with a notice when the voice cannot be had, the whole video made again silent when the assembler refuses a packet of sound in the middle), reads the token palette once per export, renders and encodes 24 fps CFR with bounded memory (`VideoFrame.close()`, `ImageBitmap.close()`, queue backpressure, chunked muxer output), and emits the `.mp4`/`.webm` file alongside its `.vtt` subtitles.

import { api, type Schema } from '../../../api/client.ts';
import { isApiError } from '../../../api/errors.ts';
import { download, exportFileName } from '../../../shared/download.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { fontFaces } from '../export/capture.ts';
import type { SvgAnalysis } from '../export/svg.ts';
import { svgIcons, type SvgIcons } from '../export/svgIcons.ts';
import { mapInLanguage } from '../export/translatedMap.ts';
import { analysisMarksOf } from '../model/analysis.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { layoutNotes } from '../model/noteLayout.ts';
import { canvasMeasure } from '../model/textSize.ts';
import type { AnyComment, CommentSource } from '../presenter/comments.ts';
import { otherLanguagesOf, type CommentLine } from '../presenter/model/script.ts';
import { otherTextsOf, textsAre } from '../presenter/otherTexts.ts';
import { analysisLook, classificationText, noteLook, setupOf, type SvgSetup } from '../state/actions/exports.ts';
import type { MapEditor } from '../state/editor.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { createVideoMuxer, encoderConfigOf, selectVideoCodec, type EncoderProbeEnvironment } from './videoCodecs.ts';
import { CREDIT_FRAMES, CREDIT_MS, creditLinesOf, encodeCredits, type CreditLines } from './videoCredits.ts';
import {
  buildSceneBitmap, defaultSceneRasterizer, drawVideoFrame, readVideoPalette, type RasterizedScene, type SceneRasterizer, type SceneSvgInputs, type VideoPalette,
} from './videoStageCanvas.ts';
import type { EncodedSoundTrack } from './videoSound.ts';
import { buildVideoTimeline, buildWebVtt, frameStateAt, type VideoTimeline } from './videoTimeline.ts';
import {
  VIDEO_FPS,
  VIDEO_KEYFRAME_INTERVAL,
  VIDEO_MAX_DURATION_MS,
  VIDEO_QUEUE_LIMIT,
  VideoDurationExceededError,
  VideoEncodingError,
  VideoUnsupportedError,
  type EncodedVideoSample,
  type VideoCodecSelection,
  type VideoExportFiles,
  type VideoExportSettings,
  type VideoMuxer,
  type VideoProgress,
  type VideoVoiceFallback,
} from './videoTypes.ts';
import { voicedVideo, type VideoVoice, type VoiceRuntimeDeps } from './videoVoice.ts';

type MapView = Schema<'MapView'>;

export interface VideoEncoderLike {
  readonly state: CodecState;
  readonly encodeQueueSize: number;
  configure(config: VideoEncoderConfig): void;
  encode(frame: VideoFrame, options?: VideoEncoderEncodeOptions): void;
  flush(): Promise<void>;
  close(): void;
}

export interface VideoEncoderCallbacks {
  readonly output: (sample: EncodedVideoSample) => void;
  readonly error: (failure: Error) => void;
}

export interface VideoRuntimeDeps extends VoiceRuntimeDeps {
  readonly probeEnv?: EncoderProbeEnvironment;
  readonly rasterize?: SceneRasterizer;
  readonly createMuxer?: (selection: VideoCodecSelection) => VideoMuxer;
  readonly createEncoder?: (callbacks: VideoEncoderCallbacks) => VideoEncoderLike;
  readonly encodeCanvasFrame?: (encoder: VideoEncoderLike, canvas: HTMLCanvasElement, timestampUs: number, durationUs: number, keyFrame: boolean) => void;
  readonly readProject?: (projectId: string, signal: AbortSignal) => Promise<{ readonly classification: Schema<'Classification'> }>;
}

function defaultCreateEncoder(callbacks: VideoEncoderCallbacks): VideoEncoderLike {
  return new VideoEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const rawDesc = metadata?.decoderConfig?.description;
      const decoderDescription = rawDesc instanceof ArrayBuffer
        ? new Uint8Array(rawDesc)
        : ArrayBuffer.isView(rawDesc)
          ? new Uint8Array(rawDesc.buffer, rawDesc.byteOffset, rawDesc.byteLength)
          : undefined;
      const rawColor = metadata?.decoderConfig?.colorSpace;
      const colorSpace = rawColor === undefined
        ? undefined
        : { primaries: rawColor.primaries, transfer: rawColor.transfer, matrix: rawColor.matrix, fullRange: rawColor.fullRange };
      callbacks.output({
        data,
        isKeyFrame: chunk.type === 'key',
        timestampUs: chunk.timestamp,
        durationUs: chunk.duration ?? Math.round(1_000_000 / VIDEO_FPS),
        ...(decoderDescription === undefined ? {} : { decoderDescription }),
        ...(colorSpace === undefined ? {} : { colorSpace }),
      });
    },
    error: (err) => {
      callbacks.error(err instanceof VideoEncodingError ? err : new VideoEncodingError(err instanceof Error ? err.message : String(err), err));
    },
  });
}

/** Wraps a canvas frame into a WebCodecs `VideoFrame`, encodes it, and guarantees `frame.close()` in `finally`. */
export function defaultEncodeCanvasFrame(
  encoder: VideoEncoderLike,
  canvas: HTMLCanvasElement,
  timestampUs: number,
  durationUs: number,
  keyFrame: boolean,
): void {
  const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs });
  try {
    encoder.encode(frame, { keyFrame });
  } finally {
    frame.close();
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('The video export was cancelled.', 'AbortError');
}

/** The assembler refused a packet of sound in the middle of the video (lot 13): the export makes the whole video again, silent. */
class SoundRefusedError extends Error {
  constructor(cause: unknown) {
    super('The assembler refused a packet of sound.', { cause });
    this.name = 'SoundRefusedError';
  }
}

function asExportError(failure: unknown): unknown {
  if (failure instanceof DOMException && failure.name === 'AbortError') return failure;
  if (failure instanceof SoundRefusedError) return failure;
  if (failure instanceof VideoDurationExceededError || failure instanceof VideoUnsupportedError || failure instanceof VideoEncodingError || isApiError(failure)) {
    return failure;
  }
  return new VideoEncodingError(failure instanceof Error ? failure.message : String(failure), failure);
}

/**
 * Reads and merges step and flow presentation comments by subject id before computing the video schedule (`P2-3`): the
 * video goes without those it cannot read; a strict reading (the slides, lot 10) stops with the error of the host.
 */
export async function loadMapComments(source: CommentSource, mapId: string, signal: AbortSignal, strict = false): Promise<Record<string, CommentLine[]>> {
  const kept = (reading: Promise<readonly AnyComment[]>): Promise<readonly AnyComment[]> => (strict ? reading : reading.catch((): readonly AnyComment[] => []));
  const [stepComments, flowComments] = await Promise.all([kept(source.read(mapId, signal)), kept(source.readFlows(mapId, signal))]);
  const grouped: Record<string, CommentLine[]> = {};
  for (const item of [...stepComments, ...flowComments]) {
    const id = 'flow_id' in item ? item.flow_id : item.step_id;
    const list = grouped[id] ?? [];
    list.push({ text: item.text, language: item.language, source: item.source, version: item.version });
    grouped[id] = list;
  }
  return grouped;
}

/**
 * Builds a timeline for the dialog estimator or for the export itself after loading translated texts and comments; with the time of each sentence said when the video speaks (lot 13).
 * The pain points and the documents of the map are turned here towards the language shown where they are translated, for the subtitles, the voice, its forecast and
 * the labels of the light at once; a map turned before, that of the slides, is the same turned twice.
 */
export async function prepareVideoTimeline(
  editor: MapEditor,
  asWritten: MapView,
  settings: VideoExportSettings,
  comments: Readonly<Record<string, readonly CommentLine[]>>,
  voiceMs?: ReadonlyMap<string, number>,
): Promise<VideoTimeline> {
  if ('fonts' in document) await document.fonts.ready;
  const language = editor.store.getState().shown?.language ?? i18next.language;
  const map = mapInLanguage(asWritten, language);
  const t = await shownTexts(language);
  // The texts of the languages the map is written in beside the one shown, for the voice alone: a text not translated is said in its own, and
  // what the video and the slides write stays in the language shown, with or without them (3.6, lot 13, task 13.29).
  const texts = await otherTextsOf(otherLanguagesOf(map, language));
  const setup = setupOf(editor, settings.hideNotes);
  const measure = canvasMeasure();
  const stream = setup.preferences.showValueStream
    ? { language, workdayHours: map.value_stream.work_time.workday_hours, t }
    : null;
  const layout = layoutMap(map, language, measure, stream, setup.rows);
  const notes = setup.preferences.hideNotes === true ? null : layoutNotes(map.notes, layout, language, measure);
  return buildVideoTimeline({ map, layout, notes, language, t, settings, comments, texts, shownTexts: textsAre(t, language), ...(voiceMs === undefined ? {} : { voiceMs }) });
}

/**
 * What an export reads once, before its first image, to draw its stage: the icons, the fonts embedded ('' when they could
 * not be read), the palette of the charter, the view of the person (codes, pictograms, RACI) and the analysis when shown;
 * a pass made again draws with the same.
 */
export interface StageAssets {
  readonly icons: SvgIcons;
  readonly fonts: string;
  readonly palette: VideoPalette;
  readonly setup: SvgSetup;
  readonly analysis: SvgAnalysis | null;
}

/** The name of the map in the language of a timeline, as its title and its files say it. */
const mapTitleOf = (map: MapView, language: string): string =>
  localizedName({ name: map.name, source_language: map.source_language, name_translations: map.translations }, language);

/**
 * What the stage of a timeline is drawn with (lot 10): its layout and its texts, the palette, the measure, the icons, the
 * codes, the pictograms, the RACI and the analysis read once by the export, the workshop notes of the timeline, the fonts, and the title « CODE - name »; the
 * video and the slides draw with the same.
 */
export function stageInputsOf(map: MapView, timeline: VideoTimeline, assets: StageAssets): SceneSvgInputs {
  const { setup } = assets;
  return {
    layout: timeline.layout, palette: assets.palette, t: timeline.t, measure: canvasMeasure(), icons: assets.icons,
    codes: setup.preferences.showCodes, pictos: setup.preferences.alwaysShowPictos, raci: setup.preferences.showRaci,
    analysis: assets.analysis, fonts: assets.fonts === '' ? null : assets.fonts, title: `${map.project_code} - ${mapTitleOf(map, timeline.language)}`,
    ...(timeline.notes === undefined ? {} : { notes: { layout: timeline.notes, look: noteLook() } }),
  };
}

interface LoopContext {
  readonly timeline: VideoTimeline;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly encoder: VideoEncoderLike;
  readonly palette: VideoPalette;
  readonly classification: string;
  readonly signal: AbortSignal;
  readonly onProgress?: (progress: VideoProgress) => void;
  readonly encodeFrame: NonNullable<VideoRuntimeDeps['encodeCanvasFrame']>;
  readonly makeSceneBitmap: (sceneIndex: number) => Promise<RasterizedScene>;
  readonly getError: () => Error | null;
}

async function renderAndEncodeFrames(loop: LoopContext): Promise<void> {
  const frameDurationUs = Math.round(1_000_000 / VIDEO_FPS);
  let activeSceneIndex = -1;
  let activeBitmap: RasterizedScene | null = null;
  let previousRedrawKey = '';
  try {
    for (let i = 0; i < loop.timeline.totalFrames; i++) {
      throwIfAborted(loop.signal);
      const asyncErr = loop.getError();
      if (asyncErr !== null) throw asyncErr;
      const state = frameStateAt(loop.timeline, i);
      if (state.sceneIndex !== activeSceneIndex || activeBitmap === null) {
        activeBitmap?.close();
        activeBitmap = await loop.makeSceneBitmap(state.sceneIndex);
        activeSceneIndex = state.sceneIndex;
        previousRedrawKey = '';
      }
      if (state.redrawKey !== previousRedrawKey) {
        drawVideoFrame(loop.ctx, loop.timeline, state, activeBitmap, loop.palette, loop.classification);
        previousRedrawKey = state.redrawKey;
      }
      loop.encodeFrame(loop.encoder, loop.canvas, i * frameDurationUs, frameDurationUs, i % VIDEO_KEYFRAME_INTERVAL === 0);
      while (loop.encoder.encodeQueueSize > VIDEO_QUEUE_LIMIT && !loop.signal.aborted && loop.getError() === null) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 1);
        });
      }
      if (i % VIDEO_FPS === 0 || i === loop.timeline.totalFrames - 1) {
        loop.onProgress?.({
          phase: 'rendering',
          completedFrames: i + 1,
          totalFrames: loop.timeline.totalFrames,
          sceneIndex: state.sceneIndex + 1,
          sceneCount: loop.timeline.scenes.length,
        });
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 0);
        });
      }
    }
  } finally {
    activeBitmap?.close();
  }
}

export interface ExportVideoOptions {
  readonly editor: MapEditor;
  readonly map: MapView;
  readonly settings: VideoExportSettings;
  readonly signal: AbortSignal;
  readonly onProgress?: (progress: VideoProgress) => void;
  readonly deps?: VideoRuntimeDeps;
  /** The voice of the computer chosen for the presentation, when the box « With the voice » is ticked (lot 13); absent, the video is silent. */
  readonly voice?: VideoVoice;
}

/**
 * The assembler of the codec selected, opened: with the sound track when there is one (lot 13, contract 3.2); when it
 * refuses that track, another one opened without it, for the silent video.
 */
function openMuxer(deps: VideoRuntimeDeps, selection: VideoCodecSelection, track: EncodedSoundTrack | null): { readonly muxer: VideoMuxer; readonly withSound: boolean } {
  const create = deps.createMuxer ?? ((sel: VideoCodecSelection) => createVideoMuxer(sel.container));
  const image = { width: selection.width, height: selection.height, fps: VIDEO_FPS, codec: selection.codec };
  if (track !== null) {
    const sounding = create(selection);
    try {
      sounding.open({ ...image, audio: track.config });
      return { muxer: sounding, withSound: true };
    } catch {
      // The assembler refuses the sound track: the video is made silent, as without the voice.
    }
  }
  const muxer = create(selection);
  muxer.open(image);
  return { muxer, withSound: false };
}

/**
 * Gives the assembler the packets of sound that start before a time: before each image, so that sound and image come in
 * time order; all of them at the end. A packet refused is told (`refused`) and no other one is given.
 */
function soundFeeder(muxer: VideoMuxer, sound: EncodedSoundTrack | null, refused: (failure: unknown) => void): (beforeUs: number) => void {
  let given = 0;
  let stopped = false;
  const chunks = sound?.chunks ?? [];
  return (beforeUs) => {
    try {
      for (let chunk = chunks[given]; !stopped && chunk !== undefined && chunk.timestampUs < beforeUs; chunk = chunks[++given]) muxer.addAudioChunk(chunk);
    } catch (failure) {
      stopped = true;
      refused(failure);
    }
  };
}

interface EncodeRunInput {
  readonly timeline: VideoTimeline;
  readonly selection: VideoCodecSelection;
  readonly classification: string;
  readonly map: MapView;
  readonly mapTitle: string;
  readonly sceneInputs: Parameters<typeof buildSceneBitmap>[0];
  readonly signal: AbortSignal;
  readonly onProgress?: (progress: VideoProgress) => void;
  readonly deps: VideoRuntimeDeps;
  /** The assembler, opened. */
  readonly muxer: VideoMuxer;
  readonly sound: EncodedSoundTrack | null;
  readonly voiceNotice?: VideoVoiceFallback;
  /** The credits of a voice of the video alone that speaks (3.6, lot 12, A3), after the last image. */
  readonly credits?: CreditLines;
}

async function runEncoderSession(run: EncodeRunInput): Promise<VideoExportFiles> {
  const { timeline, selection, classification, map, mapTitle, sceneInputs, signal, onProgress, deps, muxer, sound } = run;
  const failureBox: { current: Error | null } = { current: null };
  const readFailure = (): Error | null => failureBox.current;
  const feedSound = soundFeeder(muxer, sound, (refusal) => {
    failureBox.current ??= new SoundRefusedError(refusal);
  });
  const encoder = (deps.createEncoder ?? defaultCreateEncoder)({
    output: (sample) => {
      feedSound(sample.timestampUs);
      muxer.addSample(sample);
    },
    error: (err) => {
      failureBox.current = err instanceof VideoEncodingError ? err : new VideoEncodingError(err.message, err);
    },
  });
  const canvas = document.createElement('canvas');
  canvas.width = selection.width;
  canvas.height = selection.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new VideoEncodingError('Canvas 2D context is unavailable.');
  const rasterize = deps.rasterize ?? defaultSceneRasterizer;
  try {
    encoder.configure(encoderConfigOf(selection));
    await renderAndEncodeFrames({
      timeline, canvas, ctx, encoder, palette: sceneInputs.palette, classification, signal, onProgress,
      encodeFrame: deps.encodeCanvasFrame ?? defaultEncodeCanvasFrame,
      makeSceneBitmap: (index) => {
        const plan = timeline.scenes[index];
        if (plan === undefined) throw new VideoEncodingError('Missing scene plan.');
        return buildSceneBitmap(sceneInputs, plan, rasterize);
      },
      getError: readFailure,
    });
    const encodeFrame = deps.encodeCanvasFrame ?? defaultEncodeCanvasFrame;
    if (run.credits !== undefined) {
      await encodeCredits({
        canvas, ctx, queue: () => encoder.encodeQueueSize, encode: (shown, at, lasting, key) => { encodeFrame(encoder, shown, at, lasting, key); },
        firstFrame: timeline.totalFrames, lines: run.credits, stopped: () => signal.aborted || readFailure() !== null,
      });
    }
    throwIfAborted(signal);
    const firstFailure = readFailure();
    if (firstFailure !== null) throw firstFailure;
    onProgress?.({ phase: 'muxing', completedFrames: timeline.totalFrames, totalFrames: timeline.totalFrames, sceneIndex: timeline.scenes.length, sceneCount: timeline.scenes.length });
    if (encoder.state === 'configured') await encoder.flush();
    throwIfAborted(signal);
    const flushFailure = readFailure();
    if (flushFailure !== null) throw flushFailure;
    feedSound(Number.POSITIVE_INFINITY);
    const lastFailure = readFailure();
    if (lastFailure !== null) throw lastFailure;
    const videoChunks = muxer.finalize();
    const { voiceNotice } = run;
    const vttText = buildWebVtt(timeline, classification);
    onProgress?.({ phase: 'done', completedFrames: timeline.totalFrames, totalFrames: timeline.totalFrames, sceneIndex: timeline.scenes.length, sceneCount: timeline.scenes.length });
    return {
      videoBlob: new Blob(videoChunks, { type: selection.mimeType }),
      videoFileName: exportFileName(map.project_code, mapTitle, selection.extension),
      vttBlob: new Blob([vttText], { type: 'text/vtt;charset=utf-8' }),
      vttFileName: exportFileName(map.project_code, mapTitle, '.vtt'),
      container: selection.container,
      fallbackNotice: selection.fallbackNotice,
      durationMs: timeline.totalDurationMs + (run.credits === undefined ? 0 : CREDIT_MS),
      frameCount: timeline.totalFrames + (run.credits === undefined ? 0 : CREDIT_FRAMES),
      ...(voiceNotice === undefined ? {} : { voiceNotice }),
    };
  } catch (failure: unknown) {
    throw asExportError(failure);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // Ignore close errors after abort.
    }
  }
}

export async function exportPresentationVideo(options: ExportVideoOptions): Promise<VideoExportFiles> {
  const { editor, map, settings, signal, onProgress, voice, deps = {} } = options;
  throwIfAborted(signal);
  const selection = await selectVideoCodec(settings.resolution, deps.probeEnv);
  if (selection === null) throw new VideoUnsupportedError();
  onProgress?.({ phase: 'preparing', completedFrames: 0, totalFrames: 1, sceneIndex: 0, sceneCount: 1 });
  const readProject = deps.readProject ?? ((id: string, sig: AbortSignal) => api.get('/api/projects/{id}', { path: { id }, signal: sig }));
  const [project, comments, icons, fonts] = await Promise.all([
    readProject(map.project_id, signal),
    loadMapComments(editor.comments, map.id, signal),
    svgIcons(),
    fontFaces().catch(() => ''),
  ]);
  throwIfAborted(signal);
  const classification = classificationText(project);
  const silent = await prepareVideoTimeline(editor, map, settings, comments);
  if (!silent.withinLimit) throw new VideoDurationExceededError(silent.totalDurationMs, VIDEO_MAX_DURATION_MS);
  if (silent.totalFrames === 0) throw new VideoEncodingError('The map has no step to present.');
  const voiced = voice === undefined ? null : await voicedVideo({
    mapId: map.id, voice, silent, retime: (voiceMs) => prepareVideoTimeline(editor, map, settings, comments, voiceMs), container: selection.container, deps, signal,
  });
  throwIfAborted(signal);
  const { muxer, withSound } = openMuxer(deps, selection, voiced?.track ?? null);
  const timeline = withSound && voiced !== null ? voiced.timeline : silent;
  const sound = withSound ? (voiced?.track ?? null) : null;
  const voiceNotice = voiced === null ? undefined : voiced.track === null ? voiced.notice : withSound ? undefined : 'failed';
  // The credits only when a voice of the video alone really speaks in it (3.6, lot 12, A3), once at least, whatever the other
  // sentences, said by the voice of another language or shown in silence (task 13.29); the silent video has none.
  const credits = withSound && voiced !== null && voiced.track !== null && voiced.credited ? creditLinesOf() : undefined;
  const setup = setupOf(editor);
  const palette = readVideoPalette();
  const analysis = editor.preferences.getState().showAnalysis
    ? { marks: analysisMarksOf(map.value_stream, map.steps), look: analysisLook() }
    : null;
  const session = (shown: VideoTimeline, opened: VideoMuxer, track: EncodedSoundTrack | null, notice: VideoVoiceFallback | undefined, ending?: CreditLines) => {
    const sceneInputs = stageInputsOf(map, shown, { icons, fonts, palette, setup, analysis });
    return runEncoderSession({
      timeline: shown, selection, classification, map, mapTitle: mapTitleOf(map, shown.language), sceneInputs, signal, onProgress, deps, muxer: opened, sound: track,
      ...(notice === undefined ? {} : { voiceNotice: notice }), ...(ending === undefined ? {} : { credits: ending }),
    });
  };
  try {
    return await session(timeline, muxer, sound, voiceNotice, credits);
  } catch (failure) {
    if (!(failure instanceof SoundRefusedError)) throw failure;
  }
  // The assembler refused a packet of sound in the middle: the whole video is made again silent, so that the file is
  // what the notice says; no sentence is asked again.
  return session(silent, openMuxer(deps, selection, null).muxer, null, 'failed');
}

export function saveVideoExportFiles(files: VideoExportFiles): void {
  download(files.videoBlob, files.videoFileName);
  download(files.vttBlob, files.vttFileName);
}
