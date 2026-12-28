// translationRuns.tsx
// The translation of a project by batches as a test lives it: the routes of the host, a double of the host that keeps the rule of the real one (one run of a project at a time whatever its language, the batch a stop leaves still under way until it ends), a map shown and its readings counted, the translation asked from the dialog, a new project for each test, since the page keeps the translation of a project while it lives.

import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Schema } from '../api/client.ts';
import { createMapEditor } from '../features/map/state/editor.ts';
import type { MapSource } from '../features/map/state/mapStore.ts';
import { translationRunOf } from '../features/translations/translationRuns.ts';
import { BUNDLED_LANGUAGES } from '../shared/i18n/i18n.ts';
import { memoryStorage, renderMapScreen, sourceOf } from './editor.tsx';
import { fakeApi, type FakeRoutes } from './fakeApi.ts';
import { MAP_ID, sampleMap } from './maps.ts';

export const RUN_ROUTE = `/api/maps/${MAP_ID}/assistant/translations`;

/** A detailed map of the same project. */
export const SUB_ID = '0190a1b2-0000-7000-8000-00000000a002';

/** A map of another project, and that project. */
export const OTHER_MAP = '0190a1b2-0000-7000-8000-00000000a009';
export const OTHER_PROJECT = '0190a1b2-0000-7000-8000-00000000c009';

/** The project of the test: the page keeps the translation of a project while it lives, a run left unconfirmed included, so each test has its own. */
export const project = { id: '' };
let projects = 0;

/** A new project for a test, the translations of the one before stopped and cleared. */
export function newProject(): void {
  for (const id of [project.id, OTHER_PROJECT]) if (id !== '') translationRunOf(id).getState().dismiss();
  projects += 1;
  project.id = `0190a1b2-0000-7000-8000-00000000b${String(projects).padStart(3, '0')}`;
}

type RunEvent = Schema<'TranslationEvent'>;
type RoleCode = Schema<'MemberRole'>;

export const fault: Schema<'BatchFaultView'> = {
  key: 'T0007', type: 'sheet', id: 'sheet-2', field: 'free_text', reason: 'missing', context: 'Visites / VIS-E002', step_id: 's2', map_id: MAP_ID,
};

export const result: Schema<'TranslationRunResult'> = {
  failure: null, detail: null, batches: 2, texts: 40, written: 38, unchanged: 0, kept: 1, changed: 0, failed: [fault], cost: null, duration_milliseconds: 900,
};

export const progress = (batch: number, done: number, saved: string[] | null = null): Schema<'TranslationRunProgress'> =>
  ({ phase: 'thinking', batch, batches: 2, done, texts: 40, written: done, kept: 1, failed: 0, saved });

export const lines = (...events: readonly RunEvent[]) => events.map((event) => JSON.stringify(event)).join('\n');

/** The state of the AI as the host gives it to a facilitator, in the mode given. */
export const statusOf = (mode: 'model' | 'copy_paste', overrides: Partial<Schema<'AssistantStatusView'>> = {}) => ({
  mode, allowed: true, can_propose: true, empty_map: false, shows_cost: false, project_name: 'Visites', project_code: 'VIS',
  destination: { connector: mode === 'model' ? 'anthropic' : 'copy_paste', model: null, region: null, classification: 'internal', scope: 'project', map_name: 'Visites' },
  ...overrides,
});

/** The project of the sample map for a facilitator, the AI configured in the mode given. */
export function routes(mode: 'model' | 'copy_paste', more: FakeRoutes = {}): FakeRoutes {
  return {
    [`GET /api/projects/${project.id}`]: { json: { id: project.id, code: 'VIS', name: 'Visites', source_language: 'fr', name_translations: {}, description: null, shared_folder: null,
      classification: 'internal', sharing_group_label: null, translation_glossary: null, root_map_id: MAP_ID, role: 'facilitator', members: [], version: 4 } },
    ...Object.fromEntries([MAP_ID, SUB_ID].map((id) => [`GET /api/maps/${id}/assistant`, { json: statusOf(mode) }])),
    ...Object.fromEntries([MAP_ID, SUB_ID].map((id) => [`GET /api/maps/${id}/assistant/translations/run`, { json: { under_way: false } }])),
    ...more,
  };
}

/** The refusal of the host while a run of the project is under way, whatever its language (`messages.fr.json`). */
export const UNDER_WAY = 'Une traduction de ce projet est déjà en cours, ou son dernier lot s\'enregistre encore : une seule à la fois par projet, quelle que soit la langue. Réessayez dans un instant.';

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

/**
 * The host with a model, true to the real one (`AssistantTranslationRuns`, `AssistantBatchTranslationTests`): a run opens
 * a stream with a first progress, then the lines the test sends; a stream the page leaves, or cut as by a network lost,
 * leaves its batch at the provider, and until that batch ends another run of the project, in whatever language, is
 * refused (409). The question of the page, answered for the project whatever the language it names, is held until the end: the batch ends as it is asked, or, `held`, when the test ends it.
 * Both name a language the host knows (400 otherwise). A run the host ends at its own bound ends as any other, by its account: `limited`, its detail `run_calls` or `run_time` (`TranslationRunBudget`).
 */
export function translationHost({ more = {}, opening = progress(1, 12, ['step|a|label|1', 'step|b|label|2']), held = false }: {
  more?: FakeRoutes; opening?: Schema<'TranslationRunProgress'> | null; held?: boolean;
} = {}) {
  const sent = fakeApi(routes('model', more));
  const api = globalThis.fetch;
  const started: AbortSignal[] = [];
  const bodies: unknown[] = [];
  const refused: unknown[] = [];
  /** The run of the project under way, one at a time whatever its language, with the questions of the page that wait for its end. */
  const under: { run: { readonly waiting: ((underWay: boolean) => void)[] } | null } = { run: null };
  const end = () => {
    const waiting = under.run?.waiting ?? [];
    under.run = null;
    for (const answer of waiting) answer(false);
  };
  let send: (event: RunEvent) => void = () => undefined;
  let cut: () => void = () => undefined;
  /** The refusal of a language left out or unknown, checked before the run under way; none for a language of the interface. */
  const unknown = (language: unknown) => (typeof language === 'string' && BUNDLED_LANGUAGES.includes(language) ? null
    : json({ code: 'LANGUE_INVALIDE', message: 'Langue non prise en charge.', details: { field: 'language' } }, 400));
  const run = (init: RequestInit | undefined) => {
    const body = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as { readonly language?: unknown };
    const refusal = unknown(body.language);
    if (refusal !== null) return refusal;
    if (under.run !== null) {
      refused.push(body);
      return json({ code: 'IA_TRADUCTION_EN_COURS', message: UNDER_WAY, details: {} }, 409);
    }
    const signal = init?.signal ?? new AbortController().signal;
    under.run = { waiting: [] };
    started.push(signal);
    bodies.push(body);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        send = (event) => {
          // The host frees the project before it writes the account.
          if (event.type === 'result' || event.type === 'failure') end();
          controller.enqueue(new TextEncoder().encode(`${lines(event)}\n`));
          if (event.type === 'result') controller.close();
        };
        cut = () => { controller.error(new TypeError('Failed to fetch')); };
        send({ type: 'started' });
        if (opening !== null) send({ type: 'progress', progress: opening });
        signal.addEventListener('abort', () => { controller.error(new DOMException('stopped', 'AbortError')); });
      },
    });
    return Promise.resolve(new Response(stream, { status: 200 }));
  };
  const question = (signal: AbortSignal | null | undefined) => {
    const { run: left } = under;
    if (left === null) return json({ under_way: false });
    if (!held) {
      end();
      return json({ under_way: false });
    }
    return new Promise<Response>((resolve, reject) => {
      left.waiting.push((underWay) => { resolve(json({ under_way: underWay })); });
      signal?.addEventListener('abort', () => { reject(new DOMException('stopped', 'AbortError')); });
    });
  };
  vi.stubGlobal('fetch', vi.fn((input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost');
    if (url.pathname.endsWith('/assistant/translations')) return run(init);
    const asked = `GET ${url.pathname}`;
    if (!url.pathname.endsWith('/assistant/translations/run') || asked in more) return api(input, init);
    // Recorded with the other calls, answered by the state of the runs.
    void api(input, init).catch(() => undefined);
    return unknown(url.searchParams.get('language')) ?? question(init?.signal);
  }));
  return {
    started, bodies, refused, sent, end,
    /** The question of the page held its while: the run is still under way. */
    still: () => {
      const waiting = under.run?.waiting.splice(0) ?? [];
      for (const answer of waiting) answer(true);
    },
    send: (event: RunEvent) => { send(event); },
    cut: () => { cut(); },
  };
}

/** A map of the project shown in a new editor, as the application mounts one for each map; how many times it was read, what its next readings give (a failure, another role of the person), the function that leaves it. */
export async function shown(mapId = MAP_ID, { role = 'facilitator', projectId = project.id }: { role?: RoleCode; projectId?: string } = {}) {
  const reading = { count: 0, failure: null as Error | null, role };
  const read: MapSource = (id, signal) => sourceOf(sampleMap({ id: mapId, project_id: projectId, rights: { structure: reading.role === 'facilitator', role: reading.role } }))(id, signal);
  const editor = createMapEditor({
    source: (id, signal) => {
      reading.count += 1;
      return reading.failure === null ? read(id, signal) : Promise.reject(reading.failure);
    },
    storage: memoryStorage(), languages: ['fr', 'en', 'ja'], admin: false,
  });
  const { unmount } = renderMapScreen({ mapId, editor });
  await screen.findByTestId('map-canvas');
  return { editor, unmount, reading };
}

/** « Resume », once the host confirmed the end of the run left (review L). */
export async function resumable(): Promise<HTMLElement> {
  const resume = screen.getByTestId('translation-run-resume');
  await waitFor(() => { expect(resume).toBeEnabled(); });
  expect(screen.queryByTestId('translation-run-finishing')).toBeNull();
  return resume;
}

/** The translation into a language asked from the dialog of the translations of the map shown, the redoing of the automatic translations ticked or not. */
export async function ask(editor: ReturnType<typeof createMapEditor>, { again = false, language = 'ja' }: { again?: boolean; language?: string } = {}): Promise<void> {
  editor.floating.getState().open({ kind: 'translations' });
  await userEvent.click(await screen.findByTestId(`translations-assistant-${language}`));
  if (again) {
    await userEvent.click(screen.getByTestId('translations-assistant-again'));
    expect(screen.getByTestId('translations-assistant-again-hint')).toHaveTextContent('Retraduit tout le projet, sauf les traductions saisies à la main qui ne sont pas à revoir.');
  }
  await userEvent.click(screen.getByTestId('translations-assistant-run'));
}

/** The sample map shown and its translation into Japanese asked from the dialog. */
export async function chosen(again = false) {
  const map = await shown();
  await ask(map.editor, { again });
  return map;
}

/** The texts of a batch copied, under the keys given. */
export const items = (keys: readonly string[]): Schema<'BatchKeyView'>[] => keys.map((key, index) => ({
  key, type: 'step', id: `s${String(index + 1)}`, field: 'label', original: `Étape ${key}`, context: `Visites / VIS-E00${String(index + 1)}`, step_id: `s${String(index + 1)}`, map_id: MAP_ID,
}));

/** A reply pasted and read: the translations written, the texts at fault. */
export const outcome = (written: number, faults: Schema<'BatchFaultView'>[] = []): Schema<'TranslationBatchOutcomeView'> =>
  ({ failure: null, detail: null, written, unchanged: 0, kept: 0, changed: 0, faults, unrecognized: 0 });

/** A plan of two batches to copy: two texts, then one. */
export const planOfTwo: Schema<'TranslationPlanView'> = { language: 'ja', scope: 'missing', texts: 3, kept: 0, batches: [
  { number: 1, pass: 1, items: [{ key: 'T0001', type: 'step', id: 's1', field: 'label' }, { key: 'T0002', type: 'step', id: 's2', field: 'label' }] },
  { number: 2, pass: 2, items: [{ key: 'T0003', type: 'step', id: 's3', field: 'label' }] },
] };
