// reconnect.test.ts
// An end of a flow moved to another step (ADR 119, contract B): one call with the end, the step and the version of the flow; nothing for the same step, a loop or a duplicate; the map of the reply drawn, the route said automatic again, the share said cleared; a refusal shows the message of the host.

import { i18next } from '../../../../shared/i18n/i18n.ts';
import { editorOf } from '../../../../test/editorStore.ts';
import { callsTo, fakeApi } from '../../../../test/fakeApi.ts';
import { flowOf, replyOf, sampleMap } from '../../../../test/maps.ts';
import { reconnectFlow } from './flows.ts';

/** The sample map, its flow f1 replaced by the one given. */
const withF1 = (overrides: Parameters<typeof flowOf>[3], source = 's1', target = 's2') =>
  sampleMap({ flows: sampleMap().flows.map((flow) => (flow.id === 'f1' ? flowOf('f1', source, target, overrides) : flow)) });

beforeEach(async () => {
  await i18next.changeLanguage('fr');
});

describe('an end of a flow moved to another step (ADR 119)', () => {
  it('sends the end and the step with the version of the flow', async () => {
    const sent = fakeApi({ 'POST /api/flows/f1/reconnect': { json: replyOf(withF1({ version: 3 }, 's1', 's3')) } });
    const { editor } = await editorOf(withF1({ version: 2 }));
    await reconnectFlow(editor, 'f1', 'target', 's3');
    expect(callsTo(sent, 'POST', '/api/flows/f1/reconnect').map((call) => [call.body, call.headers.get('If-Match')]))
      .toEqual([[{ end: 'target', step_id: 's3' }, '"2"']]);
  });

  it('sends nothing for the same step, a loop or a duplicate, nor for a flow gone', async () => {
    const sent = fakeApi({});
    const { editor, notes } = await editorOf(sampleMap());
    await reconnectFlow(editor, 'f1', 'target', 's2');
    await reconnectFlow(editor, 'f1', 'target', 's1');
    await reconnectFlow(editor, 'f3', 'target', 's2');
    await reconnectFlow(editor, 'f4', 'source', 's1');
    await reconnectFlow(editor, 'gone', 'target', 's3');
    expect(sent).toEqual([]);
    expect(notes).toEqual([]);
  });

  it('draws the map of the reply and says the route is automatic again', async () => {
    fakeApi({ 'POST /api/flows/f1/reconnect': { json: replyOf(withF1({ version: 2 }, 's1', 's3')) } });
    const { editor, notes } = await editorOf(withF1({ route: { source_side: 'top', target_side: 'left', via: null } }));
    await reconnectFlow(editor, 'f1', 'target', 's3');
    const flow = editor.store.getState().map?.flows.find((item) => item.id === 'f1');
    expect([flow?.target_step_id, flow?.version, flow?.route ?? null]).toEqual(['s3', 2, null]);
    expect(notes).toEqual([[i18next.t('map.reconnect.done'), 'success']]);
    expect(notes[0]?.[0]).toBe('Flèche rebranchée. Son tracé est redevenu automatique.');
  });

  it('says the share is cleared when the departure moves, and nothing when the host changed nothing', async () => {
    fakeApi({
      'POST /api/flows/f1/reconnect': { json: replyOf(withF1({ version: 2, share_percent: null }, 's4', 's2')) },
      'POST /api/flows/f2/reconnect': { json: replyOf(sampleMap(), { operation_id: null }) },
    });
    const { editor, notes } = await editorOf(withF1({ share_percent: 60 }));
    await reconnectFlow(editor, 'f1', 'source', 's4');
    expect(notes).toEqual([[i18next.t('map.reconnect.done_share'), 'success']]);
    expect(notes[0]?.[0]).toBe('Flèche rebranchée. Tracé automatique, part des dossiers effacée.');
    await reconnectFlow(editor, 'f2', 'target', 's4');
    expect(notes).toHaveLength(1);
  });

  it('a refusal shows the message of the host and writes nothing', async () => {
    const sent = fakeApi({ 'POST /api/flows/f1/reconnect': { refused: 409, code: 'LIEN_DOUBLON', message: 'Ces deux étapes sont déjà reliées.' } });
    const { editor, notes } = await editorOf(sampleMap());
    await reconnectFlow(editor, 'f1', 'target', 's3');
    expect(callsTo(sent, 'POST', '/api/flows/f1/reconnect')).toHaveLength(1);
    expect(notes).toEqual([['Ces deux étapes sont déjà reliées.', 'error']]);
    expect(editor.store.getState().map?.flows.find((item) => item.id === 'f1')?.target_step_id).toBe('s2');
  });
});
