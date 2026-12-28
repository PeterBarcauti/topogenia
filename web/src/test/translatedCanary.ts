// translatedCanary.ts
// A French project translated into Japanese whose every text says where it comes from: ORIG_FR_ and its field as it was entered, TRAD_JA_ and its field once translated, one action left in French and an owner, which has no translation. Shown in Japanese, a file that holds one ORIG_FR_ forgot to translate that field. Derived from the project of `translatedProject.ts`, left as it is.

import type { Schema } from '../api/client.ts';
import type { PmapDocument, PmapSheet } from '../shared/pmap.ts';
import { fakeApi, type FakeRoutes, type SentCall } from './fakeApi.ts';
import { milestoneComparison, painPointLine, SHEET_MILESTONES, SHEET_PROJECT, sheetSideMap, sideOf, snapshotsOf } from './improvementSheet.ts';
import { flowOf, MAP_ID, PROJECT_ID, streamOf } from './maps.ts';
import { BEFORE_WORKSHOP, milestonesOf } from './milestones.ts';
import { sampleReport } from './reports.ts';
import { MARKS, noteOf, TRANSLATED_COPY, TRANSLATED_DETAIL, TRANSLATED_MAP, TRANSLATED_PLAN, translatedRoutes } from './translatedProject.ts';

/** The texts of a project that have a translation, one name a field. */
const FIELDS = [
  'PROJECT_NAME', 'PROJECT_DESC', 'MAP_NAME', 'MAP_SUMMARY', 'LANE', 'STEP', 'FLOW', 'STEP_COMMENT', 'FLOW_COMMENT', 'ACTOR', 'PURPOSE', 'OPERATION', 'TOOL', 'FREE_TEXT', 'DOCUMENT',
  'PAIN_POINT', 'ACTION', 'NOTE_MAP', 'NOTE_STEP', 'NOTE_FLOW', 'RULE_TITLE', 'RULE_TEXT',
] as const;
export type Field = (typeof FIELDS)[number];

const ORIGINAL = 'ORIG_FR_';

/** A field as it was entered: in no file of a project shown in Japanese. */
const original = (field: Field): string => `${ORIGINAL}${field}`;

/** The same field in Japanese: what such a file writes. */
const japanese = (field: Field): string => `TRAD_JA_${field}`;

const translated = (field: Field): Readonly<Record<string, string>> => ({ ja: japanese(field) });

/** The one text left without a translation: every file that writes it writes it as it was entered. */
export const LEFT_IN_FRENCH = 'REPLI_FR_CONSERVE';

/** Who carries an action: a name, the same in every language. */
export const OWNER = 'Responsable invariant';

const [FIRST_LANE, SECOND_LANE] = TRANSLATED_MAP.lanes;
const [FIRST_STEP, SECOND_STEP] = TRANSLATED_MAP.steps;
const [FLOW] = TRANSLATED_MAP.flows;
if (FIRST_LANE === undefined || SECOND_LANE === undefined || FIRST_STEP === undefined || SECOND_STEP === undefined || FLOW === undefined) throw new Error('The translated project lost a part.');

const STEP = { label: original('STEP'), translations: translated('STEP'), path: 'PAI' };

const PRODUCED = { document_id: 'd1', name: original('DOCUMENT'), direction: 'output' as const, language: 'fr', translations: translated('DOCUMENT') };

/** The map: three steps that each say one thing in a presentation, the first its comment, the second its pain point, the third its document; the two first on the main path. */
export const CANARY_MAP: Schema<'MapView'> = {
  ...TRANSLATED_MAP, name: original('MAP_NAME'), translations: translated('MAP_NAME'),
  breadcrumb: [{ map_id: MAP_ID, name: original('MAP_NAME'), source_language: 'fr', translations: translated('MAP_NAME') }],
  summary: { text: original('MAP_SUMMARY'), source_language: 'fr', translations: translated('MAP_SUMMARY'), origin: 'manual', model: null, written_at: '2026-12-01T08:00:00Z', stale: false, version: 1 },
  lanes: [FIRST_LANE, SECOND_LANE].map((lane) => ({ ...lane, name: original('LANE'), translations: translated('LANE') })),
  steps: [
    {
      ...FIRST_STEP, ...STEP,
      markers: { ...FIRST_STEP.markers, documents: [PRODUCED] },
    },
    {
      ...SECOND_STEP, ...STEP,
      markers: {
        documents: [], pain_points: [{ pain_point_id: 'p1', code: 'PAI-I001', description: original('PAIN_POINT') }],
        pain_point_languages: { p1: 'fr' }, pain_point_translations: { p1: translated('PAIN_POINT') },
      },
    },
    { ...SECOND_STEP, ...STEP, id: 'c', code: 'PAI-E003', column: 2, markers: { documents: [{ ...PRODUCED, document_id: 'd2' }], pain_points: [] } },
  ],
  flows: [{ ...FLOW, label: original('FLOW'), translations: translated('FLOW'), documents: [original('DOCUMENT')], document_translations: [translated('DOCUMENT')] }, flowOf('f2', 'b', 'c')],
  notes: [
    noteOf('n1', original('NOTE_MAP'), japanese('NOTE_MAP'), { map_id: MAP_ID }), noteOf('n2', original('NOTE_STEP'), japanese('NOTE_STEP'), { step_id: 'a' }),
    noteOf('n3', original('NOTE_FLOW'), japanese('NOTE_FLOW'), { flow_id: 'f1' }),
  ],
  value_stream: streamOf({
    main_path: {
      steps: ['a', 'b'], lead_hours: 3, lead_complete: true, work_minutes: 40, work_complete: true, work_ratio: 0.2,
      segments: [{ step_id: 'a', lead_hours: 1, work_minutes: 10 }, { step_id: 'b', lead_hours: 2, work_minutes: 30 }],
    },
    issues: [{ code: 'DUREE_MANQUANTE', severity: 'warning', map_id: MAP_ID, step_id: 'b', lane_id: null }],
  }),
  stream_subjects: { b: { code: 'PAI-E002', label: original('STEP'), source_language: 'fr', map_id: MAP_ID } },
};

const DOCUMENT = { id: 'd1', name: original('DOCUMENT'), translations: translated('DOCUMENT') };

const SHEET: PmapSheet = {
  actor: original('ACTOR'), actor_translations: translated('ACTOR'), purpose: original('PURPOSE'), purpose_translations: translated('PURPOSE'), tools: original('TOOL'),
  procedure: [{ id: 't1', text: original('OPERATION'), tool: original('TOOL'), nature: 'extract', translations: translated('OPERATION') }],
  free_text: original('FREE_TEXT'), free_text_translations: translated('FREE_TEXT'), rules: ['PRET-001'],
};

const pmapNote = (field: Field) => ({ text: original(field), translations: translated(field) });

/** The copy the host writes for a file: the sheets, the names of the tools, the notes, each with its translation beside it. */
const CANARY_COPY: PmapDocument = {
  ...TRANSLATED_COPY,
  project: {
    code: 'PAI', name: original('PROJECT_NAME'), language: 'fr', translations: translated('PROJECT_NAME'), description: original('PROJECT_DESC'), description_translations: translated('PROJECT_DESC'),
    tool_translations: [{ name: original('TOOL'), translations: translated('TOOL') }],
  },
  map: {
    summary: { text: original('MAP_SUMMARY'), translations: translated('MAP_SUMMARY') },
    lanes: ['c1', 'c2'].map((id) => ({ id, name: original('LANE'), translations: translated('LANE') })),
    steps: [
      {
        id: 'PAI-E001', lane: 'c1', label: original('STEP'), type: 'task', column: 0, translations: translated('STEP'), notes: [pmapNote('NOTE_STEP')], comment: pmapNote('STEP_COMMENT'),
        sheet: { ...SHEET, outputs: [DOCUMENT] },
      },
      {
        id: 'PAI-E002', lane: 'c2', label: original('STEP'), type: 'task', column: 1, translations: translated('STEP'),
        sheet: {
          ...SHEET, uses: [{
            document: 'd1', pain_point: original('PAIN_POINT'), pain_point_translations: translated('PAIN_POINT'), pain_point_code: 'PAI-I001', pain_point_status: 'reported',
            lost_hours_per_month: 6, action: original('ACTION'), action_translations: translated('ACTION'), owner: OWNER,
          }],
        },
      },
      { id: 'PAI-E003', lane: 'c2', label: original('STEP'), type: 'task', column: 2, translations: translated('STEP'), sheet: { outputs: [{ ...DOCUMENT, id: 'd2' }] } },
    ],
    flows: [
      { source: 'PAI-E001', target: 'PAI-E002', label: original('FLOW'), translations: translated('FLOW'), notes: [pmapNote('NOTE_FLOW')], comment: pmapNote('FLOW_COMMENT') },
      { source: 'PAI-E002', target: 'PAI-E003' },
    ],
    notes: [pmapNote('NOTE_MAP')],
  },
};

type PlanLine = Schema<'ActionPlanLine'>;
const named = (field: Field): Schema<'NamedText'> => ({ text: original(field), source_language: 'fr', translations: translated(field) });
const told = (field: Field) => ({ ja: { text: japanese(field), automatic: true, stale: false } });
const planLine = (overrides: Partial<PlanLine>): PlanLine => ({
  ...(TRANSLATED_PLAN.lines[0] as PlanLine), description: original('PAIN_POINT'), action: original('ACTION'), owner: OWNER, map: named('MAP_NAME'), step: named('STEP'), lane: named('LANE'),
  translations: { description: told('PAIN_POINT'), action: told('ACTION') }, ...overrides,
});

/** The action plan: a line translated whole, one whose action nobody translated. */
const CANARY_PLAN: Schema<'ActionPlanView'> = {
  open_lost_hours_per_month: 8,
  lines: [planLine({}), planLine({ pain_point_id: 'p2', code: 'PAI-I002', action: LEFT_IN_FRENCH, translations: { description: told('PAIN_POINT'), action: {} } })],
};

/** The comments of presentation, of the first step and of the flow, in the two languages. */
export const CANARY_COMMENTS = {
  read: () => Promise.resolve([
    { step_id: 'a', text: original('STEP_COMMENT'), language: 'fr', source: 'manual', version: 1 }, { step_id: 'a', text: japanese('STEP_COMMENT'), language: 'ja', source: 'manual', version: 1 },
  ]),
  readFlows: () => Promise.resolve([
    { flow_id: 'f1', text: original('FLOW_COMMENT'), language: 'fr', source: 'manual', version: 1 }, { flow_id: 'f1', text: japanese('FLOW_COMMENT'), language: 'ja', source: 'manual', version: 1 },
  ]),
  write: () => Promise.resolve([]), writeFlow: () => Promise.resolve([]),
};

/** The report of the AI, told in the language it was asked in, on the steps and the pain point of this map: their names, like the pain points the team noted alone, come from the project, as they were entered. */
export const canaryReport = (): Schema<'AssistantReportView'> => sampleReport({
  chapters: [
    { title: '受付', short: '受付', steps: ['PAI-E001'], story: '時間表を開く。' }, { title: '支払い', short: '支払い', steps: ['PAI-E002', 'PAI-E003'], story: '給与を支払う。' },
  ],
  journey: [
    { step: 'PAI-E001', short: '受付', score: 4, why: '簡単。' }, { step: 'PAI-E002', short: '確認', score: 2, why: '再入力。' }, { step: 'PAI-E003', short: '支払い', score: 5, why: '自動。' },
  ],
  problems: [
    { source: 'noted', pain_point: 'PAI-I001', steps: ['PAI-E002'], title: '再入力', short: '再入力', detail: '月に 6 時間。', kind: 're_entry' },
    { source: 'spotted', pain_point: null, steps: ['PAI-E003', 'PAI-E001'], title: '手戻り', short: '手戻り', detail: 'やり直し。', kind: 'loop' },
  ],
  noted: [{ code: 'PAI-I001', step: 'PAI-E002', description: original('PAIN_POINT'), lost_hours_per_month: 6, status: 'reported' }],
});

/** The rule set as the host gives it: in Japanese when the page asks for it, as it was entered for any other language or for none. */
function rulesIn(language: string | null): Schema<'RulesView'> {
  const known = language === 'ja' ? 'ja' : 'fr';
  const write = known === 'ja' ? japanese : original;
  return {
    project_version: 4, language: known, rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'fr', count: 1 }, unknown: [], retired_still_cited: [],
    rules: [{
      id: 'PRET-001', status: 'approved', title: { language: known, text: write('RULE_TITLE') }, text: { language: known, text: write('RULE_TEXT') }, example: null, source_version: null,
      approved_by: null, approved_on: null, updated_on: null, url: null, steps: [{ step_id: 'a', map_id: MAP_ID, code: 'PAI-E001', label: write('STEP') }],
    }],
  };
}

/** What the summary sheet of an improvement reads besides: the project and the milestone, its pain points before and now, one of each. */
function improvementRoutes(): FakeRoutes {
  const project = `/api/projects/${PROJECT_ID}`;
  const line = painPointLine(2, original('PAIN_POINT'), {
    lost_hours_per_month: 6, action: original('ACTION'), owner: OWNER, step: { code: 'CONGES-E002', number: 2, label: original('STEP'), language: 'fr' },
  });
  const side = sheetSideMap(sideOf(BEFORE_WORKSHOP), 120.5, true);
  return {
    [`GET ${project}`]: { json: { ...SHEET_PROJECT, name: original('PROJECT_NAME'), name_translations: translated('PROJECT_NAME'), description: original('PROJECT_DESC') } },
    [`GET ${project}/milestones`]: { json: milestonesOf({ milestones: [...SHEET_MILESTONES] }) }, [`GET ${project}/snapshots`]: { json: snapshotsOf() },
    [`GET ${project}/comparison`]: { json: milestoneComparison({ before_pain_points: [line], after_pain_points: [{ ...line, lost_hours_per_month: 2 }] }) },
    [`GET ${project}/comparison/map`]: { json: { ...side, view: { ...CANARY_MAP, project_code: side.view.project_code, value_stream: side.view.value_stream } } },
    [`GET /api/maps/${MAP_ID}/pmap`]: { text: JSON.stringify({ ...CANARY_COPY, project: { ...CANARY_COPY.project, code: 'CONGES' } }) },
    [`GET /api/maps/${MAP_ID}/action-plan`]: { json: { ...CANARY_PLAN, lines: [planLine({ pain_point_id: 'CONGES-I002', code: 'CONGES-I002', step_code: 'CONGES-E002' })] } },
  };
}

/** The host of the project: every route of an export, those of the summary sheet of an improvement on demand, the project without its description; the rules in the language asked. */
export function canaryHost({ improvement = false, described = true }: { readonly improvement?: boolean; readonly described?: boolean } = {}): SentCall[] {
  const sent = fakeApi({
    ...translatedRoutes({
      [`GET /api/projects/${PROJECT_ID}`]: { json: { ...TRANSLATED_DETAIL, name: original('PROJECT_NAME'), name_translations: translated('PROJECT_NAME'), description: described ? original('PROJECT_DESC') : null } },
      [`GET /api/maps/${MAP_ID}`]: { json: { map: CANARY_MAP, history: { undo: [], redo: [] } } },
      [`GET /api/maps/${MAP_ID}/pmap`]: { text: JSON.stringify(CANARY_COPY) }, [`GET /api/maps/${MAP_ID}/action-plan`]: { json: CANARY_PLAN },
      [`GET /api/projects/${PROJECT_ID}/pmap`]: { text: JSON.stringify(CANARY_COPY) }, [`POST /api/projects/${PROJECT_ID}/export`]: { blob: new Blob(['package']) },
    }),
    ...(improvement ? improvementRoutes() : {}),
  });
  const answer = globalThis.fetch;
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost');
    if (!url.pathname.endsWith('/rules')) return answer(input, init);
    void answer(input, init).catch(() => undefined);
    return Promise.resolve(new Response(JSON.stringify(rulesIn(url.searchParams.get('language'))), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  });
  return sent;
}

/**
 * A text read back from a file, whatever the file did to its words: its blanks, its low lines and its hyphens taken away, with
 * the bar a Markdown puts before a low line. A word cut over two lines is found whole, the name of a file writes a hyphen for
 * a low line, and a document is said aloud without its low lines (ADR 101).
 */
const plain = (text: string): string => text.replace(/[\s\\_-]/g, '');

/** The fields a file holds, as they are written by `write`, and what is left of it without them: the longest first, so that a comment of a step is not taken for its name. */
function fieldsIn(text: string, write: (field: Field) => string): { readonly held: Field[]; readonly rest: string } {
  let rest = plain(text);
  const held = [...FIELDS].sort((one, other) => other.length - one.length).filter((field) => {
    const word = plain(write(field));
    const found = rest.includes(word);
    rest = rest.replaceAll(word, '\n');
    return found;
  });
  return { held, rest };
}

/** What a file shown in Japanese must not hold: a field left as it was entered, even cut short, a mark « to check » or « to review », a value written by mistake. */
export function faultsOf(text: string): string[] {
  const whole = plain(text);
  const { held, rest } = fieldsIn(text, original);
  const cut = rest.includes(plain(ORIGINAL)) ? [ORIGINAL] : [];
  return [...held.map(original), ...cut, ...[...MARKS, 'undefined', 'null', '[object'].filter((mark) => whole.includes(plain(mark)))];
}

/** The Japanese a file should hold and does not, then the texts nobody translates it lost: it was read empty, or left them out. */
export function missingFrom(text: string, fields: readonly Field[], others: readonly string[] = []): string[] {
  const { held } = fieldsIn(text, japanese);
  return [...fields.filter((field) => !held.includes(field)).map(japanese), ...others.filter((word) => !plain(text).includes(plain(word)))];
}
