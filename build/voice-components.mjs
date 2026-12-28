// voice-components.mjs
// The third-party components of the local voice that the desktop packages ship (3.6, lot 12): the two engines, the libraries of Visual C++ beside them, the three voices and the two files of the library of VOICEVOX, each with its version, its licence, its files and their digests read in the tables of the host (VoiceFileTable.cs, VoicevoxNemoFiles.cs); none for the server package; and their notices, the text of build/voice/NOTICES.md.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { carriesVoice, voiceFiles } from './voice-files.mjs';

/**
 * What the table of the host does not say of an engine, by the name of its executable: its version, the licences of
 * what it holds (its own, and those of the crates linked in it that ask for a notice or for their source), and the
 * parts of the notices that speak of it.
 */
const ENGINES = {
  'piper-plus-cli.exe': { name: 'Piper Plus', version: '2.1.0', licence: 'MIT AND BSD-3-Clause AND MPL-2.0', parts: '1.1 et 4' },
  'pocket-tts.exe': { name: 'Kyutai Pocket TTS', version: '4.0.1', licence: 'MIT AND MPL-2.0', parts: '1.2 et 4' },
};

/** The libraries of Visual C++ beside the engines, as one component: its name in Visual Studio, the version of its files, the terms it ships under. */
export const RUNTIME = {
  id: 'Microsoft.VC143.CRT', name: 'Microsoft Visual C++ 2015-2022 Redistributable (x64)', version: '14.44.35211.0',
  licence: 'Microsoft Visual Studio 2022, Distributable Code', parts: '1.3',
};

/**
 * The files of the library of VOICEVOX (`voice/voicevox`), which reads the optional voices VOICEVOX Nemo of the video,
 * by their names: each a component, with the notices that ship with it in `licenses`. The core links no crate under
 * MPL-2.0 (its own licence and those of Open JTalk and MeCab); its ONNX Runtime ships under the terms of VOICEVOX, which
 * the SPDX list does not name (ADR 160).
 */
const VOICEVOX = {
  'voicevox_core.dll': { name: 'VOICEVOX CORE (voicevox_core, Open JTalk and MeCab linked in)', version: '0.17.1', licence: 'MIT AND BSD-3-Clause', parts: '1.7', notices: [] },
  'voicevox_onnxruntime.dll': {
    name: 'VOICEVOX ONNX Runtime (Microsoft ONNX Runtime for the processor, built by VOICEVOX)', version: '1.23.2',
    licence: 'MIT AND LicenseRef-VOICEVOX-ONNX-Runtime-Terms', parts: '1.7', notices: ['voicevox_onnxruntime-third-party-notices.html'],
  },
};

/**
 * The notices of the voice that no single component holds, by their name in `licenses`: told in the section of the
 * voice, apart from the components and from the inventory, as the other files of `licenses`.
 */
export const SHARED_NOTICES = {
  'voice-rust-crates-notices.txt': 'les avis de copyright et les textes des licences des 713 bibliothèques Rust liées dans `pocket-tts.exe`, `piper-plus-cli.exe` et `voicevox_core.dll`',
};

/** The voice of a language: the model it reads with, the licences of its files, the parts of the notices that speak of it. */
const VOICES = {
  ja: { id: 'css10-ja-6lang-fp16', name: 'Japanese voice (ayousanz/piper-plus-css10-ja-6lang)', licence: 'CC-BY-4.0', model: 'model/css10-ja-6lang-fp16.onnx', parts: '1.4 et 3' },
  fr: { id: 'pocket-tts-french-estelle', name: 'French voice (kyutai/pocket-tts-without-voice-cloning, voice estelle)', licence: 'CC-BY-4.0 AND CC0-1.0', model: 'model/model.safetensors', parts: '1.5 et 3' },
  en: { id: 'pocket-tts-english-alba', name: 'English voice (kyutai/pocket-tts-without-voice-cloning, voice alba)', licence: 'CC-BY-4.0', model: 'model/model.safetensors', parts: '1.6 et 3' },
};

/** A voice has no version of its own: it is told by the first characters of the digest of its model. */
const digestVersion = (sha256) => `empreinte ${sha256.slice(0, 12)}`;

/**
 * The components of the local voice by the table of the host: `{ id, name, version, licence, kind, parts, files }`,
 * each file with its name in the package, its size and its digest. An engine or a pack of the table that is not
 * described here stops the reading, and so does a file of the table that no component holds: nothing of the voice
 * ships without its row in the notices.
 */
export function voiceComponents(table) {
  const files = voiceFiles(table);
  const held = (prefix) => files.filter(({ name }) => name.startsWith(prefix)).map(({ name, size, sha256 }) => ({ name, size, sha256 }));
  const engines = table.engines.map(({ path }) => {
    const known = ENGINES[path];
    if (known === undefined) throw new Error(`The engine ${path} of the table of the voice has no notice: describe it in build/voice-components.mjs and build/voice/NOTICES.md`);
    return { id: path, ...known, kind: 'engine', files: held(`voice/engines/${path}`) };
  });
  const libraries = table.libraries.map(({ path }) => held(`voice/engines/${path}`)).flat();
  const runtime = libraries.length === 0 ? [] : [{ ...RUNTIME, kind: 'library', files: libraries }];
  const voicevox = table.voicevox.map(({ path }) => {
    const known = VOICEVOX[path];
    if (known === undefined) throw new Error(`The library ${path} of VOICEVOX has no notice: describe it in build/voice-components.mjs and build/voice/NOTICES.md`);
    const { notices, ...told } = known;
    return { id: path, ...told, kind: 'library', files: [...held(`voice/voicevox/${path}`), ...notices.flatMap((notice) => held(`licenses/${notice}`))] };
  });
  const voices = Object.entries(table.packs).map(([language, entries]) => {
    const known = VOICES[language];
    const model = entries.find(({ path }) => path === known?.model);
    if (known === undefined || model === undefined) throw new Error(`The voice ${language} of the table has no notice, or another model than the one described: build/voice-components.mjs and build/voice/NOTICES.md`);
    return { id: known.id, name: known.name, version: digestVersion(model.sha256), licence: known.licence, kind: 'voice', language, parts: known.parts, files: held(`voice/packs/${language}/`) };
  });
  const list = [...engines, ...runtime, ...voices, ...voicevox];
  const told = new Set([...list.flatMap((component) => component.files.map(({ name }) => name)), ...Object.keys(SHARED_NOTICES).map((name) => `licenses/${name}`)]);
  const untold = files.map(({ name }) => name).filter((name) => !told.has(name));
  if (untold.length > 0) throw new Error(`Files of the voice without a component in the notices: ${untold.join(', ')}`);
  return list;
}

/** The components of the voice that the package of a mode ships: all of them in the desktop ones, none in the server one. */
export const voiceComponentsOf = (mode, table) => (carriesVoice(mode) ? voiceComponents(table) : []);

const KINDS = { engine: 'moteur', library: 'bibliothèque', voice: 'voix' };

/** The nature of a component in the table of its files: a library of several files in the plural. */
const kindOf = (component) => (component.kind === 'library' && component.files.filter(({ name }) => name.startsWith('voice/')).length > 1 ? 'bibliothèques' : KINDS[component.kind]);

/** The row of a component in the table of the notices, in the columns of the other ecosystems. */
const row = (component) => `| Voix | \`${component.id}\` | ${component.version} | ${component.licence} | livré |`;

/** The notices as they are written in THIRD-PARTY-NOTICES.md: without their own header, their titles two levels down, never inside a block of text. */
export function noticesText(root) {
  const lines = readFileSync(join(root, 'build', 'voice', 'NOTICES.md'), 'utf8').replace(/\r\n?/g, '\n').trimEnd().split('\n');
  const start = lines.findIndex((line) => line.startsWith('# '));
  if (start < 0) throw new Error('build/voice/NOTICES.md has no title');
  let fenced = false;
  return lines.slice(start).map((line) => {
    if (line.startsWith('```')) fenced = !fenced;
    return !fenced && /^#{1,4} /.test(line) ? `##${line}` : line;
  });
}

/**
 * The section of the local voice of THIRD-PARTY-NOTICES.md: what the desktop packages ship and the server one does not,
 * the table of the components, their files, then the notices and the texts of their licences.
 */
export function voiceSection(table, root) {
  const list = voiceComponents(table);
  const count = (kind) => list.filter((component) => component.kind === kind).length;
  const runtime = list.find(({ id }) => id === RUNTIME.id)?.files.length ?? 0;
  return [
    '## La voix locale',
    '',
    'Les paquets du mode Poste (ZIP portable et paquet du Store) livrent, dans leur dossier `voice`, la voix locale de la',
    `présentation : ${count('engine')} moteurs, ${runtime} bibliothèques Microsoft Visual C++ posées à côté d'eux et ${count('voice')} voix (japonaise,`,
    `française, anglaise) ; et, dans \`voice/voicevox\`, les ${table.voicevox.length} fichiers de la bibliothèque VOICEVOX qui lit les voix VOICEVOX Nemo`,
    'de l\'export vidéo, avec dans `licenses` les avis de son ONNX Runtime. Les données de ces voix (modèle et dictionnaire)',
    'ne sont livrées par aucun paquet : la personne les dépose elle-même (partie 2 des avis).',
    'Le paquet du mode Serveur n\'en livre aucun. Rien n\'est téléchargé. Chaque fichier est livré tel que son éditeur le',
    'publie, sans modification, et contrôlé par son empreinte (`VoiceFileTable.cs`, `VoicevoxNemoFiles.cs`). Les licences qui ne sont pas',
    'permissives au sens de la spec 0.2 (MPL-2.0 de bibliothèques liées dans les moteurs, conditions de Microsoft pour ses',
    'bibliothèques, conditions de VOICEVOX pour son ONNX Runtime) sont acceptées par l\'ADR 160. Une voix n\'a pas de',
    'numéro de version : elle est désignée par le début de l\'empreinte de son modèle.',
    ...table.notices.filter(({ path }) => SHARED_NOTICES[path] !== undefined)
      .flatMap(({ path, sha256 }) => ['', `Le fichier \`licenses/${path}\` des mêmes paquets (SHA-256 \`${sha256}\`) donne ${SHARED_NOTICES[path]}.`]),
    '',
    '| Écosystème | Composant | Version | Licence | Usage |',
    '|---|---|---|---|---|',
    ...list.map(row),
    '',
    '| Composant | Nature | Fichiers du paquet | Avis (parties ci-dessous) |',
    '|---|---|---|---|',
    ...list.map((component) => `| \`${component.id}\` | ${kindOf(component)} : ${component.name} | ${component.files.map(({ name }) => `\`${name}\``).join(', ')} | ${component.parts} |`),
    '',
    'Les avis, les attributions et les textes des licences de ces composants suivent, en anglais, tels que la revue des',
    'licences les a établis (`build/voice/NOTICES.md`) :',
    '',
    ...list.map((component) => `- \`${component.id}\` ${component.version} : avis ${component.parts}`),
    '',
    ...noticesText(root),
  ];
}
