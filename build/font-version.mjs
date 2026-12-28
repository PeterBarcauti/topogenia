// font-version.mjs
// The version of a font as its file writes it: the record 5 of the name table of a TrueType file, read as its number: without the "Version " prefix and the build tools that follow it; a stop that names the file when the record is missing or has no number at its head.

const VERSION_NAME_ID = 5;

/** The number at the head of a version, after its prefix: digits, then a dot and digits again as often as they come. */
const NUMBER = /^\d+(?:\.\d+)*/;

/**
 * The version string of a TrueType font (bytes of the file), "2.004" for "Version 2.004-H2;hotconv 1.0.118"; throws, naming
 * the file given, when the font has no record 5 or when its record has no number at its head (no notice is written then).
 */
export function fontVersion(bytes, file) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let table = 0, count = view.getUint16(4); table < count; table++) {
    const entry = 12 + table * 16;
    if (String.fromCharCode(...bytes.subarray(entry, entry + 4)) !== 'name') continue;
    const start = view.getUint32(entry + 8);
    const records = view.getUint16(start + 2);
    const strings = start + view.getUint16(start + 4);
    for (let record = 0; record < records; record++) {
      const at = start + 6 + record * 12;
      if (view.getUint16(at + 6) !== VERSION_NAME_ID) continue;
      const platform = view.getUint16(at);
      const raw = bytes.subarray(strings + view.getUint16(at + 10), strings + view.getUint16(at + 10) + view.getUint16(at + 8));
      const text = platform === 0 || platform === 3 ? Buffer.from(raw).swap16().toString('utf16le') : Buffer.from(raw).toString('latin1');
      const version = text.trim().replace(/^Version\s+/, '').match(NUMBER)?.[0];
      if (version === undefined) throw new Error(`${file}: the version record of the font (name 5) has no number at its head: "${text.trim()}"`);
      return version;
    }
  }
  throw new Error(`${file}: the font has no version record (name 5)`);
}
