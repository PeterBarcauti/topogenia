// desktopWrites.ts
// The tab of the desktop mode tells its host whether it still has writes to send, whether a form is changed and not validated, and whether a linked project is not saved in its shared file (`POST /api/desktop/writes`), one declaration at a time, the page left included, so that « Quit » by the icon near the clock waits for the writes and asks at once for the form (ADR 115, R11); the page left hands each shared file still behind over to the host under the code of its project, until a tab lifts it (audit FIAB-02).

import { api, type Schema } from '../api/client.ts';
import { behindProjects, filesBehind, formsUnsaved, subscribeWrites, writesWaiting } from '../shared/state/pendingWrites.ts';

/** What the tab says: writes that will leave by themselves, a form that will never leave by itself, a shared file behind (ADR 129 point 14). */
interface Declared {
  readonly waiting: boolean;
  readonly unsaved: boolean;
  readonly behind: boolean;
}

const NOTHING: Declared = { waiting: false, unsaved: false, behind: false };
const BEHIND: Declared = { ...NOTHING, behind: true };

const same = (one: Declared, other: Declared) => one.waiting === other.waiting && one.unsaved === other.unsaved && one.behind === other.behind;

/**
 * The name under which the host keeps the shared file of a project behind once the tab that saw it is left (audit
 * FIAB-02): its code (three to six capital letters) after `file-`, never the name of a tab (`crypto.randomUUID()` writes no
 * capital letter). The fact belongs to the project, not to a tab: any tab that brings the file up to date lifts it.
 */
const fileKey = (code: string): string => `file-${code}`;

/** Declares a state to the host under a name; a refusal or a failure is kept silent (the icon then stops at once, as before). */
function declare(name: string, state: Declared, keepalive: boolean): Promise<void> {
  const body: Schema<'DesktopWritesBody'> = {
    tab: name, waiting: state.waiting, ...(state.unsaved ? { unsaved: true } : {}), ...(state.behind ? { behind: true } : {}),
  };
  return api.post('/api/desktop/writes', { body, keepalive }).then(() => undefined, () => undefined);
}

/**
 * Declares to the host of the desktop mode, under the name of the tab (letters, digits and dashes), each change of
 * {@link writesWaiting}, of {@link formsUnsaved} and of {@link filesBehind}: one declaration at a time, the next once the one before is answered
 * and only when it says something new; `unsaved` and `behind` are sent only when they hold (absent, the host reads false).
 * A project that leaves {@link behindProjects} while the page is shown was saved in its file, reloaded or unlinked: the
 * name of its file ({@link fileKey}) is lifted too, in case a tab left had handed it over. The page left lifts the
 * declaration of the tab at once, with `keepalive`, and hands each project still behind over under the name of its file,
 * so that the icon still asks; nothing more is declared until the page is shown again. The function returned ends it and
 * lifts what the tab declared. Never started in server mode.
 */
export function declareWrites(tab: string = crypto.randomUUID()): () => void {
  /** What the host was last told under the name of the tab, or is being told. */
  let declared = NOTHING;
  /** The projects behind as last read, and those lifted since whose file is still to be lifted on the host. */
  let known = behindProjects();
  const lifted = new Set<string>();
  let sending = false;
  let hidden = false;
  let ended = false;
  const wanted = (): Declared => (ended ? NOTHING : { waiting: writesWaiting(), unsaved: formsUnsaved(), behind: filesBehind() });
  const note = () => {
    const now = behindProjects();
    for (const code of known) if (!now.includes(code)) lifted.add(code);
    for (const code of now) lifted.delete(code);
    known = now;
  };
  // The state of the tab first, then the files of the projects lifted, one at a time.
  const follow = async () => {
    if (sending) return;
    sending = true;
    try {
      while (!hidden) {
        const next = wanted();
        const [code] = lifted;
        if (!same(next, declared)) {
          declared = next;
          await declare(tab, next, false);
        } else if (code === undefined) {
          break;
        } else {
          lifted.delete(code);
          await declare(fileKey(code), NOTHING, false);
        }
      }
    } finally {
      sending = false;
    }
  };
  const run = () => {
    note();
    void follow();
  };
  const leave = () => {
    hidden = true;
    note();
    if (!same(declared, NOTHING)) void declare(tab, NOTHING, true);
    declared = NOTHING;
    for (const code of lifted) void declare(fileKey(code), NOTHING, true);
    lifted.clear();
    for (const code of known) void declare(fileKey(code), BEHIND, true);
  };
  const show = () => {
    hidden = false;
    run();
  };
  const unsubscribe = subscribeWrites(run);
  window.addEventListener('pagehide', leave);
  window.addEventListener('pageshow', show);
  run();
  return () => {
    ended = true;
    unsubscribe();
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('pageshow', show);
    run();
  };
}
