// texts.ts
// The language of the captures of the manual (MANUEL_LANG) and what it gives: the file of the texts the captures type (texts/<code>.json) and the file of the interface, both required; the texts of the interface read by their keys; the codes; the purchase process, the analysis and the rules files typed or pasted; and the rules that read on the host what a script never types (the name of a shared file, the compliant flow of the target state).

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Messages = { [key: string]: string | Messages };
type Finding = { title: string; detail: string; suggestion: string };
type Rule = { title: string; text: string };

/** The texts a language gives to the captures: its codes in Latin letters and every text they type, one file per language. */
export type CaptureTexts = {
  codes: { sample: string; target: string; milestone_project: string; rule_prefix: string };
  collection: string;
  profile: string;
  purchase: {
    name: string;
    lanes: { requester: string; buyer: string; management: string };
    steps: { need: string; enter: string; amount: string; approve: string; order: string; ordered: string };
    flows: { yes: string; no: string };
  };
  prompt: string;
  analysis: { request: string; message: string; loop: Finding; re_entry: Finding; break: Finding };
  command_bar: string;
  document: string;
  milestones: { relabelled: string; added: string; name: string; note: string };
  rules: { files: { first: string; second: string }; notice: Rule; balance: Rule & { text_v2: string }; summer: Rule; carry: Rule };
  shared_label: string;
  /** What the captures of the 3.6 type: the notes, the texts of a sheet, the batch of translations, the attached diagram, the whiteboard read. */
  v36: {
    /** A language the sample ships translated into, and one it has no text in: the target of the batch pasted, each text under its prefix. */
    second_language: string; batch_language: string; batch_prefix: string;
    notes: { step: string; flow: string; map: string };
    sheet: { translation: string; purpose: string; tool: string };
    diagram_file: string;
    improvement_effect: string;
    board: {
      name: string; code: string;
      lanes: { requester: string; store: string };
      steps: { need: string; slip: string; prepare: string; handed: string };
      flow: string;
      notes: { step: string; flow: string; map: string };
      uncertainties: { word: string; arrow: string };
    };
  };
  /** What the captures of the 3.7 join and paste: the files of the illustrations of its language (the folder illustrations/), the name each is joined under (the one the strip and the reading window show, written as the language writes a file name), the lane the answer of a photo names and the map does not have, the six steps read on the board. */
  v37: {
    files: { blank: string; filled: string; proof: string; schedule: string; grid: string; opinion: string; balance: string; board: string };
    images: { blank: string; filled: string; proof: string; schedule: string; grid: string; opinion: string; balance: string; board: string };
    photo: { new_lane: string; steps: { open: string; schedule: string; balance: string; decide: string; sign: string; file: string } };
  };
  /** The locale of the browser of the captures: the language its dialogs and its date pickers speak. */
  browser_locale: string;
};

/** The folder of the texts of the captures and the folder of the files of the interface. */
export const FOLDERS = { texts: join(import.meta.dirname, 'texts'), locales: join(import.meta.dirname, '..', '..', 'src', 'shared', 'i18n', 'locales') };

/** Reads a language of the captures: its file of texts and its file of the interface; a language unset, or without either file, stops the captures. */
export function readLanguage(language: string | undefined, folders = FOLDERS): { language: string; texts: CaptureTexts; messages: Messages } {
  if (language === undefined || !/^[\w-]+$/.test(language)) throw new Error(`MANUEL_LANG names the language of the captures, the name of its file in texts/ and in the files of the interface (given: ${String(language)}).`);
  const read = (folder: string, what: string): unknown => {
    const file = join(folder, `${language}.json`);
    if (!existsSync(file)) throw new Error(`No ${what} for the language ${language}: ${file} is missing.`);
    return JSON.parse(readFileSync(file, 'utf-8'));
  };
  return { language, texts: read(folders.texts, 'texts of the captures') as CaptureTexts, messages: read(folders.locales, 'file of the interface') as Messages };
}

const CURRENT = readLanguage(process.env.MANUEL_LANG);
/** The language of the captures, and the texts its file gives. */
export const LANGUAGE = CURRENT.language;
export const TEXTS = CURRENT.texts;

/** A text of the interface in the language of the captures, by its key: the names the gestures look for. */
export function label(key: string): string {
  const found = key.split('.').reduce<string | Messages | undefined>((node, part) => (typeof node === 'object' ? node[part] : undefined), CURRENT.messages);
  if (typeof found !== 'string') throw new Error(`No text ${key} in ${LANGUAGE}.json.`);
  return found;
}

/** The name of the .pmap format: the name of the product, read where it is written (D13). */
export const PRODUCT = label('app.name').toLowerCase();
/** The sample offered in the language of the interface (ADR 088, 145), the target state made from it and the small project of purchases, whose code is the one proposed from its name (ADR 111). */
export const SAMPLE = TEXTS.codes.sample;
export const TARGET = TEXTS.codes.target;
export const PURCHASE_NAME = TEXTS.purchase.name;
const numbered = (prefix: string, number: number, letter = ''): string => `${prefix}-${letter}${String(number).padStart(3, '0')}`;
/** The code of a step of a project: its prefix, E, its number on three digits. */
export const codeOf = (prefix: string, number: number): string => numbered(prefix, number, 'E');
export const code = (number: number): string => codeOf(SAMPLE, number);

/** A small purchase process, pasted back as the reply of the AI of the person: the desired state of the empty map. */
export function proposalOf(texts: CaptureTexts, product: string) {
  const { name, lanes, steps, flows } = texts.purchase;
  return {
    format: product, version: '1.2', project: { name },
    map: {
      lanes: [{ id: 'c1', name: lanes.requester }, { id: 'c2', name: lanes.buyer, type: 'department' }, { id: 'c3', name: lanes.management, type: 'department' }],
      steps: [
        { id: 'e1', lane: 'c1', label: steps.need, type: 'start' }, { id: 'e2', lane: 'c1', label: steps.enter },
        { id: 'e3', lane: 'c2', label: steps.amount, type: 'decision' }, { id: 'e4', lane: 'c3', label: steps.approve },
        { id: 'e5', lane: 'c2', label: steps.order }, { id: 'e6', lane: 'c1', label: steps.ordered, type: 'end' }],
      flows: [
        { source: 'e1', target: 'e2' }, { source: 'e2', target: 'e3' }, { source: 'e3', target: 'e4', label: flows.yes },
        { source: 'e3', target: 'e5', label: flows.no }, { source: 'e4', target: 'e5' }, { source: 'e5', target: 'e6' }],
    },
  };
}

/** What the person asks the assistant on the sample, and the reply of their AI pasted back: three findings on its steps. */
export function analysisOf(texts: CaptureTexts, stepCode: (number: number) => string) {
  const { request, message, loop, re_entry: reEntry, break: rupture } = texts.analysis;
  const finding = (kind: string, found: Finding, objects: string[]) => ({ kind, title: found.title, detail: found.detail, objects, suggestion: found.suggestion });
  return {
    request,
    reply: {
      form: 'findings', message, cited: [],
      findings: [finding('loop', loop, [stepCode(8), stepCode(2)]), finding('re_entry', reEntry, [stepCode(13), stepCode(14)]), finding('break', rupture, [stepCode(4)])],
    },
  };
}

export const PROPOSAL = proposalOf(TEXTS, PRODUCT);
export const ANALYSIS = analysisOf(TEXTS, code);

export type RuleLine = { id: string; status: 'proposed' | 'approved' | 'retired'; title: string; text: string; version?: number; approvedOn?: string };
export type RulesFile = { name: string; mimeType: string; buffer: Buffer };

/** A file of rules of the format `regles-1.0` (samples/regles-achats.json), in the language given. */
function rulesFile(language: string, name: string, rules: readonly RuleLine[]): RulesFile {
  const body = { formatVersion: '1.0', defaultLanguage: language, rules };
  return { name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(body, null, 2), 'utf-8') };
}

/**
 * The rules the captures load on the sample, numbered with the prefix of the file of the language: a first file of three
 * rules, a second that rewrites the second rule, removes the third and adds a fourth, and a number the sheets cite and no
 * rule set holds (« Règle à définir »).
 */
export function rulesOf(texts: CaptureTexts, language: string) {
  const number = (value: number): string => numbered(texts.codes.rule_prefix, value);
  const { files, notice: noticeText, balance: balanceText, summer: summerText, carry: carryText } = texts.rules;
  const notice: RuleLine = { id: number(1), status: 'approved', title: noticeText.title, text: noticeText.text, version: 1, approvedOn: '2026-10-01' };
  const balance: RuleLine = { id: number(2), status: 'approved', title: balanceText.title, text: balanceText.text, version: 1, approvedOn: '2026-10-01' };
  const summer: RuleLine = { id: number(3), status: 'proposed', title: summerText.title, text: summerText.text };
  const balanceRewritten: RuleLine = { ...balance, text: balanceText.text_v2, version: 2, approvedOn: '2026-11-20' };
  const carry: RuleLine = { id: number(4), status: 'proposed', title: carryText.title, text: carryText.text };
  return {
    notice, balance, unknown: number(9),
    first: rulesFile(language, files.first, [notice, balance, summer]),
    second: rulesFile(language, files.second, [notice, balanceRewritten, carry]),
  };
}

export const RULES = rulesOf(TEXTS, LANGUAGE);

/** The two variables of the model of a status, kept by the split at its odd places. */
const VARIABLES = /(\{\{\s*(?:file|time)\s*\}\})/;
const FILE = /\{\{\s*file\s*\}\}/;
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The name of the file a status of the shared file says, read on its model (sharing.status_saved in the language of the
 * captures): the model taken literally, {{file}} as long as possible, {{time}} as short as possible, so that a name that
 * holds the separator of the model stays whole. An empty name, or a status the model does not give, stops.
 */
export function fileOfStatus(model: string, status: string): string {
  const pattern = model.split(VARIABLES).map((part, index) => (index % 2 === 0 ? escaped(part) : FILE.test(part) ? '(.+)' : '.+?')).join('');
  const name = FILE.test(model) ? new RegExp(`^${pattern}$`, 'su').exec(status)?.[1] : undefined;
  if (name === undefined || name.trim() === '') throw new Error(`No name of a file in « ${status} », read on « ${model} ».`);
  return name;
}

type FlowEnds = { source_step_id: string; target_step_id: string; label: string | null };
type MapEnds<F extends FlowEnds> = { steps: readonly { id: string; code: string }[]; flows: readonly F[] };

/** The flow of a map from the step of one code to the step of another; none stops. */
export function flowOf<F extends FlowEnds>(map: MapEnds<F>, from: string, to: string): F {
  const idOf = (wanted: string) => map.steps.find((step) => step.code === wanted)?.id;
  const flow = map.flows.find((candidate) => candidate.source_step_id === idOf(from) && candidate.target_step_id === idOf(to));
  if (flow === undefined) throw new Error(`No flow from ${from} to ${to}.`);
  return flow;
}

/**
 * The compliant flow of the target state: found by its two ends, those of the flow « yes » of the sample (E003 to E004,
 * SampleProject.cs), its label the one the sample gives the same flow in the language of the captures; another label stops.
 */
export function compliantFlow<F extends FlowEnds>(target: MapEnds<F>, targetPrefix: string, sample: MapEnds<FlowEnds>, samplePrefix: string): F {
  const expected = flowOf(sample, codeOf(samplePrefix, 3), codeOf(samplePrefix, 4)).label;
  const flow = flowOf(target, codeOf(targetPrefix, 3), codeOf(targetPrefix, 4));
  if (flow.label !== expected) throw new Error(`The flow from ${codeOf(targetPrefix, 3)} to ${codeOf(targetPrefix, 4)} says « ${String(flow.label)} », the sample says « ${String(expected)} ».`);
  return flow;
}
