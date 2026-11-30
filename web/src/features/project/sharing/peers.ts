// peers.ts
// The other tabs of this browser on the shared file (second reading of audit FIAB-02): a tab that saves a project in its file, reloads it or unlinks it tells its code to the other pages of the origin, which read their own flag of the file behind again; one channel of the browser, a code of three to six capital letters and nothing else, nothing kept; a browser without the channel tells nothing.

import { PROJECT_CODE } from '../files/pmapText.ts';

/** The other tabs of this browser: a code told to them, the codes they tell heard; the end of the hearing given. */
export interface SharingPeers {
  readonly tell: (code: string) => void;
  readonly listen: (heard: (code: string) => void) => () => void;
}

/** No other tab: nothing told, nothing heard. */
export const NO_PEERS: SharingPeers = { tell: () => undefined, listen: () => () => undefined };

const CHANNEL = 'shared-files';

/** The channel of the browser at the origin of the application, or null where there is none or opening it throws. */
function browserChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  } catch {
    return null;
  }
}

/**
 * The other tabs, on a channel opened for each code told and for each hearing (the browser's by default). A message that
 * is not a code is ignored; a channel that fails tells nothing and never throws.
 */
export function createPeers(open: () => BroadcastChannel | null = browserChannel): SharingPeers {
  return {
    tell(code) {
      const channel = open();
      if (channel === null) return;
      try {
        channel.postMessage(code);
      } catch {
        // Nothing told: the other tabs keep their flag, as before.
      } finally {
        channel.close();
      }
    },
    listen(heard) {
      const channel = open();
      if (channel === null) return () => undefined;
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (typeof event.data === 'string' && PROJECT_CODE.test(event.data)) heard(event.data);
      };
      return () => {
        channel.close();
      };
    },
  };
}

/** The other tabs of this browser. */
export const peers: SharingPeers = createPeers();
