// videoMuxers.test.ts
// Recursive header, box, EBML element, seek-index, colour-space, B-frame `ctts`, and chunked-finalize tests for `Mp4Muxer`, `WebmMuxer`, and `selectVideoCodec` (ADR 131), with sample tables of 200 000 entries and byte-for-byte small videos (EFF-01).
// @vitest-environment node
// Bytes only, no page: jsdom makes each small typed array four to five times slower, and a long video makes millions.

import { createHash } from 'node:crypto';
import { chunkOffsetBox, Mp4Muxer } from './mp4Muxer.ts';
import { canOfferVideoExport, selectVideoCodec, type EncoderProbeEnvironment } from './videoCodecs.ts';
import { VIDEO_FPS, VIDEO_MAX_DURATION_MS, type EncodedVideoSample, type VideoMuxer, type VideoTrackConfig } from './videoTypes.ts';
import { WebmMuxer } from './webmMuxer.ts';

interface ParsedMp4Box {
  readonly type: string;
  readonly offset: number;
  readonly size: number;
  readonly bodyOffset: number;
  readonly body: Uint8Array;
  readonly children: readonly ParsedMp4Box[];
}

const CONTAINER_BOXES = new Set(['moov', 'trak', 'mdia', 'minf', 'dinf', 'stbl', 'stsd', 'avc1']);

function joinChunks(chunks: readonly Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of chunks) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  let out = '';
  for (let i = start; i < start + length; i++) out += String.fromCharCode(bytes[i] ?? 0);
  return out;
}

function parseMp4Boxes(bytes: Uint8Array, baseOffset = 0): ParsedMp4Box[] {
  const boxes: ParsedMp4Box[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let cursor = 0;
  while (cursor + 8 <= bytes.byteLength) {
    const rawSize = view.getUint32(cursor, false);
    const type = readAscii(bytes, cursor + 4, 4);
    const headerSize = rawSize === 1 ? 16 : 8;
    const size = rawSize === 1
      ? view.getUint32(cursor + 8, false) * 0x1_0000_0000 + view.getUint32(cursor + 12, false)
      : rawSize;
    expect(size).toBeGreaterThanOrEqual(headerSize);
    expect(cursor + size).toBeLessThanOrEqual(bytes.byteLength);
    const body = bytes.subarray(cursor + headerSize, cursor + size);
    const childSkip = type === 'stsd' ? 8 : type === 'avc1' ? 78 : 0;
    const children = CONTAINER_BOXES.has(type)
      ? parseMp4Boxes(body.subarray(childSkip), baseOffset + cursor + headerSize + childSkip)
      : [];
    if (CONTAINER_BOXES.has(type)) {
      const childSum = children.reduce((sum, child) => sum + child.size, 0);
      expect(childSkip + childSum).toBe(body.byteLength);
    }
    boxes.push({ type, offset: baseOffset + cursor, size, bodyOffset: baseOffset + cursor + headerSize, body, children });
    cursor += size;
  }
  expect(cursor).toBe(bytes.byteLength);
  return boxes;
}

function findBox(roots: readonly ParsedMp4Box[], path: readonly string[]): ParsedMp4Box {
  let list = roots;
  let current: ParsedMp4Box | undefined;
  for (const segment of path) {
    current = list.find((box) => box.type === segment);
    expect(current).toBeDefined();
    list = current?.children ?? [];
  }
  if (current === undefined) throw new Error(`Missing box ${path.join('/')}`);
  return current;
}

interface EbmlNode {
  readonly idHex: string;
  readonly offset: number;
  readonly dataOffset: number;
  readonly size: number;
  readonly body: Uint8Array;
}

function readVint(bytes: Uint8Array, pos: number, maskMarker: boolean): { value: number; length: number } {
  const first = bytes[pos] ?? 0;
  let width = 1;
  let mask = 0x80;
  while (width <= 8 && (first & mask) === 0) {
    width += 1;
    mask >>>= 1;
  }
  let value = maskMarker ? (first & (mask - 1)) : first;
  for (let i = 1; i < width; i++) value = value * 256 + (bytes[pos + i] ?? 0);
  return { value, length: width };
}

function parseEbmlElements(bytes: Uint8Array, baseOffset = 0): EbmlNode[] {
  const out: EbmlNode[] = [];
  let cursor = 0;
  while (cursor < bytes.byteLength) {
    const idInfo = readVint(bytes, cursor, false);
    const idBytes = bytes.subarray(cursor, cursor + idInfo.length);
    const idHex = [...idBytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    const lenInfo = readVint(bytes, cursor + idInfo.length, true);
    const dataStart = cursor + idInfo.length + lenInfo.length;
    expect(dataStart + lenInfo.value).toBeLessThanOrEqual(bytes.byteLength);
    out.push({
      idHex,
      offset: baseOffset + cursor,
      dataOffset: baseOffset + dataStart,
      size: lenInfo.value,
      body: bytes.subarray(dataStart, dataStart + lenInfo.value),
    });
    cursor = dataStart + lenInfo.value;
  }
  expect(cursor).toBe(bytes.byteLength);
  return out;
}

function readEbmlUint(body: Uint8Array): number {
  let value = 0;
  for (const byte of body) value = value * 256 + byte;
  return value;
}

describe('Mp4Muxer recursive ISO BMFF box headers and sample tables', () => {
  it('writes chunked fast-start MP4 with exact mvhd/tkhd/mdhd/hdlr/avc1/stsc/stsz/stco/mdat headers', () => {
    const muxer = new Mp4Muxer();
    const avcCConfig = new Uint8Array([0x01, 0x64, 0x00, 0x28, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, 0x28, 0x01, 0x00, 0x02, 0x68, 0xee]);
    muxer.open({ width: 1920, height: 1080, fps: 24, codec: 'avc1.640028' });
    const payloads: Uint8Array[] = [];
    const durationUs = Math.round(1_000_000 / 24);
    for (let i = 0; i < 48; i++) {
      const payload = new Uint8Array([0x00, 0x00, 0x00, 0x03 + (i % 3), i & 0xff, (i * 7) & 0xff, ...(i % 3 === 0 ? [0xaa] : i % 3 === 1 ? [0xbb, 0xcc] : [0xdd, 0xee, 0xff])]);
      payloads.push(payload);
      muxer.addSample({
        data: payload,
        isKeyFrame: i === 0 || i === 24,
        timestampUs: i * durationUs,
        durationUs,
        ...(i === 0 ? { decoderDescription: avcCConfig, colorSpace: { primaries: 'bt2020', transfer: 'iec61966-2-1', matrix: 'bt709', fullRange: true } } : {}),
      });
    }
    const chunks = muxer.finalize();
    expect(chunks.length).toBe(3 + 48);
    const mp4 = joinChunks(chunks);
    const top = parseMp4Boxes(mp4);
    expect(top.map((box) => box.type)).toEqual(['ftyp', 'moov', 'mdat']);
    expect(readAscii(top[0]?.body ?? new Uint8Array(), 0, 4)).toBe('isom');

    const expectedTicks = 48 * 3750;
    const mvhdView = new DataView(findBox(top, ['moov', 'mvhd']).body.buffer, findBox(top, ['moov', 'mvhd']).body.byteOffset);
    expect([mvhdView.getUint32(12, false), mvhdView.getUint32(16, false)]).toEqual([90_000, expectedTicks]);

    const tkhdBody = findBox(top, ['moov', 'trak', 'tkhd']).body;
    const tkhdView = new DataView(tkhdBody.buffer, tkhdBody.byteOffset, tkhdBody.byteLength);
    expect([tkhdBody[3], tkhdView.getUint32(20, false), tkhdView.getUint32(76, false), tkhdView.getUint32(80, false)]).toEqual([3, expectedTicks, 1920 * 0x1_0000, 1080 * 0x1_0000]);

    const mdhdBody = findBox(top, ['moov', 'trak', 'mdia', 'mdhd']).body;
    const mdhdView = new DataView(mdhdBody.buffer, mdhdBody.byteOffset, mdhdBody.byteLength);
    expect([mdhdView.getUint32(12, false), mdhdView.getUint32(16, false)]).toEqual([90_000, expectedTicks]);
    expect(readAscii(findBox(top, ['moov', 'trak', 'mdia', 'hdlr']).body, 8, 4)).toBe('vide');
    expect(findBox(top, ['moov', 'trak', 'mdia', 'minf', 'vmhd']).size).toBe(20);

    const avc1 = findBox(top, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1']);
    const avc1View = new DataView(avc1.body.buffer, avc1.body.byteOffset, avc1.body.byteLength);
    expect([avc1View.getUint16(24, false), avc1View.getUint16(26, false)]).toEqual([1920, 1080]);
    expect(findBox(top, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1', 'avcC']).body).toEqual(avcCConfig);

    const colr = findBox(top, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd', 'avc1', 'colr']).body;
    const colrView = new DataView(colr.buffer, colr.byteOffset, colr.byteLength);
    expect([readAscii(colr, 0, 4), colrView.getUint16(4, false), colrView.getUint16(6, false), colrView.getUint16(8, false), colr[10]]).toEqual(['nclx', 9, 13, 1, 0x80]);

    const stsc = findBox(top, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsc']).body;
    const stscView = new DataView(stsc.buffer, stsc.byteOffset, stsc.byteLength);
    expect([stscView.getUint32(4, false), stscView.getUint32(8, false), stscView.getUint32(12, false), stscView.getUint32(16, false)]).toEqual([1, 1, 1, 1]);

    const stsz = findBox(top, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stsz']).body;
    const stszView = new DataView(stsz.buffer, stsz.byteOffset, stsz.byteLength);
    expect([stszView.getUint32(4, false), stszView.getUint32(8, false)]).toEqual([0, 48]);
    const stco = findBox(top, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'stco']).body;
    const stcoView = new DataView(stco.buffer, stco.byteOffset, stco.byteLength);
    expect(stcoView.getUint32(4, false)).toBe(48);
    const totalPayload = payloads.reduce((sum, item) => sum + item.byteLength, 0);
    expect(top[2]?.size).toBe(8 + totalPayload);
    for (let i = 0; i < 48; i++) {
      const expected = payloads[i] ?? new Uint8Array();
      expect(stszView.getUint32(12 + i * 4, false)).toBe(expected.byteLength);
      const offset = stcoView.getUint32(8 + i * 4, false);
      expect(mp4.subarray(offset, offset + expected.byteLength)).toEqual(expected);
    }
  });
});

describe('Mp4Muxer avcC requirement and B-frame ctts composition offsets', () => {
  it('refuses missing avcC in production and emits signed ctts when B-frame timestamps are out of order', () => {
    const missing = new Mp4Muxer();
    missing.open({ width: 1280, height: 720, fps: 24, codec: 'avc1.640028' });
    missing.addSample({ data: new Uint8Array([1, 2, 3]), isKeyFrame: true, timestampUs: 0, durationUs: 41_667 });
    expect(() => missing.finalize()).toThrow(/avcC/);

    const reordered = new Mp4Muxer();
    const avcC = new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 0, 1, 0, 0]);
    reordered.open({ width: 1280, height: 720, fps: 24, codec: 'avc1.640028', decoderDescription: avcC });
    const dur = 40_000;
    reordered.addSample({ data: new Uint8Array([1]), isKeyFrame: true, timestampUs: 0, durationUs: dur });
    reordered.addSample({ data: new Uint8Array([2]), isKeyFrame: false, timestampUs: 2 * dur, durationUs: dur });
    reordered.addSample({ data: new Uint8Array([3]), isKeyFrame: false, timestampUs: dur, durationUs: dur });
    const mp4 = joinChunks(reordered.finalize());
    const top = parseMp4Boxes(mp4);
    const ctts = findBox(top, ['moov', 'trak', 'mdia', 'minf', 'stbl', 'ctts']).body;
    const view = new DataView(ctts.buffer, ctts.byteOffset, ctts.byteLength);
    expect([ctts[0], view.getUint32(4, false), view.getInt32(12, false), view.getInt32(20, false), view.getInt32(28, false)]).toEqual([1, 3, 0, 3600, -3600]);
  });
});

describe('WebmMuxer recursive EBML tree, SeekHead, cluster bounds and Cues', () => {
  it('writes SeekHead, Info, V_VP9/V_VP8 Tracks, <30 s clusters, signed SimpleBlock timestamps and exact Cues offsets', () => {
    const muxer = new WebmMuxer();
    muxer.open({ width: 1280, height: 720, fps: 24, codec: 'vp09.00.41.08' });
    muxer.addSample({ data: new Uint8Array([0x9d, 1]), isKeyFrame: true, timestampUs: 0, durationUs: 1_000_000 });
    muxer.addSample({ data: new Uint8Array([0x10, 2]), isKeyFrame: false, timestampUs: 1_000_000, durationUs: 29_500_000 });
    muxer.addSample({ data: new Uint8Array([0x10, 3]), isKeyFrame: false, timestampUs: 30_500_000, durationUs: 500_000 });
    muxer.addSample({ data: new Uint8Array([0x9d, 4]), isKeyFrame: true, timestampUs: 31_000_000, durationUs: 1_000_000 });
    const chunks = muxer.finalize();
    expect(chunks.length).toBeGreaterThan(8);
    const webm = joinChunks(chunks);
    const roots = parseEbmlElements(webm);
    expect(roots.map((n) => n.idHex)).toEqual(['1a45dfa3', '18538067']);
    const segment = roots[1];
    if (segment === undefined) throw new Error('Missing Segment');
    const children = parseEbmlElements(segment.body, 0);
    expect(children.map((c) => c.idHex)).toEqual(['114d9b74', '1549a966', '1654ae6b', '1f43b675', '1f43b675', '1f43b675', '1c53bb6b']);

    const seekEntries = parseEbmlElements(children[0]?.body ?? new Uint8Array()).map((seek) => {
      const fields = parseEbmlElements(seek.body);
      const idNode = fields.find((f) => f.idHex === '53ab');
      const posNode = fields.find((f) => f.idHex === '53ac');
      return {
        targetHex: [...(idNode?.body ?? new Uint8Array())].map((b) => b.toString(16).padStart(2, '0')).join(''),
        pos: readEbmlUint(posNode?.body ?? new Uint8Array()),
      };
    });
    expect(seekEntries).toEqual([
      { targetHex: '1549a966', pos: children[1]?.offset },
      { targetHex: '1654ae6b', pos: children[2]?.offset },
      { targetHex: '1c53bb6b', pos: children[6]?.offset },
    ]);

    const infoFields = parseEbmlElements(children[1]?.body ?? new Uint8Array());
    expect(readEbmlUint(infoFields.find((f) => f.idHex === '2ad7b1')?.body ?? new Uint8Array())).toBe(1_000_000);
    const durBody = infoFields.find((f) => f.idHex === '4489')?.body ?? new Uint8Array(8);
    expect(new DataView(durBody.buffer, durBody.byteOffset, durBody.byteLength).getFloat64(0, false)).toBe(32_000);
    const muxApp = new TextDecoder().decode(infoFields.find((f) => f.idHex === '4d80')?.body ?? new Uint8Array());
    expect(muxApp).toBe('ebml-video-muxer');

    const trackEntry = parseEbmlElements(children[2]?.body ?? new Uint8Array())[0];
    const trackFields = parseEbmlElements(trackEntry?.body ?? new Uint8Array());
    expect(readEbmlUint(trackFields.find((f) => f.idHex === '83')?.body ?? new Uint8Array())).toBe(1);
    expect(new TextDecoder().decode(trackFields.find((f) => f.idHex === '86')?.body ?? new Uint8Array())).toBe('V_VP9');
    const videoFields = parseEbmlElements(trackFields.find((f) => f.idHex === 'e0')?.body ?? new Uint8Array());
    expect([readEbmlUint(videoFields[0]?.body ?? new Uint8Array()), readEbmlUint(videoFields[1]?.body ?? new Uint8Array())]).toEqual([1280, 720]);

    const clusters = children.filter((c) => c.idHex === '1f43b675');
    const clusterTimes = clusters.map((cluster) => readEbmlUint(parseEbmlElements(cluster.body)[0]?.body ?? new Uint8Array()));
    expect(clusterTimes).toEqual([0, 30_500, 31_000]);
    const firstClusterBlocks = parseEbmlElements(clusters[0]?.body ?? new Uint8Array()).filter((e) => e.idHex === 'a3');
    const block0 = firstClusterBlocks[0]?.body ?? new Uint8Array(4);
    const block1 = firstClusterBlocks[1]?.body ?? new Uint8Array(4);
    expect([block0[3], new DataView(block0.buffer, block0.byteOffset, 4).getInt16(1, false)]).toEqual([0x80, 0]);
    expect([block1[3], new DataView(block1.buffer, block1.byteOffset, 4).getInt16(1, false)]).toEqual([0x00, 1000]);

    const cuePoints = parseEbmlElements(children[6]?.body ?? new Uint8Array()).map((pt) => {
      const pf = parseEbmlElements(pt.body);
      const posFields = parseEbmlElements(pf[1]?.body ?? new Uint8Array());
      return {
        time: readEbmlUint(pf[0]?.body ?? new Uint8Array()),
        offset: readEbmlUint(posFields.find((f) => f.idHex === 'f1')?.body ?? new Uint8Array()),
      };
    });
    expect(cuePoints).toEqual(clusters.map((cluster, idx) => ({ time: clusterTimes[idx], offset: cluster.offset })));
  });
});

const FRAME_US = Math.round(1_000_000 / 24);
const TEST_AVCC = new Uint8Array([0x01, 0x64, 0x00, 0x28, 0xff, 0xe1, 0x00, 0x04, 0x67, 0x64, 0x00, 0x28, 0x01, 0x00, 0x02, 0x68, 0xee]);
const SMALL_VIDEO = 12;
const CEILING_VIDEO = (VIDEO_MAX_DURATION_MS / 1000) * VIDEO_FPS;
const LONG_VIDEO = 200_000;

interface MuxRecipe {
  readonly make: () => VideoMuxer;
  readonly track: VideoTrackConfig;
  readonly sample: (index: number) => EncodedVideoSample;
}

const payloadOf = (i: number): Uint8Array => Uint8Array.from({ length: 1 + (i % 3) }, (_, k) => (i * 7 + k) & 0xff);
/** Start of sample `i` of the irregular WebM: 30 then 53 ms by turns, and a gap of 31 s after the sixth sample. */
const irregularStartUs = (i: number): number => Math.floor(i / 2) * 83_000 + (i % 2) * 30_000 + (i > 5 ? 31_000_000 : 0);

/** Three forms a container: constant rate, irregular (reordered or uneven times, uneven key frames), all key frames. */
const RECIPES = {
  'mp4-constant': {
    make: () => new Mp4Muxer(),
    track: { width: 1280, height: 720, fps: 24, codec: 'avc1.640028' },
    sample: (i: number) => ({
      data: payloadOf(i), isKeyFrame: i % 6 === 0, timestampUs: i * FRAME_US, durationUs: FRAME_US,
      ...(i === 0 ? { decoderDescription: TEST_AVCC, colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } } : {}),
    }),
  },
  'mp4-irregular': {
    make: () => new Mp4Muxer(),
    track: { width: 1280, height: 720, fps: 24, codec: 'avc1.640028', decoderDescription: TEST_AVCC },
    sample: (i: number) => ({
      data: payloadOf(i), isKeyFrame: i % 4 === 0,
      timestampUs: (i === 0 ? 0 : i % 2 === 1 ? i + 1 : i - 1) * 40_000, durationUs: i % 3 === 0 ? 40_000 : FRAME_US,
    }),
  },
  'mp4-keyframes': {
    make: () => new Mp4Muxer(),
    track: { width: 1280, height: 720, fps: 24, codec: 'avc1.640028', decoderDescription: TEST_AVCC },
    sample: (i: number) => ({ data: payloadOf(i), isKeyFrame: true, timestampUs: i * FRAME_US, durationUs: FRAME_US }),
  },
  'webm-constant': {
    make: () => new WebmMuxer(),
    track: { width: 1280, height: 720, fps: 24, codec: 'vp09.00.41.08' },
    sample: (i: number) => ({ data: payloadOf(i), isKeyFrame: i % 6 === 0, timestampUs: i * FRAME_US, durationUs: FRAME_US }),
  },
  'webm-irregular': {
    make: () => new WebmMuxer(),
    track: { width: 640, height: 360, fps: 24, codec: 'vp8' },
    sample: (i: number) => ({ data: payloadOf(i), isKeyFrame: i % 5 !== 1, timestampUs: irregularStartUs(i), durationUs: i % 2 === 0 ? 30_000 : 53_000 }),
  },
  'webm-keyframes': {
    make: () => new WebmMuxer(),
    track: { width: 1280, height: 720, fps: 24, codec: 'vp09.00.41.08' },
    sample: (i: number) => ({ data: payloadOf(i), isKeyFrame: true, timestampUs: i * FRAME_US, durationUs: FRAME_US }),
  },
} satisfies Record<string, MuxRecipe>;

/**
 * SHA-256 of the six small videos (12 samples each) as the muxers wrote them before their tables were written by a loop
 * (EFF-01, point 1): taken on the code of before, the same bytes are expected now.
 */
const SMALL_VIDEO_SHA256: Readonly<Record<keyof typeof RECIPES, string>> = {
  'mp4-constant': '92d9ca704715656e065c1d66ea4de710414d39fc8be6b14a58873dbffdb98fc4',
  'mp4-irregular': '09c1b61ca8ce2b9420fc136740cc519291e6da773c4321cb727994e4f17fe2db',
  'mp4-keyframes': 'c0d447395fc9e1a67f48a630c08ceeb60bf681a1179d7a31e4ebdbce90a21f84',
  'webm-constant': '048aca43c0b4b9b275964175389ae78853f094d7f682dab9cc91daea619276e6',
  'webm-irregular': 'e5df7e935a4622e74b8eb1e9858eb3319103aeb9c24338e580b2bbbbea278080',
  'webm-keyframes': 'c8b3b26fa66af691b24319a96278251de14069f83237d59736cafe399c0f981f',
};

function muxedBytes(recipe: MuxRecipe, count: number): Uint8Array {
  const muxer = recipe.make();
  muxer.open(recipe.track);
  for (let i = 0; i < count; i++) muxer.addSample(recipe.sample(i));
  return joinChunks(muxer.finalize());
}

/** The first index where two lists differ (lengths included), or -1: one assertion for 200 000 entries. */
function firstDifference(actual: ArrayLike<number>, expected: ArrayLike<number>): number {
  const length = Math.max(actual.length, expected.length);
  for (let i = 0; i < length; i++) {
    if (actual[i] !== expected[i]) return i;
  }
  return -1;
}

const runCount = (values: readonly number[]): number => values.filter((value, index) => index === 0 || value !== values[index - 1]).length;

interface Mp4Expectation {
  readonly sizes: readonly number[];
  readonly firstBytes: readonly number[];
  readonly deltas: readonly number[];
  readonly compositions: readonly number[];
  readonly syncs: readonly number[];
}

/** What the tables of an MP4 must hold, from the samples alone: 90 kHz ticks, one chunk a sample, 1-based key frames. */
function mp4Expectation(recipe: MuxRecipe, count: number): Mp4Expectation {
  const sizes: number[] = [];
  const firstBytes: number[] = [];
  const deltas: number[] = [];
  const compositions: number[] = [];
  const syncs: number[] = [];
  let dts = 0;
  for (let i = 0; i < count; i++) {
    const sample = recipe.sample(i);
    const delta = Math.max(1, Math.round((sample.durationUs * 90_000) / 1_000_000));
    sizes.push(sample.data.byteLength);
    firstBytes.push(sample.data[0] ?? -1);
    deltas.push(delta);
    compositions.push(Math.max(0, Math.round((sample.timestampUs * 90_000) / 1_000_000)) - dts);
    if (sample.isKeyFrame) syncs.push(i + 1);
    dts += delta;
  }
  return { sizes, firstBytes, deltas, compositions, syncs };
}

/** The entry count of a table box, read at `countAt` of its body, and every 32-bit word after it. */
function tableWords(box: ParsedMp4Box, countAt: number): { readonly count: number; readonly words: readonly number[] } {
  const view = new DataView(box.body.buffer, box.body.byteOffset, box.body.byteLength);
  const words: number[] = [];
  for (let at = countAt + 4; at < box.body.byteLength; at += 4) words.push(view.getUint32(at, false));
  return { count: view.getUint32(countAt, false), words };
}

/** Run-length words (count, value) back to one value a sample; signed values for a version 1 `ctts`. */
function expandRuns(words: readonly number[], signed: boolean): number[] {
  const out: number[] = [];
  for (let k = 0; k + 1 < words.length; k += 2) {
    const value = words[k + 1] ?? 0;
    for (let n = 0; n < (words[k] ?? 0); n++) out.push(signed ? value | 0 : value);
  }
  return out;
}

function expectMp4Tables(mp4: Uint8Array, expected: Mp4Expectation): void {
  const top = parseMp4Boxes(mp4);
  const stbl = findBox(top, ['moov', 'trak', 'mdia', 'minf', 'stbl']);
  const [stsz, stco, stss, stts] = (['stsz', 'stco', 'stss', 'stts'] as const).map((type) => tableWords(findBox(stbl.children, [type]), type === 'stsz' ? 8 : 4));
  if (stsz === undefined || stco === undefined || stss === undefined || stts === undefined) throw new Error('Missing sample table');
  const offsets: number[] = [];
  let running = top[2]?.bodyOffset ?? 0;
  for (const size of expected.sizes) {
    offsets.push(running);
    running += size;
  }
  expect([stsz.count, stco.count, stss.count, stts.count]).toEqual([expected.sizes.length, expected.sizes.length, expected.syncs.length, runCount(expected.deltas)]);
  expect([stsz.words.length, stco.words.length, stss.words.length, stts.words.length]).toEqual([stsz.count, stco.count, stss.count, 2 * stts.count]);
  expect(firstDifference(stsz.words, expected.sizes)).toBe(-1);
  expect(firstDifference(stco.words, offsets)).toBe(-1);
  expect(firstDifference(stco.words.map((at) => mp4[at] ?? -1), expected.firstBytes)).toBe(-1);
  expect(firstDifference(stss.words, expected.syncs)).toBe(-1);
  expect(firstDifference(expandRuns(stts.words, false), expected.deltas)).toBe(-1);
  const ctts = stbl.children.find((box) => box.type === 'ctts');
  if (expected.compositions.every((offset) => offset === 0)) {
    expect(ctts).toBeUndefined();
    return;
  }
  if (ctts === undefined) throw new Error('Missing ctts');
  const composition = tableWords(ctts, 4);
  expect([ctts.body[0], composition.count, composition.words.length]).toEqual([1, runCount(expected.compositions), 2 * composition.count]);
  expect(firstDifference(expandRuns(composition.words, true), expected.compositions)).toBe(-1);
}

interface EbmlSpan {
  readonly id: number;
  readonly start: number;
  readonly dataStart: number;
  readonly end: number;
}

/** The EBML elements between two offsets, read without an assertion each so that 200 000 clusters stay fast. */
function ebmlSpans(bytes: Uint8Array, from: number, to: number): EbmlSpan[] {
  const spans: EbmlSpan[] = [];
  let cursor = from;
  while (cursor < to) {
    const id = readVint(bytes, cursor, false);
    const size = readVint(bytes, cursor + id.length, true);
    const dataStart = cursor + id.length + size.length;
    spans.push({ id: id.value, start: cursor, dataStart, end: dataStart + size.value });
    cursor = dataStart + size.value;
  }
  if (cursor !== to) throw new Error(`EBML elements end at ${String(cursor)}, not ${String(to)}`);
  return spans;
}

const spanUint = (bytes: Uint8Array, span: EbmlSpan | undefined): number => (span === undefined ? -1 : readEbmlUint(bytes.subarray(span.dataStart, span.end)));
const childUint = (bytes: Uint8Array, parent: EbmlSpan | undefined, id: number): number =>
  parent === undefined ? -1 : spanUint(bytes, ebmlSpans(bytes, parent.dataStart, parent.end).find((child) => child.id === id));

/** Cluster start times of a WebM, from the samples alone: a cluster opens on each key frame, and before 30 s are spanned. */
function webmClusterTimes(recipe: MuxRecipe, count: number): number[] {
  const times: number[] = [];
  let start = 0;
  for (let i = 0; i < count; i++) {
    const sample = recipe.sample(i);
    const ms = Math.max(0, Math.round(sample.timestampUs / 1000));
    if (i === 0 || sample.isKeyFrame || ms - start >= 30_000) {
      start = ms;
      times.push(ms);
    }
  }
  return times;
}

function expectWebmIndex(webm: Uint8Array, expectedTimes: readonly number[], count: number): void {
  const roots = ebmlSpans(webm, 0, webm.byteLength);
  const segment = roots[1];
  if (segment === undefined) throw new Error('Missing Segment');
  const children = ebmlSpans(webm, segment.dataStart, segment.end);
  const clusters = children.filter((child) => child.id === 0x1f43b675);
  const cues = children.find((child) => child.id === 0x1c53bb6b);
  if (cues === undefined) throw new Error('Missing Cues');
  let blocks = 0;
  const clusterTimes = clusters.map((cluster) => {
    const parts = ebmlSpans(webm, cluster.dataStart, cluster.end);
    blocks += parts.filter((part) => part.id === 0xa3).length;
    return spanUint(webm, parts.find((part) => part.id === 0xe7));
  });
  const points = ebmlSpans(webm, cues.dataStart, cues.end);
  const cueTimes = points.map((point) => childUint(webm, point, 0xb3));
  const cuePositions = points.map((point) => childUint(webm, ebmlSpans(webm, point.dataStart, point.end).find((field) => field.id === 0xb7), 0xf1));
  const seeks = children[0] === undefined ? [] : ebmlSpans(webm, children[0].dataStart, children[0].end);
  const cuesSeek = seeks.find((seek) => childUint(webm, seek, 0x53ab) === 0x1c53bb6b);
  expect([roots.map((root) => root.id), blocks, clusters.length, points.length]).toEqual([[0x1a45dfa3, 0x18538067], count, expectedTimes.length, expectedTimes.length]);
  expect(firstDifference(clusterTimes, expectedTimes)).toBe(-1);
  expect(firstDifference(cueTimes, expectedTimes)).toBe(-1);
  expect(firstDifference(cuePositions, clusters.map((cluster) => cluster.start - segment.dataStart))).toBe(-1);
  expect(childUint(webm, cuesSeek, 0x53ac)).toBe(cues.start - segment.dataStart);
}

const MP4_FORMS = ['mp4-constant', 'mp4-irregular', 'mp4-keyframes'] as const;
const WEBM_FORMS = ['webm-constant', 'webm-irregular', 'webm-keyframes'] as const;
/**
 * A WebM of 200 000 clusters is millions of small arrays for the muxer: 2 s alone, up to five times more on a loaded
 * computer, so past the 15 s of the settings (vite.config.ts). Its own limit is longer; a test that hangs still fails.
 */
const LONG_WEBM_TIMEOUT_MS = 60_000;

describe('Muxer sample tables written by a loop into one buffer, whatever the length of the video (EFF-01, point 1)', () => {
  it.each(MP4_FORMS.flatMap((name) => [CEILING_VIDEO, LONG_VIDEO].map((count) => [name, count] as const)))(
    'assembles the %s MP4 of %i samples without RangeError, one table entry a sample',
    (name, count) => {
      const recipe = RECIPES[name];
      expectMp4Tables(muxedBytes(recipe, count), mp4Expectation(recipe, count));
    },
  );

  it.each(WEBM_FORMS)('assembles the %s WebM of 200 000 samples without RangeError, one cue a cluster', (name) => {
    const recipe = RECIPES[name];
    expectWebmIndex(muxedBytes(recipe, LONG_VIDEO), webmClusterTimes(recipe, LONG_VIDEO), LONG_VIDEO);
  }, LONG_WEBM_TIMEOUT_MS);

  it('writes the 64-bit chunk offsets of 200 000 samples across 4 GiB, and their 32-bit offsets below it', () => {
    const far = Array.from({ length: LONG_VIDEO }, (_, i) => 0xffff_fff0 + i * 5);
    const near = Array.from({ length: LONG_VIDEO }, (_, i) => i * 5);
    const [co64] = parseMp4Boxes(chunkOffsetBox(far, true));
    const [stco] = parseMp4Boxes(chunkOffsetBox(near, false));
    if (co64 === undefined || stco === undefined) throw new Error('Missing chunk offset box');
    const wide = tableWords(co64, 4);
    const narrow = tableWords(stco, 4);
    const joined = far.map((_, k) => (wide.words[2 * k] ?? 0) * 0x1_0000_0000 + (wide.words[2 * k + 1] ?? 0));
    expect([co64.type, wide.count, wide.words.length, stco.type, narrow.count, narrow.words.length]).toEqual(['co64', LONG_VIDEO, 2 * LONG_VIDEO, 'stco', LONG_VIDEO, LONG_VIDEO]);
    expect(firstDifference(joined, far)).toBe(-1);
    expect(firstDifference(narrow.words, near)).toBe(-1);
  });

  it('writes every small video byte for byte as the muxers did before their tables were written by a loop', () => {
    const fingerprints = Object.fromEntries(
      Object.entries(RECIPES).map(([name, recipe]) => [name, createHash('sha256').update(muxedBytes(recipe, SMALL_VIDEO)).digest('hex')]),
    );
    expect(fingerprints).toEqual(SMALL_VIDEO_SHA256);
  });
});

describe('selectVideoCodec and canOfferVideoExport', () => {
  it('reports availability synchronously, prefers H.264 MP4 with avc format, and falls back to WebM', async () => {
    const h264Env: EncoderProbeEnvironment = {
      available: true,
      isConfigSupported: (cfg) => Promise.resolve(cfg.codec === 'avc1.4D0028' && cfg.avc?.format === 'avc'),
    };
    expect(canOfferVideoExport(h264Env)).toBe(true);
    expect(await selectVideoCodec('1080p', h264Env)).toMatchObject({ container: 'mp4', extension: '.mp4', fallbackNotice: false });

    const webmEnv: EncoderProbeEnvironment = {
      available: true,
      isConfigSupported: (cfg) => Promise.resolve(cfg.codec === 'vp8'),
    };
    expect(await selectVideoCodec('720p', webmEnv)).toMatchObject({ container: 'webm', extension: '.webm', fallbackNotice: true });

    const noneEnv: EncoderProbeEnvironment = { available: false, isConfigSupported: () => Promise.resolve(true) };
    expect(canOfferVideoExport(noneEnv)).toBe(false);
    expect(await selectVideoCodec('1080p', noneEnv)).toBeNull();
  });
});
