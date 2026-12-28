// voice-components.test.mjs
// Tests of the notices and of the inventory of the local voice (3.6, lot 12): every file of the tables of the host belongs to a component, each component has its row, its entry and its parts in THIRD-PARTY-NOTICES.md, the server mode has none, the SBOM of the desktop modes carries the digests of the tables, the data of the optional pack VOICEVOX Nemo told as not shipped and in no row; run by node --test from the root of the sources.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import { voiceParts } from './sbom.mjs';
import { noticesText, RUNTIME, SHARED_NOTICES, voiceComponents, voiceComponentsOf, voiceSection } from './voice-components.mjs';
import { voiceFiles, voiceTableOf } from './voice-files.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const table = voiceTableOf(root);
const list = voiceComponents(table);
const notices = readFileSync(new URL('../THIRD-PARTY-NOTICES.md', import.meta.url), 'utf8');
const section = notices.slice(notices.indexOf('\n## La voix locale\n'));
/** The files of the voice that its components hold: all but the notices that no single component holds. */
const componentFiles = voiceFiles(table).filter(({ name }) => !Object.keys(SHARED_NOTICES).some((shared) => name === `licenses/${shared}`));

describe('the components of the local voice', () => {
  it('are two engines, the libraries of Visual C++ as one component of four files, three voices and the two files of the library of VOICEVOX', () => {
    assert.deepEqual(list.filter(({ kind }) => kind === 'engine').map(({ id }) => id).sort(), ['piper-plus-cli.exe', 'pocket-tts.exe']);
    assert.deepEqual(list.filter(({ kind }) => kind === 'library').map(({ id, files }) => [id, files.length]),
      [[RUNTIME.id, 4], ['voicevox_core.dll', 1], ['voicevox_onnxruntime.dll', 2]]);
    assert.deepEqual(list.find(({ id }) => id === 'voicevox_onnxruntime.dll').files.map(({ name }) => name),
      ['voice/voicevox/voicevox_onnxruntime.dll', 'licenses/voicevox_onnxruntime-third-party-notices.html']);
    assert.deepEqual(list.filter(({ kind }) => kind === 'voice').map(({ language }) => language).sort(), ['en', 'fr', 'ja']);
  });

  it('hold every file of the table of the host, each one once, with its digest, but the notices of the crates, told apart', () => {
    const files = componentFiles;
    const kept = new Set(files.map(({ name }) => name));
    assert.deepEqual(voiceFiles(table).map(({ name }) => name).filter((name) => !kept.has(name)), ['licenses/voice-rust-crates-notices.txt']);
    const held = list.flatMap((component) => component.files);
    assert.deepEqual(held.map(({ name }) => name).sort(), files.map(({ name }) => name).sort());
    for (const file of held) assert.equal(file.sha256, files.find(({ name }) => name === file.name)?.sha256);
  });

  it('refuse an engine, a voice or a model that the notices do not describe', () => {
    const engine = { ...table, engines: [...table.engines, { path: 'other.exe', role: 'Executable', sha256: 'a'.repeat(64), size: 1 }] };
    assert.throws(() => voiceComponents(engine), /other\.exe/);
    const voice = { ...table, packs: { ...table.packs, de: [{ path: 'model/x.onnx', role: 'Model', sha256: 'b'.repeat(64), size: 1 }] } };
    assert.throws(() => voiceComponents(voice), /voice de/);
    const model = { ...table, packs: { ...table.packs, ja: [{ path: 'model/another.onnx', role: 'Model', sha256: 'c'.repeat(64), size: 1 }] } };
    assert.throws(() => voiceComponents(model), /voice ja/);
    const library = { ...table, voicevox: [...table.voicevox, { path: 'other.dll', role: 'Library', sha256: 'd'.repeat(64), size: 1 }] };
    assert.throws(() => voiceComponents(library), /other\.dll/);
    const notice = { ...table, notices: [...table.notices, { path: 'other-notices.html', role: 'Notice', sha256: 'e'.repeat(64), size: 1 }] };
    assert.throws(() => voiceComponents(notice), /licenses\/other-notices\.html/);
  });

  it('are none in the server mode, all of them in the desktop ones', () => {
    assert.deepEqual(voiceComponentsOf('Server', table), []);
    assert.equal(voiceComponentsOf('Desktop', table).length, list.length);
    assert.equal(voiceComponentsOf('Store', table).length, list.length);
  });
});

describe('the section of the local voice of THIRD-PARTY-NOTICES.md', () => {
  it('is the one the components give, at the end of the file', () => {
    assert.ok(section.length > 0, 'the section is not found');
    assert.equal(section.trim(), voiceSection(table, root).join('\n').trim());
    assert.ok(notices.indexOf('\n## La voix locale\n') > notices.indexOf('\n## Textes des licences\n'));
  });

  it('gives each component its row, shipped, its entry under the texts, and the parts of the notices that it names', () => {
    for (const component of list) {
      assert.ok(section.includes(`| Voix | \`${component.id}\` | ${component.version} | ${component.licence} | livré |`), component.id);
      assert.ok(section.includes(`\n- \`${component.id}\` ${component.version} : avis ${component.parts}\n`), component.id);
      for (const part of component.parts.split(' et ')) {
        assert.ok(new RegExp(`^#{3,6} (PART ${part} |${part.replaceAll('.', '\\.')} )`, 'm').test(section), `${component.id}: part ${part}`);
      }
      for (const file of component.files) assert.ok(section.includes(`\`${file.name}\``), file.name);
    }
  });

  it('says that the server package ships none, names the decision, and carries the texts asked for', () => {
    assert.match(section, /Le paquet du mode Serveur n'en livre aucun/);
    assert.match(section, /The Server package ships none of the voice components/);
    assert.match(section, /ADR 160/);
    assert.match(section, /Le fichier `licenses\/voice-rust-crates-notices\.txt` des mêmes paquets \(SHA-256 `[0-9a-f]{64}`\) donne les avis de copyright/);
    assert.match(section, /713 Rust crates[^\n]*`licenses\/voice-rust-crates-notices\.txt`/);
    assert.match(section, /Mozilla Public License Version 2\.0/);
    assert.match(section, /Permission is hereby granted, free of charge/);
    assert.match(section, /Redistribution and use in source and binary forms/);
    assert.match(section, /DISTRIBUTABLE CODE/);
    assert.match(section, /creativecommons\.org\/licenses\/by\/4\.0\/legalcode/);
    for (const name of ['Copyright (c) 2022 Michael Hansen', 'Copyright (c) 2025 ayutaz', 'Copyright (c) Kyutai', 'Alba MacKenna', 'Copyright (c) Microsoft Corporation',
      'Copyright (c) 2021 Hiroshiba Kazuyuki', 'Copyright (c) 2022, qwerty2501', 'Copyright (c) 2021 VOICEVOX', 'VOICEVOX ONNX Runtime 利用規約',
      'Copyright (c) 2019-2022 The Project Symphonia Developers', 'Thomas Wickham (mackwic)', 'Copyright (c) Simon Ochsenreither', 'mpl-2.0-sources.zip']) assert.ok(section.includes(name), name);
  });

  it('names every digest of a model or a voice of the table as unmodified', () => {
    const models = voiceFiles(table).filter(({ role }) => ['Model', 'Tokenizer', 'Voice', 'Config'].includes(role));
    assert.ok(models.length >= 8);
    for (const file of models) assert.ok(section.includes(file.sha256), file.name);
    for (const file of [...table.engines, ...table.libraries, ...table.voicevox, ...table.notices]) assert.ok(section.includes(file.sha256), file.path);
  });

  it('tells the data of the optional pack VOICEVOX Nemo as not shipped, in no row nor file of a component, and has no em dash', () => {
    assert.match(section, /## PART 2 - OPTIONAL USER-DEPOSITED VOICEVOX NEMO JAPANESE VIDEO-EXPORT PACK \(NOT SHIPPED\)/);
    assert.match(section, /`n0\.vvm`/);
    const rows = section.split('\n').filter((line) => line.startsWith('| Voix |') || /^\| `[^`]+` \| (moteur|bibliothèques?|voix) : /.test(line));
    assert.equal(rows.length, 2 * list.length);
    assert.ok(rows.every((line) => !/n0\.vvm|ja-nemo|sys\.dic|open_jtalk_dic/.test(line)));
    // The two libraries are shipped: no sentence tells them otherwise.
    assert.doesNotMatch(section, /(libraries|library|voicevox_core\.dll|voicevox_onnxruntime\.dll)[^.\n]{0,40}not shipped/i);
    assert.ok(!notices.includes('\u2014'));
  });

  it('keeps its titles under the title of the section, none inside a block of text', () => {
    const lines = noticesText(root);
    assert.ok(lines[0].startsWith('### '));
    let fenced = false;
    for (const line of lines) {
      if (line.startsWith('```')) fenced = !fenced;
      else if (!fenced && line.startsWith('#')) assert.match(line, /^#{3,6} /, line);
    }
    assert.equal(fenced, false);
  });
});

describe('the local voice in the SBOM', () => {
  it('names each component of the desktop modes with the SHA-256 of each of its files, and none in the server mode', () => {
    assert.deepEqual(voiceParts('Server', table), []);
    for (const mode of ['Desktop', 'Store']) {
      const parts = voiceParts(mode, table);
      assert.deepEqual(parts.map(({ name }) => name), list.map(({ id }) => id));
      const files = parts.flatMap((part) => part.components);
      assert.deepEqual(files.map(({ name }) => name).sort(), componentFiles.map(({ name }) => name).sort());
      for (const file of files) assert.deepEqual(file.hashes, [{ alg: 'SHA-256', content: componentFiles.find(({ name }) => name === file.name).sha256 }]);
      assert.equal(new Set(parts.map((part) => part['bom-ref'])).size, parts.length);
    }
  });

  it('writes a licence of SPDX as an expression or an identifier, the terms of Microsoft as a name, the terms of VOICEVOX as a reference of SPDX', () => {
    const byName = Object.fromEntries(voiceParts('Desktop', table).map((part) => [part.name, part]));
    assert.deepEqual(byName['pocket-tts.exe'].licenses, [{ expression: 'MIT AND MPL-2.0' }]);
    assert.deepEqual(byName['css10-ja-6lang-fp16'].licenses, [{ license: { id: 'CC-BY-4.0' } }]);
    assert.deepEqual(byName[RUNTIME.id].licenses, [{ license: { name: RUNTIME.licence } }]);
    assert.deepEqual(byName['voicevox_core.dll'].licenses, [{ expression: 'MIT AND BSD-3-Clause' }]);
    assert.deepEqual(byName['voicevox_onnxruntime.dll'].licenses, [{ expression: 'MIT AND LicenseRef-VOICEVOX-ONNX-Runtime-Terms' }]);
    assert.deepEqual([byName['pocket-tts.exe'].type, byName[RUNTIME.id].type, byName['css10-ja-6lang-fp16'].type], ['application', 'library', 'machine-learning-model']);
  });
});
