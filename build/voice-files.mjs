// voice-files.mjs
// The files of the local voice that the desktop packages carry (3.6, lot 12): the engines, the libraries of Visual C++ beside them, the three voice packs, the library of VOICEVOX for the optional voices VOICEVOX Nemo and the notices of its ONNX Runtime, each one named, sized and digested by the tables written in the code of the host (VoiceFileTable.cs, VoicevoxNemoFiles.cs), the only source, and taken in the folder of the voice handed to the build, never in the sources (no library of a third party in git, ADR 160); nothing of the voice in the server package, and never a file that an engine wrote beside a model.

import { createHash } from 'node:crypto';
import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** The folder of a package that holds the local voice, as the host looks for it beside its executable (`LocalSpeech.cs`). */
export const VOICE = 'voice';

/** What an engine writes beside a model it is given (the optimised model, its marker, a temporary file): never a file of a package, whose folder is read-only once installed. */
export const ENGINE_CACHE = /\.opt\.onnx/i;

/** The folder of a package that holds the library of VOICEVOX, beside the folder of the engines (`VoicevoxNemoFiles.cs`). */
export const VOICEVOX = `${VOICE}/voicevox`;

/** The folder of a package that holds the licences, where the notices that the voice asks to ship beside it stand. */
export const LICENSES = 'licenses';

/** The modes whose package carries the local voice: the desktop ones. The server mode has no local voice. */
export const carriesVoice = (mode) => mode === 'Desktop' || mode === 'Store';

const ENTRY = /new\("([^"]+)", VoiceFileRoles\.(\w+), "([0-9a-f]{64})", ([\d_]+)\)/g;
// The pack of VOICEVOX Nemo names the role of its dictionary by a constant of its own: counted, never shipped.
const PACK_ENTRY = /new\([^()]*?"([0-9a-f]{64})", ([\d_]+)\)/g;
const NEMO_DECLARATION = /(?:public|private) static (VoiceEngineEntry|VoicePackEntry|IReadOnlyList<VoiceFileEntry>) (\w+) \{ get; \} =([\s\S]*?);\r?\n/g;
const DECLARATION = /(?:public|private) static (VoiceEngineEntry|VoicePackEntry|IReadOnlyList<VoiceFileEntry>) (\w+) \{ get; \} =([\s\S]*?);\r?\n/g;

const entriesOf = (text) => [...text.matchAll(ENTRY)].map(([, path, role, sha256, size]) => ({ path, role, sha256, size: Number(size.replaceAll('_', '')) }));

/**
 * The table of VOICEVOX Nemo read in its source: the files of its library (`voicevox`) and the notices that ship with it
 * (`notices`); its pack, dropped by the person, is counted and never shipped. An entry that this reading would leave
 * aside stops it, as for the table of the host.
 */
export function voicevoxTable(nemoSource) {
  const nemo = { voicevox: [], notices: [] };
  let pack = 0;
  for (const [, type, name, body] of nemoSource.matchAll(NEMO_DECLARATION)) {
    if (type === 'VoiceEngineEntry') nemo.voicevox.push(...entriesOf(body));
    else if (type === 'VoicePackEntry') pack += [...body.matchAll(PACK_ENTRY)].length;
    else if (name === 'PackageNotices') nemo.notices.push(...entriesOf(body));
    else throw new Error(`VoicevoxNemoFiles.cs: the list ${name} is no file of the library nor a notice`);
  }
  const written = (nemoSource.match(/"[0-9a-f]{64}"/g) ?? []).length;
  if (nemo.voicevox.length + nemo.notices.length + pack !== written) throw new Error(`VoicevoxNemoFiles.cs writes ${written} digests, ${nemo.voicevox.length + nemo.notices.length + pack} of them are read`);
  if (nemo.voicevox.length === 0 || nemo.notices.length === 0) throw new Error('VoicevoxNemoFiles.cs names no file of the library or no notice');
  if ([...nemo.voicevox, ...nemo.notices].some(({ path }) => path.includes('/'))) throw new Error('VoicevoxNemoFiles.cs: the folder of the library and the notices have no sub-folder');
  return nemo;
}

/**
 * The table of the host read in its source: the executables of the engines, the libraries that stand beside them, the
 * notices that ship with the voice (`PackageNotices`), and the files of each pack by its language of two letters; with the source of the table of VOICEVOX Nemo, its library and
 * its notices. An entry that this reading would leave aside stops it: every digest written in the table belongs to a
 * file named here.
 */
export function voiceTable(tableSource, languagesSource, nemoSource) {
  const languages = Object.fromEntries([...languagesSource.matchAll(/public const string (\w+) = "([a-z]{2})";/g)].map(([, name, code]) => [name, code]));
  const table = { engines: [], libraries: [], packs: {}, ...(nemoSource === undefined ? { voicevox: [], notices: [] } : voicevoxTable(nemoSource)) };
  const nemoNotices = table.notices.length;
  for (const [, type, name, body] of tableSource.matchAll(DECLARATION)) {
    const entries = entriesOf(body);
    if (type === 'IReadOnlyList<VoiceFileEntry>' && name === 'PackageNotices') table.notices.push(...entries);
    else if (type === 'IReadOnlyList<VoiceFileEntry>') table.libraries.push(...entries);
    else if (type === 'VoiceEngineEntry') table.engines.push(...entries);
    else {
      const language = languages[/new\(VoiceLanguages\.(\w+),/.exec(body)?.[1]];
      if (language === undefined || entries.length === 0) throw new Error(`VoiceFileTable.cs: the pack ${name} names no language of VoiceLanguages.cs or no file`);
      table.packs[language] = entries;
    }
  }
  const read = table.engines.length + table.libraries.length + Object.values(table.packs).flat().length + table.notices.length - nemoNotices;
  const written = (tableSource.match(/"[0-9a-f]{64}"/g) ?? []).length;
  if (read !== written) throw new Error(`VoiceFileTable.cs writes ${written} digests, ${read} of them are read as files of the voice`);
  if (table.engines.length === 0 || Object.keys(table.packs).length === 0) throw new Error('VoiceFileTable.cs names no engine or no pack');
  if ([...table.engines, ...table.libraries, ...table.notices].some(({ path }) => path.includes('/'))) throw new Error('VoiceFileTable.cs: the folder of the engines and the notices have no sub-folder');
  return table;
}

/** The table of the sources under a root. */
export function voiceTableOf(root) {
  const module = join(root, 'src', 'Topogenia.LocalVoice');
  return voiceTable(readFileSync(join(module, 'VoiceFileTable.cs'), 'utf8'), readFileSync(join(module, 'VoiceLanguages.cs'), 'utf8'),
    readFileSync(join(module, 'VoicevoxNemoFiles.cs'), 'utf8'));
}

/**
 * Every file of the voice of a package: its name in the package (with `/`), where it is taken from in the folder of the
 * voice handed to the build, laid as in the package (`engines/`, `voicevox/`, `licenses/`, `packs/<language>/`), its
 * size and its digest.
 */
export function voiceFiles(table) {
  const given = (name) => name.slice(`${VOICE}/`.length);
  return [
    ...[...table.engines, ...table.libraries].map((file) => ({ ...file, name: `${VOICE}/engines/${file.path}` })),
    ...table.voicevox.map((file) => ({ ...file, name: `${VOICEVOX}/${file.path}` })),
    ...table.notices.map((file) => ({ ...file, name: `${LICENSES}/${file.path}` })),
    ...Object.entries(table.packs).flatMap(([language, files]) => files.map((file) => ({ ...file, name: `${VOICE}/packs/${language}/${file.path}` }))),
  ].map((file) => ({ ...file, source: file.name.startsWith(`${VOICE}/`) ? given(file.name) : file.name }));
}

/**
 * What the names of a package tell of its voice: the files of the table it lacks, and the files under `voice/` or among
 * the notices of the voice it should not carry (any of them in the server mode; elsewhere a file that the table does not
 * know, which the host would refuse the whole folder for, and first of all what an engine wrote beside a model).
 */
export function voiceFaults(names, mode, table) {
  const expected = carriesVoice(mode) ? voiceFiles(table).map(({ name }) => name) : [];
  const notices = table.notices.map(({ path }) => `${LICENSES}/${path}`);
  const carried = names.filter((name) => name === VOICE || name.startsWith(`${VOICE}/`) || notices.includes(name));
  return { missing: expected.filter((name) => !names.includes(name)), unexpected: carried.filter((name) => !expected.includes(name) || ENGINE_CACHE.test(name)) };
}

/** The SHA-256 of a file read by pieces: a model weighs more than a buffer should hold. */
function digestOf(file) {
  const hash = createHash('sha256');
  const piece = Buffer.alloc(4 * 1024 * 1024);
  const handle = openSync(file, 'r');
  try {
    for (let read = readSync(handle, piece); read > 0; read = readSync(handle, piece)) hash.update(piece.subarray(0, read));
  } finally {
    closeSync(handle);
  }
  return hash.digest('hex');
}

/**
 * The voice copied into the folder of a package: each file of the table, and no other, from the folder given, then read
 * again where it was copied: its size and its digest are those of the table, so that what ships is what the host
 * accepts. An executable or a library is never signed nor changed on the way: it would be another file. A link is never
 * followed. Gives the names copied.
 */
export function stageVoice({ table, given, stage }) {
  const copied = [];
  for (const file of voiceFiles(table)) {
    const source = join(given, ...file.source.split('/'));
    if (!existsSync(source)) throw new Error(`The local voice lacks ${file.source} (${source})`);
    if (lstatSync(source).isSymbolicLink() || !statSync(source).isFile()) throw new Error(`The local voice: ${file.source} is no plain file (${source})`);
    const target = join(stage, ...file.name.split('/'));
    mkdirSync(dirname(target), { recursive: true });
    cpSync(source, target);
    const size = statSync(target).size;
    const sha256 = size === file.size ? digestOf(target) : '';
    if (sha256 !== file.sha256) throw new Error(`The local voice: ${file.source} is not the file of the table (${size} bytes${sha256 === '' ? '' : `, SHA-256 ${sha256}`}; expected ${file.size} bytes, SHA-256 ${file.sha256})`);
    copied.push(file.name);
  }
  return copied;
}
