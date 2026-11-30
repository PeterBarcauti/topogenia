// mp4Muxer.ts
// Lightweight zero-dependency ISO BMFF (MP4) muxer for H.264 (`avc1`) video tracks (ADR 131): fast-start `moov` ahead of `mdat`, mandatory `avcC` decoder configuration, `colr` (`nclx`) mapped from `decoderConfig.colorSpace`, run-length `stts`, signed `ctts` when presentation order differs from decode order, keyframe `stss`, 32/64-bit chunk offsets, sample tables written by a loop into one buffer each (EFF-01), an optional AAC (`mp4a`, `esds`) or Opus (`Opus`, `dOps`) sound track timed by its packets and interleaved with the image in `mdat`, and zero-copy chunked `finalize()`.

import type { AudioTrackConfig, EncodedAudioSample, EncodedVideoSample, VideoColorSpace, VideoMuxer, VideoMuxerOptions, VideoTrackConfig } from './videoTypes.ts';
import { interleaveByTime, OPUS_RATE, opusHeadOf, readOpusHead, soundTrackOf, type OpusHead } from './webmMuxer.ts';

const MP4_TIMESCALE = 90_000;
const IMAGE_TRACK_ID = 1;
const SOUND_TRACK_ID = 2;
/** Sample rates an AAC AudioSpecificConfig names by their index (ISO/IEC 14496-3, 1.6.3.4). */
const AAC_RATES: readonly number[] = [96_000, 88_200, 64_000, 48_000, 44_100, 32_000, 24_000, 22_050, 16_000, 12_000, 11_025, 8_000, 7_350];
const AAC_LC = 2;

type Bytes = Uint8Array<ArrayBuffer>;

interface StoredSample {
  readonly data: Bytes;
  readonly isKeyFrame: boolean;
  readonly ptsTicks: number;
  readonly deltaTicks: number;
}

/** The sound track as the MP4 holds it. */
interface Mp4Sound {
  readonly codec: 'opus' | 'aac';
  readonly channels: number;
  /** Ticks a second of the track: 48 kHz for Opus, the sample rate for AAC. */
  readonly timescale: number;
  /** The `dOps` body for Opus, the AudioSpecificConfig for AAC. */
  readonly decoderConfig: Bytes;
}

interface StoredSound {
  readonly data: Bytes;
  readonly startTicks: number;
  readonly durationTicks: number;
}

/** The sound track at finalization: its samples timed by their packets, and the ticks before its first one. */
interface SoundMoov {
  readonly sound: Mp4Sound;
  readonly samples: readonly StoredSample[];
  readonly leadTicks: number;
}

function ownBytes(source: Uint8Array): Bytes {
  const out: Bytes = new Uint8Array(source.byteLength);
  out.set(source);
  return out;
}

function ascii(fourcc: string): Bytes {
  const out: Bytes = new Uint8Array(fourcc.length);
  for (let i = 0; i < fourcc.length; i++) out[i] = fourcc.charCodeAt(i) & 0xff;
  return out;
}

function u16(value: number): Bytes {
  return new Uint8Array([(value >>> 8) & 0xff, value & 0xff]);
}

function u32(value: number): Bytes {
  const out: Bytes = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value >>> 0, false);
  return out;
}

function u64(value: number): Bytes {
  const out: Bytes = new Uint8Array(8);
  const view = new DataView(out.buffer);
  const hi = Math.floor(value / 0x1_0000_0000);
  view.setUint32(0, hi >>> 0, false);
  view.setUint32(4, value >>> 0, false);
  return out;
}

function concatBytes(parts: readonly Uint8Array[]): Bytes {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out: Bytes = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function box(type: string, ...payloads: readonly Uint8Array[]): Bytes {
  const body = concatBytes(payloads);
  return concatBytes([u32(8 + body.byteLength), ascii(type), body]);
}

function fullBox(type: string, version: number, flags: number, ...payloads: readonly Uint8Array[]): Bytes {
  const header = new Uint8Array([
    version & 0xff,
    (flags >>> 16) & 0xff,
    (flags >>> 8) & 0xff,
    flags & 0xff,
  ]);
  return box(type, header, ...payloads);
}

/**
 * A full box (flags 0) ending in a table of entries of `entrySize` bytes each (EFF-01): one buffer the size of the whole
 * box, its head words then its entries written by a loop, so that no entry is ever passed as an argument and a video of
 * any length stays under the limit of the call stack. {@link box} and {@link fullBox} only take a few fixed payloads.
 */
function tableBox<T>(
  type: string,
  version: number,
  head: readonly number[],
  entries: readonly T[],
  entrySize: number,
  write: (view: DataView, at: number, entry: T) => void,
): Bytes {
  const start = 12 + 4 * head.length;
  const out: Bytes = new Uint8Array(start + entries.length * entrySize);
  const view = new DataView(out.buffer);
  view.setUint32(0, out.byteLength >>> 0, false);
  out.set(ascii(type), 4);
  out[8] = version & 0xff;
  head.forEach((word, index) => {
    view.setUint32(12 + 4 * index, word >>> 0, false);
  });
  let at = start;
  for (const entry of entries) {
    write(view, at, entry);
    at += entrySize;
  }
  return out;
}

const UNITY_MATRIX = concatBytes([
  u32(0x0001_0000), u32(0), u32(0),
  u32(0), u32(0x0001_0000), u32(0),
  u32(0), u32(0), u32(0x4000_0000),
]);

function nclxCodes(colorSpace?: VideoColorSpace): { primaries: number; transfer: number; matrix: number; range: number } {
  const primariesMap: Readonly<Record<string, number>> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9 };
  const transferMap: Readonly<Record<string, number>> = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 };
  const matrixMap: Readonly<Record<string, number>> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 };
  return {
    primaries: (colorSpace?.primaries ? primariesMap[colorSpace.primaries] : undefined) ?? 1,
    transfer: (colorSpace?.transfer ? transferMap[colorSpace.transfer] : undefined) ?? 1,
    matrix: (colorSpace?.matrix ? matrixMap[colorSpace.matrix] : undefined) ?? 1,
    range: colorSpace?.fullRange === true ? 0x80 : 0x00,
  };
}

function buildFtyp(): Bytes {
  return box('ftyp', ascii('isom'), u32(0x0000_0200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'));
}

function buildMvhd(durationTicks: number, nextTrackId: number): Bytes {
  return fullBox(
    'mvhd', 0, 0,
    u32(0), u32(0), u32(MP4_TIMESCALE), u32(durationTicks),
    u32(0x0001_0000), u16(0), new Uint8Array(10),
    UNITY_MATRIX,
    new Uint8Array(24),
    u32(nextTrackId),
  );
}

interface TrackHeader {
  readonly id: number;
  readonly width: number;
  readonly height: number;
  /** 8.8 fixed point: 0 for the image, 1.0 for the sound. */
  readonly volume: number;
}

function buildTkhd(header: TrackHeader, durationTicks: number): Bytes {
  return fullBox(
    'tkhd', 0, 0x000003,
    u32(0), u32(0), u32(header.id), u32(0), u32(durationTicks),
    new Uint8Array(8), u16(0), u16(0), u16(header.volume), u16(0),
    UNITY_MATRIX,
    u32(header.width * 0x1_0000),
    u32(header.height * 0x1_0000),
  );
}

function dataInformation(): Bytes {
  return box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1)));
}

function buildAvc1(width: number, height: number, avcCBytes: Uint8Array, colorSpace?: VideoColorSpace): Bytes {
  const nclx = nclxCodes(colorSpace);
  const colr = box('colr', ascii('nclx'), u16(nclx.primaries), u16(nclx.transfer), u16(nclx.matrix), new Uint8Array([nclx.range]));
  const pasp = box('pasp', u32(1), u32(1));
  const avcC = box('avcC', avcCBytes);
  return box(
    'avc1',
    new Uint8Array(6), u16(1),
    new Uint8Array(16),
    u16(width), u16(height),
    u32(0x0048_0000), u32(0x0048_0000),
    u32(0), u16(1),
    new Uint8Array(32),
    u16(0x0018), u16(0xffff),
    avcC, colr, pasp,
  );
}

function buildStts(samples: readonly StoredSample[]): Bytes {
  const runs: { count: number; delta: number }[] = [];
  for (const sample of samples) {
    const last = runs.at(-1);
    if (last !== undefined && last.delta === sample.deltaTicks) last.count += 1;
    else runs.push({ count: 1, delta: sample.deltaTicks });
  }
  return tableBox('stts', 0, [runs.length], runs, 8, (view, at, run) => {
    view.setUint32(at, run.count >>> 0, false);
    view.setUint32(at + 4, run.delta >>> 0, false);
  });
}

function buildCttsIfNeeded(samples: readonly StoredSample[]): Bytes | null {
  let dts = 0;
  let hasOffset = false;
  const runs: { count: number; offset: number }[] = [];
  for (const sample of samples) {
    const offset = sample.ptsTicks - dts;
    if (offset !== 0) hasOffset = true;
    const last = runs.at(-1);
    if (last !== undefined && last.offset === offset) last.count += 1;
    else runs.push({ count: 1, offset });
    dts += sample.deltaTicks;
  }
  if (!hasOffset) return null;
  return tableBox('ctts', 1, [runs.length], runs, 8, (view, at, run) => {
    view.setUint32(at, run.count >>> 0, false);
    view.setInt32(at + 4, run.offset | 0, false);
  });
}

function buildStss(samples: readonly StoredSample[]): Bytes {
  const syncIndices: number[] = [];
  samples.forEach((sample, index) => {
    if (sample.isKeyFrame) syncIndices.push(index + 1);
  });
  return tableBox('stss', 0, [syncIndices.length], syncIndices, 4, (view, at, index) => {
    view.setUint32(at, index >>> 0, false);
  });
}

/** The chunk offsets of the samples, one chunk a sample (EFF-01: one buffer, filled by a loop): `co64` past 4 GiB, `stco` below. */
export function chunkOffsetBox(offsets: readonly number[], use64BitOffsets: boolean): Bytes {
  if (!use64BitOffsets) {
    return tableBox('stco', 0, [offsets.length], offsets, 4, (view, at, offset) => {
      view.setUint32(at, offset >>> 0, false);
    });
  }
  return tableBox('co64', 0, [offsets.length], offsets, 8, (view, at, offset) => {
    view.setUint32(at, Math.floor(offset / 0x1_0000_0000) >>> 0, false);
    view.setUint32(at + 4, offset >>> 0, false);
  });
}

/** A sample table: the image one has its composition offsets (`ctts`) and key frames (`stss`); every sound sample is a key frame. */
function buildStbl(sampleEntry: Bytes, samples: readonly StoredSample[], offsets: readonly number[], use64BitOffsets: boolean, image: boolean): Bytes {
  const stsd = fullBox('stsd', 0, 0, u32(1), sampleEntry);
  const stts = buildStts(samples);
  const ctts = image ? buildCttsIfNeeded(samples) : null;
  const stss = image ? [buildStss(samples)] : [];
  const stsc = fullBox('stsc', 0, 0, u32(samples.length === 0 ? 0 : 1), ...(samples.length === 0 ? [] : [u32(1), u32(1), u32(1)]));
  const stsz = tableBox('stsz', 0, [0, samples.length], samples, 4, (view, at, sample) => {
    view.setUint32(at, sample.data.byteLength >>> 0, false);
  });
  return box('stbl', stsd, stts, ...(ctts === null ? [] : [ctts]), ...stss, stsc, stsz, chunkOffsetBox(offsets, use64BitOffsets));
}

/** The AudioSpecificConfig of AAC-LC for a rate of the index table and one or two channels, when the encoder gives none. */
function aacConfigOf(audio: AudioTrackConfig): Bytes {
  const index = AAC_RATES.indexOf(audio.sampleRate);
  if (index < 0) throw new Error(`No AudioSpecificConfig can be written for ${String(audio.sampleRate)} Hz: the encoder must give its description.`);
  return u16((AAC_LC << 11) | (index << 7) | (audio.channels << 3));
}

/** The `dOps` body (Opus in ISO BMFF, section 4.3.2): the fields of the identification header, big-endian. */
function opusSpecificOf(head: OpusHead): Bytes {
  const gain: Bytes = new Uint8Array(2);
  new DataView(gain.buffer).setInt16(0, head.outputGain, false);
  return concatBytes([new Uint8Array([0, head.channels]), u16(head.preSkip), u32(head.inputSampleRate), gain, new Uint8Array([head.mappingFamily]), head.mappingTable]);
}

function mp4SoundOf(audio: AudioTrackConfig): Mp4Sound {
  if (audio.codec === 'opus') {
    return { codec: 'opus', channels: audio.channels, timescale: OPUS_RATE, decoderConfig: opusSpecificOf(readOpusHead(opusHeadOf(audio))) };
  }
  const given = audio.description;
  const decoderConfig = given !== undefined && given.byteLength > 0 ? ownBytes(given) : aacConfigOf(audio);
  return { codec: 'aac', channels: audio.channels, timescale: audio.sampleRate, decoderConfig };
}

/** Largest sample, peak bits in any second, and mean bits a second of a track (ISO/IEC 14496-1, DecoderConfigDescriptor). */
function bitRatesOf(samples: readonly StoredSample[], timescale: number): { readonly buffer: number; readonly peak: number; readonly mean: number } {
  const starts: number[] = [];
  let ticks = 0;
  let total = 0;
  let largest = 0;
  let windowBytes = 0;
  let peakBytes = 0;
  let first = 0;
  samples.forEach((sample, index) => {
    starts.push(ticks);
    ticks += sample.deltaTicks;
    total += sample.data.byteLength;
    largest = Math.max(largest, sample.data.byteLength);
    windowBytes += sample.data.byteLength;
    while ((starts[index] ?? 0) - (starts[first] ?? 0) >= timescale) {
      windowBytes -= samples[first]?.data.byteLength ?? 0;
      first += 1;
    }
    peakBytes = Math.max(peakBytes, windowBytes);
  });
  return { buffer: Math.min(largest, 0xff_ffff), peak: peakBytes * 8, mean: ticks === 0 ? 0 : Math.round((total * 8 * timescale) / ticks) };
}

/** An MPEG-4 descriptor: its tag, its size in four groups of seven bits (as common writers do), its body. */
function descriptor(tag: number, ...payloads: readonly Uint8Array[]): Bytes {
  const body = concatBytes(payloads);
  const size = body.byteLength;
  const head = new Uint8Array([tag, 0x80 | ((size >>> 21) & 0x7f), 0x80 | ((size >>> 14) & 0x7f), 0x80 | ((size >>> 7) & 0x7f), size & 0x7f]);
  return concatBytes([head, body]);
}

/** `esds` (ISO/IEC 14496-14, 3.1.2): an audio stream of ISO/IEC 14496-3 (0x40), its rates, and its AudioSpecificConfig. */
function buildEsds(audioSpecificConfig: Uint8Array, samples: readonly StoredSample[], timescale: number): Bytes {
  const rates = bitRatesOf(samples, timescale);
  const buffer = new Uint8Array([(rates.buffer >>> 16) & 0xff, (rates.buffer >>> 8) & 0xff, rates.buffer & 0xff]);
  const decoder = descriptor(0x04, new Uint8Array([0x40, 0x15]), buffer, u32(rates.peak), u32(rates.mean), descriptor(0x05, audioSpecificConfig));
  return fullBox('esds', 0, 0, descriptor(0x03, u16(0), new Uint8Array([0]), decoder, descriptor(0x06, new Uint8Array([0x02]))));
}

/** The audio sample entry (ISO/IEC 14496-12, 12.2.3): `Opus` with its `dOps`, or `mp4a` with its `esds`; a rate past 16 bits is written 0. */
function buildSoundEntry(sound: Mp4Sound, samples: readonly StoredSample[]): Bytes {
  const rate = sound.timescale <= 0xffff ? sound.timescale : 0;
  const config = sound.codec === 'opus' ? box('dOps', sound.decoderConfig) : buildEsds(sound.decoderConfig, samples, sound.timescale);
  return box(
    sound.codec === 'opus' ? 'Opus' : 'mp4a',
    new Uint8Array(6), u16(1),
    new Uint8Array(8),
    u16(sound.channels), u16(16),
    u16(0), u16(0),
    u32(rate * 0x1_0000),
    config,
  );
}

const toMovieTicks = (ticks: number, timescale: number): number => Math.round((ticks * MP4_TIMESCALE) / timescale);

/** The sound `trak` and its length in movie ticks: an empty edit first (`elst`) when its first packet starts late. */
function buildSoundTrak(input: SoundMoov, offsets: readonly number[], use64BitOffsets: boolean): { readonly trak: Bytes; readonly durationTicks: number } {
  const { sound, samples } = input;
  const mediaTicks = samples.reduce((sum, sample) => sum + sample.deltaTicks, 0);
  const lead = toMovieTicks(input.leadTicks, sound.timescale);
  const media = toMovieTicks(mediaTicks, sound.timescale);
  const mdhd = fullBox('mdhd', 0, 0, u32(0), u32(0), u32(sound.timescale), u32(mediaTicks), u16(0x55c4), u16(0));
  const hdlr = fullBox('hdlr', 0, 0, u32(0), ascii('soun'), new Uint8Array(12), ascii('SoundHandler\0'));
  const smhd = fullBox('smhd', 0, 0, u16(0), u16(0));
  const stbl = buildStbl(buildSoundEntry(sound, samples), samples, offsets, use64BitOffsets, false);
  const mdia = box('mdia', mdhd, hdlr, box('minf', smhd, dataInformation(), stbl));
  const edits = lead === 0 ? [] : [box('edts', fullBox('elst', 0, 0, u32(2), u32(lead), u32(0xffff_ffff), u32(0x1_0000), u32(media), u32(0), u32(0x1_0000)))];
  const tkhd = buildTkhd({ id: SOUND_TRACK_ID, width: 0, height: 0, volume: 0x0100 }, lead + media);
  return { trak: box('trak', tkhd, ...edits, mdia), durationTicks: lead + media };
}

interface MoovBuildInput {
  readonly track: VideoTrackConfig;
  readonly avcCBytes: Uint8Array;
  readonly colorSpace?: VideoColorSpace;
  readonly samples: readonly StoredSample[];
  readonly offsets: readonly number[];
  readonly use64BitOffsets: boolean;
  readonly sound: SoundMoov | null;
  readonly soundOffsets: readonly number[];
}

function buildMoov(input: MoovBuildInput): Bytes {
  const { track, samples } = input;
  const durationTicks = samples.reduce((sum, sample) => sum + sample.deltaTicks, 0);
  const mdhd = fullBox('mdhd', 0, 0, u32(0), u32(0), u32(MP4_TIMESCALE), u32(durationTicks), u16(0x55c4), u16(0));
  const hdlr = fullBox('hdlr', 0, 0, u32(0), ascii('vide'), new Uint8Array(12), ascii('VideoHandler\0'));
  const vmhd = fullBox('vmhd', 0, 1, u16(0), new Uint8Array(6));
  const entry = buildAvc1(track.width, track.height, input.avcCBytes, input.colorSpace);
  const minf = box('minf', vmhd, dataInformation(), buildStbl(entry, samples, input.offsets, input.use64BitOffsets, true));
  const mdia = box('mdia', mdhd, hdlr, minf);
  const trak = box('trak', buildTkhd({ id: IMAGE_TRACK_ID, width: track.width, height: track.height, volume: 0 }, durationTicks), mdia);
  if (input.sound === null) return box('moov', buildMvhd(durationTicks, IMAGE_TRACK_ID + 1), trak);
  const sound = buildSoundTrak(input.sound, input.soundOffsets, input.use64BitOffsets);
  return box('moov', buildMvhd(Math.max(durationTicks, sound.durationTicks), SOUND_TRACK_ID + 1), trak, sound.trak);
}

/** Sound samples timed by their packets: each lasts until the next one starts (a pause included), the last one its own duration. */
function soundSamplesOf(stored: readonly StoredSound[]): StoredSample[] {
  return stored.map((sample, index) => {
    const end = stored[index + 1]?.startTicks ?? sample.startTicks + sample.durationTicks;
    return { data: sample.data, isKeyFrame: true, ptsTicks: sample.startTicks, deltaTicks: Math.max(1, end - sample.startTicks) };
  });
}

interface MdatItem {
  readonly data: Bytes;
  readonly sound: boolean;
  /** Decode time, in seconds. */
  readonly time: number;
}

/** The order of `mdat`: the image alone, or both tracks interleaved by decode time, one chunk a sample. */
function mdatItemsOf(samples: readonly StoredSample[], sound: SoundMoov | null): MdatItem[] {
  let ticks = 0;
  const image = samples.map((sample) => {
    const time = ticks / MP4_TIMESCALE;
    ticks += sample.deltaTicks;
    return { data: sample.data, sound: false, time };
  });
  if (sound === null) return image;
  let soundTicks = sound.leadTicks;
  const audio = sound.samples.map((sample) => {
    const time = soundTicks / sound.sound.timescale;
    soundTicks += sample.deltaTicks;
    return { data: sample.data, sound: true, time };
  });
  return interleaveByTime(image, audio, (item) => item.time);
}

type FileInput = Omit<MoovBuildInput, 'offsets' | 'soundOffsets' | 'use64BitOffsets'>;

/** `ftyp`, then `moov` sized before the offsets it holds are known, then `mdat` and its samples as chunks. */
function assembleFile(input: FileInput): Bytes[] {
  const ftyp = buildFtyp();
  const items = mdatItemsOf(input.samples, input.sound);
  const payloadBytes = items.reduce((sum, item) => sum + item.data.byteLength, 0);
  const largeMdat = 8 + payloadBytes > 0xffff_ffff;
  const mdatHeaderSize = largeMdat ? 16 : 8;
  const zeroOffsets = { offsets: input.samples.map(() => 0), soundOffsets: input.sound?.samples.map(() => 0) ?? [] };
  const probeMoov = buildMoov({ ...input, ...zeroOffsets, use64BitOffsets: false });
  const use64BitOffsets = ftyp.byteLength + probeMoov.byteLength + mdatHeaderSize + payloadBytes > 0xffff_ffff;
  const sizedMoov = use64BitOffsets ? buildMoov({ ...input, ...zeroOffsets, use64BitOffsets: true }) : probeMoov;
  const offsets: number[] = [];
  const soundOffsets: number[] = [];
  let running = ftyp.byteLength + sizedMoov.byteLength + mdatHeaderSize;
  for (const item of items) {
    (item.sound ? soundOffsets : offsets).push(running);
    running += item.data.byteLength;
  }
  const moov = buildMoov({ ...input, offsets, soundOffsets, use64BitOffsets });
  const mdatHeader = largeMdat
    ? concatBytes([u32(1), ascii('mdat'), u64(16 + payloadBytes)])
    : concatBytes([u32(8 + payloadBytes), ascii('mdat')]);
  return [ftyp, moov, mdatHeader, ...items.map((item) => item.data)];
}

export class Mp4Muxer implements VideoMuxer {
  private readonly options: VideoMuxerOptions;
  private track: VideoTrackConfig | null = null;
  private decoderDescription: Bytes | undefined;
  private colorSpace: VideoColorSpace | undefined;
  private sound: Mp4Sound | null = null;
  private readonly samples: StoredSample[] = [];
  private readonly soundSamples: StoredSound[] = [];
  private lastSoundUs = Number.NEGATIVE_INFINITY;
  private closed = false;

  /** `options.audio`: the optional sound track, AAC or Opus (or given to {@link open}). */
  constructor(options: VideoMuxerOptions = {}) {
    this.options = options;
  }

  open(track: VideoTrackConfig): void {
    if (this.track !== null) throw new Error('Mp4Muxer is already open.');
    const audio = soundTrackOf(this.options, track);
    this.sound = audio === null ? null : mp4SoundOf(audio);
    this.track = track;
    this.decoderDescription = track.decoderDescription === undefined ? undefined : ownBytes(track.decoderDescription);
    this.colorSpace = track.colorSpace;
  }

  /** One AAC or Opus packet, in time order: a sample of the sound track, timed in the ticks of that track. */
  addAudioChunk(chunk: EncodedAudioSample): void {
    if (this.track === null || this.closed) throw new Error('Mp4Muxer is not open for writing.');
    if (this.sound === null) throw new Error('Mp4Muxer has no sound track.');
    if (chunk.timestampUs <= this.lastSoundUs) throw new Error('Sound packets must come in time order.');
    this.lastSoundUs = chunk.timestampUs;
    const rate = this.sound.timescale;
    this.soundSamples.push({
      data: ownBytes(chunk.data),
      startTicks: Math.max(0, Math.round((chunk.timestampUs * rate) / 1_000_000)),
      durationTicks: Math.max(1, Math.round((chunk.durationUs * rate) / 1_000_000)),
    });
  }

  addSample(sample: EncodedVideoSample): void {
    if (this.track === null || this.closed) throw new Error('Mp4Muxer is not open for writing.');
    if (sample.decoderDescription !== undefined && sample.decoderDescription.byteLength > 0) {
      this.decoderDescription = ownBytes(sample.decoderDescription);
    }
    if (sample.colorSpace !== undefined) {
      this.colorSpace = sample.colorSpace;
    }
    const ptsTicks = Math.max(0, Math.round((sample.timestampUs * MP4_TIMESCALE) / 1_000_000));
    const deltaTicks = Math.max(1, Math.round((sample.durationUs * MP4_TIMESCALE) / 1_000_000));
    this.samples.push({
      data: ownBytes(sample.data),
      isKeyFrame: sample.isKeyFrame,
      ptsTicks,
      deltaTicks,
    });
  }

  finalize(): Bytes[] {
    if (this.track === null || this.closed) throw new Error('Mp4Muxer cannot be finalized.');
    this.closed = true;
    const avcCBytes = this.decoderDescription;
    if (avcCBytes === undefined || avcCBytes.byteLength === 0) {
      this.samples.length = 0;
      this.soundSamples.length = 0;
      throw new Error('Missing H.264 decoder configuration (avcC).');
    }
    // A sound track that got no packet is left out: the file is then the image-only file, byte for byte.
    const first = this.soundSamples[0];
    const sound = this.sound === null || first === undefined
      ? null
      : { sound: this.sound, samples: soundSamplesOf(this.soundSamples), leadTicks: first.startTicks };
    const chunks = assembleFile({ track: this.track, avcCBytes, colorSpace: this.colorSpace, samples: this.samples, sound });
    this.samples.length = 0;
    this.soundSamples.length = 0;
    return chunks;
  }
}
