// useSharing.ts
// The shared file of the page (ADR 129 points 13 to 15): its gestures on the ports of the browser, and what the shell follows: the project shown, « modified » read again when its structure version moves, when the writes waiting are sent and when the window takes the focus back; the flags of the files behind kept when the page is left (audit FIAB-02).

import { useEffect } from 'react';
import { api } from '../../../api/client.ts';
import { onWritten } from '../../../api/request.ts';
import { navigate, paths } from '../../../app/router.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { localizedName } from '../../../shared/i18n/localizedName.ts';
import { languageShownOf, openProject } from '../../../shared/state/openProject.ts';
import { formsUnsaved, sendPendingWrites, subscribeWrites, writesWaiting } from '../../../shared/state/pendingWrites.ts';
import { notify } from '../../../shared/ui/toasts.ts';
import { fileAccess } from './fileAccess.ts';
import { linkStore } from './linkStore.ts';
import { peers } from './peers.ts';
import { browserLock } from './save.ts';
import { sharingApi } from './sharingApi.ts';
import { Sharing, sharingBusy, type SharedProject } from './sharingGestures.ts';

/** Whether the shared file is offered: the desktop mode, in a browser that has both pickers (ADR 129 point 15). */
export const sharingOffered = (desktop: boolean): boolean => desktop && fileAccess.available();

/** The shared file of the page, on the ports of the browser and the host. */
export const sharing = new Sharing(
  { files: fileAccess, links: linkStore, api: sharingApi, now: () => new Date(), sendPendingWrites, formsUnsaved, lock: browserLock },
  {
    notify,
    openMap: (mapId) => {
      navigate(paths.map(mapId));
    },
    retentionDays: async () => (await api.get('/api/trash')).retention_days,
  },
  peers,
);

/**
 * The writes of a map that the shared file carries and that leave the map shown as it is, so that its structure version
 * never tells them: a sheet validated and its clarification, a comment of presentation, the status of a pain point of
 * the action plan (audit I-04, recheck of 12 h 15). Every other write of a map moves the version of the map shown, which
 * already reads « modified » again: listing it here would ask the host twice.
 */
const BESIDE_THE_MAP = ['/sheet/validate', '/sheet/clarification', '/presentation-comment', '/presentation-comments', '/pain-points/{painPointId}/status'];

/**
 * A write of the project made outside its maps, which moves its structure version on without the map shown telling it
 * (the rule set, a milestone, the properties, the glossary, the translations): « modified » is read again (audit I-04).
 * The reads of the shared file itself (previews, export) are none.
 */
const writesProject = (route: string): boolean =>
  (route.startsWith('/api/projects/{id}/') && !route.endsWith('/preview') && !route.endsWith('/export')) || route.endsWith('/translations')
  || BESIDE_THE_MAP.some((end) => route.endsWith(end));

/**
 * Follows the page for a shared file: the project shown (each move of its structure version reads « modified » again),
 * the writes waiting once they are all sent, a write of the project outside its maps, the focus taken back, and the codes
 * the other tabs of the browser tell once they brought a file up to date (read again, second reading of FIAB-02). Neither
 * a return to the home page (D2) nor the page left lifts a flag of a file behind: a tab closed has not brought its file up
 * to date, and the declarations of the tab hand it over to the host (audit FIAB-02). Gives the end of it.
 */
export function followPage(target: Sharing): () => void {
  let shown: string | null = null;
  const onProject = () => {
    const project = openProject.getState().project;
    const key = project === null ? null : `${project.id}:${String(project.structureVersion ?? '')}`;
    if (key === shown) return;
    shown = key;
    void target.follow(project === null ? null : { id: project.id, code: project.code });
  };
  let waiting = writesWaiting();
  const onWrites = () => {
    const now = writesWaiting();
    if (waiting && !now) void target.refresh();
    waiting = now;
  };
  const onFocus = () => {
    void target.refresh();
  };
  const unsubscribeProject = openProject.subscribe(onProject);
  const unsubscribeWrites = subscribeWrites(onWrites);
  const unsubscribeWritten = onWritten((route) => {
    if (writesProject(route)) void target.refresh();
  });
  window.addEventListener('focus', onFocus);
  const unsubscribePeers = target.followPeers();
  onProject();
  return () => {
    unsubscribeProject();
    unsubscribeWrites();
    unsubscribeWritten();
    window.removeEventListener('focus', onFocus);
    unsubscribePeers();
  };
}

/** The project of the screen, as the editor of its map declares it: its name is the one of its root map in the language shown (the file suggested). */
function shownProject(): SharedProject | null {
  const project = openProject.getState().project;
  if (project === null) return null;
  const root = project.breadcrumb[0];
  const name = root === undefined ? project.code
    : localizedName({ name: root.name, source_language: root.sourceLanguage, name_translations: root.translations }, languageShownOf(project.id, i18next.language));
  return { id: project.id, code: project.code, name };
}

/**
 * Ctrl+S on a shared file: false when the project of the screen is not linked to its file (the shell then says what is
 * saved anyway); else its save, on that project, left alone while a gesture of the shared file runs or a dialog of it is
 * shown, and held while another modal element holds the keys (`held`: the presentation, a dialog, the guided tour), the
 * person told: nothing starts beneath it, and the file stays « modified » until a Ctrl+S once it is closed (audit I-02, I-06).
 */
export function saveShown(target: Sharing, held = false): boolean {
  const project = shownProject();
  if (project === null || !target.linkedShown(project.id)) return false;
  if (sharingBusy()) return true;
  if (held) notify(i18next.t('sharing.save_held'));
  else void target.save(project);
  return true;
}

/** The shell follows the page for the shared file in desktop mode, in a browser that offers it. */
export function useSharing(desktop: boolean): void {
  useEffect(() => (sharingOffered(desktop) ? followPage(sharing) : undefined), [desktop]);
}
