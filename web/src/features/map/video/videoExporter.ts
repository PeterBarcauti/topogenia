// videoExporter.ts
// End-to-end orchestrator of the presentation video export (ADR 097, ADR 131, S-4.1-08, lot 13): synchronises project classification, comments, fonts and translated texts before computing the timeline, enforces the 30-minute ceiling, with the voice asked times the scenes on the sentences said and gives the assembler their sound track between the frames (silent with a notice when the voice cannot be had, the whole video made again silent when the assembler refuses a packet of sound in the middle), reads the token palette once per export, renders and encodes 24 fps CFR with bounded memory (`VideoFrame.close()`, `ImageBitmap.close()`, queue backpressure, chunked muxer output), and emits the `.mp4`/`.webm` file alongside its `.vtt` subtitles.

import { api, type Schema } from '../../../api/client.ts';
import { isApiError } from '../../../api/errors.ts';
import { download, exportFileName } from '../../../shared/download.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { fontFaces } from '../export/capture.ts';
import { svgIcons } from '../export/svgIcons.ts';
import { analysisMarksOf } from '../model/analysis.ts';
import { layoutMap } from '../model/mapLayout.ts';
import { canvasMeasure } from '../model/textSize.ts';
import type { AnyComment, CommentSource } from '../presenter/comments.ts';
import type { CommentLine } from '../presenter/model/script.ts';
import { analysisLook, classificationText, setupOf } from '../state/actions/exports.ts';
import type { MapEditor } from '../state/editor.ts';
import { shownTexts } from '../state/shownTexts.ts';
import { createVideoMuxer, encoderConfigOf, selectVideoCodec, type EncoderProbeEnvironment } from './videoCodecs.ts';
import { buildSceneBitmap, defaultSceneRasterizer, drawVideoFrame, readVideoPalette, type RasterizedScene, type SceneRasterizer, type VideoPalette } from './videoStageCanvas.ts';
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

/** Reads and merges step and flow presentation comments by subject id before computing the video schedule (`P2-3`). */
export async function loadMapComments(source: CommentSource, mapId: string, signal: AbortSignal): Promise<Record<string, CommentLine[]>> {
  const [stepComments, flowComments] = await Promise.all([
    source.read(mapId, signal).catch((): readonly AnyComment[] => []),
    source.readFlows(mapId, signal).catch((): readonly AnyComment[] => []),
  ]);
  const grouped: Record<string, CommentLine[]> = {};
  for (const item of [...stepComments, ...flowComments]) {
    const id = 'flow_id' in item ? item.flow_id : item.step_id;
    const list = grouped[id] ?? [];
    list.push({ text: item.text, language: item.language, source: item.source, version: item.version });
    grouped[id] = list;
  }
  return grouped;
}

/** Builds a timeline for the dialog estimator or for the export itself after loading translated texts and comments; with the time of each sentence said when the video speaks (lot 13). */
export async function prepareVideoTimeline(
  editor: MapEditor,
  map: MapView,
  settings: VideoExportSettings,
  comments: Readonly<Record<string, readonly CommentLine[]>>,
  voiceMs?: ReadonlyMap<string, number>,
): Promise<VideoTimeline> {
  if ('fonts' in document) await document.fonts.ready;
  const language = editor.store.getState().shown?.language ?? i18next.language;
  const t = await shownTexts(language);
  const setup = setupOf(editor);
  const measure = canvasMeasure();
  const stream = setup.preferences.showValueStream
    ? { language: i18next.language, workdayHours: map.value_stream.work_time.workday_hours, t }
    : null;
  const layout = layoutMap(map, language, measure, stream, setup.rows);
  return buildVideoTimeline({ map, layout, language, t, settings, comments, ...(voiceMs === undefined ? {} : { voiceMs }) });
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
      durationMs: timeline.totalDurationMs,
      frameCount: timeline.totalFrames,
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
  const setup = setupOf(editor);
  const palette = readVideoPalette();
  const analysis = editor.preferences.getState().showAnalysis
    ? { marks: analysisMarksOf(map.value_stream, map.steps), look: analysisLook() }
    : null;
  const session = (shown: VideoTimeline, opened: VideoMuxer, track: EncodedSoundTrack | null, notice: VideoVoiceFallback | undefined) => {
    const mapTitle = localizedName({ name: map.name, source_language: map.source_language, name_translations: map.translations }, shown.language);
    const sceneInputs = {
      layout: shown.layout, palette, t: shown.t, measure: canvasMeasure(), icons,
      codes: setup.preferences.showCodes, pictos: setup.preferences.alwaysShowPictos, raci: setup.preferences.showRaci,
      analysis, fonts: fonts === '' ? null : fonts, title: `${map.project_code} - ${mapTitle}`,
    };
    return runEncoderSession({
      timeline: shown, selection, classification, map, mapTitle, sceneInputs, signal, onProgress, deps, muxer: opened, sound: track,
      ...(notice === undefined ? {} : { voiceNotice: notice }),
    });
  };
  try {
    return await session(timeline, muxer, sound, voiceNotice);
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
