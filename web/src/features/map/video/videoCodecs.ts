// videoCodecs.ts
// Browser WebCodecs capability probing and container selection (ADR 131): H.264 (`avc1`) in MP4 by default with automatic hardware-to-software fallback, VP9/VP8 in WebM when H.264 is unavailable, and synchronous availability predicate for the File menu.

import { Mp4Muxer } from './mp4Muxer.ts';
import {
  VIDEO_FPS,
  VIDEO_RESOLUTIONS,
  type VideoCodecSelection,
  type VideoContainer,
  type VideoMuxer,
  type VideoResolutionId,
} from './videoTypes.ts';
import { WebmMuxer } from './webmMuxer.ts';

export interface EncoderProbeEnvironment {
  readonly available: boolean;
  readonly isConfigSupported: (config: VideoEncoderConfig) => Promise<boolean>;
}

const BROWSER_ENCODER_ENV: EncoderProbeEnvironment = {
  get available(): boolean {
    return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined' && typeof VideoEncoder.isConfigSupported === 'function';
  },
  async isConfigSupported(config: VideoEncoderConfig): Promise<boolean> {
    try {
      const reply = await VideoEncoder.isConfigSupported(config);
      return reply.supported === true;
    } catch {
      return false;
    }
  },
};

/** Synchronous guard read by the File menu so browsers without WebCodecs disable the command and explain why. */
export function canOfferVideoExport(env: EncoderProbeEnvironment = BROWSER_ENCODER_ENV): boolean {
  return env.available;
}

interface CandidateSpec {
  readonly container: VideoContainer;
  readonly codec: string;
  readonly hardwareAcceleration: HardwareAcceleration;
  readonly fallbackNotice: boolean;
}

const CANDIDATES: readonly CandidateSpec[] = [
  { container: 'mp4', codec: 'avc1.640028', hardwareAcceleration: 'no-preference', fallbackNotice: false },
  { container: 'mp4', codec: 'avc1.4D0028', hardwareAcceleration: 'no-preference', fallbackNotice: false },
  { container: 'mp4', codec: 'avc1.420028', hardwareAcceleration: 'no-preference', fallbackNotice: false },
  { container: 'mp4', codec: 'avc1.640028', hardwareAcceleration: 'prefer-software', fallbackNotice: false },
  { container: 'mp4', codec: 'avc1.420028', hardwareAcceleration: 'prefer-software', fallbackNotice: false },
  { container: 'webm', codec: 'vp09.00.41.08', hardwareAcceleration: 'no-preference', fallbackNotice: true },
  { container: 'webm', codec: 'vp09.00.41.08', hardwareAcceleration: 'prefer-software', fallbackNotice: true },
  { container: 'webm', codec: 'vp8', hardwareAcceleration: 'no-preference', fallbackNotice: true },
  { container: 'webm', codec: 'vp8', hardwareAcceleration: 'prefer-software', fallbackNotice: true },
];

export function encoderConfigOf(selection: VideoCodecSelection): VideoEncoderConfig {
  return {
    codec: selection.codec,
    width: selection.width,
    height: selection.height,
    bitrate: selection.bitrate,
    framerate: selection.framerate,
    hardwareAcceleration: selection.hardwareAcceleration,
    ...(selection.container === 'mp4' ? { avc: { format: 'avc' as const } } : {}),
  };
}

/** Selects the best supported codec and container for the chosen resolution, or null when WebCodecs is unsupported. */
export async function selectVideoCodec(
  resolutionId: VideoResolutionId,
  env: EncoderProbeEnvironment = BROWSER_ENCODER_ENV,
): Promise<VideoCodecSelection | null> {
  if (!env.available) return null;
  const resolution = VIDEO_RESOLUTIONS[resolutionId];
  for (const candidate of CANDIDATES) {
    const selection: VideoCodecSelection = {
      container: candidate.container,
      mimeType: candidate.container === 'mp4' ? 'video/mp4' : 'video/webm',
      extension: candidate.container === 'mp4' ? '.mp4' : '.webm',
      codec: candidate.codec,
      width: resolution.width,
      height: resolution.height,
      bitrate: resolution.bitrate,
      framerate: VIDEO_FPS,
      hardwareAcceleration: candidate.hardwareAcceleration,
      fallbackNotice: candidate.fallbackNotice,
    };
    if (await env.isConfigSupported(encoderConfigOf(selection))) return selection;
  }
  return null;
}

/** Instantiates the internal zero-dependency muxer matching the selected container. */
export function createVideoMuxer(container: VideoContainer): VideoMuxer {
  return container === 'mp4' ? new Mp4Muxer() : new WebmMuxer();
}
