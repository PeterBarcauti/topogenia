// webmMuxer.ts
// Lightweight zero-dependency EBML WebM muxer for VP9 (`V_VP9`) and VP8 (`V_VP8`) fallback tracks (ADR 131): exact 8-byte segment sizing, `SeekHead` announcing `Info`, `Tracks` and `Cues` for O(1) seeking, keyframe clusters bounded below 30 seconds, full `Cues` index written by a loop into one buffer (EFF-01), an optional Opus (`A_OPUS`) sound track whose blocks are interleaved with the image in time order, and zero-copy chunked `finalize()`; the sound track rules both muxers share (Opus identification header, interleaving) live here.

import type { AudioTrackConfig, EncodedAudioSample, EncodedVideoSample, VideoMuxer, VideoMuxerOptions, VideoTrackConfig } from './videoTypes.ts';

const MAX_CLUSTER_SPAN_MS = 30_000;
const IMAGE_TRACK = 1;
const SOUND_TRACK = 2;
const SOUND_TRACK_TYPE = 2;
/** Opus always decodes at 48 kHz (RFC 7845, section 4): the clock of its packets, whatever the rate of the input. */
export const OPUS_RATE = 48_000;
/** What a decoder must decode before the point it seeks to in Opus: 80 ms (RFC 7845, section 4.6). */
const OPUS_SEEK_PRE_ROLL_NS = 80_000_000;
const OPUS_HEAD_MAGIC = 'OpusHead';

type Bytes = Uint8Array<ArrayBuffer>;

interface WebmSample {
  readonly track: number;
  readonly data: Bytes;
  readonly isKeyFrame: boolean;
  readonly timestampMs: number;
  readonly durationMs: number;
}

interface WebmSound {
  readonly channels: number;
  readonly head: Bytes;
  readonly preSkip: number;
}

function ownBytes(source: Uint8Array): Bytes {
  const out: Bytes = new Uint8Array(source.byteLength);
  out.set(source);
  return out;
}

function utf8(text: string): Bytes {
  return ownBytes(new TextEncoder().encode(text));
}

/** The sound track of a muxer, given at its creation or at its opening (the same object, or only once), checked for both containers. */
export function soundTrackOf(options: VideoMuxerOptions, track: VideoTrackConfig): AudioTrackConfig | null {
  if (options.audio !== undefined && track.audio !== undefined && options.audio !== track.audio) throw new Error('The sound track is given twice.');
  const audio = track.audio ?? options.audio;
  if (audio === undefined) return null;
  const codec: string = audio.codec;
  const channels: number = audio.channels;
  if ((codec !== 'opus' && codec !== 'aac') || !Number.isInteger(audio.sampleRate) || audio.sampleRate <= 0 || (channels !== 1 && channels !== 2)) {
    throw new Error("The sound track needs a codec of 'opus' or 'aac', a whole positive sample rate, and one or two channels.");
  }
  return audio;
}

export interface OpusHead {
  readonly channels: number;
  readonly preSkip: number;
  readonly inputSampleRate: number;
  readonly outputGain: number;
  readonly mappingFamily: number;
  /** Stream count, coupled count and channel mapping, present for a mapping family other than 0. */
  readonly mappingTable: Bytes;
}

/** Reads an Opus identification header (RFC 7845, section 5.1, little-endian), and refuses anything else. */
export function readOpusHead(head: Uint8Array): OpusHead {
  const refusal = new Error('The Opus description is not an identification header (OpusHead).');
  const magic = utf8(OPUS_HEAD_MAGIC);
  if (head.byteLength < 19 || magic.some((byte, i) => head[i] !== byte) || ((head[8] ?? 0) & 0xf0) !== 0) throw refusal;
  const channels = head[9] ?? 0;
  const mappingFamily = head[18] ?? 0;
  const tableLength = mappingFamily === 0 ? 0 : 2 + channels;
  if (channels === 0 || head.byteLength < 19 + tableLength) throw refusal;
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  return {
    channels,
    preSkip: view.getUint16(10, true),
    inputSampleRate: view.getUint32(12, true),
    outputGain: view.getInt16(16, true),
    mappingFamily,
    mappingTable: ownBytes(head.subarray(19, 19 + tableLength)),
  };
}

/**
 * The identification header of an Opus track: the encoder's own, checked, or, without one, a header for its channels
 * (version 1, mapping family 0, nothing to skip, no gain, its input rate).
 */
export function opusHeadOf(audio: AudioTrackConfig): Bytes {
  const given = audio.description;
  if (given !== undefined && given.byteLength > 0) {
    if (readOpusHead(given).channels !== audio.channels) throw new Error('The Opus description does not match the channel count of the sound track.');
    return ownBytes(given);
  }
  const head: Bytes = new Uint8Array(19);
  head.set(utf8(OPUS_HEAD_MAGIC));
  head[8] = 1;
  head[9] = audio.channels;
  new DataView(head.buffer).setUint32(12, audio.sampleRate >>> 0, true);
  return head;
}

/**
 * Two tracks, each in its own order, in one time order: the next item is the earlier one, the first track's at a tie
 * (the image, so that a cluster or a chunk opens on it). A loop, whatever the length of the tracks.
 */
export function interleaveByTime<T>(first: readonly T[], second: readonly T[], timeOf: (item: T) => number): T[] {
  const out: T[] = [];
  let i = 0;
  let j = 0;
  for (;;) {
    const a = first[i];
    const b = second[j];
    if (a !== undefined && (b === undefined || timeOf(a) <= timeOf(b))) {
      out.push(a);
      i += 1;
    } else if (b !== undefined) {
      out.push(b);
      j += 1;
    } else {
      return out;
    }
  }
}

function uintBytes(value: number): Bytes {
  const safe = Math.max(0, Math.floor(value));
  if (safe <= 0xff) return new Uint8Array([safe]);
  if (safe <= 0xffff) return new Uint8Array([(safe >>> 8) & 0xff, safe & 0xff]);
  if (safe <= 0xff_ffff) return new Uint8Array([(safe >>> 16) & 0xff, (safe >>> 8) & 0xff, safe & 0xff]);
  const full = u64Fixed(safe);
  let first = 0;
  while (first < 7 && full[first] === 0) first += 1;
  return ownBytes(full.subarray(first));
}

function u64Fixed(value: number): Bytes {
  const safe = Math.max(0, Math.floor(value));
  const out: Bytes = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setUint32(0, Math.floor(safe / 0x1_0000_0000) >>> 0, false);
  view.setUint32(4, safe >>> 0, false);
  return out;
}

function float64Bytes(value: number): Bytes {
  const out: Bytes = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, value, false);
  return out;
}

/** Encodes a non-negative length as an EBML VINT (1 to 8 bytes). */
function vintLength(length: number): Bytes {
  if (length < 0x7f) return new Uint8Array([0x80 | length]);
  if (length < 0x3fff) return new Uint8Array([0x40 | ((length >>> 8) & 0x3f), length & 0xff]);
  if (length < 0x1f_ffff) return new Uint8Array([0x20 | ((length >>> 16) & 0x1f), (length >>> 8) & 0xff, length & 0xff]);
  if (length < 0x0fff_ffff) {
    return new Uint8Array([0x10 | ((length >>> 24) & 0x0f), (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff]);
  }
  return vintLength8(length);
}

function vintLength8(length: number): Bytes {
  const out: Bytes = new Uint8Array(8);
  const view = new DataView(out.buffer);
  const hi = Math.floor(length / 0x1_0000_0000);
  view.setUint32(0, (0x0100_0000 | (hi & 0x00ff_ffff)) >>> 0, false);
  view.setUint32(4, length >>> 0, false);
  return out;
}

function concatBytes(parts: readonly Uint8Array[]): Bytes {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out: Bytes = new Uint8Array(total);
  let cursor = 0;
  for (const part of parts) {
    out.set(part, cursor);
    cursor += part.byteLength;
  }
  return out;
}

function ebmlElement(id: readonly number[], ...payloads: readonly Uint8Array[]): Bytes {
  return ebmlElementOf(id, payloads);
}

/**
 * An EBML element around a list of parts of any length (EFF-01): one buffer, its parts copied in by a loop, so that no
 * part is ever passed as an argument and an index of any length stays under the limit of the call stack.
 */
function ebmlElementOf(id: readonly number[], parts: readonly Uint8Array[]): Bytes {
  const bodyLength = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const head: Uint8Array[] = [new Uint8Array(id), vintLength(bodyLength)];
  return concatBytes(head.concat(parts));
}

function buildEbmlHeader(): Bytes {
  return ebmlElement(
    [0x1a, 0x45, 0xdf, 0xa3],
    ebmlElement([0x42, 0x86], uintBytes(1)),
    ebmlElement([0x42, 0xf7], uintBytes(1)),
    ebmlElement([0x42, 0xf2], uintBytes(4)),
    ebmlElement([0x42, 0xf3], uintBytes(8)),
    ebmlElement([0x42, 0x82], utf8('webm')),
    ebmlElement([0x42, 0x87], uintBytes(4)),
    ebmlElement([0x42, 0x85], uintBytes(2)),
  );
}

function buildSeekEntry(elementId: readonly number[], segmentOffset: number): Bytes {
  return ebmlElement(
    [0x4d, 0xbb],
    ebmlElement([0x53, 0xab], new Uint8Array(elementId)),
    ebmlElement([0x53, 0xac], u64Fixed(segmentOffset)),
  );
}

/** Fixed-size `SeekHead` announcing `Info`, `Tracks` and `Cues` relative to the `Segment` body start. */
function buildSeekHead(infoOffset: number, tracksOffset: number, cuesOffset: number): Bytes {
  return ebmlElement(
    [0x11, 0x4d, 0x9b, 0x74],
    buildSeekEntry([0x15, 0x49, 0xa9, 0x66], infoOffset),
    buildSeekEntry([0x16, 0x54, 0xae, 0x6b], tracksOffset),
    buildSeekEntry([0x1c, 0x53, 0xbb, 0x6b], cuesOffset),
  );
}

function buildInfo(durationMs: number): Bytes {
  return ebmlElement(
    [0x15, 0x49, 0xa9, 0x66],
    ebmlElement([0x2a, 0xd7, 0xb1], uintBytes(1_000_000)),
    ebmlElement([0x44, 0x89], float64Bytes(Math.max(1, durationMs))),
    ebmlElement([0x4d, 0x80], utf8('ebml-video-muxer')),
    ebmlElement([0x57, 0x41], utf8('presentation-video')),
  );
}

/** The `A_OPUS` TrackEntry: its identification header as `CodecPrivate`, its pre-skip as `CodecDelay`, 48 kHz. */
function buildSoundEntry(sound: WebmSound): Bytes {
  const audio = ebmlElement(
    [0xe1],
    ebmlElement([0xb5], float64Bytes(OPUS_RATE)),
    ebmlElement([0x9f], uintBytes(sound.channels)),
  );
  return ebmlElement(
    [0xae],
    ebmlElement([0xd7], uintBytes(SOUND_TRACK)),
    ebmlElement([0x73, 0xc5], uintBytes(SOUND_TRACK)),
    ebmlElement([0x83], uintBytes(SOUND_TRACK_TYPE)),
    ebmlElement([0x9c], uintBytes(0)),
    ebmlElement([0x86], utf8('A_OPUS')),
    ebmlElement([0x63, 0xa2], sound.head),
    ebmlElement([0x56, 0xaa], uintBytes(Math.round((sound.preSkip * 1_000_000_000) / OPUS_RATE))),
    ebmlElement([0x56, 0xbb], uintBytes(OPUS_SEEK_PRE_ROLL_NS)),
    audio,
  );
}

function buildTracks(track: VideoTrackConfig, sound: WebmSound | null): Bytes {
  const codecId = track.codec.toLowerCase().startsWith('vp09') || track.codec.toLowerCase().startsWith('vp9') ? 'V_VP9' : 'V_VP8';
  const video = ebmlElement(
    [0xe0],
    ebmlElement([0xb0], uintBytes(track.width)),
    ebmlElement([0xba], uintBytes(track.height)),
  );
  const entry = ebmlElement(
    [0xae],
    ebmlElement([0xd7], uintBytes(IMAGE_TRACK)),
    ebmlElement([0x73, 0xc5], uintBytes(IMAGE_TRACK)),
    ebmlElement([0x83], uintBytes(1)),
    ebmlElement([0x9c], uintBytes(0)),
    ebmlElement([0x86], utf8(codecId)),
    video,
  );
  return ebmlElement([0x16, 0x54, 0xae, 0x6b], entry, ...(sound === null ? [] : [buildSoundEntry(sound)]));
}

function buildSimpleBlockChunks(sample: WebmSample, clusterTimestampMs: number): readonly [Bytes, Bytes] {
  const relative = Math.max(-32_768, Math.min(32_767, sample.timestampMs - clusterTimestampMs));
  const head: Bytes = new Uint8Array(4);
  head[0] = 0x80 | sample.track;
  new DataView(head.buffer).setInt16(1, relative, false);
  head[3] = sample.isKeyFrame ? 0x80 : 0x00;
  const prefix = concatBytes([new Uint8Array([0xa3]), vintLength(4 + sample.data.byteLength), head]);
  return [prefix, sample.data];
}

interface BuiltCluster {
  readonly timestampMs: number;
  readonly byteLength: number;
  readonly chunks: readonly Bytes[];
}

/** Blocks in time order into clusters: a cluster opens on each image key frame, and before it spans 30 s (sound alone included). */
function groupClusters(samples: readonly WebmSample[]): BuiltCluster[] {
  const groups: WebmSample[][] = [];
  for (const sample of samples) {
    const current = groups.at(-1);
    const startMs = current?.[0]?.timestampMs ?? 0;
    const imageKey = sample.track === IMAGE_TRACK && sample.isKeyFrame;
    if (current === undefined || imageKey || sample.timestampMs - startMs >= MAX_CLUSTER_SPAN_MS) {
      groups.push([sample]);
    } else {
      current.push(sample);
    }
  }
  return groups.map((group) => {
    const startMs = group[0]?.timestampMs ?? 0;
    const timecodeEl = ebmlElement([0xe7], uintBytes(startMs));
    const blockChunks = group.flatMap((sample) => buildSimpleBlockChunks(sample, startMs));
    const bodyLength = timecodeEl.byteLength + blockChunks.reduce((sum, part) => sum + part.byteLength, 0);
    const clusterHead = concatBytes([new Uint8Array([0x1f, 0x43, 0xb6, 0x75]), vintLength(bodyLength), timecodeEl]);
    return {
      timestampMs: startMs,
      byteLength: clusterHead.byteLength - timecodeEl.byteLength + bodyLength,
      chunks: [clusterHead, ...blockChunks],
    };
  });
}

function buildCues(cues: readonly { timestampMs: number; segmentOffset: number }[]): Bytes {
  const points = cues.map((cue) =>
    ebmlElement(
      [0xbb],
      ebmlElement([0xb3], uintBytes(cue.timestampMs)),
      ebmlElement(
        [0xb7],
        ebmlElement([0xf7], uintBytes(1)),
        ebmlElement([0xf1], uintBytes(cue.segmentOffset)),
      ),
    ));
  return ebmlElementOf([0x1c, 0x53, 0xbb, 0x6b], points);
}

const endOf = (samples: readonly WebmSample[]): number => {
  const last = samples.at(-1);
  return last === undefined ? 0 : last.timestampMs + last.durationMs;
};

export class WebmMuxer implements VideoMuxer {
  private readonly options: VideoMuxerOptions;
  private track: VideoTrackConfig | null = null;
  private sound: WebmSound | null = null;
  private readonly samples: WebmSample[] = [];
  private readonly soundSamples: WebmSample[] = [];
  private lastSoundUs = Number.NEGATIVE_INFINITY;
  private closed = false;

  /** `options.audio`: the optional sound track, Opus only (or given to {@link open}). */
  constructor(options: VideoMuxerOptions = {}) {
    this.options = options;
  }

  open(track: VideoTrackConfig): void {
    if (this.track !== null) throw new Error('WebmMuxer is already open.');
    const audio = soundTrackOf(this.options, track);
    if (audio !== null) {
      if (audio.codec !== 'opus') throw new Error('WebmMuxer carries Opus sound only.');
      const head = opusHeadOf(audio);
      this.sound = { channels: audio.channels, head, preSkip: readOpusHead(head).preSkip };
    }
    this.track = track;
  }

  addSample(sample: EncodedVideoSample): void {
    if (this.track === null || this.closed) throw new Error('WebmMuxer is not open for writing.');
    this.samples.push({
      track: IMAGE_TRACK,
      data: ownBytes(sample.data),
      isKeyFrame: sample.isKeyFrame,
      timestampMs: Math.max(0, Math.round(sample.timestampUs / 1000)),
      durationMs: Math.max(1, Math.round(sample.durationUs / 1000)),
    });
  }

  /** One Opus packet, in time order: a block of the sound track, every one a key frame. */
  addAudioChunk(chunk: EncodedAudioSample): void {
    if (this.track === null || this.closed) throw new Error('WebmMuxer is not open for writing.');
    if (this.sound === null) throw new Error('WebmMuxer has no sound track.');
    if (chunk.timestampUs <= this.lastSoundUs) throw new Error('Sound packets must come in time order.');
    this.lastSoundUs = chunk.timestampUs;
    this.soundSamples.push({
      track: SOUND_TRACK,
      data: ownBytes(chunk.data),
      isKeyFrame: true,
      timestampMs: Math.max(0, Math.round(chunk.timestampUs / 1000)),
      durationMs: Math.max(1, Math.round(chunk.durationUs / 1000)),
    });
  }

  finalize(): Bytes[] {
    if (this.track === null || this.closed) throw new Error('WebmMuxer cannot be finalized.');
    this.closed = true;
    // A sound track that got no packet is left out: the file is then the image-only file, byte for byte.
    const sound = this.soundSamples.length === 0 ? null : this.sound;
    const blocks = sound === null ? this.samples : interleaveByTime(this.samples, this.soundSamples, (sample) => sample.timestampMs);
    const durationMs = sound === null ? endOf(this.samples) : Math.max(endOf(this.samples), endOf(this.soundSamples));
    const ebmlHeader = buildEbmlHeader();
    const seekHeadSize = buildSeekHead(0, 0, 0).byteLength;
    const info = buildInfo(durationMs);
    const tracks = buildTracks(this.track, sound);
    const clusters = groupClusters(blocks);
    const infoOffset = seekHeadSize;
    const tracksOffset = infoOffset + info.byteLength;
    let offsetInSegment = tracksOffset + tracks.byteLength;
    const cueEntries = clusters.map((cluster) => {
      const entry = { timestampMs: cluster.timestampMs, segmentOffset: offsetInSegment };
      offsetInSegment += cluster.byteLength;
      return entry;
    });
    const cuesOffset = offsetInSegment;
    const seekHead = buildSeekHead(infoOffset, tracksOffset, cuesOffset);
    const cues = buildCues(cueEntries);
    const segmentBodyLength = cuesOffset + cues.byteLength;
    const segmentHead = concatBytes([new Uint8Array([0x18, 0x53, 0x80, 0x67]), vintLength8(segmentBodyLength)]);
    const chunks: Bytes[] = [ebmlHeader, segmentHead, seekHead, info, tracks, ...clusters.flatMap((cluster) => cluster.chunks), cues];
    this.samples.length = 0;
    this.soundSamples.length = 0;
    return chunks;
  }
}
