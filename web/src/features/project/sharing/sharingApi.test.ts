// sharingApi.test.ts
// The adapter of the shared file to the API: previews always without the members and never with a code, their hash and the languages left out read and checked, the export without the people and with the milestones and its hash read from its header, the replacement under the version, the project and its structure version.

import { ApiError, INVALID_REPLY } from '../../../api/errors.ts';
import { chooseProcessLanguage, processLanguage } from '../../../shared/state/processLanguage.ts';
import { importPreview } from '../../../test/fakeSharing.ts';
import { sharingApi } from './sharingApi.ts';

const HASH = 'a'.repeat(64);

interface Sent {
  readonly method: string;
  readonly path: string;
  readonly query: URLSearchParams;
  readonly headers: Headers;
  readonly body: unknown;
}

type Answer = { readonly json: unknown; readonly status?: number } | { readonly bytes: string; readonly headers?: Record<string, string> };

/** Answers fetch by `METHOD /path`, with the headers a reply carries; an unknown route fails loudly. */
function stubFetch(answers: Record<string, Answer>): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal('fetch', vi.fn((input: string, init?: RequestInit) => {
    const url = new URL(input, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : init?.body;
    sent.push({ method, path: url.pathname, query: url.searchParams, headers: new Headers(init?.headers), body });
    const answer = answers[`${method} ${url.pathname}`];
    if (answer === undefined) return Promise.reject(new Error(`No answer for ${method} ${url.pathname}.`));
    if ('bytes' in answer) return Promise.resolve(new Response(answer.bytes, { status: 200, headers: answer.headers ?? {} }));
    return Promise.resolve(new Response(JSON.stringify(answer.json), { status: answer.status ?? 200, headers: { 'Content-Type': 'application/json' } }));
  }));
  return sent;
}

const previewReply = (extra: Record<string, unknown>) => ({ json: { ...importPreview('CONGES', 'free'), ...extra } });
const file = () => new Blob(['PK']);

afterEach(() => {
  vi.unstubAllGlobals();
  processLanguage.setState({ chosen: {} });
});

describe('the previews of a file', () => {
  it('previews a file and reads its hash and the languages left out', async () => {
    const sent = stubFetch({
      'POST /api/projects/import/preview': previewReply({ content_sha256: HASH, ignored_languages: ['de', 'pl'] }),
      'POST /api/projects/p1/import/preview': previewReply({ content_sha256: HASH, ignored_languages: [], code_state: 'taken' }),
    });
    const body = file();
    const fresh = await sharingApi.previewNew(body);
    expect(fresh).toMatchObject({ packageCode: 'CONGES', codeState: 'free', contentSha256: HASH, ignoredLanguages: ['de', 'pl'] });
    expect(fresh.preview.package_code).toBe('CONGES');
    const replacing = await sharingApi.previewReplacement('p1', body);
    expect(replacing).toMatchObject({ codeState: 'taken', contentSha256: HASH, ignoredLanguages: [] });
    for (const call of sent) {
      expect(call.method).toBe('POST');
      expect([...call.query.entries()]).toEqual([['with_members', 'false']]);
      expect(call.headers.get('Content-Type')).toBe('application/octet-stream');
      expect(call.body).toBe(body);
    }
  });

  it('a preview without a hash of 64 lower case digits, or whose languages are no list of texts, is a failure', async () => {
    for (const extra of [{}, { content_sha256: '' }, { content_sha256: HASH.toUpperCase() }, { content_sha256: HASH, ignored_languages: 'de' },
      { content_sha256: HASH, ignored_languages: [3] }, { ignored_languages: [] }]) {
      stubFetch({ 'POST /api/projects/import/preview': previewReply(extra) });
      await expect(sharingApi.previewNew(file())).rejects.toMatchObject({ status: 0, code: INVALID_REPLY });
    }
  });

  it('a refusal of the host is thrown as it came', async () => {
    stubFetch({ 'POST /api/projects/p1/import/preview': { json: { code: 'PAQUET_INVALIDE', message: 'm', details: {} }, status: 400 } });
    await expect(sharingApi.previewReplacement('p1', file())).rejects.toMatchObject({ status: 400, code: 'PAQUET_INVALIDE' });
  });
});

describe('the export of the shared file', () => {
  it('exports without the people and with the milestones and reads the hash of the header', async () => {
    const sent = stubFetch({ 'POST /api/projects/p1/export': { bytes: 'PK-zip', headers: { 'X-Package-Content-Sha256': HASH } } });
    const exported = await sharingApi.exportShared('p1');
    expect(exported.contentSha256).toBe(HASH);
    expect(await exported.content.text()).toBe('PK-zip');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ without_people: true, with_milestones: true });
  });

  it('an export without its hash is a failure, never an empty hash', async () => {
    stubFetch({ 'POST /api/projects/p1/export': { bytes: 'PK' } });
    const failure = await sharingApi.exportShared('p1').catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 0, code: INVALID_REPLY });
    stubFetch({ 'POST /api/projects/p1/export': { bytes: 'PK', headers: { 'X-Package-Content-Sha256': '' } } });
    await expect(sharingApi.exportShared('p1')).rejects.toMatchObject({ status: 0, code: INVALID_REPLY });
  });
});

describe('the import, the replacement and the projects', () => {
  it('imports a file as a new project under the code it holds, never another', async () => {
    const sent = stubFetch({ 'POST /api/projects/import': { json: { id: 'p9', code: 'CONGES', root_map_id: 'm9', trash_code: null, created_user_ids: [] }, status: 201 } });
    expect(await sharingApi.importNew(file())).toEqual({ projectId: 'p9', rootMapId: 'm9' });
    expect([...(sent[0]?.query.entries() ?? [])]).toEqual([['with_members', 'false']]);
    expect(sent[0]?.headers.get('If-Match')).toBeNull();
  });

  it('replaces with the version and never a code', async () => {
    const sent = stubFetch({ 'POST /api/projects/p1/import': { json: { id: 'p2', code: 'CONGES', root_map_id: 'm2', trash_code: 'CONGES-1', created_user_ids: [] } } });
    const body = file();
    expect(await sharingApi.replace('p1', 7, body)).toEqual({ projectId: 'p2', rootMapId: 'm2' });
    expect(sent[0]?.headers.get('If-Match')).toBe('"7"');
    expect([...(sent[0]?.query.entries() ?? [])]).toEqual([['with_members', 'false']]);
    expect(sent[0]?.body).toBe(body);
  });

  it('reads the structure version of the project', async () => {
    stubFetch({ 'GET /api/projects/p1': { json: { id: 'p1', code: 'CONGES', name: 'Congés', source_language: 'fr', name_translations: {}, version: 4, structure_version: 12 } } });
    expect(await sharingApi.project('p1')).toEqual({ code: 'CONGES', name: 'Congés', version: 4, structureVersion: 12 });
  });

  it('names the project in the language it is shown in, the one entered without a translation: the file suggested by « Save as… » bears it', async () => {
    stubFetch({ 'GET /api/projects/p1': { json: { id: 'p1', code: 'CONGES', name: 'Congés', source_language: 'fr', name_translations: { ja: '休暇' }, version: 4, structure_version: 12 } } });
    const named = async (language: string) => {
      chooseProcessLanguage('p1', language);
      return (await sharingApi.project('p1')).name;
    };
    expect([await named('ja'), await named('de'), await named('fr')]).toEqual(['休暇', 'Congés', 'Congés']);
  });

  it('a project without its structure version is a failure, never a version made up', async () => {
    stubFetch({ 'GET /api/projects/p1': { json: { id: 'p1', code: 'CONGES', name: 'Congés', version: 4 } } });
    await expect(sharingApi.project('p1')).rejects.toMatchObject({ status: 0, code: INVALID_REPLY });
  });

  it('finds the living project of a code in the list of the projects, or none', async () => {
    const item = (id: string, code: string) => ({ id, code, name: code, root_map_id: `m-${id}` });
    stubFetch({ 'GET /api/projects': { json: [item('p1', 'ESSAI'), item('p2', 'CONGES')] } });
    expect(await sharingApi.projectByCode('CONGES')).toEqual({ id: 'p2', rootMapId: 'm-p2' });
    expect(await sharingApi.projectByCode('LEAVE')).toBeNull();
  });
});

describe('the hash alone of a file (Q3)', () => {
  // The host gives `content_sha256` alone in this mode (H1b): the double gives nothing else, and nothing else is read.
  it('reads the content hash of a file by the preview of its replacement, the hash alone, without the members', async () => {
    const sent = stubFetch({ 'POST /api/projects/p1/import/preview': { json: { content_sha256: HASH } } });
    const body = file();
    expect(await sharingApi.contentHash('p1', body)).toBe(HASH);
    expect(Object.fromEntries(sent[0]?.query.entries() ?? [])).toEqual({ with_members: 'false', fingerprint_only: 'true' });
    expect(sent[0]?.body).toBe(body);
  });

  it('a hash alone that has not its form is a failure, and a refusal of the host is thrown as it came', async () => {
    stubFetch({ 'POST /api/projects/p1/import/preview': { json: { content_sha256: '' } } });
    await expect(sharingApi.contentHash('p1', file())).rejects.toMatchObject({ status: 0, code: INVALID_REPLY });
    stubFetch({ 'POST /api/projects/p1/import/preview': { json: { code: 'PAQUET_INVALIDE', message: 'm', details: {} }, status: 400 } });
    await expect(sharingApi.contentHash('p1', file())).rejects.toMatchObject({ status: 400, code: 'PAQUET_INVALIDE' });
  });
});
