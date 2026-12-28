// translatedProject.ts
// A French project translated into Japanese for the tests of the exports (lot 13, 13.28), as the host gives it to a person who reads validated sheets: its map, its copy for a file, its action plan, its rules, each translated but one field left in French, and every mark (« to review », « to check », a machine translation) set, so that a file that writes one is found; the routes that give them, and the font files served from the disk.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Schema } from '../api/client.ts';
import { PMAP_FORMAT, type PmapDocument, type PmapSheet } from '../shared/pmap.ts';
import { milestonesOf } from './milestones.ts';
import { flowOf, laneOf, MAP_ID, mapOf, PROJECT_ID, sheetOf, stepOf } from './maps.ts';
import type { FakeRoutes } from './fakeApi.ts';

type NoteView = Schema<'NoteView'>;

/** The two texts left untranslated, in French in every export: the purpose of the first sheet and the action of the second pain point. */
export const UNTRANSLATED = { purpose: 'Établir la paie du mois', action: 'Relancer les équipes' } as const;

/** The words of the marks no export may write: « to check » and « to review », in the three languages. */
export const MARKS = ['À vérifier', 'à vérifier', 'To check', '要確認', 'À revoir', 'à revoir', 'To review', '要見直し'] as const;

/** A note of the workshop with all its marks set, translated into Japanese unless told otherwise. */
export const noteOf = (id: string, text: string, japanese: string | null, anchor: Partial<Pick<NoteView, 'map_id' | 'step_id' | 'flow_id'>>, overrides: Partial<NoteView> = {}): NoteView => ({
  id, map_id: null, step_id: null, flow_id: null, text, source_language: 'fr', translations: japanese === null ? {} : { ja: japanese }, stale: japanese === null ? [] : ['ja'],
  offset_x: null, offset_y: null, sort_order: 1, needs_review: true, ink_color: null, created_by: '0190a1b2-0000-7000-8000-00000000d001', created_at: '2026-12-01T08:00:00Z',
  version: 1, permissions: { edit: false, move: false, reanchor: false, delete: false }, ...anchor, ...overrides,
});

const lanes = [
  laneOf('l1', 0, { name: 'Paie', translations: { ja: '給与課' }, needs_review: true }),
  laneOf('l2', 1, { name: 'Comptabilité', translations: { ja: '経理課' } }),
];

/** The map: two steps of two lanes, a document carried from the first to the second with a pain point, three notes of the workshop. */
export const TRANSLATED_MAP: Schema<'MapView'> = mapOf({
  id: MAP_ID, project_code: 'PAI', name: 'Paie', translations: { ja: '給与計算' }, lanes,
  breadcrumb: [{ map_id: MAP_ID, name: 'Paie', source_language: 'fr', translations: { ja: '給与計算' } }],
  steps: [
    stepOf('a', 'l1', 0, {
      code: 'PAI-E001', label: 'Saisir les heures', translations: { ja: '勤務時間を入力する' }, needs_review: true, sheet: sheetOf({ status: 'validated', completeness: 1 }),
      markers: { documents: [{ document_id: 'd1', name: 'Relevé d’heures', direction: 'output', language: 'fr', translations: { ja: '勤務時間表' } }], pain_points: [] },
    }),
    stepOf('b', 'l2', 1, {
      code: 'PAI-E002', label: 'Contrôler la paie', translations: { ja: '給与を確認する' }, sheet: sheetOf({ status: 'validated', completeness: 1 }),
      markers: {
        documents: [], pain_points: [{ pain_point_id: 'p1', code: 'PAI-I001', description: 'Saisie en double' }],
        pain_point_languages: { p1: 'fr' }, pain_point_translations: { p1: { ja: '二重入力' } },
      },
    }),
  ],
  flows: [flowOf('f1', 'a', 'b', { documents: ['Relevé d’heures'], document_translations: [{ ja: '勤務時間表' }], needs_review: true })],
  notes: [
    noteOf('n1', 'Relevé au tableau', '壁の記録', { map_id: MAP_ID }),
    noteOf('n2', 'Trop long', '長すぎる', { step_id: 'a' }),
    noteOf('n3', 'Papier perdu', null, { flow_id: 'f1' }),
  ],
  languages: { origin: 'fr', total: 10, written: { fr: 10, ja: 9 } },
});

const FIRST: PmapSheet = {
  actor: 'Gestionnaire', actor_translations: { ja: '担当者' }, purpose: UNTRANSLATED.purpose, tools: 'Logiciel de paie、Excel',
  procedure: [{ id: 't1', text: 'Ouvrir le relevé', tool: 'Logiciel de paie', nature: 'extract', translations: { ja: '時間表を開く' } }],
  free_text: 'Avant le 25 du mois.', free_text_translations: { ja: '二十五日までに行う。' }, rules: ['PRET-001'],
  outputs: [{ id: 'd1', name: 'Relevé d’heures', translations: { ja: '勤務時間表' } }],
};
const SECOND: PmapSheet = {
  actor: 'Comptable', actor_translations: { ja: '会計担当' },
  uses: [{
    document: 'd1', pain_point: 'Saisie en double', pain_point_translations: { ja: '二重入力' }, pain_point_code: 'PAI-I001', pain_point_status: 'reported', lost_hours_per_month: 6,
    action: 'Lire l’extraction', action_translations: { ja: '抽出を読む' }, owner: 'Service paie',
  }],
};

/** The copy the host writes for a file: the sheets this person sees, the names of tools, the notes. */
export const TRANSLATED_COPY: PmapDocument = {
  format: PMAP_FORMAT, version: '1.7',
  project: {
    code: 'PAI', name: 'Paie', language: 'fr', translations: { ja: '給与' }, description: 'La paie du mois.', description_translations: { ja: '毎月の給与計算。' },
    tool_translations: [{ name: 'Logiciel de paie', translations: { ja: '給与ソフト' } }],
  },
  map: {
    lanes: [{ id: 'c1', name: 'Paie', translations: { ja: '給与課' }, needs_review: true }, { id: 'c2', name: 'Comptabilité', translations: { ja: '経理課' } }],
    steps: [
      {
        id: 'PAI-E001', lane: 'c1', label: 'Saisir les heures', type: 'task', column: 0, translations: { ja: '勤務時間を入力する' }, sheet: FIRST, needs_review: true,
        notes: [{ text: 'Trop long', needs_review: true, translations: { ja: '長すぎる' } }],
      },
      { id: 'PAI-E002', lane: 'c2', label: 'Contrôler la paie', type: 'task', column: 1, translations: { ja: '給与を確認する' }, sheet: SECOND },
    ],
    flows: [{ source: 'PAI-E001', target: 'PAI-E002', notes: [{ text: 'Papier perdu', needs_review: true }] }],
    notes: [{ text: 'Relevé au tableau', needs_review: true, translations: { ja: '壁の記録' } }],
  },
};

const named = (text: string, ja: string): Schema<'NamedText'> => ({ text, source_language: 'fr', translations: { ja } });
const told = (text: string): Schema<'TextTranslationView'> => ({ text, automatic: true, stale: true });
const line = (overrides: Partial<Schema<'ActionPlanLine'>>): Schema<'ActionPlanLine'> => ({
  pain_point_id: 'p1', code: 'PAI-I001', description: 'Saisie en double', status: 'reported', lost_hours_per_month: 6, action: 'Lire l’extraction', owner: 'Service paie',
  due_date: '2027-01-15', map_id: MAP_ID, map: named('Paie', '給与計算'), step_id: 'b', step_code: 'PAI-E002', step: named('Contrôler la paie', '給与を確認する'),
  lane: named('Comptabilité', '経理課'), open: true, receiving_step_id: 'b', receiving_map_id: MAP_ID, document_id: null, can_fill: false, status_step_id: 'b', version: 1,
  status_changed_at: null, language: 'fr', translations: { description: { ja: told('二重入力') }, action: { ja: told('抽出を読む') } }, ...overrides,
});

/** The action plan: a line translated whole, one whose action is left in French. */
export const TRANSLATED_PLAN: Schema<'ActionPlanView'> = {
  open_lost_hours_per_month: 8,
  lines: [line({}), line({
    pain_point_id: 'p2', code: 'PAI-I002', description: 'Relevé en retard', action: UNTRANSLATED.action, lost_hours_per_month: 2, due_date: null,
    translations: { description: { ja: told('提出の遅れ') }, action: {} },
  })],
};

/** The project as the host gives it: its description alone has no translation there. */
export const TRANSLATED_DETAIL: Schema<'ProjectDetail'> = {
  id: PROJECT_ID, code: 'PAI', name: 'Paie', source_language: 'fr', name_translations: { ja: '給与' }, description: 'La paie du mois.', shared_folder: null, classification: 'internal',
  sharing_group_label: null, translation_glossary: null, root_map_id: MAP_ID, role: 'reader', members: [], version: 4,
};

const RULE_TEXTS = {
  fr: ['Relevé signé', 'Le relevé est signé avant la saisie.'],
  ja: ['署名済みの時間表', '入力の前に時間表に署名する。'],
} as const;

/** The rule set as the host gives it in a language, Japanese or French. */
const rulesIn = (language: string): Schema<'RulesView'> => {
  const known = language === 'ja' ? 'ja' : 'fr';
  const [title, text] = RULE_TEXTS[known];
  return {
    project_version: 4, language, rule_set: { loaded_at: '2026-11-28T09:15:00Z', source_name: null, generated_at: null, default_language: 'fr', count: 1 }, unknown: [], retired_still_cited: [],
    rules: [{
      id: 'PRET-001', status: 'approved', title: { language: known, text: title }, text: { language: known, text }, example: null, source_version: null, approved_by: null,
      approved_on: null, updated_on: null, url: null, steps: [],
    }],
  };
};

/** The routes of the host for the project, those given replacing them. */
export const translatedRoutes = (overrides: FakeRoutes = {}): FakeRoutes => ({
  [`GET /api/projects/${PROJECT_ID}`]: { json: TRANSLATED_DETAIL },
  [`GET /api/projects/${PROJECT_ID}/milestones`]: { json: milestonesOf() },
  [`GET /api/maps/${MAP_ID}`]: { json: { map: TRANSLATED_MAP, history: { undo: [], redo: [] } } },
  [`GET /api/maps/${MAP_ID}/pmap`]: { text: JSON.stringify(TRANSLATED_COPY) },
  [`GET /api/maps/${MAP_ID}/action-plan`]: { json: TRANSLATED_PLAN },
  [`GET /api/projects/${PROJECT_ID}/rules`]: { json: rulesIn('ja') },
  ...overrides,
});

/** The rule set in the two languages, for a test that reads what was asked. */
export const TRANSLATED_RULES = { fr: rulesIn('fr'), ja: rulesIn('ja'), titles: { fr: RULE_TEXTS.fr[0], ja: RULE_TEXTS.ja[0] }, texts: { fr: RULE_TEXTS.fr[1], ja: RULE_TEXTS.ja[1] } } as const;

const resolve = createRequire(import.meta.url).resolve;

/** The bytes of a face as the application serves it: Inter from its package, a reduced face from the address the build gives it to the tests. */
function faceAt(address: string): Uint8Array<ArrayBuffer> {
  const data = address.split('base64,')[1];
  if (data !== undefined) return new Uint8Array(Buffer.from(data, 'base64'));
  return new Uint8Array(readFileSync(resolve(`inter-font/ttf/Inter-${address.includes('Bold') ? 'Bold' : 'Regular'}.ttf`)));
}

/** Whether an address is that of a reduced face, read on demand, or of a face of Inter. */
const isReduced = (address: string): boolean => address.startsWith('data:');

/**
 * Serves the font files beside the routes already answered, each address asked kept in its order; a status given refuses
 * the reduced faces (`reduced`) or the ones of Inter (`inter`), as a server that lost the file does.
 */
export function serveFonts(refused: { readonly reduced?: number; readonly inter?: number } = {}): { readonly asked: { readonly reduced: boolean; readonly after: number }[]; heal: () => void } {
  const answer = globalThis.fetch;
  const asked: { readonly reduced: boolean; readonly after: number }[] = [];
  let failing = true;
  let calls = 0;
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
    if (!isReduced(input) && !input.includes('inter-font/ttf/')) {
      calls += 1;
      return answer(input, init);
    }
    asked.push({ reduced: isReduced(input), after: calls });
    const status = failing ? (isReduced(input) ? refused.reduced : refused.inter) : undefined;
    return Promise.resolve(status === undefined ? new Response(faceAt(input)) : new Response('', { status }));
  });
  return { asked, heal: () => { failing = false; } };
}

/** A white pixel: what the browser gives for each map drawn. */
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** The drawing of the browser: an image decoded at once, a canvas whose context measures 7 a letter, a pixel as its picture. */
export function stubDrawing(): void {
  vi.stubGlobal('Image', class { src = ''; decode = () => Promise.resolve(); });
  const context = { font: '', fillStyle: '', textBaseline: '', fillRect: vi.fn(), fillText: vi.fn(), measureText: (text: string) => ({ width: 7 * text.length }), drawImage: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(PIXEL);
}
