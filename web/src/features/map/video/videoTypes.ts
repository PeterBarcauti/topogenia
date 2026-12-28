// videoTypes.ts
// Types, constants, errors and muxer contract for the presentation video export (ADR 097, ADR 131, S-4.1-08): 24 fps CFR, 30-minute ceiling, bounded pain point readings, chunked MP4/WebM container abstraction and progress reporting.

export const VIDEO_FPS = 24;
export const VIDEO_KEYFRAME_INTERVAL = 48;
export const VIDEO_MAX_DURATION_MS = 30 * 60 * 1000;
export const VIDEO_PAIN_CHAR_LIMIT = 240;
export const VIDEO_QUEUE_LIMIT = 5;
/** With the voice, the short pause after a sentence said, before the next sentence or scene (lot 13). */
export const VIDEO_VOICE_PAUSE_MS = 500;

export type VideoResolutionId = '1080p' | '720p';

export interface VideoResolution {
  readonly id: VideoResolutionId;
  readonly width: number;
  readonly height: number;
  readonly bitrate: number;
}

export const VIDEO_RESOLUTIONS: Readonly<Record<VideoResolutionId, VideoResolution>> = {
  '1080p': { id: '1080p', width: 1920, height: 1080, bitrate: 2_500_000 },
  '720p': { id: '720p', width: 1280, height: 720, bitrate: 1_500_000 },
};

export type VideoContainer = 'mp4' | 'webm';

export interface VideoCodecSelection {
  readonly container: VideoContainer;
  readonly mimeType: 'video/mp4' | 'video/webm';
  readonly extension: '.mp4' | '.webm';
  readonly codec: string;
  readonly width: number;
  readonly height: number;
  readonly bitrate: number;
  readonly framerate: number;
  readonly hardwareAcceleration: HardwareAcceleration;
  /** True when H.264 MP4 is unavailable and the browser falls back to WebM. */
  readonly fallbackNotice: boolean;
}

export interface VideoColorSpace {
  readonly primaries?: string | null;
  readonly transfer?: string | null;
  readonly matrix?: string | null;
  readonly fullRange?: boolean | null;
}

export interface VideoTrackConfig {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly codec: string;
  readonly decoderDescription?: Uint8Array;
  readonly colorSpace?: VideoColorSpace;
  /** The optional sound track, here or at the creation of the muxer ({@link VideoMuxerOptions}), not both. */
  readonly audio?: AudioTrackConfig;
}

export interface EncodedVideoSample {
  readonly data: Uint8Array;
  readonly isKeyFrame: boolean;
  readonly timestampUs: number;
  readonly durationUs: number;
  readonly decoderDescription?: Uint8Array;
  readonly colorSpace?: VideoColorSpace;
}

/**
 * The optional sound track of a video, as the WebCodecs `AudioEncoder` configures it: Opus in WebM or MP4, AAC-LC in MP4
 * only. `description` is the encoder's `decoderConfig.description` (the Opus identification header, or the AAC
 * AudioSpecificConfig); the muxer writes one for mono or stereo when it is missing.
 */
export interface AudioTrackConfig {
  readonly codec: 'opus' | 'aac';
  readonly sampleRate: number;
  readonly channels: 1;
  readonly description?: Uint8Array;
}

/** One encoded sound packet, in time order. */
export interface EncodedAudioSample {
  readonly data: Uint8Array;
  readonly timestampUs: number;
  readonly durationUs: number;
}

export interface VideoMuxerOptions {
  readonly audio?: AudioTrackConfig;
}

/**
 * Container assembler behind a small interface: open, append encoded samples (image, and sound when a sound track is
 * given), finalize to ordered chunks without full-file copy. Without sound, or with a sound track that gets no packet,
 * the file is the image-only file, byte for byte.
 */
export interface VideoMuxer {
  open(track: VideoTrackConfig): void;
  addSample(sample: EncodedVideoSample): void;
  addAudioChunk(chunk: EncodedAudioSample): void;
  finalize(): Uint8Array<ArrayBuffer>[];
}

export interface VideoExportSettings {
  readonly resolution: VideoResolutionId;
  readonly speed: number;
  readonly stepMessages: boolean;
  readonly flowMessages: boolean;
  readonly fromStepId?: string | null;
  /** The workshop notes hidden or shown; absent, as the person prefers (3.6, lot 13). */
  readonly hideNotes?: boolean;
}

export type VideoExportPhase = 'preparing' | 'rendering' | 'muxing' | 'done';

export interface VideoProgress {
  readonly phase: VideoExportPhase;
  readonly completedFrames: number;
  readonly totalFrames: number;
  readonly sceneIndex: number;
  readonly sceneCount: number;
}

export interface VideoExportFiles {
  readonly videoBlob: Blob;
  readonly videoFileName: string;
  readonly vttBlob: Blob;
  readonly vttFileName: string;
  readonly container: VideoContainer;
  readonly fallbackNotice: boolean;
  readonly durationMs: number;
  readonly frameCount: number;
  /** The voice was asked and the video is silent all the same (lot 13): why, for the notice; absent otherwise. */
  readonly voiceNotice?: VideoVoiceFallback;
}

/** Why a video asked with the voice is silent: a sentence not obtained or not encoded, or a video with the voice over the ceiling. */
export type VideoVoiceFallback = 'failed' | 'too_long';

/** Raised when the estimated duration of the presentation exceeds the 30-minute safety ceiling. */
export class VideoDurationExceededError extends Error {
  readonly estimatedMs: number;
  readonly maximumMs: number;

  constructor(estimatedMs: number, maximumMs = VIDEO_MAX_DURATION_MS) {
    super(`Estimated video duration (${String(estimatedMs)} ms) exceeds maximum (${String(maximumMs)} ms).`);
    this.name = 'VideoDurationExceededError';
    this.estimatedMs = estimatedMs;
    this.maximumMs = maximumMs;
  }
}

/** Raised when the browser provides no compatible WebCodecs video encoder. */
export class VideoUnsupportedError extends Error {
  constructor() {
    super('WebCodecs video encoding is not supported in this browser.');
    this.name = 'VideoUnsupportedError';
  }
}

/** Raised when WebCodecs encoding or container finalization fails at runtime. */
export class VideoEncodingError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'VideoEncodingError';
  }
}
