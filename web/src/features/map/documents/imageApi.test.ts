// imageApi.test.ts
// The routes of the images of the steps as the page calls them (3.7, lot A): the join with its step and its document, the link with the version of the image, the same image under one step more, the thumbnail read as bytes and written as bytes; a document never sent without its step.

import { callsTo, fakeApi } from '../../../test/fakeApi.ts';
import { MAP_ID, mapOf, replyOf } from '../../../test/maps.ts';
// The contract generated in this tree names neither route of the thumbnail yet: the table of the exchanges is given here as the contract regenerated
// writes it. The set-up of the tests has already read the real table: the client is read again after it, over the table given.
vi.mock('../../../api/generated/exchanges.ts', async (original) => {
  const { EXCHANGES } = await original<typeof import('../../../api/generated/exchanges.ts')>();
  return { EXCHANGES: { ...EXCHANGES, 'GET /api/attachments/{id}/thumbnail': { reply: 'blob', accept: 'image/jpeg' }, 'PUT /api/attachments/{id}/thumbnail': { body: 'binary' } } };
});

let imageApi: typeof import('./imageApi.ts').imageApi;

beforeAll(async () => {
  vi.resetModules();
  ({ imageApi } = await import('./imageApi.ts'));
});

const DONE = { json: replyOf(mapOf()) };
const BYTES = new Blob(['bytes'], { type: 'image/webp' });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the routes of the images of the steps', () => {
  it('an image is joined with its kind, its step and its document in the address, its bytes as they are, its name in a header', async () => {
    const sent = fakeApi({ [`POST /api/maps/${MAP_ID}/attachments`]: DONE });
    await imageApi.join(MAP_ID, BYTES, { kind: 'document', name: 'Bon.webp', stepId: 's1', documentId: 'd1' });
    await imageApi.join(MAP_ID, BYTES, { kind: 'photo', name: 'Mur.webp' });
    const [first, second] = callsTo(sent, 'POST', `/api/maps/${MAP_ID}/attachments`);
    expect([first?.query.get('kind'), first?.query.get('step_id'), first?.query.get('document_id'), first?.body]).toEqual(['document', 's1', 'd1', BYTES]);
    expect(first?.headers.get('X-File-Name')).toBe('Bon.webp');
    expect([second?.query.get('kind'), second?.query.has('step_id'), second?.query.has('document_id')]).toEqual(['photo', false, false]);
  });

  it('a link is written with the version of the image; unlinking sends both null', async () => {
    const sent = fakeApi({ 'PUT /api/attachments/i1/link': DONE });
    await imageApi.link('i1', 4, { stepId: 's2', documentId: 'd1' });
    await imageApi.link('i1', 5, { stepId: 's2' });
    await imageApi.link('i1', 6, { stepId: null });
    const calls = callsTo(sent, 'PUT', '/api/attachments/i1/link');
    expect(calls.map((call) => [call.body, call.headers.get('If-Match')])).toEqual([
      [{ step_id: 's2', document_id: 'd1' }, '"4"'], [{ step_id: 's2', document_id: null }, '"5"'], [{ step_id: null, document_id: null }, '"6"'],
    ]);
  });

  it('a document is never sent without its step: the pair the view gives for the image of a remainder goes back as an unlink', async () => {
    const sent = fakeApi({ 'PUT /api/attachments/i1/link': DONE, [`POST /api/maps/${MAP_ID}/attachments`]: DONE });
    await imageApi.link('i1', 4, { stepId: null, documentId: 'd1' });
    await imageApi.join(MAP_ID, BYTES, { kind: 'document', name: 'Bon.webp', stepId: null, documentId: 'd1' });
    expect(sent[0]?.body).toEqual({ step_id: null, document_id: null });
    expect([sent[1]?.query.has('step_id'), sent[1]?.query.has('document_id')]).toEqual([false, false]);
  });

  it('the same image is shown under one step more by its own route, without a version', async () => {
    const sent = fakeApi({ 'POST /api/attachments/i1/also': DONE });
    await imageApi.also('i1', { stepId: 's3', documentId: 'd1' });
    expect([sent[0]?.body, sent[0]?.headers.get('If-Match')]).toEqual([{ step_id: 's3', document_id: 'd1' }, null]);
  });

  it('a thumbnail is read as bytes and written as bytes; the write answers no map, only the images of the content and the version', async () => {
    const sent = fakeApi({ 'GET /api/attachments/i1/thumbnail': { blob: BYTES }, 'PUT /api/attachments/i1/thumbnail': { json: replyOf(null, { ids: ['i1', 'i2'], structure_version: 9 }) } });
    const read = await imageApi.thumbnail('i1');
    // Bytes, not a JSON read: the reply is given as the file it is, asked as an image.
    expect([typeof read.size, typeof read.arrayBuffer, sent[0]?.headers.get('Accept')]).toEqual(['number', 'function', 'image/jpeg']);
    const reply = await imageApi.writeThumbnail('i1', BYTES);
    expect([reply.map, reply.ids, reply.structure_version]).toEqual([null, ['i1', 'i2'], 9]);
    expect(callsTo(sent, 'PUT', '/api/attachments/i1/thumbnail')[0]?.body).toBe(BYTES);
  });

  it('an image without thumbnail refuses the reading, which the strip answers by the whole image', async () => {
    fakeApi({ 'GET /api/attachments/i1/thumbnail': { refused: 404, code: 'INTROUVABLE' } });
    await expect(imageApi.thumbnail('i1')).rejects.toMatchObject({ code: 'INTROUVABLE' });
  });
});
