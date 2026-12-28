// captureResponse.ts
// The answer of an AI to the whiteboard capture prompt, read before anything is sent: the .pmap 1.7 found in the pasted text, checked against the schema of the prompt and its blocking controls, then what it would create, counted; a damaged answer gives its faults and nothing else; a text too long or nested too deep is refused before it is read, by the bounds of the host; a text that holds several files is refused whole (task 13.30).

import { CAPTURE_VERSION, captureFormat, captureSchema } from './capturePrompt.ts';
import { fieldPath, JSON_DEPTH_MAX, shapeFaults, type ShapeFault } from './jsonShape.ts';
import { nestsOver, pastedObject } from './pastedJson.ts';

/** A fault of an answer: its kind, which names its text (`capture.fault.<kind>`), its place in the file, empty for the whole answer, and the values of its text. */
export type CaptureFault = ShapeFault;

/** What an answer would create, counted over the map and the maps of its detailed steps. */
export interface CaptureSummary {
  readonly code: string;
  readonly name: string;
  readonly maps: number;
  readonly lanes: number;
  readonly steps: number;
  readonly flows: number;
  /** The notes of the maps, of their steps and of their arrows. */
  readonly notes: number;
  /** The lanes, steps, arrows and notes marked `needs_review`. */
  readonly review: number;
  /** False when the answer says the board is not a process: no step, its texts in notes of the map. */
  readonly process: boolean;
  readonly uncertainties: readonly string[];
}

/** An answer read: the text of its file as pasted and what it would create, or its faults. */
export type CaptureReading =
  | { readonly json: string; readonly summary: CaptureSummary; readonly faults: readonly [] }
  | { readonly json: null; readonly summary: null; readonly faults: readonly CaptureFault[] };

/** The notes a map carries at most, with those of its steps and arrows (the prompt, section 6). */
export const MAP_NOTES_MAX = 500;

/** The characters of a pasted text read at most: what the host accepts of a file to open (8 Mio). A longer one is refused before anything reads it. */
export const ANSWER_MAX = 8 * 1024 * 1024;

/** The maps one in another at most, the first one counted: the bound of the host. */
export const MAPS_DEPTH_MAX = 12;

/** The steps and the notes a file carries at most, over all its maps: the bounds of the host. */
export const FILE_STEPS_MAX = 5000;
export const FILE_NOTES_MAX = 2000;

/** The step types that carry neither sheet, nor roles, nor detail (the prompt, section 4). */
const BARE_TYPES: readonly string[] = ['start', 'end', 'parallel', 'inclusive'];
const BARE_FIELDS = ['sheet', 'raci', 'sub_map'] as const;

interface Marked { readonly needs_review?: true }
interface FileNote extends Marked { readonly text: string }
interface FileLane extends Marked { readonly id: string }
interface FileDocument { readonly id?: string }
interface FileSheet { readonly inputs?: readonly FileDocument[]; readonly outputs?: readonly FileDocument[] }
interface FileStep extends Marked { readonly id: string; readonly lane: string; readonly type?: string; readonly column?: number; readonly row?: number; readonly notes?: readonly FileNote[]; readonly sub_map?: FileMap; readonly sheet?: FileSheet; readonly raci?: unknown }
interface FileFlow extends Marked { readonly source: string; readonly target: string; readonly notes?: readonly FileNote[] }
interface FileMap { readonly lanes: readonly FileLane[]; readonly steps?: readonly FileStep[]; readonly flows?: readonly FileFlow[]; readonly notes?: readonly FileNote[] }
interface CaptureFile { readonly project: { readonly code?: string; readonly name: string; readonly language: string }; readonly map: FileMap; readonly uncertainties?: readonly string[] }

const fault = (kind: string, path = '', values: CaptureFault['values'] = {}): CaptureFault => ({ kind, path, values });
const failed = (...faults: CaptureFault[]): CaptureReading => ({ json: null, summary: null, faults });
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const marks = (list: readonly Marked[]): number => list.filter((item) => item.needs_review === true).length;

/** The line of a JSON text where its reading stopped, when the browser tells the place. */
function lineOf(json: string, failure: unknown): number | null {
  const place = /position (\d+)/.exec(failure instanceof Error ? failure.message : '')?.[1];
  return place === undefined ? null : json.slice(0, Number(place)).split('\n').length;
}

interface Tally { maps: number; lanes: number; steps: number; flows: number; notes: number; review: number }

/** What the reading of a file carries from map to map: the identifiers taken, one space for the whole file, the counts, the faults. */
interface Reading { readonly ids: Set<string>; readonly tally: Tally; readonly faults: CaptureFault[] }

/** Whether a text holds a control character, which the host refuses in an identifier and the pattern of the schema lets through. */
function hasControl(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit < 0x20 || (unit >= 0x7f && unit <= 0x9f)) return true;
  }
  return false;
}

/** An identifier of a lane, a step or a document: without control character, and taken once in the file. */
function takeId(id: string, place: string, { ids, faults }: Reading): void {
  if (hasControl(id)) faults.push(fault('characters', place));
  if (ids.has(id)) faults.push(fault('duplicate_id', place, { id }));
  ids.add(id);
}

/** The cells of a map, as the host reads them: a column for all its steps or for none, and no two steps in the same lane, column and row. */
function readCells(steps: readonly FileStep[], path: string, faults: CaptureFault[]): void {
  const placed = steps.filter((step) => step.column !== undefined).length;
  if (placed === 0) return;
  if (placed < steps.length) {
    faults.push(fault('partial_columns', fieldPath(path, 'steps')));
    return;
  }
  const cells = new Map<string, string>();
  steps.forEach((step, index) => {
    const cell = JSON.stringify([step.lane, step.column, step.row ?? 0]);
    const first = cells.get(cell);
    if (first === undefined) cells.set(cell, step.id);
    else faults.push(fault('same_cell', `${fieldPath(path, 'steps')}[${String(index)}]`, { id: first }));
  });
}

/** The steps of a map: their own identifiers, their lanes, what a bare type may not carry; their notes counted; their detailed maps read in turn. */
function readSteps(map: FileMap, path: string, depth: number, reading: Reading): number {
  const { tally, faults } = reading;
  const lanes = new Set(map.lanes.map((lane) => lane.id));
  let notes = 0;
  (map.steps ?? []).forEach((step, index) => {
    const place = `${fieldPath(path, 'steps')}[${String(index)}]`;
    takeId(step.id, fieldPath(place, 'id'), reading);
    if (!lanes.has(step.lane)) faults.push(fault('unknown_lane', fieldPath(place, 'lane'), { id: step.lane }));
    if (BARE_TYPES.includes(step.type ?? '')) {
      for (const field of BARE_FIELDS) if (step[field] !== undefined) faults.push(fault('no_sheet', fieldPath(place, field), { field }));
    }
    notes += step.notes?.length ?? 0;
    tally.review += marks(step.notes ?? []);
    for (const side of ['outputs', 'inputs'] as const) {
      (step.sheet?.[side] ?? []).forEach((document, at) => {
        if (document.id !== undefined) takeId(document.id, `${fieldPath(place, 'sheet')}.${side}[${String(at)}].id`, reading);
      });
    }
    // A map too deep is told at its place and not read: the host refuses it the same way.
    if (step.sub_map !== undefined && depth >= MAPS_DEPTH_MAX) faults.push(fault('nested_maps', fieldPath(place, 'sub_map'), { max: MAPS_DEPTH_MAX }));
    else if (step.sub_map !== undefined) readMap(step.sub_map, fieldPath(place, 'sub_map'), depth + 1, reading);
  });
  readCells(map.steps ?? [], path, faults);
  return notes;
}

/** The arrows of a map: both ends among its steps, none back on its own step, none twice; their notes counted. */
function readFlows(map: FileMap, path: string, { tally, faults }: Reading): number {
  const steps = new Set((map.steps ?? []).map((step) => step.id));
  const drawn = new Set<string>();
  let notes = 0;
  (map.flows ?? []).forEach((flow, index) => {
    const place = `${fieldPath(path, 'flows')}[${String(index)}]`;
    for (const end of ['source', 'target'] as const) if (!steps.has(flow[end])) faults.push(fault('unknown_step', fieldPath(place, end), { id: flow[end] }));
    if (flow.source === flow.target) faults.push(fault('self_flow', place));
    const pair = JSON.stringify([flow.source, flow.target]);
    if (drawn.has(pair)) faults.push(fault('duplicate_flow', place, { source: flow.source, target: flow.target }));
    drawn.add(pair);
    notes += flow.notes?.length ?? 0;
    tally.review += marks(flow.notes ?? []);
  });
  return notes;
}

/** A map and the maps under it: the blocking controls of the prompt (section 6) the schema cannot write, and the counts. */
function readMap(map: FileMap, path: string, depth: number, reading: Reading): void {
  const { tally, faults } = reading;
  map.lanes.forEach((lane, index) => { takeId(lane.id, `${fieldPath(path, 'lanes')}[${String(index)}].id`, reading); });
  const notes = (map.notes?.length ?? 0) + readSteps(map, path, depth, reading) + readFlows(map, path, reading);
  // A map over the bound is refused whole, with its count: half a capture would be a silent loss.
  if (notes > MAP_NOTES_MAX) faults.push(fault('too_many_notes', path, { count: notes, max: MAP_NOTES_MAX }));
  tally.maps += 1;
  tally.lanes += map.lanes.length;
  tally.steps += map.steps?.length ?? 0;
  tally.flows += map.flows?.length ?? 0;
  tally.notes += notes;
  tally.review += marks(map.lanes) + marks(map.steps ?? []) + marks(map.flows ?? []) + marks(map.notes ?? []);
}

/**
 * A file that follows the schema: its faults of the blocking controls, else what it would create. Its language is the exact
 * code of one the configuration has, as the host asks it: the schema of the prompt, fixed, names none of them.
 */
function readFile(json: string, file: CaptureFile, languages: readonly string[] | undefined): CaptureReading {
  const faults: CaptureFault[] = [];
  if (languages !== undefined && !languages.includes(file.project.language)) faults.push(fault('choice', 'project.language', { allowed: languages }));
  const tally: Tally = { maps: 0, lanes: 0, steps: 0, flows: 0, notes: 0, review: 0 };
  readMap(file.map, 'map', 1, { ids: new Set<string>(), tally, faults });
  if (tally.steps > FILE_STEPS_MAX) faults.push(fault('file_steps', 'map', { count: tally.steps, max: FILE_STEPS_MAX }));
  if (tally.notes > FILE_NOTES_MAX) faults.push(fault('file_notes', 'map', { count: tally.notes, max: FILE_NOTES_MAX }));
  if (faults.length > 0) return failed(...faults);
  const summary = { ...tally, code: file.project.code ?? '', name: file.project.name.trim(), process: (file.map.steps?.length ?? 0) > 0, uncertainties: file.uncertainties ?? [] };
  return { json, summary, faults: [] };
}

/** The file against the schema of the prompt. A field `$schema` at its root, which an AI copies from the prompt and the host accepts, is no fault when it is a text. */
function schemaFaults(file: Record<string, unknown>): CaptureFault[] {
  const { $schema: named, ...fields } = file;
  const faults = shapeFaults(fields, captureSchema());
  return named === undefined || typeof named === 'string' ? faults : [fault('not_text', '$schema'), ...faults];
}

/**
 * Reads a pasted answer. A text longer than the host accepts is refused before anything reads it. The file is the object
 * found in the text, whatever is written around it; a text without an object, an object cut before its end, one nested
 * deeper than the host reads or one the browser cannot read is told as such, as is a text that holds several files. The file is then the version the prompt
 * asks for, follows its schema (an unknown field is a fault: nothing of an answer is set aside in silence), and passes
 * its blocking controls, with `languages` those of the configuration: left out while it is not read, the host judging the
 * language then. The text given back is the one pasted, never written again.
 */
export function readCapture(text: string, languages?: readonly string[]): CaptureReading {
  if (text.length > ANSWER_MAX) return failed(fault('too_large'));
  const pasted = pastedObject(text);
  if (pasted.json === null) return failed(fault(pasted.cut ? 'truncated' : 'no_json'));
  // Of two files only the first would be read: none is, so that the person never makes one believing it is the other.
  if (pasted.several) return failed(fault('multiple_files'));
  // Measured on the signs of the text, before the browser and the schema go down into it by calls.
  if (nestsOver(pasted.json, JSON_DEPTH_MAX)) return failed(fault('too_deep', '', { max: JSON_DEPTH_MAX }));
  let file: unknown;
  try {
    file = JSON.parse(pasted.json);
  } catch (failure) {
    const line = lineOf(pasted.json, failure);
    return failed(line === null ? fault('syntax') : fault('syntax_line', '', { line }));
  }
  if (!isRecord(file) || file.format !== captureFormat()) return failed(fault('format', 'format', { expected: captureFormat() }));
  if (file.version !== CAPTURE_VERSION) return failed(fault('version', 'version', { found: typeof file.version === 'string' ? file.version : '', asked: CAPTURE_VERSION }));
  const faults = schemaFaults(file);
  return faults.length > 0 ? failed(...faults) : readFile(pasted.json, file as unknown as CaptureFile, languages);
}
