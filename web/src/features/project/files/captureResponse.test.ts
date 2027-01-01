// captureResponse.test.ts
// The whiteboard capture prompt, version 7, and the reading of an answer: the prompt kept as written, its own example read without fault; the file found in a pasted text, and two files in one text refused whole; each damage told by its fault with its place; what an answer would create, counted; an answer too long or nested too deep refused by the bounds of the host, without a call too many; every fault has its text in the three languages of its fragment (task 13.30).

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { copyOf, detailed, listed, NOT_PROCESS, PROCESS, spoken } from '../../../test/captureAnswers.ts';
import { CAPTURE_PROMPT, captureFormat, captureSchema } from './capturePrompt.ts';
import { ANSWER_MAX, FILE_NOTES_MAX, FILE_STEPS_MAX, MAP_NOTES_MAX, MAPS_DEPTH_MAX, readCapture } from './captureResponse.ts';
import { JSON_DEPTH_MAX, shapeFaults } from './jsonShape.ts';
import { nestsOver, pastedObject } from './pastedJson.ts';
import { cleanContent, headerOf, holdsSeveralFiles, sentContent } from './pmapText.ts';

const here = import.meta.dirname;
/** The value of the field `format`, read in the prompt: never spelled here. */
const FORMAT = captureFormat();
const faultsOf = (answer: unknown) => readCapture(typeof answer === 'string' ? answer : JSON.stringify(answer)).faults.map((fault) => [fault.kind, fault.path]);

/** The answer with one change. */
function damaged(change: (answer: typeof PROCESS & Record<string, unknown>) => void): unknown {
  const answer = copyOf(PROCESS) as typeof PROCESS & Record<string, unknown>;
  change(answer);
  return answer;
}

describe('the capture prompt, version 7', () => {
  it('is the text of its file from the title on, kept character for character', () => {
    const file = readFileSync(join(here, 'PROMPT_capture_tableau_v7.md'), 'utf8').split('\n');
    expect(file.slice(0, 2).every((line) => line.startsWith('<!--') && line.endsWith('-->'))).toBe(true);
    expect(CAPTURE_PROMPT).toBe(file.slice(3).join('\n'));
    expect(CAPTURE_PROMPT.startsWith('# Consigne : d\'une photo de tableau blanc vers un fichier `.pmap` 1.7\n')).toBe(true);
    // The print of the version 7 as adopted: a change of the prompt is a new version, decided as such.
    expect(createHash('sha256').update(CAPTURE_PROMPT).digest('hex')).toBe('36336466122e2deec8c86afdb97f7f39896d374b768bb7a60b4269a2d9a58b7f');
  });

  it('carries the schema of the answer, and its own example is read without fault', () => {
    expect([captureSchema().$id, (captureSchema().properties as { version: unknown }).version]).toEqual(['pmap-1.7-capture.schema.json', { const: '1.7' }]);
    const example = /```json\n([\s\S]*?)\n```/.exec(CAPTURE_PROMPT)?.[1] ?? '';
    const reading = readCapture(example);
    expect(reading.faults).toEqual([]);
    expect(reading.summary).toMatchObject({ lanes: 2, steps: 4, flows: 3, notes: 3, review: 2, maps: 1, process: true, name: 'Réservation de salle' });
  });

  it('is the same prompt and the same schema when a checkout gave its file the ends of line of Windows', async () => {
    const file = readFileSync(join(here, 'PROMPT_capture_tableau_v7.md'), 'utf8').replaceAll('\n', '\r\n');
    vi.resetModules();
    vi.doMock('./PROMPT_capture_tableau_v7.md?raw', () => ({ default: file }));
    const windows = await import('./capturePrompt.ts');
    vi.doUnmock('./PROMPT_capture_tableau_v7.md?raw');
    expect(file).toContain('\r\n');
    expect([windows.CAPTURE_PROMPT === CAPTURE_PROMPT, windows.captureSchema()]).toEqual([true, captureSchema()]);
  });
});

describe('the file found in a pasted text', () => {
  const json = JSON.stringify(PROCESS, null, 2);
  it.each([
    ['the file alone', json],
    ['a byte order mark and blanks', `${String.fromCharCode(0xfeff)}  ${json}\n\n`],
    ['a block of code', `\`\`\`json\n${json}\n\`\`\``],
    ['a sentence, the block, a sentence', spoken(PROCESS)],
    ['a sentence with a brace, then the file without block', `Voici {le fichier} demandé :\n${json}\nBonne lecture.`],
    ['an empty block before the one of the file', `\`\`\`\nrien\n\`\`\`\n\`\`\`json\n${json}\n\`\`\``],
    ['a block that holds braces, of a notation explained, before the one of the file', `Notation :\n\`\`\`\n{lot A}\n\`\`\`\nLe fichier :\n\`\`\`json\n${json}\n\`\`\``],
    ['a sentence with a brace left open, then the file', `Une accolade { ouvre le fichier :\n${json}`],
  ])('%s gives the same file, as pasted', (_, text) => {
    expect(readCapture(text).json).toBe(json);
  });

  it('a file that writes its version before its format is found after a sentence or a block that holds braces', () => {
    const { format, version, ...others } = PROCESS;
    const versionFirst = JSON.stringify({ version, format, ...others }, null, 2);
    for (const text of [`Voici l’objet {attendu} :\n${versionFirst}`, `\`\`\`\n{lot A}\n\`\`\`\n\`\`\`json\n${versionFirst}\n\`\`\``]) expect(readCapture(text).json).toBe(versionFirst);
    // An object of explanation before it is not the file for a format one of its own objects names, nor for one its text writes.
    for (const before of ['{"page": {"taille": 2, "format": "A4"}}', JSON.stringify({ remarque: 'le champ "format": vient après la version' })]) {
      expect(readCapture(`${before}\n${versionFirst}`).json).toBe(versionFirst);
      expect(pastedObject(`${before}\n${versionFirst}`)).toEqual({ json: versionFirst, several: false });
    }
    // Cut short, it is told as cut: a piece of it that closes is not taken for the file.
    expect(readCapture(versionFirst.slice(0, 900)).faults).toEqual([{ kind: 'truncated', path: '', values: {} }]);
  });

  it('the name of its schema, which an AI copies from the prompt, is no fault at the root of the file when it is a text', () => {
    const named = (name: unknown) => readCapture(JSON.stringify({ $schema: name, ...PROCESS }));
    expect([named('pmap-1.7-capture.schema.json').faults, named('pmap-1.7-capture.schema.json').summary?.steps]).toEqual([[], 4]);
    expect(named(17).faults).toEqual([{ kind: 'not_text', path: '$schema', values: {} }]);
    expect(faultsOf(damaged((file) => { Object.assign(file.map, { $schema: 'x' }); }))).toEqual([['unknown', 'map.$schema']]);
  });

  it('a block mark written in a note does not cut the file', () => {
    const answer = damaged((file) => { file.map.notes[0] = { text: 'Écrire ``` autour du code', ink_color: 'black' }; });
    expect(readCapture(spoken(answer)).summary?.notes).toBe(4);
  });

  it('a brace or a quote written in a text is not the end of the file', () => {
    const answer = damaged((file) => { file.map.notes[0] = { text: 'Cas } puis " et \\ puis {', ink_color: 'black' }; });
    expect(readCapture(spoken(answer)).faults).toEqual([]);
  });

  it('the opening of a file keeps reading what a conversation wrote around it, and sends the file alone', () => {
    expect(cleanContent(spoken(PROCESS))).toBe(json);
    expect(headerOf(spoken(PROCESS)).name).toBe('Prêt de matériel');
    expect(sentContent(spoken(PROCESS))).toBe(json);
    // What the host reads itself is sent as it is: the host stays the one that cleans it.
    for (const text of [json, ` ${json}\n`, `\`\`\`json\n${json}\n\`\`\``, '[1]']) expect(sentContent(text)).toBe(text);
    expect(sentContent('bonjour')).toBe('bonjour');
    // Of two blocks one after the other, the host would keep the marks between them: the file alone is sent.
    const blocks = `\`\`\`\n{lot A}\n\`\`\`\n\`\`\`json\n${json}\n\`\`\``;
    expect([cleanContent(blocks), sentContent(blocks), headerOf(blocks).name]).toEqual([json, json, 'Prêt de matériel']);
  });

  it('the opening of a file takes none of several files pasted after a sentence, and leaves to the host a text the host reads itself', () => {
    const other = JSON.stringify(NOT_PROCESS, null, 2);
    const two = `${spoken(PROCESS)}\n\nEt le second tableau :\n\n${other}`;
    expect([holdsSeveralFiles(two), headerOf(two), cleanContent(two) === json]).toEqual([true, { code: '', name: '' }, false]);
    expect([holdsSeveralFiles(spoken(PROCESS)), holdsSeveralFiles(json), holdsSeveralFiles('bonjour'), holdsSeveralFiles('')]).toEqual([false, false, false, false]);
    // Two files without a word before them go to the host as they are, which refuses what follows the first.
    expect([holdsSeveralFiles(`${json}\n${other}`), sentContent(`${json}\n${other}`)]).toEqual([false, `${json}\n${other}`]);
  });
});

describe('a text that holds several files', () => {
  const json = JSON.stringify(PROCESS, null, 2);
  const other = JSON.stringify(NOT_PROCESS, null, 2);
  const { format, version, ...others } = NOT_PROCESS;
  const versionFirst = JSON.stringify({ version, format, ...others }, null, 2);
  const block = (file: string) => `\`\`\`json\n${file}\n\`\`\``;
  const marked = damaged((file) => { file.map.notes[0] = { text: 'Écrire ``` autour du code', ink_color: 'black' }; });

  it.each([
    ['two blocks, each with its sentence', `${spoken(PROCESS)}\n\nEt le second tableau :\n\n${block(other)}`],
    ['two files one after the other, without block', `${json}\n${other}`],
    ['the second file written its version first', `${json}\n${versionFirst}`],
    ['the first file written its version first, after a sentence that holds a brace', `Voici {les fichiers} :\n${versionFirst}\n${json}`],
    ['a file in a block and another out of it', `${block(json)}\nPuis :\n${other}`],
    ['the same file twice, the second time on one line', `${block(json)}\n${JSON.stringify(PROCESS)}`],
    ['a second file that is not an answer to the prompt', `${json}\n{"format": "pmap", "version": "1.2"}`],
    ['three files', `${json}\n${other}\n${versionFirst}`],
    ['a list of two files', `[${json},\n${other}]`],
    ['a second file cut before its end', `${json}\n${other.slice(0, 300)}`],
    ['a second file cut before its end, each in its block', `${block(json)}\nEt le second :\n\`\`\`json\n${other.slice(0, 300)}`],
    ['a second file cut inside a text', `${block(json)}\n{"format": "${FORMAT}", "version": "1.7", "project": {"name": "Idées pour`],
  ])('is refused whole, and none of them is read: %s', (_, text) => {
    const reading = readCapture(text);
    expect([reading.json, reading.summary, reading.faults]).toEqual([null, null, [{ kind: 'multiple_files', path: '', values: {} }]]);
  });

  it.each([
    ['the file of a block written again after it, character for character', `${block(json)}\nLe même, hors du bloc :\n${json}`],
    ['the same block twice', `${block(json)}\n${block(json)}`],
    ['an object without format after the file', `${json}\n{"remarque": "lecture difficile"}`],
    ['an object after the file that holds an object with a format', `${json}\n{"page": {"format": "A4"}}`],
    ['a block mark written in a note of the file, which cuts its block short', spoken(marked)],
    ['a brace left open after the file', `${json}\nUne accolade { reste ouverte.`],
    ['an object without format cut short after the file', `${json}\n{"remarque": "lecture`],
    ['an object after the file whose text writes a format', `${json}\n${JSON.stringify({ remarque: `le champ "format": "${FORMAT}" est en tête` })}`],
  ])('one file is still one file: %s', (_, text) => {
    expect(readCapture(text).json).toBe(text === spoken(marked) ? JSON.stringify(marked, null, 2) : json);
  });

  it('a format in an object the file holds is not a second file', () => {
    const nested = `{"format": "${FORMAT}", "page": {"format": "A4"}, "list": [{"format": "A3"}]}`;
    expect(pastedObject(`Voici :\n${nested}`)).toEqual({ json: nested, several: false });
    expect(pastedObject(`${nested}\n{"format": "${FORMAT}"}`)).toEqual({ json: nested, several: true });
  });
});

describe('what an answer would create', () => {
  it('counts the lanes, steps, arrows, notes and marks of a process, and keeps its points to check in their order', () => {
    expect(readCapture(spoken(PROCESS)).summary).toEqual({
      code: '', name: 'Prêt de matériel', maps: 1, lanes: 2, steps: 4, flows: 3, notes: 4, review: 3, process: true, uncertainties: PROCESS.uncertainties,
    });
  });

  it('a board that is not a process is a valid answer: no step, its texts in notes of the map, its lane to check', () => {
    expect(readCapture(spoken(NOT_PROCESS)).summary).toMatchObject({ code: 'IDE', lanes: 1, steps: 0, flows: 0, notes: 3, review: 1, process: false });
  });

  it('a sign on an arrow that already carries a condition, kept in the notes of that arrow as the version 7 asks, is read without fault and kept as written', () => {
    const answer = damaged((file) => { Object.assign(file.map.flows[1] ?? {}, { notes: [{ text: '\u2460', ink_color: 'red' }, { text: 'M', needs_review: true }] }); });
    const reading = readCapture(spoken(answer));
    expect([reading.faults, (answer as typeof PROCESS).map.flows[1]?.label]).toEqual([[], 'fiche signée']);
    expect(reading.summary).toMatchObject({ steps: 4, flows: 3, notes: 5, review: 4 });
    // The file the dialog sends is the one the model wrote: the sign stays a note of its arrow, never a step.
    expect(reading.json).toBe(JSON.stringify(answer, null, 2));
  });

  it('counts the map of a detailed step with its own notes', () => {
    const answer = damaged((file) => {
      Object.assign(file.map.steps[1] ?? {}, { sub_map: { lanes: [{ id: 'c9', name: 'Camille' }], steps: [{ id: 'e9', lane: 'c9', label: 'Signer', notes: [{ text: 'Stylo bleu', needs_review: true }] }] } });
    });
    expect(readCapture(JSON.stringify(answer)).summary).toMatchObject({ maps: 2, lanes: 3, steps: 5, notes: 5, review: 4 });
  });

  it('as many notes as a map carries are kept, one more refuses the whole answer with its count', () => {
    const many = (count: number) => damaged((file) => { file.map.notes = Array.from({ length: count }, (_, index) => ({ text: `Idée ${String(index + 1)}`, ink_color: 'black' })); });
    expect(readCapture(JSON.stringify(many(MAP_NOTES_MAX - 2))).summary?.notes).toBe(MAP_NOTES_MAX);
    expect(readCapture(JSON.stringify(many(MAP_NOTES_MAX - 1))).faults).toEqual([{ kind: 'too_many_notes', path: 'map', values: { count: MAP_NOTES_MAX + 1, max: MAP_NOTES_MAX } }]);
  });
});

describe('an answer out of the bounds of the host is refused before it is read', () => {
  it('a text longer than the host accepts is refused whole, a text of that very length is read', () => {
    const json = JSON.stringify(PROCESS);
    expect(readCapture(json + ' '.repeat(ANSWER_MAX - json.length)).summary?.steps).toBe(4);
    expect(readCapture(json + ' '.repeat(ANSWER_MAX - json.length + 1)).faults).toEqual([{ kind: 'too_large', path: '', values: {} }]);
    expect(ANSWER_MAX).toBe(8_388_608);
  });

  it('a file nested deeper than the host reads is refused by its signs alone, at the level after the last one read', () => {
    expect([nestsOver(listed(JSON_DEPTH_MAX - 1), JSON_DEPTH_MAX), nestsOver(listed(JSON_DEPTH_MAX), JSON_DEPTH_MAX), JSON_DEPTH_MAX]).toEqual([false, true, 256]);
    // A brace or a bracket written in a text is no level.
    expect(nestsOver(JSON.stringify({ text: '[{'.repeat(400), escaped: '\\"[[[' }), 2)).toBe(false);
    expect(faultsOf(listed(JSON_DEPTH_MAX - 1))).toEqual([['missing', 'project'], ['missing', 'map'], ['unknown', 'deep']]);
    expect(readCapture(listed(JSON_DEPTH_MAX)).faults).toEqual([{ kind: 'too_deep', path: '', values: { max: 256 } }]);
    expect(faultsOf(listed(300))).toEqual([['too_deep', '']]);
    expect(faultsOf(listed(200_000))).toEqual([['too_deep', '']]);
  });

  it('1 200 detailed steps one in another, in less than 150 000 characters, are refused and nothing goes down into them', () => {
    const answer = detailed(1201);
    expect(answer.length).toBeLessThan(150_000);
    expect(readCapture(answer).faults).toEqual([{ kind: 'too_deep', path: '', values: { max: 256 } }]);
    expect(readCapture(spoken(JSON.parse(detailed(3)))).summary?.maps).toBe(3);
  });

  it('the reading against a schema stops by itself at the depth of the host, whoever calls it', () => {
    const lists = { $ref: '#/$defs/lists', $defs: { lists: { type: 'array', items: { $ref: '#/$defs/lists' } } } };
    const nested = (levels: number) => {
      let value: unknown[] = [];
      for (let level = 1; level < levels; level += 1) value = [value];
      return value;
    };
    expect(shapeFaults(nested(JSON_DEPTH_MAX), lists)).toEqual([]);
    expect(shapeFaults(nested(JSON_DEPTH_MAX + 1), lists)).toEqual([{ kind: 'too_deep', path: '', values: { max: 256 } }]);
    expect(shapeFaults(nested(50_000), lists)).toEqual([{ kind: 'too_deep', path: '', values: { max: 256 } }]);
  });

  it('twelve maps one in another are read, as the host reads them; the thirteenth is refused at its place', () => {
    expect([readCapture(detailed(MAPS_DEPTH_MAX)).summary?.maps, MAPS_DEPTH_MAX]).toEqual([12, 12]);
    const reading = readCapture(detailed(MAPS_DEPTH_MAX + 1));
    expect(reading.faults).toEqual([{ kind: 'nested_maps', path: `map${'.steps[0].sub_map'.repeat(12)}`, values: { max: 12 } }]);
  });

  it('a text longer than its field allows is told by its length, and no pattern reads it', () => {
    const test = vi.spyOn(RegExp.prototype, 'test');
    const read = (text: string) => {
      test.mockClear();
      const faults = faultsOf(damaged((file) => { file.map.lanes.push({ id: text, name: 'Atelier', type: 'department' }); }));
      return [faults, test.mock.calls.filter(([read]) => read === text).length > 0];
    };
    const results = [read('couloir 1'), read(`c${' '.repeat(2_000_000)}1`)];
    test.mockRestore();
    expect(results).toEqual([[[], true], [[['too_long', 'map.lanes[2].id']], false]]);
  });

  it('a length is counted in code points, a pair of surrogates for one', () => {
    const face = String.fromCodePoint(0x1f600);
    const labelled = (label: string) => faultsOf(damaged((file) => { Object.assign(file.map.steps[1] ?? {}, { label }); }));
    expect([labelled(face.repeat(150)), labelled(face.repeat(151))]).toEqual([[], [['too_long', 'map.steps[1].label']]]);
  });
});

describe('what the host would refuse is told before the file is sent', () => {
  it.each([
    ['a column on some steps only', damaged((file) => { Reflect.deleteProperty(file.map.steps[2] ?? {}, 'column'); }), [['partial_columns', 'map.steps']]],
    ['two steps in the same lane and column, no row to part them', damaged((file) => { Object.assign(file.map.steps[2] ?? {}, { lane: 'c1', column: 1 }); }), [['same_cell', 'map.steps[2]']]],
    ['two steps in the same lane, column and row', damaged((file) => { Object.assign(file.map.steps[1] ?? {}, { row: 2 }); Object.assign(file.map.steps[2] ?? {}, { lane: 'c1', column: 1, row: 2 }); }), [['same_cell', 'map.steps[2]']]],
    ['two steps in the same lane and column, a row to part them', damaged((file) => { Object.assign(file.map.steps[2] ?? {}, { lane: 'c1', column: 1, row: 1 }); }), []],
    ['no column at all: the steps are placed by the product', damaged((file) => { for (const step of file.map.steps) Reflect.deleteProperty(step, 'column'); }), []],
    ['a document that takes the identifier of a step, another the one of a document', damaged((file) => {
      Object.assign(file.map.steps[1] ?? {}, { sheet: { outputs: [{ id: 'e1', name: 'Fiche de prêt' }, { id: 'd1', name: 'Reçu' }], inputs: [{ id: 'd1', name: 'Demande' }, { name: 'Catalogue' }] } });
    }), [['duplicate_id', 'map.steps[1].sheet.outputs[0].id'], ['duplicate_id', 'map.steps[1].sheet.inputs[0].id']]],
    ['a control character in an identifier', damaged((file) => { Object.assign(file.map.steps[1] ?? {}, { sheet: { outputs: [{ id: `d${String.fromCharCode(9)}1`, name: 'Fiche de prêt' }] } }); }), [['characters', 'map.steps[1].sheet.outputs[0].id']]],
  ])('%s', (_, answer, faults) => {
    expect(faultsOf(answer)).toEqual(faults);
  });

  it('the first of two steps in a cell is named to the second', () => {
    const answer = damaged((file) => { Object.assign(file.map.steps[2] ?? {}, { lane: 'c1', column: 1 }); });
    expect(readCapture(JSON.stringify(answer)).faults).toEqual([{ kind: 'same_cell', path: 'map.steps[2]', values: { id: 'e2' } }]);
  });

  it('the steps and the notes of a file are counted over all its maps, and one more than the host accepts refuses it', () => {
    const steps = (count: number, prefix: string) => Array.from({ length: count }, (_, index) => ({ id: `${prefix}${String(index)}`, lane: `${prefix}c`, label: 'Signer' }));
    const notes = (count: number) => Array.from({ length: count }, () => ({ text: 'Idée' }));
    const file = (root: number, under: number, noted: number) => ({
      ...NOT_PROCESS,
      map: {
        lanes: [{ id: 'ac', name: 'Camille' }],
        steps: [...steps(root - 1, 'a'), { id: 'z', lane: 'ac', label: 'Détailler', sub_map: { lanes: [{ id: 'bc', name: 'Camille' }], steps: steps(under, 'b'), notes: notes(noted) } }],
        notes: notes(noted),
      },
    });
    expect(readCapture(JSON.stringify(file(FILE_STEPS_MAX / 2, FILE_STEPS_MAX / 2, 1))).summary).toMatchObject({ steps: 5000, maps: 2 });
    expect(readCapture(JSON.stringify(file(FILE_STEPS_MAX / 2 + 1, FILE_STEPS_MAX / 2, 1))).faults).toEqual([{ kind: 'file_steps', path: 'map', values: { count: 5001, max: 5000 } }]);
    // No map over its own five hundred notes: the bound of the file is another one, over all of them.
    const spread = (maps: number, each: number) => ({
      ...NOT_PROCESS,
      map: {
        lanes: [{ id: 'ac', name: 'Camille' }],
        steps: Array.from({ length: maps - 1 }, (_, at) => ({ id: `s${String(at)}`, lane: 'ac', label: 'Détailler', sub_map: { lanes: [{ id: `l${String(at)}`, name: 'Camille' }], notes: notes(each) } })),
        notes: notes(each),
      },
    });
    expect([readCapture(JSON.stringify(spread(4, 500))).summary?.notes, FILE_NOTES_MAX]).toEqual([2000, 2000]);
    expect(readCapture(JSON.stringify(spread(5, 401))).faults).toEqual([{ kind: 'file_notes', path: 'map', values: { count: 2005, max: 2000 } }]);
  });
});

describe('a damaged answer gives its faults and no file', () => {
  it('the fault of the format says the value the prompt asks, read in its schema', () => {
    expect([FORMAT.length > 0, CAPTURE_PROMPT.includes(`"format": { "const": "${FORMAT}" }`)]).toEqual([true, true]);
    expect(readCapture(JSON.stringify({ ...PROCESS, format: 'pmap' })).faults).toEqual([{ kind: 'format', path: 'format', values: { expected: FORMAT } }]);
  });

  it.each([
    ['a text without any file', 'Je ne vois pas de tableau sur cette photo.', [['no_json', '']]],
    ['a file cut before its end', JSON.stringify(PROCESS, null, 2).slice(0, 400), [['truncated', '']]],
    ['a block cut before its end', spoken(PROCESS).slice(0, 500), [['truncated', '']]],
    ['a file cut inside a text', `{"format": "${FORMAT}", "version": "1.7", "project": {"name": "Prêt de`, [['truncated', '']]],
    ['another format', { ...PROCESS, format: 'pmap' }, [['format', 'format']]],
    ['an earlier version', { ...PROCESS, version: '1.6' }, [['version', 'version']]],
    ['no version', { format: FORMAT, project: PROCESS.project, map: PROCESS.map }, [['version', 'version']]],
    ['a file in a list: read alone, and refused for what it lacks', `[{"format": "${FORMAT}"}]`, [['version', 'version']]],
  ])('%s', (_, answer, faults) => {
    const reading = readCapture(typeof answer === 'string' ? answer : JSON.stringify(answer));
    expect([reading.json, reading.summary, reading.faults.map((fault) => [fault.kind, fault.path])]).toEqual([null, null, faults]);
  });

  it('a file the browser cannot read names its line', () => {
    const broken = JSON.stringify(PROCESS, null, 2).replace('"version": "1.7",', '"version": "1.7"');
    expect(readCapture(broken).faults).toEqual([{ kind: 'syntax_line', path: '', values: { line: 4 } }]);
  });

  it.each([
    ['an unknown field at the root', damaged((file) => { file.comment = 'Lecture facile'; }), [['unknown', 'comment']]],
    ['an unknown field on a step, a route on an arrow, a place on a note', damaged((file) => {
      Object.assign(file.map.steps[1] ?? {}, { colour: 'red' });
      Object.assign(file.map.flows[0] ?? {}, { route: 'left' });
      Object.assign(file.map.notes[0] ?? {}, { dx: 12 });
    }), [['unknown', 'map.steps[1].colour'], ['unknown', 'map.flows[0].route'], ['unknown', 'map.notes[0].dx']]],
    ['a required field missing', damaged((file) => { Reflect.deleteProperty(file.map.steps[2] ?? {}, 'label'); Reflect.deleteProperty(file.project, 'language'); }), [['missing', 'project.language'], ['missing', 'map.steps[2].label']]],
    ['no map', { format: FORMAT, version: '1.7', project: PROCESS.project }, [['missing', 'map']]],
    ['a mark that is not true', damaged((file) => { Object.assign(file.map.steps[0] ?? {}, { needs_review: false }); }), [['value', 'map.steps[0].needs_review']]],
    ['a colour and a type out of their lists', damaged((file) => { Object.assign(file.map.notes[0] ?? {}, { ink_color: 'brown' }); Object.assign(file.map.steps[1] ?? {}, { type: 'action' }); }), [['choice', 'map.steps[1].type'], ['choice', 'map.notes[0].ink_color']]],
    ['a text where a list is expected, a number where a text is', damaged((file) => { Object.assign(file.map, { notes: 'Une note' }); Object.assign(file.map.lanes[0] ?? {}, { name: 12 }); }), [['not_text', 'map.lanes[0].name'], ['not_list', 'map.notes']]],
    ['a sign < stuck to a letter, in a note and in a point to check', damaged((file) => { Object.assign(file.map.notes[0] ?? {}, { text: 'Statut <OK>' }); file.uncertainties[0] = 'Voir </fin>'; }), [['markup', 'map.notes[0].text'], ['markup', 'uncertainties[0]']]],
    ['an invisible character of direction', damaged((file) => { Object.assign(file.map.lanes[1] ?? {}, { name: `Magasin${String.fromCharCode(0x202e)}` }); }), [['characters', 'map.lanes[1].name']]],
    ['a blank note, a label too long, a note too long', damaged((file) => {
      Object.assign(file.map.notes[0] ?? {}, { text: '   ' });
      Object.assign(file.map.steps[1] ?? {}, { label: 'a'.repeat(151) });
      Object.assign(file.map.notes[1] ?? {}, { text: 'b'.repeat(2001) });
    }), [['too_long', 'map.steps[1].label'], ['blank', 'map.notes[0].text'], ['too_long', 'map.notes[1].text']]],
    ['no lane, a column that is not a whole number, a duration under zero', damaged((file) => {
      Object.assign(file.map.steps[0] ?? {}, { column: 1.5 });
      Object.assign(file.map.steps[1] ?? {}, { sheet: { duration_minutes: -5 } });
      file.map.lanes = [];
    }), [['too_few', 'map.lanes'], ['not_integer', 'map.steps[0].column'], ['range', 'map.steps[1].sheet.duration_minutes']]],
    ['more points to check than the file carries', damaged((file) => { file.uncertainties = Array.from({ length: 51 }, (_, index) => `Point ${String(index)}`); }), [['too_many', 'uncertainties']]],
  ])('follows the schema of the prompt: %s', (_, answer, faults) => {
    expect(faultsOf(answer)).toEqual(faults);
    expect(readCapture(JSON.stringify(answer)).json).toBeNull();
  });

  it.each([
    ['an identifier taken twice, a lane by a step and a step by another', damaged((file) => { Object.assign(file.map.steps[3] ?? {}, { id: 'e1' }); Object.assign(file.map.steps[2] ?? {}, { id: 'c1' }); }),
      [['duplicate_id', 'map.steps[2].id'], ['duplicate_id', 'map.steps[3].id'], ['unknown_step', 'map.flows[1].target'], ['unknown_step', 'map.flows[2].source'], ['unknown_step', 'map.flows[2].target']]],
    ['a step in a lane the map does not have', damaged((file) => { Object.assign(file.map.steps[1] ?? {}, { lane: 'c7' }); }), [['unknown_lane', 'map.steps[1].lane']]],
    ['an arrow back on its step, an arrow drawn twice', damaged((file) => { file.map.flows.push({ source: 'e2', target: 'e2' }, { source: 'e1', target: 'e2' }); }), [['self_flow', 'map.flows[3]'], ['duplicate_flow', 'map.flows[4]']]],
    ['a sheet on a start, a detail on an end', damaged((file) => { Object.assign(file.map.steps[0] ?? {}, { sheet: { tools: 'Tableur' } }); Object.assign(file.map.steps[3] ?? {}, { sub_map: { lanes: [{ id: 'c8', name: 'Camille' }] } }); }),
      [['no_sheet', 'map.steps[0].sheet'], ['no_sheet', 'map.steps[3].sub_map']]],
    ['the lane of a step looked for in its own map, not in the one above', damaged((file) => { Object.assign(file.map.steps[1] ?? {}, { sub_map: { lanes: [{ id: 'c9', name: 'Camille' }], steps: [{ id: 'e9', lane: 'c1', label: 'Signer' }] } }); }),
      [['unknown_lane', 'map.steps[1].sub_map.steps[0].lane']]],
  ])('passes the blocking controls of the prompt: %s', (_, answer, faults) => {
    expect(faultsOf(answer)).toEqual(faults);
  });

  it('a text that is not an answer at all lists two hundred faults at most', () => {
    const answer = damaged((file) => { file.map.notes = Array.from({ length: 300 }, () => ({ text: '', ink_color: 'black' })); });
    expect(readCapture(JSON.stringify(answer)).faults).toHaveLength(200);
  });
});

describe('the texts of the capture, in the three languages of their fragment', () => {
  type Texts = { readonly [key: string]: string | Texts };
  const fragment = (language: string) => (JSON.parse(readFileSync(join(here, `../../../shared/i18n/fragments/36-lot13-t30.${language}.json`), 'utf8')) as { capture: Texts & { fault: Record<string, string> } }).capture;
  const leaves = (texts: Texts, prefix = ''): [string, string][] => Object.entries(texts).flatMap(([key, value]) => (typeof value === 'string' ? [[`${prefix}${key}`, value] as [string, string]] : leaves(value, `${prefix}${key}.`)));
  const variables = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort();

  it('every fault the reading gives has its text, and no text is of a fault it never gives', () => {
    const kinds = ['jsonShape.ts', 'captureResponse.ts'].flatMap((file) => [...readFileSync(join(here, file), 'utf8').matchAll(/(?:fault|add)\('([a-z_]+)'|\? '([a-z_]+)' : '([a-z_]+)'|return [^;]*'(not_[a-z]+)'/g)].flatMap((match) => match.slice(1).filter(Boolean)));
    expect([...new Set(kinds)].sort()).toEqual(Object.keys(fragment('fr').fault).sort());
  });

  it('the three languages have the same keys and the same variables, the words fixed for the two gestures among them', () => {
    const french = leaves(fragment('fr'));
    for (const language of ['en', 'ja']) {
      const other = new Map(leaves(fragment(language)));
      expect([language, [...other.keys()]]).toEqual([language, french.map(([key]) => key)]);
      expect([language, french.filter(([key, text]) => variables(text).join() !== variables(other.get(key) ?? '').join()).map(([key]) => key)]).toEqual([language, []]);
    }
    expect(['fr', 'en', 'ja'].map((language) => [fragment(language).copy, fragment(language).attach_photo])).toEqual([
      ['Copier la consigne de capture d’un tableau', 'Joindre la photo d’origine à la carte…'],
      ['Copy the whiteboard capture prompt', 'Attach the original photo to the map…'],
      ['ホワイトボード読み取り用の指示文をコピー', '元の写真をマップに添付…'],
    ]);
  });
});
