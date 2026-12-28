// font-version.test.mjs
// Tests of the version of a font read in its file (task 3.5 r1): the number at the head of the record 5 of its name table, in either encoding, and a stop that names the file when the record has no number at its head or is missing; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fontVersion } from './font-version.mjs';

/** The file named in the messages. */
const FILE = 'web/node_modules/example-font/Example-Regular.ttf';

/** A TrueType file of one table, name, of one record: its id, its text in UTF-16 big end first (platform 3) or one byte a character (platform 1). */
function fontWith(text, { platform = 3, nameId = 5 } = {}) {
  const string = platform === 3 ? Buffer.from(text, 'utf16le').swap16() : Buffer.from(text, 'latin1');
  const name = Buffer.alloc(18 + string.length);
  [0, 1, 18, platform, platform === 3 ? 1 : 0, platform === 3 ? 0x409 : 0, nameId, string.length, 0].forEach((value, index) => name.writeUInt16BE(value, index * 2));
  string.copy(name, 18);
  const directory = Buffer.alloc(28);
  directory.writeUInt32BE(0x00010000, 0);
  directory.writeUInt16BE(1, 4);
  directory.write('name', 12, 'latin1');
  directory.writeUInt32BE(28, 20);
  directory.writeUInt32BE(name.length, 24);
  return new Uint8Array(Buffer.concat([directory, name]));
}

/** Whether an error names the file and says what it found. */
const naming = (found) => (error) => error instanceof Error && error.message.includes(FILE) && error.message.includes(found);

describe('the version of a font read in its file', () => {
  it('is the number at the head of the record 5, without its prefix nor the tools of its build, in either encoding', () => {
    assert.equal(fontVersion(fontWith('Version 2.004-H2;hotconv 1.0.118'), FILE), '2.004');
    assert.equal(fontVersion(fontWith('Version 2.004;hotconv', { platform: 1 }), FILE), '2.004');
    assert.equal(fontVersion(fontWith('3.19'), FILE), '3.19');
  });

  it('stops, naming the file, when the record 5 has no number at its head: no notice says "Noto Sans JP OTTO"', () => {
    assert.throws(() => fontVersion(fontWith('Version OTTO'), FILE), naming('Version OTTO'));
    assert.throws(() => fontVersion(fontWith('Version .004'), FILE), naming('Version .004'));
    assert.throws(() => fontVersion(fontWith('   '), FILE), naming(FILE));
  });

  it('stops, naming the file, when the font has no record 5', () => {
    assert.throws(() => fontVersion(fontWith('Noto Sans JP', { nameId: 1 }), FILE), naming('name 5'));
  });
});
