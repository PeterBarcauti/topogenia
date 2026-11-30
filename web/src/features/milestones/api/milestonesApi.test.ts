// milestonesApi.test.ts
// The module of the API of the milestones and of the comparison (contract D, ADR 130): routes, query, If-Match, the body of the export and its archive, the refusals of the host.

import { ApiError } from '../../../api/errors.ts';
import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import {
  ACH_PROJECT_ID, BEFORE_WORKSHOP, BEFORE_WORKSHOP_ID, comparisonOf, milestoneRoutes, milestonesOf, sideMapOf,
} from '../../../test/milestones.ts';
import {
  CURRENT_STATE, compareStates, deleteMilestone, exportProject, listMilestones, openMilestone, renameMilestone, setMilestone, stateMap,
} from './milestonesApi.ts';

const routes = milestoneRoutes();

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the milestones', () => {
  it('lists and sets a milestone, the list given back whole', async () => {
    const sent = fakeApi({ [`GET ${routes.list}`]: { json: milestonesOf() }, [`POST ${routes.list}`]: { json: milestonesOf({ count: 3 }) } });
    expect((await listMilestones(ACH_PROJECT_ID)).count).toBe(2);
    expect((await setMilestone(ACH_PROJECT_ID, { name: 'Avant', note: null })).count).toBe(3);
    expect(callsTo(sent, 'POST', routes.list)[0]?.body).toEqual({ name: 'Avant', note: null });
    expect(callsTo(sent, 'POST', routes.list)[0]?.headers.get('X-Requested-With')).toBe('XMLHttpRequest');
  });

  it('sends the version of the milestone as If-Match on rename and delete', async () => {
    const one = routes.one(BEFORE_WORKSHOP_ID);
    const sent = fakeApi({ [`PUT ${one}`]: { json: milestonesOf() }, [`DELETE ${one}`]: { json: milestonesOf({ count: 1 }) } });
    await renameMilestone(ACH_PROJECT_ID, BEFORE_WORKSHOP, { name: 'Avant l’atelier de mars', note: null });
    await deleteMilestone(ACH_PROJECT_ID, { ...BEFORE_WORKSHOP, version: 3 });
    const [rename] = callsTo(sent, 'PUT', one);
    const [removal] = callsTo(sent, 'DELETE', one);
    expect(rename?.headers.get('If-Match')).toBe('"2"');
    expect(rename?.body).toEqual({ name: 'Avant l’atelier de mars', note: null });
    expect(removal?.headers.get('If-Match')).toBe('"3"');
    expect(removal?.body).toBeUndefined();
  });

  it('opens a milestone as a new project with its code and its name', async () => {
    const open = routes.open(BEFORE_WORKSHOP_ID);
    const created = { id: 'p2', code: 'ACHAV', root_map_id: 'm2', trash_code: null, created_user_ids: [] };
    const sent = fakeApi({ [`POST ${open}`]: { json: created, status: 201 } });
    expect(await openMilestone(ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, { code: 'ACHAV', name: 'Achats, avant l’atelier' })).toEqual(created);
    expect(callsTo(sent, 'POST', open)[0]?.body).toEqual({ code: 'ACHAV', name: 'Achats, avant l’atelier' });
  });
});

describe('the comparison', () => {
  it('compares with before, after and indicators in the query', async () => {
    const sent = fakeApi({ [`GET ${routes.comparison}`]: { json: comparisonOf() } });
    const reply = await compareStates(ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, CURRENT_STATE);
    await compareStates(ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, CURRENT_STATE, { indicators: false });
    const [first, second] = callsTo(sent, 'GET', routes.comparison);
    expect(reply.difference.changes).toHaveLength(10);
    expect(Object.fromEntries(first?.query ?? [])).toEqual({ before: BEFORE_WORKSHOP_ID, after: 'current', indicators: 'true' });
    expect(second?.query.get('indicators')).toBe('false');
  });

  it('asks the map of a side without parent_step for the root map', async () => {
    const sent = fakeApi({ [`GET ${routes.sideMap}`]: [{ json: sideMapOf('before') }, { json: sideMapOf('before', 5) }] });
    const rootMap = await stateMap(ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, null);
    const detail = await stateMap(ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, 5);
    const [first, second] = callsTo(sent, 'GET', routes.sideMap);
    expect(first?.query.has('parent_step')).toBe(false);
    expect(first?.query.get('state')).toBe(BEFORE_WORKSHOP_ID);
    expect(second?.query.get('parent_step')).toBe('5');
    expect(rootMap.view.rights.structure).toBe(false);
    expect(detail.map.parent_step).toBe(5);
  });

  it('cancels a call by its signal', () => {
    fakeApi({ [`GET ${routes.comparison}`]: { pending: true } });
    const abort = new AbortController();
    const reply = compareStates(ACH_PROJECT_ID, BEFORE_WORKSHOP_ID, CURRENT_STATE, { signal: abort.signal });
    const call = vi.mocked(fetch).mock.calls[0];
    abort.abort();
    expect(call?.[1]?.signal?.aborted).toBe(true);
    void reply.catch(() => undefined);
  });
});

describe('the export', () => {
  it('sends with_milestones with the export and reads an archive', async () => {
    // The bytes of the archive: a Blob of jsdom would not pass into the Response of Node.
    const sent = fakeApi({ [`POST ${routes.export}`]: { text: 'PK' } });
    const reply = await exportProject(ACH_PROJECT_ID, { without_people: true, with_milestones: false });
    const [call] = callsTo(sent, 'POST', routes.export);
    expect(call?.body).toEqual({ without_people: true, with_milestones: false });
    expect(call?.headers.get('Accept')).toBe('application/zip');
    // The Blob of the fetch of Node, not the one of jsdom: read by its shape.
    expect(reply).toMatchObject({ size: 2 });
    expect(await reply.text()).toBe('PK');
  });
});

describe('the refusals', () => {
  it('gives the refusal of the host as an ApiError with its code', async () => {
    const message = 'Ce projet a déjà 30 jalons. Supprimez-en un pour en poser un autre.';
    fakeApi({ [`POST ${routes.list}`]: { refused: 409, code: 'JALONS_LIMITE', message, details: { max: 30 } } });
    const failure: unknown = await setMilestone(ACH_PROJECT_ID, { name: 'Trente et un', note: null }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 409, code: 'JALONS_LIMITE', message, details: { max: 30 } });
  });
});
