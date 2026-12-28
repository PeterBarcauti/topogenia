// voice-files.test.mjs
// Tests of the local voice of the packages (3.6, lot 12): on the sources, the tables of the host read whole (the engines, the libraries of Visual C++, the three packs, the library of VOICEVOX and its notices), no library of a third party kept in the sources, the voice in the desktop packages and nothing of it in the server one, what an engine writes beside a model refused by build/package.mjs, no executable of the voice signed by it; on stand-ins, a file changed, missing or written by an engine never staged; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, it } from 'node:test';
import { carriesVoice, ENGINE_CACHE, stageVoice, voiceFaults, voiceFiles, voiceTable, voiceTableOf, voicevoxTable } from './voice-files.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const table = voiceTableOf(root);
const names = voiceFiles(table).map(({ name }) => name);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

describe('the table of the host read by the build', () => {
  it('names the two engines, the four libraries of Visual C++, the three packs, the library of VOICEVOX, the notices of its ONNX Runtime and those of the crates', () => {
    assert.deepEqual(table.engines.map(({ path }) => path).sort(), ['piper-plus-cli.exe', 'pocket-tts.exe']);
    assert.deepEqual(table.libraries.map(({ path }) => path).sort(), ['msvcp140.dll', 'msvcp140_1.dll', 'vcruntime140.dll', 'vcruntime140_1.dll']);
    assert.deepEqual(Object.keys(table.packs).sort(), ['en', 'fr', 'ja']);
    assert.deepEqual(names.filter((name) => name.endsWith('NOTICE.txt')), ['voice/packs/fr/NOTICE.txt', 'voice/packs/en/NOTICE.txt']);
    assert.deepEqual(names.filter((name) => !name.startsWith('voice/engines/') && !name.startsWith('voice/packs/')),
      ['voice/voicevox/voicevox_core.dll', 'voice/voicevox/voicevox_onnxruntime.dll', 'licenses/voicevox_onnxruntime-third-party-notices.html', 'licenses/voice-rust-crates-notices.txt']);
    assert.deepEqual(table.voicevox.map(({ size }) => size), [5_950_408, 14_479_304]);
    assert.equal(names.length, 20);
    assert.equal(new Set(names).size, names.length);
    assert.ok(names.every((name) => /^voice\/(engines|voicevox)\/[^/]+$/.test(name) || /^voice\/packs\/(fr|en|ja)\//.test(name) || /^licenses\/[^/]+$/.test(name)));
    // The pack of VOICEVOX Nemo is dropped by the person: none of its files ships.
    assert.ok(names.every((name) => !name.includes('ja-nemo') && !name.endsWith('.vvm') && !name.endsWith('sys.dic')));
  });

  it('keeps no library of a third party in the sources: the build takes each in the folder of the voice it is handed', () => {
    // The files are walked, not asked of git: the sources are also controlled where no repository surrounds them. Build outputs and installed packages are no sources.
    const tracked = [];
    const walk = (folder) => {
      for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
        if (entry.isDirectory()) { if (!['bin', 'obj', 'node_modules'].includes(entry.name)) walk(`${folder}/${entry.name}`); }
        else tracked.push(`${folder}/${entry.name}`);
      }
    };
    for (const folder of ['build', 'src', 'web/public']) walk(folder);
    assert.deepEqual(tracked.filter((name) => /\.(dll|exe)$/i.test(name)), []);
    assert.ok(!existsSync(join(root, 'build', 'voice', 'msvc-14.44.35211-x64')));
    assert.deepEqual(readdirSync(join(root, 'build', 'voice')), ['NOTICES.md']);
  });

  it('stops on a digest that it would not read as a file of the voice, and on a pack without a language', () => {
    const tableSource = readFileSync(join(root, 'src', 'Topogenia.LocalVoice', 'VoiceFileTable.cs'), 'utf8');
    const languages = readFileSync(join(root, 'src', 'Topogenia.LocalVoice', 'VoiceLanguages.cs'), 'utf8');
    assert.throws(() => voiceTable(`${tableSource}\n// "${'0'.repeat(64)}"\n`, languages), /digests/);
    assert.throws(() => voiceTable(tableSource, languages.replace('"ja"', '"JA"')), /names no language/);
    const nemo = readFileSync(join(root, 'src', 'Topogenia.LocalVoice', 'VoicevoxNemoFiles.cs'), 'utf8');
    assert.throws(() => voicevoxTable(`${nemo}\n// "${'0'.repeat(64)}"\n`), /digests/);
    assert.throws(() => voicevoxTable(nemo.replace('IReadOnlyList<VoiceFileEntry> PackageNotices', 'IReadOnlyList<VoiceFileEntry> OtherNotices')), /no file of the library nor a notice/);
  });
});

describe('the voice a package must carry', () => {
  it('is whole in the desktop package and in the package of the Store, and absent from the server package', () => {
    assert.deepEqual([carriesVoice('Desktop'), carriesVoice('Store'), carriesVoice('Server')], [true, true, false]);
    const others = ['Topogenia.exe', 'wwwroot/index.html'];
    for (const mode of ['Desktop', 'Store']) {
      assert.deepEqual(voiceFaults([...others, ...names], mode, table), { missing: [], unexpected: [] });
      assert.deepEqual(voiceFaults(others, mode, table), { missing: names, unexpected: [] });
      assert.deepEqual(voiceFaults([...others, ...names.slice(1)], mode, table).missing, [names[0]]);
    }
    assert.deepEqual(voiceFaults(others, 'Server', table), { missing: [], unexpected: [] });
    assert.deepEqual(voiceFaults([...others, ...names], 'Server', table), { missing: [], unexpected: names });
    assert.deepEqual(voiceFaults([...others, 'voice/engines/pocket-tts.exe'], 'Server', table).unexpected, ['voice/engines/pocket-tts.exe']);
    // The library of VOICEVOX and the notices of its ONNX Runtime: in the desktop packages, never in the server one.
    for (const name of ['voice/voicevox/voicevox_core.dll', 'licenses/voicevox_onnxruntime-third-party-notices.html']) {
      assert.deepEqual(voiceFaults([...others, name], 'Server', table).unexpected, [name]);
      for (const mode of ['Desktop', 'Store']) assert.deepEqual(voiceFaults([...others, ...names.filter((other) => other !== name)], mode, table).missing, [name]);
    }
  });

  it('holds no file that the table does not know, and first of all nothing that an engine wrote beside a model', () => {
    const written = ['voice/packs/ja/model/css10-ja-6lang-fp16.cpu.opt.onnx', 'voice/packs/ja/model/css10-ja-6lang-fp16.cpu.opt.onnx.ok',
      'voice/packs/ja/model/css10-ja-6lang-fp16.cpu.opt.onnx.tmp', 'voice/engines/other.dll', 'voice/packs/fr/bin/pocket-tts.exe',
      'voice/voicevox/vcruntime140.dll', 'voice/packs/ja-nemo/model/n0.vvm'];
    for (const mode of ['Desktop', 'Store']) assert.deepEqual(voiceFaults([...names, ...written], mode, table), { missing: [], unexpected: written });
    assert.ok(written.slice(0, 3).every((name) => ENGINE_CACHE.test(name)));
    assert.ok(names.every((name) => !ENGINE_CACHE.test(name)));
  });
});

describe('build/package.mjs and the local voice', () => {
  const source = readFileSync(join(root, 'build', 'package.mjs'), 'utf8');

  it('refuses in every package what an engine writes beside a model, and none of the files of the voice', () => {
    const written = /^const FORBIDDEN = \/(.+)\/i;$/m.exec(source)?.[1];
    assert.ok(written, 'build/package.mjs no longer writes FORBIDDEN as one expression');
    const forbidden = new RegExp(written, 'i');
    for (const name of ['voice/packs/ja/model/css10-ja-6lang-fp16.cpu.opt.onnx', 'voice/packs/ja/model/css10-ja-6lang-fp16.cpu.opt.onnx.ok',
      'voice/packs/ja/model/css10-ja-6lang-fp16.cpu.opt.onnx.tmp', 'voice/packs/ja/model/MODEL.OPT.ONNX']) {
      assert.ok(forbidden.test(name), name);
    }
    assert.deepEqual(names.filter((name) => forbidden.test(name)), []);
  });

  it('stages the voice for the desktop packages alone and checks it in the ZIP and in the MSIX package', () => {
    assert.match(source, /if \(carriesVoice\(mode\)\) \{\s+try \{\s+stageVoice\(\{ table: VOICE_TABLE, given: voiceGiven, stage \}\);/);
    assert.equal(source.match(/stageVoice\(/g).length, 1);
    assert.match(source, /checkVoice\('The ZIP', names\);/);
    assert.match(source, /checkVoice\('The MSIX package', names\);/);
    assert.match(source, /if \(signing\.voice && !carriesVoice\(mode\)\) fail\(/);
  });

  it('signs the executable of the host before the voice is staged, and the MSIX package: never an executable of the voice', () => {
    // Every call of sign, by what it is given: a line of the script ends with it.
    const signed = [...source.matchAll(/\bsign\((.*)\);$/gm)].map((match) => match[1]);
    assert.deepEqual(signed, ['file', 'join(published, `${product}.exe`)']);
    assert.equal(source.match(/\bsign\(/g).length, 3);
    assert.ok(source.indexOf('sign(join(published, `${product}.exe`))') < source.lastIndexOf('assemble(published, locks, product, version);'));
    assert.ok(source.indexOf("if (signing.certificate) sign(file);") > source.indexOf("run('makeappx pack'"));
  });
});

describe('the voice staged in the folder of a package', () => {
  const work = mkdtempSync(join(tmpdir(), 'voice-files-'));
  after(() => rmSync(work, { recursive: true, force: true }));
  const entry = (path, role, text) => `new("${path}", VoiceFileRoles.${role}, "${sha256(Buffer.from(text))}", ${Buffer.byteLength(text)})`;
  const small = voiceTable([
    `private static VoiceEngineEntry One { get; } = new(VoiceEngineKind.PiperPlus,\n    ${entry('engine.exe', 'Executable', 'the engine')}, Libraries);\n`,
    `private static IReadOnlyList<VoiceFileEntry> Libraries { get; } =\n[\n    ${entry('runtime.dll', 'Library', 'the runtime')},\n];\n`,
    `private static VoicePackEntry JapanesePack { get; } = new(VoiceLanguages.Japanese, VoiceEngineKind.PiperPlus, "x",\n[\n    ${entry('model/voice.onnx', 'Model', 'the model')},\n]);\n`,
  ].join('\n'), 'public const string Japanese = "ja";', [
    `private static VoiceEngineEntry Library { get; } = new(VoiceEngineKind.VoicevoxCore,\n    ${entry('core.dll', 'Library', 'the core')}, []);\n`,
    `public static IReadOnlyList<VoiceFileEntry> PackageNotices { get; } =\n[\n    ${entry('core-notices.html', 'Notice', 'the notices')},\n];\n`,
    `private static VoicePackEntry Pack { get; } = new(PackFolder, VoiceEngineKind.VoicevoxCore, Credit,\n[\n    new(Dictionary + "sys.dic", DictionaryRole, "${sha256(Buffer.from('the dictionary'))}", 14),\n]);\n`,
  ].join('\n'));

  /** A folder given that holds the files of the small table, some of them written otherwise, and files that are none of the table. */
  function folders(name, changed = {}) {
    const given = join(work, name, 'given');
    const files = { [join(given, 'engines', 'engine.exe')]: 'the engine', [join(given, 'engines', 'runtime.dll')]: 'the runtime',
      [join(given, 'packs', 'ja', 'model', 'voice.onnx')]: 'the model', [join(given, 'packs', 'ja', 'model', 'voice.cpu.opt.onnx')]: 'written by an engine',
      [join(given, 'voicevox', 'core.dll')]: 'the core', [join(given, 'voicevox', 'runtime.dll')]: 'the runtime',
      [join(given, 'licenses', 'core-notices.html')]: 'the notices', [join(given, 'packs', 'ja-nemo', 'dict', 'sys.dic')]: 'the dictionary' };
    for (const [file, text] of Object.entries(files)) {
      const written = changed[file.slice(join(work, name).length + 1).replaceAll('\\', '/')];
      if (written === null) continue;
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, written ?? text);
    }
    return { table: small, given, stage: join(work, name, 'stage') };
  }
  const staged = (stage) => readdirSync(stage, { recursive: true, withFileTypes: true }).filter((item) => item.isFile())
    .map((item) => join(item.parentPath, item.name).slice(stage.length + 1).replaceAll('\\', '/')).sort();

  it('holds the files of the tables and no other, all taken in the folder given: never what an engine wrote, never a copy beside the library, never the pack of VOICEVOX Nemo', () => {
    const place = folders('whole');
    const expected = ['licenses/core-notices.html', 'voice/engines/engine.exe', 'voice/engines/runtime.dll', 'voice/packs/ja/model/voice.onnx', 'voice/voicevox/core.dll'];
    assert.deepEqual(stageVoice(place).sort(), expected);
    assert.deepEqual(staged(place.stage), expected);
    assert.equal(readFileSync(join(place.stage, 'voice', 'engines', 'runtime.dll'), 'utf8'), 'the runtime');
    assert.deepEqual(voiceFaults(staged(place.stage), 'Desktop', small), { missing: [], unexpected: [] });
  });

  it('stops on an executable signed or changed after its digest was written, on a library of another version and on a file that is missing', () => {
    assert.throws(() => stageVoice(folders('signed', { 'given/engines/engine.exe': 'the engine, signed' })), /engines\/engine\.exe is not the file of the table/);
    assert.throws(() => stageVoice(folders('same-size', { 'given/engines/engine.exe': 'the Engine' })), /engines\/engine\.exe is not the file of the table/);
    assert.throws(() => stageVoice(folders('version', { 'given/engines/runtime.dll': 'THE runtime' })), /engines\/runtime\.dll is not the file of the table/);
    assert.throws(() => stageVoice(folders('core', { 'given/voicevox/core.dll': 'the CORE' })), /voicevox\/core\.dll is not the file of the table/);
    assert.throws(() => stageVoice(folders('notices', { 'given/licenses/core-notices.html': null })), /lacks licenses\/core-notices\.html/);
    assert.throws(() => stageVoice(folders('model', { 'given/packs/ja/model/voice.onnx': null })), /lacks packs\/ja\/model\/voice\.onnx/);
    assert.ok(!existsSync(join(work, 'model', 'stage', 'voice', 'packs')));
  });
});
