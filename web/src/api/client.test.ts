// client.test.ts
// The client typed by the contract: routes by method, values, body, version required where If-Match is read, headers sent and read (D3), replies (D09, S-D09-02), the first-level codes of the errors (ADR 141).

import { api, apiForFile, type CallOptions, type FileRouteOf, type HeaderPart, type Reply, type RouteOf, type Schema } from './client.ts';
import type { ErrorCode, ServerErrorCode } from './errors.ts';
import type { FileReply, ReplyHeaders, SentHeaderName, SentHeaders } from './request.ts';

/**
 * The checks on types run with `npm run typecheck` (tsc reads the tests): an `expectTypeOf` that does not hold is a
 * compilation error; the runtime checks run with vitest.
 */
describe('the types of a call come from the contract', () => {
  it('answers each method with the routes that take it, and only those', () => {
    expectTypeOf<'/api/me'>().toExtend<RouteOf<'get'>>();
    expectTypeOf<'/api/projects/import'>().toExtend<RouteOf<'post'>>();
    expectTypeOf<'/api/projects/import'>().not.toExtend<RouteOf<'get'>>();
    expectTypeOf<'/api/health'>().not.toExtend<RouteOf<'delete'>>();
    expectTypeOf<'/api/nowhere'>().not.toExtend<RouteOf<'get'>>();
  });

  it('gives the reply of the contract: its schema, a text for the .pmap, a file for the export, nothing for a 204', () => {
    expectTypeOf<Reply<'/api/me', 'get'>>().toEqualTypeOf<Schema<'ProfileView'>>();
    expectTypeOf<Reply<'/api/projects/{id}', 'get'>>().toEqualTypeOf<Schema<'ProjectDetail'>>();
    expectTypeOf<Reply<'/api/projects/{id}/pmap', 'get'>>().toEqualTypeOf<string>();
    expectTypeOf<Reply<'/api/projects/{id}/export', 'post'>>().toEqualTypeOf<Blob>();
    expectTypeOf<Reply<'/api/trash/{id}/restore', 'post'>>().toEqualTypeOf<undefined>();
  });

  it('requires the values of the path and the body the operation declares, typed by its schemas', () => {
    expectTypeOf<CallOptions<'/api/steps/{id}', 'patch'>>().toHaveProperty('path').toEqualTypeOf<{ id: string }>();
    expectTypeOf<CallOptions<'/api/steps/{id}', 'patch'>>().toHaveProperty('body').toEqualTypeOf<Schema<'UpdateStepBody'>>();
    expectTypeOf<CallOptions<'/api/projects/import', 'post'>>().toHaveProperty('body').toEqualTypeOf<Blob | ArrayBuffer | Uint8Array<ArrayBuffer>>();
    expectTypeOf<CallOptions<'/api/projects', 'get'>>().not.toHaveProperty('path');
    expectTypeOf<CallOptions<'/api/projects', 'get'>>().not.toHaveProperty('body');
  });

  it('requires a version on each route that reads If-Match, and takes none elsewhere (D06)', () => {
    expectTypeOf<CallOptions<'/api/steps/{id}', 'patch'>>().toHaveProperty('version').toEqualTypeOf<number>();
    expectTypeOf<CallOptions<'/api/me', 'patch'>>().toHaveProperty('version').toEqualTypeOf<number>();
    expectTypeOf<CallOptions<'/api/projects/{id}', 'delete'>>().toHaveProperty('version').toEqualTypeOf<number>();
    expectTypeOf<CallOptions<'/api/maps/{id}/steps', 'post'>>().not.toHaveProperty('version');
    expectTypeOf<CallOptions<'/api/me', 'get'>>().not.toHaveProperty('version');
  });

  it('types the query of the operation, its values optional when the contract does not require them', () => {
    expectTypeOf<CallOptions<'/api/steps/{id}', 'delete'>>().toHaveProperty('query')
      .toEqualTypeOf<{ sub_map?: string; to?: string; stitch?: boolean } | undefined>();
  });

  it('offers a header to send only where the operation declares it, from the closed list, never a free dictionary (D3)', () => {
    expectTypeOf<HeaderPart<{ header?: { 'X-File-Name'?: string; 'If-Match'?: string } }>>()
      .toEqualTypeOf<{ readonly headers?: { readonly fileName?: string | undefined } }>();
    expectTypeOf<HeaderPart<{ header: { 'X-File-Name': string } }>>()
      .toEqualTypeOf<{ readonly headers?: { readonly fileName?: string | undefined } }>();
    expectTypeOf<HeaderPart<{ header?: { 'If-Match'?: string } }>>().toEqualTypeOf<unknown>();
    expectTypeOf<HeaderPart<{ header?: never }>>().toEqualTypeOf<unknown>();
    expectTypeOf<SentHeaderName<'fileName'>>().toEqualTypeOf<'X-File-Name'>();
    expectTypeOf<keyof SentHeaders>().toEqualTypeOf<'fileName'>();
    expectTypeOf<CallOptions<'/api/steps/{id}', 'patch'>>().not.toHaveProperty('headers');
    expectTypeOf<CallOptions<'/api/projects/import', 'post'>>().not.toHaveProperty('headers');
  });

  it('reads the headers of a file reply on the routes that answer a file, and only those (D3)', () => {
    expectTypeOf<'/api/projects/{id}/export'>().toExtend<FileRouteOf<'post'>>();
    expectTypeOf<'/api/projects/import'>().not.toExtend<FileRouteOf<'post'>>();
    expectTypeOf<'/api/projects/{id}/pmap'>().not.toExtend<FileRouteOf<'get'>>();
    // What a copy leaves out is in the headers of these two (3.6, lot 13, task 13.26).
    expectTypeOf<'/api/maps/{id}/pmap'>().toExtend<FileRouteOf<'get'>>();
    expectTypeOf<'/api/projects/{id}/duplicate'>().toExtend<FileRouteOf<'post'>>();
    expectTypeOf<ReturnType<typeof apiForFile.post<'/api/projects/{id}/export'>>>()
      .toEqualTypeOf<Promise<FileReply<Blob>>>();
    expectTypeOf<FileReply<Blob>['headers']>().toEqualTypeOf<ReplyHeaders>();
    expectTypeOf<ReplyHeaders>().toEqualTypeOf<{
      readonly contentSha256?: string; readonly formatVersion?: string;
      readonly packageLeftOut?: Readonly<Record<string, number>>; readonly pmapLeftOut?: Readonly<Record<string, number>>;
    }>();
  });

  it('types the codes of the errors: the first-level codes of the host, never a code of a detail nor a word of a message, and the three of the client (ADR 141)', () => {
    expectTypeOf<'CONFLIT_VERSION'>().toExtend<ServerErrorCode>();
    expectTypeOf<'PMAP_JSON'>().not.toExtend<ServerErrorCode>();
    expectTypeOf<'NOM_CHAMP_LABEL'>().not.toExtend<ServerErrorCode>();
    expectTypeOf<'RESEAU' | 'REPONSE_INVALIDE' | 'HTTP_502'>().toExtend<ErrorCode>();
    expectTypeOf<'RESEAU'>().not.toExtend<ServerErrorCode>();
    expectTypeOf<'NOT_A_CODE'>().not.toExtend<ErrorCode>();
  });
});

describe('a call of the client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the method, the route with its values, the body and the version, and gives the reply', async () => {
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
      Promise.resolve(new Response('{"id":"s1","version":4}', { status: 200, headers: { 'Content-Type': 'application/json' } })));
    vi.stubGlobal('fetch', fetch);
    const reply = await api.patch('/api/steps/{id}', { path: { id: 's1' }, body: { label: 'Livrer' }, version: 3 });
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect([url, init?.method, init?.body, new Headers(init?.headers).get('If-Match')]).toEqual(['/api/steps/s1', 'PATCH', '{"label":"Livrer"}', '"3"']);
    expect(reply).toEqual({ id: 's1', version: 4 });
  });

  it('takes no options for a route that declares nothing', async () => {
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => Promise.resolve(new Response('[]', { status: 200 })));
    vi.stubGlobal('fetch', fetch);
    expect(await api.get('/api/projects')).toEqual([]);
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/projects');
  });

  it('gives the file of an export with the content hash of its reply', async () => {
    const hash = 'f'.repeat(64);
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() =>
      Promise.resolve(new Response(new Uint8Array([80, 75]), { status: 200, headers: { 'Content-Type': 'application/zip', 'X-Package-Content-Sha256': hash } })));
    vi.stubGlobal('fetch', fetch);
    const reply = await apiForFile.post('/api/projects/{id}/export', { path: { id: 'p1' }, body: { without_people: true } });
    expect([fetch.mock.calls[0]?.[0], fetch.mock.calls[0]?.[1].body]).toEqual(['/api/projects/p1/export', '{"without_people":true}']);
    expect(reply.content).toMatchObject({ size: 2, type: 'application/zip' });
    expect(reply.headers).toEqual({ contentSha256: hash });
  });
});
