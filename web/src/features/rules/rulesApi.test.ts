// rulesApi.test.ts
// The four calls of the rules on the network (contract A): the language asked, the bytes of the File sent as they are with the header of the client, the version in If-Match for a load and a removal only, the name of the file encoded once by the client, no body for a removal.

import { callsTo, fakeApi } from '../../test/fakeApi.ts';
import type { RulesReply, RulesView } from './model/rulesTypes.ts';
import { loadRules, previewRules, readRules, removeRules } from './rulesApi.ts';

const PROJECT = '0193a1b2-0000-7000-8000-000000000001';
const RULES = `/api/projects/${PROJECT}/rules`;
const PREVIEW = `/api/projects/${PROJECT}/rules/preview`;

const VIEW: RulesView = { project_version: 12, language: 'fr', rule_set: null, rules: [], unknown: [], retired_still_cited: [] };
const REPLY: RulesReply = { change: { added: 1, modified: 0, removed: 0 }, rules: { ...VIEW, project_version: 13 } };
const PREVIEWED = {
  count: 1, current_count: 0, added: ['PRET-001'], modified: [], removed: [], removed_still_cited: [], retired_still_cited: [],
  default_language_before: null, default_language_after: 'fr', generated_at: null,
};

const fileOf = (name: string) => new File(['{"formatVersion":"1","rules":[]}'], name, { type: 'application/json' });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the calls of the rules', () => {
  it('reading asks the language of the interface', async () => {
    const sent = fakeApi({ [`GET ${RULES}`]: { json: VIEW } });
    expect(await readRules(PROJECT, 'en')).toEqual(VIEW);
    const [call] = callsTo(sent, 'GET', RULES);
    expect([call?.query.get('language'), call?.headers.has('If-Match'), call?.body]).toEqual(['en', false, undefined]);
  });

  it('the preview sends the bytes of the File with X-Requested-With and its name, without If-Match', async () => {
    const sent = fakeApi({ [`POST ${PREVIEW}`]: { json: PREVIEWED } });
    const file = fileOf('règles.json');
    expect(await previewRules(PROJECT, file)).toEqual(PREVIEWED);
    const [call] = callsTo(sent, 'POST', PREVIEW);
    expect(call?.body).toBe(file);
    expect([call?.headers.has('X-Requested-With'), call?.headers.has('If-Match'), call?.headers.get('Content-Type'), call?.headers.get('X-File-Name')])
      .toEqual([true, false, 'application/octet-stream', encodeURIComponent('règles.json')]);
  });

  it('the load sends If-Match from project_version and the file name encoded by encodeURIComponent', async () => {
    const sent = fakeApi({ [`PUT ${RULES}`]: { json: REPLY } });
    const file = fileOf('règles des prêts 100%.json');
    expect(await loadRules(PROJECT, file, 12, 'fr')).toEqual(REPLY);
    const [call] = callsTo(sent, 'PUT', RULES);
    expect(call?.body).toBe(file);
    expect([call?.headers.get('If-Match'), call?.headers.get('X-File-Name'), call?.query.get('language')])
      .toEqual(['"12"', encodeURIComponent('règles des prêts 100%.json'), 'fr']);
    expect(call?.headers.has('X-Requested-With')).toBe(true);
  });

  it('the removal sends If-Match and no body', async () => {
    const sent = fakeApi({ [`DELETE ${RULES}`]: { json: { ...REPLY, change: { added: 0, modified: 0, removed: 3 } } } });
    await removeRules(PROJECT, 7, 'fr');
    const [call] = callsTo(sent, 'DELETE', RULES);
    expect([call?.headers.get('If-Match'), call?.body, call?.headers.has('X-File-Name'), call?.headers.has('X-Requested-With')]).toEqual(['"7"', undefined, false, true]);
  });
});
