// videoMuxerSound.test.ts
// Sound track tests for `Mp4Muxer` and `WebmMuxer`: AAC (`mp4a`, `esds`) and Opus (`Opus`, `dOps`) sample entries, times taken from the packets, empty edit, samples interleaved with the image in `mdat`, WebM `A_OPUS` track and interleaved blocks, refusals, image-only bytes when no packet comes, and 100 000 packets under the limit of the call stack.
// @vitest-environment node
// Bytes only, no page, as in videoMuxers.test.ts.

import { createHash } from 'node:crypto';
import { Mp4Muxer } from './mp4Muxer.ts';
import type { AudioTrackConfig, EncodedAudioSample, EncodedVideoSample, VideoMuxer, VideoTrackConfig } from './videoTypes.ts';
import { WebmMuxer } from './webmMuxer.ts';

const FRAME_US = Math.round(1_000_000 / 24);
const AAC_US = 1_024_000_000 / 48_000;
const OPUS_US = 20_000;
const TEST_AVCC = new Uint8Array([0x01, 0x64, 0x00, 0x28, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, 0x28, 0x01, 0x00, 0x02, 0x68, 0xee]);
const H264: VideoTrackConfig = { width: 1280, height: 720, fps: 24, codec: 'avc1.640028', decoderDescription: TEST_AVCC };
const VP9: VideoTrackConfig = { width: 1280, height: 720, fps: 24, codec: 'vp09.00.41.08' };
/** An Opus identification header (RFC 7845): version 1, mono, pre-skip 312, input at 48 kHz, no gain, mapping family 0. */
const OPUS_HEAD = new Uint8Array([0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, 1, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0]);
/** AAC-LC AudioSpecificConfig, 48 kHz, mono. */
const AAC_48K_MONO = new Uint8Array([0x11, 0x88]);
const AAC: AudioTrackConfig = { codec: 'aac', sampleRate: 48_000, channels: 1, description: AAC_48K_MONO };
const OPUS: AudioTrackConfig = { codec: 'opus', sampleRate: 48_000, channels: 1, description: OPUS_HEAD };
const IMAGE_MARK = 0x11;
const SOUND_MARK = 0x22;

/** Image frame `i`: a key frame every six, two bytes that name it. */
const frame = (i: number): EncodedVideoSample => ({
  data: new Uint8Array([IMAGE_MARK, i & 0xff]), isKeyFrame: i % 6 === 0, timestampUs: i * FRAME_US, durationUs: FRAME_US,
});

/** Sound packet `i` of `frameUs` after `startUs`: four or five bytes, the first four naming it. */
function packet(i: number, frameUs: number, startUs = 0): EncodedAudioSample {
  const data = new Uint8Array(4 + (i % 2));
  data.set([SOUND_MARK, i & 0xff, (i >>> 8) & 0xff, (i >>> 16) & 0xff]);
  if (i % 2 === 1) data[4] = 0x33;
  return { data, timestampUs: startUs + Math.round(i * frameUs), durationUs: Math.round(frameUs) };
}

const packets = (count: number, frameUs: number, startUs = 0): EncodedAudioSample[] =>
  Array.from({ length: count }, (_, i) => packet(i, frameUs, startUs));

function join(chunks: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((sum, part) => sum + part.byteLength, 0));
  let at = 0;
  for (const part of chunks) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

/** All the image frames, then all the sound packets: the muxer orders them by time itself. */
function mux(muxer: VideoMuxer, track: VideoTrackConfig, frames: number, sound: readonly EncodedAudioSample[]): Uint8Array {
  muxer.open(track);
  for (let i = 0; i < frames; i++) muxer.addSample(frame(i));
  for (const item of sound) muxer.addAudioChunk(item);
  return join(muxer.finalize());
}

const sha = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const view = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const u16 = (bytes: Uint8Array, at: number): number => view(bytes).getUint16(at, false);
const u32 = (bytes: Uint8Array, at: number): number => view(bytes).getUint32(at, false);
const text = (bytes: Uint8Array, at: number, length: number): string => new TextDecoder().decode(bytes.subarray(at, at + length));
const listOf = (bytes: Uint8Array, from: number, to: number): number[] => Array.from(bytes.subarray(from, to));

interface Box {
  readonly type: string;
  readonly body: number;
  readonly end: number;
  readonly children: readonly Box[];
}

/** Boxes that hold boxes, and the bytes before their first child (a sample description, the sample entries). */
const CHILD_SKIP: Readonly<Record<string, number>> = { moov: 0, trak: 0, edts: 0, mdia: 0, minf: 0, dinf: 0, stbl: 0, stsd: 8, avc1: 78, mp4a: 28, Opus: 28 };

function boxes(bytes: Uint8Array, from = 0, to = bytes.byteLength): Box[] {
  const out: Box[] = [];
  let at = from;
  while (at < to) {
    const size = u32(bytes, at);
    const type = text(bytes, at + 4, 4);
    if (size < 8 || at + size > to) throw new Error(`Box ${type} at ${String(at)} overflows its parent`);
    const skip = CHILD_SKIP[type];
    out.push({ type, body: at + 8, end: at + size, children: skip === undefined ? [] : boxes(bytes, at + 8 + skip, at + size) });
    at += size;
  }
  return out;
}

function pick(list: readonly Box[], ...path: readonly string[]): Box {
  let level = list;
  let found: Box | undefined;
  for (const type of path) {
    found = level.find((item) => item.type === type);
    if (found === undefined) throw new Error(`Missing box ${path.join('/')}`);
    level = found.children;
  }
  if (found === undefined) throw new Error('Empty box path');
  return found;
}

const types = (list: readonly Box[]): string[] => list.map((item) => item.type);

/** The entry count of a table box (at `countAt` of its body) and every 32-bit word after it. */
function table(bytes: Uint8Array, box: Box, countAt: number): { readonly count: number; readonly words: number[] } {
  const words: number[] = [];
  for (let at = box.body + countAt + 4; at < box.end; at += 4) words.push(u32(bytes, at));
  return { count: u32(bytes, box.body + countAt), words };
}

/** Run-length words (count, value) back to one value a sample. */
function expand(words: readonly number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k + 1 < words.length; k += 2) {
    for (let n = 0; n < (words[k] ?? 0); n++) out.push(words[k + 1] ?? 0);
  }
  return out;
}

interface Mp4Track {
  readonly trak: Box;
  readonly stbl: Box;
  readonly timescale: number;
  readonly mediaTicks: number;
  readonly sizes: readonly number[];
  readonly offsets: readonly number[];
  readonly deltas: readonly number[];
  readonly runs: number;
}

function mp4Track(bytes: Uint8Array, trak: Box): Mp4Track {
  const stbl = pick(trak.children, 'mdia', 'minf', 'stbl');
  const mdhd = pick(trak.children, 'mdia', 'mdhd');
  const stts = table(bytes, pick(stbl.children, 'stts'), 4);
  return {
    trak, stbl, timescale: u32(bytes, mdhd.body + 12), mediaTicks: u32(bytes, mdhd.body + 16),
    sizes: table(bytes, pick(stbl.children, 'stsz'), 8).words, offsets: table(bytes, pick(stbl.children, 'stco'), 4).words,
    deltas: expand(stts.words), runs: stts.count,
  };
}

function mp4Parts(bytes: Uint8Array): { readonly top: Box[]; readonly moov: Box; readonly image: Mp4Track; readonly sound: Mp4Track } {
  const top = boxes(bytes);
  const moov = pick(top, 'moov');
  const [image, sound] = moov.children.filter((item) => item.type === 'trak');
  if (image === undefined || sound === undefined) throw new Error('Expected two tracks');
  return { top, moov, image: mp4Track(bytes, image), sound: mp4Track(bytes, sound) };
}

/** Start of each sample in seconds: `leadTicks` then the deltas laid end to end. */
function startsOf(track: Mp4Track, leadTicks = 0): number[] {
  let ticks = leadTicks;
  return track.deltas.map((delta) => {
    const start = ticks / track.timescale;
    ticks += delta;
    return start;
  });
}

/**
 * Every sample of both tracks in `mdat` order: back to back from the start of `mdat` to its end, each at the bytes that
 * name it, and in time order, the image first at a tie.
 */
function expectInterleaved(bytes: Uint8Array, mdat: Box, tracks: readonly { readonly track: Mp4Track; readonly starts: readonly number[] }[]): void {
  const all = tracks.flatMap(({ track, starts }, kind) =>
    track.offsets.map((offset, index) => ({ offset, index, kind, size: track.sizes[index] ?? -1, start: starts[index] ?? -1 })));
  all.sort((a, b) => a.offset - b.offset);
  let at = mdat.body;
  const faults = { packing: -1, naming: -1, order: -1 };
  all.forEach((sample, k) => {
    const before = all[k - 1];
    if (sample.offset !== at && faults.packing < 0) faults.packing = k;
    const named = bytes[sample.offset] === (sample.kind === 0 ? IMAGE_MARK : SOUND_MARK) && bytes[sample.offset + 1] === (sample.index & 0xff);
    if (!named && faults.naming < 0) faults.naming = k;
    const late = before !== undefined && (sample.start < before.start || (sample.start === before.start && sample.kind < before.kind));
    if (late && faults.order < 0) faults.order = k;
    at = sample.offset + sample.size;
  });
  expect([faults, at]).toEqual([{ packing: -1, naming: -1, order: -1 }, mdat.end]);
}

/** The MPEG-4 descriptors (a tag, then a size in groups of seven bits) between two offsets. */
function descriptors(bytes: Uint8Array, from: number, to: number): { readonly tag: number; readonly data: number; readonly end: number }[] {
  const out: { tag: number; data: number; end: number }[] = [];
  let at = from;
  while (at < to) {
    let size = 0;
    let k = at + 1;
    let more = true;
    while (more) {
      const byte = bytes[k] ?? 0;
      size = size * 128 + (byte & 0x7f);
      more = (byte & 0x80) !== 0;
      k += 1;
    }
    out.push({ tag: bytes[at] ?? 0, data: k, end: k + size });
    at = k + size;
  }
  return out;
}

describe('Mp4Muxer AAC sound track', () => {
  it('writes an mp4a track beside the image: its esds, its times, and its samples interleaved with the image in mdat', () => {
    const sound = packets(30, AAC_US);
    const bytes = mux(new Mp4Muxer({ audio: AAC }), H264, 12, sound);
    const { top, moov, image, sound: track } = mp4Parts(bytes);
    const mvhd = pick(moov.children, 'mvhd');
    const tkhd = pick(track.trak.children, 'tkhd');
    expect([types(top), types(moov.children), u32(bytes, mvhd.body + 12), u32(bytes, mvhd.body + 16), u32(bytes, mvhd.end - 4)])
      .toEqual([['ftyp', 'moov', 'mdat'], ['mvhd', 'trak', 'trak'], 90_000, 57_600, 3]);
    expect([bytes[tkhd.body + 3], u32(bytes, tkhd.body + 12), u32(bytes, tkhd.body + 20), u16(bytes, tkhd.body + 36), u32(bytes, tkhd.body + 76), u32(bytes, tkhd.body + 80)])
      .toEqual([3, 2, 57_600, 0x0100, 0, 0]);
    expect([text(bytes, pick(track.trak.children, 'mdia', 'hdlr').body + 8, 4), types(pick(track.trak.children, 'mdia', 'minf').children)])
      .toEqual(['soun', ['smhd', 'dinf', 'stbl']]);
    expect([types(track.stbl.children), types(image.stbl.children), u32(bytes, pick(image.trak.children, 'tkhd').body + 12)])
      .toEqual([['stsd', 'stts', 'stsc', 'stsz', 'stco'], ['stsd', 'stts', 'stss', 'stsc', 'stsz', 'stco'], 1]);
    expect([track.timescale, track.mediaTicks, track.runs, track.deltas, track.sizes])
      .toEqual([48_000, 30_720, 1, sound.map(() => 1024), sound.map((item) => item.data.byteLength)]);
    const entry = pick(track.stbl.children, 'stsd', 'mp4a');
    expect([u16(bytes, entry.body + 16), u16(bytes, entry.body + 18), u32(bytes, entry.body + 24), types(entry.children)]).toEqual([1, 16, 48_000 * 0x1_0000, ['esds']]);
    expectInterleaved(bytes, pick(top, 'mdat'), [{ track: image, starts: startsOf(image) }, { track, starts: startsOf(track) }]);
  });

  it('describes the AAC stream in esds: object type, buffer, bit rates over the track, and the AudioSpecificConfig of the encoder', () => {
    const sound = packets(30, AAC_US);
    const bytes = mux(new Mp4Muxer({ audio: AAC }), H264, 12, sound);
    const esds = pick(mp4Parts(bytes).sound.stbl.children, 'stsd', 'mp4a', 'esds');
    const [es] = descriptors(bytes, esds.body + 4, esds.end);
    if (es === undefined) throw new Error('Missing ES descriptor');
    const [config, sl] = descriptors(bytes, es.data + 3, es.end);
    if (config === undefined || sl === undefined) throw new Error('Missing decoder or SL descriptor');
    const [specific] = descriptors(bytes, config.data + 13, config.end);
    if (specific === undefined) throw new Error('Missing decoder specific info');
    const total = sound.reduce((sum, item) => sum + item.data.byteLength, 0);
    const buffer = ((bytes[config.data + 2] ?? 0) << 16) | u16(bytes, config.data + 3);
    expect([es.tag, config.tag, sl.tag, specific.tag, bytes[config.data], bytes[config.data + 1]]).toEqual([3, 4, 6, 5, 0x40, 0x15]);
    expect([buffer, u32(bytes, config.data + 5), u32(bytes, config.data + 9)]).toEqual([5, total * 8, Math.round((total * 8 * 48_000) / 30_720)]);
    expect([listOf(bytes, specific.data, specific.end), listOf(bytes, sl.data, sl.end)]).toEqual([[...AAC_48K_MONO], [2]]);
  });
});

describe('Mp4Muxer Opus sound track and the decoder configurations it writes itself', () => {
  it('writes an Opus entry at 48 kHz and a dOps read from the identification header of the encoder', () => {
    const sound = packets(25, OPUS_US);
    const bytes = mux(new Mp4Muxer(), { ...H264, audio: OPUS }, 12, sound);
    const { top, image, sound: track } = mp4Parts(bytes);
    const entry = pick(track.stbl.children, 'stsd', 'Opus');
    const dOps = pick(entry.children, 'dOps');
    expect([u16(bytes, entry.body + 16), u16(bytes, entry.body + 18), u32(bytes, entry.body + 24)]).toEqual([1, 16, 48_000 * 0x1_0000]);
    expect(listOf(bytes, dOps.body, dOps.end)).toEqual([0, 1, 0x01, 0x38, 0, 0, 0xbb, 0x80, 0, 0, 0]);
    expect([track.timescale, track.mediaTicks, track.runs, track.deltas]).toEqual([48_000, 24_000, 1, sound.map(() => 960)]);
    expectInterleaved(bytes, pick(top, 'mdat'), [{ track: image, starts: startsOf(image) }, { track, starts: startsOf(track) }]);
  });

  it('writes its own dOps and AudioSpecificConfig, for mono, when the encoder gives no description', () => {
    const configOf = (audio: AudioTrackConfig, entry: 'Opus' | 'mp4a'): { body: number[]; timescale: number } => {
      const bytes = mux(new Mp4Muxer({ audio }), H264, 2, packets(3, OPUS_US));
      const track = mp4Parts(bytes).sound;
      const holder = pick(track.stbl.children, 'stsd', entry);
      if (entry === 'Opus') return { body: listOf(bytes, pick(holder.children, 'dOps').body, holder.end), timescale: track.timescale };
      const esds = pick(holder.children, 'esds');
      const specific = descriptors(bytes, esds.body + 4, esds.end).flatMap((es) => descriptors(bytes, es.data + 3, es.end))
        .flatMap((inner) => (inner.tag === 4 ? descriptors(bytes, inner.data + 13, inner.end) : []));
      return { body: specific.flatMap((item) => listOf(bytes, item.data, item.end)), timescale: track.timescale };
    };
    expect(configOf({ codec: 'opus', sampleRate: 24_000, channels: 1 }, 'Opus')).toEqual({ body: [0, 1, 0, 0, 0, 0, 0x5d, 0xc0, 0, 0, 0], timescale: 48_000 });
    expect(configOf({ codec: 'aac', sampleRate: 48_000, channels: 1 }, 'mp4a')).toEqual({ body: [0x11, 0x88], timescale: 48_000 });
    expect(configOf({ codec: 'aac', sampleRate: 44_100, channels: 1 }, 'mp4a')).toEqual({ body: [0x12, 0x08], timescale: 44_100 });
  });
});

describe('Mp4Muxer sound times taken from the packets', () => {
  it('stretches the sample before a pause, and opens the track with an empty edit when its first packet comes late', () => {
    const sound = [...packets(10, AAC_US, 500_000), ...packets(20, AAC_US, 1_500_000).slice(10)];
    const bytes = mux(new Mp4Muxer({ audio: AAC }), H264, 12, sound);
    const { top, moov, image, sound: track } = mp4Parts(bytes);
    const starts = sound.map((item) => Math.round((item.timestampUs * 48_000) / 1_000_000));
    const deltas = starts.map((start, i) => (starts[i + 1] ?? start + 1024) - start);
    const lead = starts[0] ?? 0;
    const media = Math.round((deltas.reduce((sum, delta) => sum + delta, 0) * 90_000) / 48_000);
    const elst = pick(track.trak.children, 'edts', 'elst');
    expect([track.deltas, types(track.trak.children)]).toEqual([deltas, ['tkhd', 'edts', 'mdia']]);
    expect([u32(bytes, elst.body + 4), u32(bytes, elst.body + 8), view(bytes).getInt32(elst.body + 12, false), u32(bytes, elst.body + 16)])
      .toEqual([2, 45_000, -1, 0x1_0000]);
    expect([u32(bytes, elst.body + 20), u32(bytes, elst.body + 24), u32(bytes, elst.body + 28), elst.end - elst.body]).toEqual([media, 0, 0x1_0000, 32]);
    expect([u32(bytes, pick(track.trak.children, 'tkhd').body + 20), u32(bytes, pick(moov.children, 'mvhd').body + 16)]).toEqual([45_000 + media, 45_000 + media]);
    expectInterleaved(bytes, pick(top, 'mdat'), [{ track: image, starts: startsOf(image) }, { track, starts: startsOf(track, lead) }]);
  });
});

interface Span {
  readonly id: number;
  readonly start: number;
  readonly data: number;
  readonly end: number;
}

function vint(bytes: Uint8Array, at: number, unmark: boolean): { readonly value: number; readonly length: number } {
  const first = bytes[at] ?? 0;
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && (first & mask) === 0) {
    length += 1;
    mask >>>= 1;
  }
  let value = unmark ? first & (mask - 1) : first;
  for (let i = 1; i < length; i++) value = value * 256 + (bytes[at + i] ?? 0);
  return { value, length };
}

function spans(bytes: Uint8Array, from: number, to: number): Span[] {
  const out: Span[] = [];
  let at = from;
  while (at < to) {
    const id = vint(bytes, at, false);
    const size = vint(bytes, at + id.length, true);
    const data = at + id.length + size.length;
    out.push({ id: id.value, start: at, data, end: data + size.value });
    at = data + size.value;
  }
  if (at !== to) throw new Error(`EBML elements end at ${String(at)}, not ${String(to)}`);
  return out;
}

function field(bytes: Uint8Array, parent: Span, id: number): Span {
  const found = spans(bytes, parent.data, parent.end).find((item) => item.id === id);
  if (found === undefined) throw new Error(`Missing EBML element ${id.toString(16)}`);
  return found;
}

const uintOf = (bytes: Uint8Array, span: Span): number => bytes.subarray(span.data, span.end).reduce((value, byte) => value * 256 + byte, 0);

interface Block {
  readonly track: number;
  readonly index: number;
  readonly timeMs: number;
  readonly relative: number;
  readonly flags: number;
}

function webmParts(bytes: Uint8Array): { readonly segment: Span; readonly children: Span[]; readonly clusterTimes: number[]; readonly blocks: Block[] } {
  const segment = spans(bytes, 0, bytes.byteLength)[1];
  if (segment === undefined) throw new Error('Missing Segment');
  const children = spans(bytes, segment.data, segment.end);
  const clusterTimes: number[] = [];
  const blocks: Block[] = [];
  for (const cluster of children.filter((item) => item.id === 0x1f43b675)) {
    const parts = spans(bytes, cluster.data, cluster.end);
    const time = uintOf(bytes, parts.find((part) => part.id === 0xe7) ?? cluster);
    clusterTimes.push(time);
    for (const part of parts.filter((item) => item.id === 0xa3)) {
      const relative = view(bytes).getInt16(part.data + 1, false);
      const index = (bytes[part.data + 5] ?? 0) + (bytes[part.data + 6] ?? 0) * 256 + (bytes[part.data + 7] ?? 0) * 65_536;
      const track = vint(bytes, part.data, true).value;
      blocks.push({ track, index: track === 1 ? (bytes[part.data + 5] ?? 0) : index, timeMs: time + relative, relative, flags: bytes[part.data + 3] ?? 0 });
    }
  }
  return { segment, children, clusterTimes, blocks };
}

/** Each track's blocks in the order it was given, at the times of its packets, all of them in time order, the image first at a tie. */
function expectBlocks(blocks: readonly Block[], imageTimes: readonly number[], soundTimes: readonly number[]): void {
  const ofTrack = (track: number): readonly Block[] => blocks.filter((block) => block.track === track);
  const late = blocks.findIndex((block, k) => {
    const before = blocks[k - 1];
    return before !== undefined && (block.timeMs < before.timeMs || (block.timeMs === before.timeMs && block.track < before.track));
  });
  expect([ofTrack(1).map((block) => block.timeMs), ofTrack(2).map((block) => block.timeMs), late]).toEqual([imageTimes, soundTimes, -1]);
  expect([ofTrack(1).map((block) => block.index), ofTrack(2).map((block) => block.index)])
    .toEqual([imageTimes.map((_, i) => i & 0xff), soundTimes.map((_, i) => i)]);
  expect(ofTrack(2).every((block) => block.flags === 0x80)).toBe(true);
}

describe('WebmMuxer Opus sound track', () => {
  it('writes an A_OPUS TrackEntry, and its blocks interleaved with the image in time order, clusters opened by image key frames', () => {
    const sound = packets(30, OPUS_US);
    const bytes = mux(new WebmMuxer({ audio: OPUS }), VP9, 12, sound);
    const { segment, children, clusterTimes, blocks } = webmParts(bytes);
    const tracks = spans(bytes, field(bytes, segment, 0x1654ae6b).data, field(bytes, segment, 0x1654ae6b).end);
    const audio = tracks[1];
    if (audio === undefined) throw new Error('Missing sound TrackEntry');
    const values = [0xd7, 0x73c5, 0x83, 0x9c, 0x56aa, 0x56bb].map((id) => uintOf(bytes, field(bytes, audio, id)));
    const codecPrivate = field(bytes, audio, 0x63a2);
    const settings = field(bytes, audio, 0xe1);
    const rate = view(bytes).getFloat64(field(bytes, settings, 0xb5).data, false);
    const durationMs = view(bytes).getFloat64(field(bytes, field(bytes, segment, 0x1549a966), 0x4489).data, false);
    expect([children.map((item) => item.id), tracks.length, uintOf(bytes, field(bytes, tracks[0] ?? audio, 0xd7)), durationMs])
      .toEqual([[0x114d9b74, 0x1549a966, 0x1654ae6b, 0x1f43b675, 0x1f43b675, 0x1c53bb6b], 2, 1, 600]);
    expect([values, text(bytes, field(bytes, audio, 0x86).data, 6), listOf(bytes, codecPrivate.data, codecPrivate.end)])
      .toEqual([[2, 2, 2, 0, 6_500_000, 80_000_000], 'A_OPUS', [...OPUS_HEAD]]);
    expect([rate, uintOf(bytes, field(bytes, settings, 0x9f)), clusterTimes]).toEqual([48_000, 1, [0, 250]]);
    expectBlocks(blocks, Array.from({ length: 12 }, (_, i) => Math.round((i * FRAME_US) / 1000)), sound.map((item) => item.timestampUs / 1000));
  });

  it('opens a cluster at 30 s when only the sound goes on, so that each block time fits its 16 bits', () => {
    const sound = packets(2_000, OPUS_US);
    const { clusterTimes, blocks } = webmParts(mux(new WebmMuxer({ audio: OPUS }), VP9, 1, sound));
    expect(clusterTimes).toEqual([0, 30_000]);
    expectBlocks(blocks, [0], sound.map((item) => item.timestampUs / 1000));
  });

  it('writes its own identification header, for mono, when the encoder gives no description', () => {
    const bytes = mux(new WebmMuxer({ audio: { codec: 'opus', sampleRate: 24_000, channels: 1 } }), VP9, 2, packets(3, OPUS_US));
    const { segment } = webmParts(bytes);
    const audio = spans(bytes, field(bytes, segment, 0x1654ae6b).data, field(bytes, segment, 0x1654ae6b).end)[1];
    if (audio === undefined) throw new Error('Missing sound TrackEntry');
    const codecPrivate = field(bytes, audio, 0x63a2);
    expect([listOf(bytes, codecPrivate.data, codecPrivate.end), uintOf(bytes, field(bytes, audio, 0x56aa))])
      .toEqual([[0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, 1, 0, 0, 0xc0, 0x5d, 0, 0, 0, 0, 0], 0]);
  });
});

const MUXERS = [
  ['Mp4Muxer', (audio?: AudioTrackConfig) => new Mp4Muxer(audio === undefined ? undefined : { audio }), H264, AAC],
  ['WebmMuxer', (audio?: AudioTrackConfig) => new WebmMuxer(audio === undefined ? undefined : { audio }), VP9, OPUS],
] as const;

describe('Muxer sound track refusals', () => {
  it.each(MUXERS)('%s refuses a packet without a sound track, before opening, or out of time order, and a track given twice', (_, make, track, audio) => {
    const silent = make();
    silent.open(track);
    expect(() => { silent.addAudioChunk(packet(0, OPUS_US)); }).toThrow(/no sound track/);
    expect(() => { make(audio).addAudioChunk(packet(0, OPUS_US)); }).toThrow(/not open/);
    const muxer = make(audio);
    muxer.open(track);
    muxer.addAudioChunk(packet(1, OPUS_US));
    expect(() => { muxer.addAudioChunk(packet(0, OPUS_US)); }).toThrow(/time order/);
    expect(() => { make(audio).open({ ...track, audio: { ...audio } }); }).toThrow(/given twice/);
    expect(() => { make(audio).open({ ...track, audio }); }).not.toThrow();
  });

  it.each(MUXERS)('%s refuses an Opus description that is no identification header, or that has another channel count', (_, make, track) => {
    const stereoHead = OPUS_HEAD.slice();
    stereoHead[9] = 2;
    expect(() => { make({ ...OPUS, description: new Uint8Array(19) }).open(track); }).toThrow(/OpusHead/);
    expect(() => { make({ ...OPUS, description: OPUS_HEAD.subarray(0, 18) }).open(track); }).toThrow(/OpusHead/);
    expect(() => { make({ ...OPUS, description: stereoHead }).open(track); }).toThrow(/channel count/);
    expect(() => { make({ ...OPUS, sampleRate: 0 }).open(track); }).toThrow(/sample rate/);
  });

  it('refuses AAC in WebM, and an AAC rate that has no AudioSpecificConfig of its own without a description', () => {
    expect(() => { new WebmMuxer({ audio: AAC }).open(VP9); }).toThrow(/Opus sound only/);
    expect(() => { new Mp4Muxer({ audio: { codec: 'aac', sampleRate: 37_000, channels: 1 } }).open(H264); }).toThrow(/AudioSpecificConfig/);
  });
});

describe('Muxer bytes when the sound track gets no packet', () => {
  it.each(MUXERS)('%s writes the image-only file byte for byte', (_, make, track, audio) => {
    const imageOnly = sha(mux(make(), track, 12, []));
    expect([sha(mux(make(audio), track, 12, [])), sha(mux(make(), { ...track, audio }, 12, []))]).toEqual([imageOnly, imageOnly]);
  });
});

const LONG_TRACK = 100_000;

describe('Muxer sound track of 100 000 packets (more than 30 minutes) under the limit of the call stack', () => {
  it('assembles the MP4 with one table entry a packet, interleaved with the image', () => {
    const sound = packets(LONG_TRACK, AAC_US);
    const bytes = mux(new Mp4Muxer({ audio: AAC }), H264, 48, sound);
    const { top, image, sound: track } = mp4Parts(bytes);
    expect([track.sizes.length, track.offsets.length, track.runs, track.mediaTicks]).toEqual([LONG_TRACK, LONG_TRACK, 1, LONG_TRACK * 1024]);
    expectInterleaved(bytes, pick(top, 'mdat'), [{ track: image, starts: startsOf(image) }, { track, starts: startsOf(track) }]);
  });

  it('assembles the WebM with one block a packet, in clusters of less than 30 s', () => {
    const sound = packets(LONG_TRACK, OPUS_US);
    const { clusterTimes, blocks } = webmParts(mux(new WebmMuxer({ audio: OPUS }), VP9, 48, sound));
    expect([clusterTimes.length > LONG_TRACK / 1_500, blocks.every((block) => block.relative < 30_000)]).toEqual([true, true]);
    expectBlocks(blocks, Array.from({ length: 48 }, (_, i) => Math.round((i * FRAME_US) / 1000)), sound.map((item) => item.timestampUs / 1000));
  }, 60_000);
});
