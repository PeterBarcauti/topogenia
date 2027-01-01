// videoSound.ts
// The sound track of the presentation video (lot 13, V3): each sentence said laid at the start of its time on one continuous track, silence between them, as long as the image; encoded by the `AudioEncoder` of WebCodecs (AAC-LC in MP4 when the browser encodes it, else Opus; Opus in WebM) one second at a time with bounded memory, each sentence decoded again only while it sounds; its packets given end to end, in time order.

import type { VideoTimeline } from './videoTimeline.ts';
import { VIDEO_FPS, VIDEO_QUEUE_LIMIT, VideoEncodingError, type AudioTrackConfig, type EncodedAudioSample, type VideoContainer } from './videoTypes.ts';
import { soundKeyOf, VOICE_SAMPLE_RATE, type SoundDecoder, type SpokenSound } from './videoSpeech.ts';
import { saidBefore } from '../presenter/sentenceChain.ts';

/** The sound track of a video as the assemblers take it (contract 3.2 of the lot 13): its configuration, and its packets end to end in time order. */
export interface EncodedSoundTrack {
  readonly config: AudioTrackConfig;
  readonly chunks: readonly EncodedAudioSample[];
}

export interface AudioProbeEnvironment {
  readonly available: boolean;
  readonly isConfigSupported: (config: AudioEncoderConfig) => Promise<boolean>;
}

const BROWSER_AUDIO_ENV: AudioProbeEnvironment = {
  get available(): boolean {
    return typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined' && typeof AudioEncoder.isConfigSupported === 'function';
  },
  async isConfigSupported(config: AudioEncoderConfig): Promise<boolean> {
    try {
      return (await AudioEncoder.isConfigSupported(config)).supported === true;
    } catch {
      return false;
    }
  },
};

/** A codec of sound the assemblers take, with the configuration of its encoder and the length of its packets in samples. */
export interface SoundCodec {
  readonly codec: AudioTrackConfig['codec'];
  readonly config: AudioEncoderConfig;
  readonly packetFrames: number;
}

/** AAC-LC: what every player reads in MP4; 96 kbit/s, the lowest rate the encoder of Windows takes. */
const AAC: SoundCodec = { codec: 'aac', config: { codec: 'mp4a.40.2', sampleRate: VOICE_SAMPLE_RATE, numberOfChannels: 1, bitrate: 96_000 }, packetFrames: 1024 };
/** Opus: the sound of WebM, and of MP4 when the browser has no AAC encoder; 64 kbit/s, ample for a voice. */
const OPUS: SoundCodec = { codec: 'opus', config: { codec: 'opus', sampleRate: VOICE_SAMPLE_RATE, numberOfChannels: 1, bitrate: 64_000 }, packetFrames: 960 };

const CANDIDATES: Readonly<Record<VideoContainer, readonly SoundCodec[]>> = { mp4: [AAC, OPUS], webm: [OPUS] };

/** The codec of sound of a container that the browser encodes, or null when it encodes none. */
export async function selectSoundCodec(container: VideoContainer, env: AudioProbeEnvironment = BROWSER_AUDIO_ENV): Promise<SoundCodec | null> {
  if (!env.available) return null;
  for (const candidate of CANDIDATES[container]) {
    if (await env.isConfigSupported(candidate.config)) return candidate;
  }
  return null;
}

/** A packet as the encoder gives it: its time, its length when it says it, the description of the decoder on the first ones. */
export interface SoundEncoderOutput {
  readonly data: Uint8Array;
  readonly timestampUs: number;
  readonly durationUs: number | null;
  readonly description?: Uint8Array;
}

export interface AudioEncoderLike {
  readonly state: CodecState;
  readonly encodeQueueSize: number;
  configure(config: AudioEncoderConfig): void;
  encode(data: AudioData): void;
  flush(): Promise<void>;
  close(): void;
}

export interface AudioEncoderCallbacks {
  readonly output: (chunk: SoundEncoderOutput) => void;
  readonly error: (failure: Error) => void;
}

function bytesOf(raw: AllowSharedBufferSource | undefined): Uint8Array | undefined {
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  return ArrayBuffer.isView(raw) ? new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength) : undefined;
}

function defaultCreateAudioEncoder(callbacks: AudioEncoderCallbacks): AudioEncoderLike {
  return new AudioEncoder({
    output: (chunk, metadata) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const description = bytesOf(metadata?.decoderConfig?.description);
      callbacks.output({ data, timestampUs: chunk.timestamp, durationUs: chunk.duration, ...(description === undefined ? {} : { description }) });
    },
    error: (failure) => {
      callbacks.error(failure instanceof Error ? failure : new VideoEncodingError(String(failure)));
    },
  });
}

/** Wraps one block of samples into a WebCodecs `AudioData`, encodes it, and guarantees `close()` in `finally`. */
function defaultEncodeSoundBlock(encoder: AudioEncoderLike, samples: Float32Array<ArrayBuffer>, timestampUs: number): void {
  const data = new AudioData({ format: 'f32-planar', sampleRate: VOICE_SAMPLE_RATE, numberOfFrames: samples.length, numberOfChannels: 1, timestamp: timestampUs, data: samples });
  try {
    encoder.encode(data);
  } finally {
    data.close();
  }
}

/** What the sound of the video is made with: the browser, fakes in the tests. */
export interface SoundRuntimeDeps {
  readonly audioProbe?: AudioProbeEnvironment;
  readonly createAudioEncoder?: (callbacks: AudioEncoderCallbacks) => AudioEncoderLike;
  readonly encodeSoundBlock?: (encoder: AudioEncoderLike, samples: Float32Array<ArrayBuffer>, timestampUs: number) => void;
}

/** A sentence on the track: the sample it starts at, and its sound. */
export interface SoundPlacement {
  readonly startFrame: number;
  readonly sound: SpokenSound;
}

/** Each sentence said at the start of its time in the video, in time order: they never overlap, a pause at least between two. */
export function placementsOf(timeline: VideoTimeline, sounds: ReadonlyMap<string, SpokenSound>): SoundPlacement[] {
  const perMs = VOICE_SAMPLE_RATE / 1000;
  return timeline.scenes.flatMap((plan) => plan.segments.flatMap((segment, index) => {
    // A subtitle whose words the sound of a subtitle before it says bears none, even when another sentence of the video is written alike.
    if (saidBefore(plan.segments, index)) return [];
    const sound = sounds.get(soundKeyOf(segment.onward ?? segment.text, segment.actualLanguage, timeline.language));
    if (sound === undefined || sound.frames === 0) return [];
    const startMs = plan.startMs + (index === 0 ? 0 : (plan.lineEndsMs?.[index - 1] ?? 0));
    return [{ startFrame: Math.round(startMs * perMs), sound }];
  }));
}

/** The samples of the track of a video: as long as its image, to the sample. */
export const trackFramesOf = (timeline: VideoTimeline): number => timeline.totalFrames * (VOICE_SAMPLE_RATE / VIDEO_FPS);

export interface SoundTrackInput {
  readonly placements: readonly SoundPlacement[];
  readonly totalFrames: number;
  readonly codec: SoundCodec;
  readonly decode: SoundDecoder;
  readonly deps: SoundRuntimeDeps;
  readonly signal: AbortSignal;
}

/** The time of a sample of the track, in microseconds: a packet starts on its first sample, so that its start in the ticks of the track is that sample. */
const usOf = (frames: number): number => Math.round((frames * 1_000_000) / VOICE_SAMPLE_RATE);

const BLOCK_FRAMES = VOICE_SAMPLE_RATE;

interface Sounding {
  readonly start: number;
  readonly samples: Float32Array;
}

/** Gives the encoder the whole track, a second at a time: silence, and each sentence from its first sample, decoded when it starts. */
async function encodeBlocks(input: SoundTrackInput, encoder: AudioEncoderLike, failed: () => Error | null): Promise<void> {
  const encodeBlock = input.deps.encodeSoundBlock ?? defaultEncodeSoundBlock;
  const aborted = (): boolean => input.signal.aborted;
  let next = 0;
  let sounding: Sounding[] = [];
  for (let start = 0; start < input.totalFrames; start += BLOCK_FRAMES) {
    if (aborted()) throw new DOMException('The video export was cancelled.', 'AbortError');
    const failure = failed();
    if (failure !== null) throw failure;
    const end = Math.min(input.totalFrames, start + BLOCK_FRAMES);
    for (let placed = input.placements[next]; placed !== undefined && placed.startFrame < end; placed = input.placements[++next]) {
      const samples = await input.decode(placed.sound.wav.slice(0));
      sounding.push({ start: placed.startFrame, samples: samples.subarray(0, placed.sound.frames) });
    }
    const block = new Float32Array(end - start);
    for (const one of sounding) {
      const from = Math.max(start, one.start);
      const to = Math.min(end, one.start + one.samples.length);
      if (to > from) block.set(one.samples.subarray(from - one.start, to - one.start), from - start);
    }
    sounding = sounding.filter((one) => one.start + one.samples.length > end);
    encodeBlock(encoder, block, usOf(start));
    while (encoder.encodeQueueSize > VIDEO_QUEUE_LIMIT && !aborted() && failed() === null) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 1);
      });
    }
  }
}

/**
 * The packets end to end from 0, whatever times the encoder gave: the cursor is kept in samples (1024 a packet of AAC,
 * 960 of Opus), never by adding rounded microseconds, which would drift a sample every few dozen packets.
 */
function endToEnd(outputs: readonly SoundEncoderOutput[], codec: SoundCodec): EncodedAudioSample[] {
  let frames = 0;
  return outputs.map((output) => {
    const length = output.durationUs !== null && output.durationUs > 0 ? Math.round((output.durationUs * VOICE_SAMPLE_RATE) / 1_000_000) : codec.packetFrames;
    const timestampUs = usOf(frames);
    frames += Math.max(1, length);
    return { data: output.data, timestampUs, durationUs: usOf(frames) - timestampUs };
  });
}

/** Encodes the sound track of a video; an error of the encoder is thrown, a cancellation as it is; the encoder is closed in every case. */
export async function encodeSoundTrack(input: SoundTrackInput): Promise<EncodedSoundTrack> {
  const outputs: SoundEncoderOutput[] = [];
  const failure: { current: Error | null } = { current: null };
  const failed = (): Error | null => failure.current;
  const encoder = (input.deps.createAudioEncoder ?? defaultCreateAudioEncoder)({
    output: (chunk) => { outputs.push(chunk); },
    error: (err) => { failure.current = err; },
  });
  try {
    encoder.configure(input.codec.config);
    await encodeBlocks(input, encoder, failed);
    await encoder.flush();
    const flushFailure = failed();
    if (flushFailure !== null) throw flushFailure;
    const description = outputs.find((output) => output.description !== undefined)?.description;
    const config: AudioTrackConfig = { codec: input.codec.codec, sampleRate: VOICE_SAMPLE_RATE, channels: 1, ...(description === undefined ? {} : { description }) };
    return { config, chunks: endToEnd(outputs, input.codec) };
  } finally {
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // Ignore close errors after abort.
    }
  }
}
