// peers.test.ts
// The other tabs of this browser on the shared file (second reading of audit FIAB-02): a code told on the channel of the browser is heard by another page, a message that is not a code is not, the end stops the hearing, and a browser without the channel tells nothing and never throws.

import { createPeers } from './peers.ts';

describe('the other tabs of this browser (second reading of audit FIAB-02)', () => {
  it('a code told by one tab is heard by another, a message that is not a code is not, and the end stops the hearing', async () => {
    const heard: string[] = [];
    const stop = createPeers().listen((code) => heard.push(code));
    const stranger = new BroadcastChannel('shared-files');
    stranger.postMessage('conges');
    stranger.postMessage(42);
    stranger.close();
    const other = createPeers();
    other.tell('CONGES');
    await vi.waitFor(() => {
      expect(heard).toEqual(['CONGES']);
    });
    stop();
    other.tell('ESSAI');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(heard).toEqual(['CONGES']);
  });

  it('a browser without the channel, or whose channel throws, tells nothing and never throws', () => {
    expect(() => {
      createPeers(() => null).tell('CONGES');
    }).not.toThrow();
    createPeers(() => null).listen(() => undefined)();
    const close = vi.fn();
    const failing = { postMessage: () => { throw new Error('closed'); }, close } as unknown as BroadcastChannel;
    expect(() => {
      createPeers(() => failing).tell('CONGES');
    }).not.toThrow();
    expect(close).toHaveBeenCalledOnce();
  });
});
