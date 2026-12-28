// sharingGestures.ts
// The gestures of the shared file as the person makes them (ADR 129 points 5 to 12): « Save », « Save as… », « Open a shared project… », reload, relink, unlink and the buttons of their dialogs; each gesture given the project it acts on, read from the screen when it is made, each dialog kept on the project it was opened for and closed when the screen leaves it; each outcome of save.ts and open.ts shown as a dialog or a notification, the link of the project shown and the flag of the file behind kept in step, the other tabs of the browser told of a file brought up to date and the flag read again when they tell it (second reading of FIAB-02).

import { createStore } from 'zustand/vanilla';
import { messageOf } from '../../../shared/i18n/errorMessage.ts';
import { i18next } from '../../../shared/i18n/i18n.ts';
import { trackFileBehind } from '../../../shared/state/pendingWrites.ts';
import type { Notifier } from '../../../shared/ui/toasts.ts';
import type { Refusal } from './decisions.ts';
import type { FilePreview, Link } from './model.ts';
import { changedElsewhere, importAndLink, openShared, reload, relink, replaceFromFile, unlink, type FileRead, type OpenResult, type PendingReplacement, type ReloadResult } from './open.ts';
import { NO_PEERS, type SharingPeers } from './peers.ts';
import { save, saveAs, type SaveAsResult, type SaveDeps, type SaveResult } from './save.ts';
import type { SharingActions } from './SharingDialogs.tsx';
import { closeSharing, runSharing, sharingStore, showSharing, type SharingDialog } from './sharingStore.ts';

/** What the gestures show and where they lead: the notifications, the map opened, the days the trash keeps a project. */
export interface SharingUi {
  readonly notify: Notifier;
  readonly openMap: (mapId: string) => void;
  readonly retentionDays: () => Promise<number>;
}

/** A project of the shared file: its identifier, its code (the key of its link) and its name in the language shown (the file suggested). */
export interface SharedProject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** The project shown and its link, as the page follows it (ADR 129 point 13). */
export interface SharedFileState {
  readonly project: SharedProject | null;
  /** Its link, when it is linked to a file; null otherwise. */
  readonly link: Link | null;
  /** The structure version of the project is no longer the one of the link: the file is behind. */
  readonly modified: boolean;
  /** The stamp of the file is no longer the one of the link: a hint, the hash decides at the next gesture. */
  readonly changedElsewhere: boolean;
}

/**
 * What a gesture acts on, fixed when it is made and kept by the dialog it opens: the project (none for a file not yet
 * imported), its link then (a link of another project of its code is none, E8), the project the screen showed, and the
 * turn of the gesture, which a change of screen ends.
 */
interface Subject {
  readonly project: SharedProject | null;
  readonly link: Link | null;
  /** The identifier of the project shown when the gesture was made; null on a screen without a map. */
  readonly screen: string | null;
  readonly turn: number;
}

const NONE: SharedFileState = { project: null, link: null, modified: false, changedElsewhere: false };
const DEFAULT_RETENTION_DAYS = 30;
const t = (key: string, values?: Record<string, unknown>): string => i18next.t(key, values);

/** Whether a Ctrl+S is to be left alone: a gesture of the shared file runs, or one of its dialogs is shown. */
export const sharingBusy = (): boolean => sharingStore.getState().busy || sharingStore.getState().dialog !== null;

/** The shared file of a page: the state of the project shown, its gestures, the buttons of its dialogs, the flags of the files behind. */
export class Sharing {
  readonly state = createStore<SharedFileState>()(() => NONE);
  readonly actions: SharingActions;
  /** The flags of the files behind, by project code: raised while modified, lifted only by a save, a reload, « Unlink » or the link gone; kept when the page is left (audit FIAB-02). */
  private readonly behind = new Map<string, () => void>();
  /** The turn of the last gesture or change of screen: an answer of an older turn shows no dialog. */
  private turn = 0;
  /** The number of the last reading of the status: a reading begun before a newer one, or before a gesture, writes nothing (review, minor 7). */
  private reading = 0;
  /** What the dialog shown acts on: fixed by the gesture that opened it, dropped when the screen leaves its project. */
  private subject: Subject = { project: null, link: null, screen: null, turn: 0 };
  /** The replacement read and previewed, until it is confirmed. */
  private pending: PendingReplacement | null = null;
  /** The file read to open as a new project, until it is confirmed. */
  private opening: { read: FileRead; preview: FilePreview } | null = null;
  /** The gesture that waits for the permission, run again within the click that asks it. */
  private retry: (() => Promise<void>) | null = null;

  constructor(private readonly deps: SaveDeps, private readonly ui: SharingUi, private readonly peers: SharingPeers = NO_PEERS) {
    this.actions = {
      saveAs: () => void this.fromDialog((subject) => this.saveAsOf(subject)),
      reload: () => void this.fromDialog((subject) => this.reloadOf(subject)),
      confirmReload: () => void this.fromDialog((subject) => this.confirmReplacement(subject)),
      confirmLinkReplace: () => void this.fromDialog((subject) => this.confirmReplacement(subject)),
      confirmOpen: () => void this.fromDialog((subject) => this.confirmOpen(subject)),
      unlink: () => void this.fromDialog((subject) => this.unlinkOf(subject)),
      askPermission: () => {
        // The click on the button is the gesture of the person: the gesture that needed the permission runs again in it, on its project.
        // Its link read again first, as every button of a dialog does (R4): moved meanwhile, nothing runs and it is said.
        const again = this.retry;
        const subject = this.subject;
        this.retry = null;
        closeSharing();
        if (again === null) return;
        void this.linkHeld(subject).then(async (held) => {
          if (held) await again();
          else this.linkMoved(subject);
        }, () => { this.linkMoved(subject); });
      },
    };
  }

  /** The project shown, or none on a screen without a map: its link and « modified » read again; the flags stay (D2); a dialog of another project closed. */
  async follow(project: Pick<SharedProject, 'id' | 'code'> | null): Promise<void> {
    const screen = project?.id ?? null;
    if (screen !== this.subject.screen) this.drop(screen);
    if (project === null) {
      this.state.setState(NONE);
      return;
    }
    if (this.state.getState().project?.id !== project.id) this.state.setState({ ...NONE, project: { ...project, name: '' } });
    await this.refresh();
  }

  /** « Modified » read again from the host, the flag raised while it holds, then « changed elsewhere » by the stamp of the file. */
  async refresh(): Promise<void> {
    const shown = this.state.getState().project;
    if (shown === null) return;
    this.reading += 1;
    const reading = this.reading;
    try {
      const kept = await this.deps.links.get(shown.code);
      const link = kept !== null && kept.projectId === shown.id ? kept : null;
      // A project linked to no file, or whose link is gone (replaced by a package: a new identifier under its code, audit
      // I-11), has no file behind: nothing is asked of the host (the gestures read its name from the breadcrumb).
      if (link === null) {
        if (reading !== this.reading || this.state.getState().project?.id !== shown.id) return;
        this.state.setState({ project: shown, link: null, modified: false, changedElsewhere: false });
        this.lift(shown.code);
        return;
      }
      const { name, structureVersion } = await this.deps.api.project(shown.id);
      if (reading !== this.reading || this.state.getState().project?.id !== shown.id) return;
      const modified = structureVersion !== link.structureVersion;
      this.state.setState({ project: { ...shown, name }, link, modified, changedElsewhere: this.state.getState().changedElsewhere });
      if (modified) this.raise(link.code);
      const elsewhere = await changedElsewhere(this.deps, link);
      if (reading === this.reading && this.state.getState().link === link) this.state.setState({ changedElsewhere: elsewhere });
    } catch {
      // The status is a hint: a project that cannot be read now says nothing, the next gesture decides.
    }
  }

  /** Whether the project of this identifier is the one the page follows, linked to its file (a link of another project of its code is none, E8). */
  linkedShown(projectId: string): boolean {
    const { project, link } = this.state.getState();
    return link !== null && project?.id === projectId && link.projectId === projectId;
  }

  /** « Save in the shared file » (Ctrl+S) of a project, the one of the screen. */
  save = (project: SharedProject): Promise<void> => this.begin(project, async (subject) => {
    if (subject.link === null) {
      this.ui.notify(t('app.autosaved'));
      return;
    }
    const { link } = subject;
    await this.afterSave(await save(this.deps, link, project.id), { ...subject, project, link });
  });

  /** « Save as… » of a project, the one of the screen. */
  saveAs = (project: SharedProject): Promise<void> => this.begin(project, (subject) => this.saveAsOf(subject));

  /** « Open a shared project… », from the home page (no project) or from the File menu of a map (its project). */
  open = (shown: SharedProject | null): Promise<void> => this.begin(shown, async (subject) => {
    await this.afterOpen(await openShared(this.deps), subject);
  });

  /** « Reload the version of the file » of a linked project, the one of the screen. */
  reload = (project: SharedProject): Promise<void> => this.begin(project, (subject) => this.reloadOf(subject));

  /** « Link to a file… » of a project not linked: compared, linked when they hold the same content (E9). */
  relink = (project: SharedProject): Promise<void> => this.begin(project, async (subject) => {
    const result = await relink(this.deps, project.id);
    if (result.kind === 'linked_same') {
      this.ui.notify(t('sharing.linked_same', { file: result.fileName }), 'success');
      await this.refresh();
    } else if (result.kind === 'differs') {
      this.pending = result.pending;
      this.show(subject, { kind: 'differs', fileName: result.pending.read.handle.name });
    } else if (result.kind === 'refuse_languages' || result.kind === 'other_project') this.showRefusal(subject, result, project.code, false);
    else if (result.kind === 'writes_not_sent') this.ui.notify(t('sharing.writes_not_sent'), 'error');
    else if (result.kind === 'fault') this.show(subject, { kind: 'fault', fault: result.fault });
  });

  /** « Unlink from the file » of a project, the one of the screen: the link removed, the flag lifted, nothing else (E10). */
  unlink = (project: SharedProject): Promise<void> => this.begin(project, (subject) => this.unlinkOf(subject));

  /** Every flag of a file behind lifted, for a follow that ends without a gesture (the tests); never on the page left, which brings no file up to date (audit FIAB-02). */
  leave(): void {
    for (const code of [...this.behind.keys()]) this.lift(code);
  }

  /** Hears the codes the other tabs of this browser tell: each read again by {@link recheck}. Gives the end of it. */
  followPeers(): () => void {
    return this.peers.listen((code) => {
      void this.recheck(code);
    });
  }

  /**
   * Another tab saved, reloaded or unlinked the project of a code (second reading of FIAB-02): the flag this tab holds for
   * it is read again as {@link refresh} reads it, and lifted once its file is no longer behind; a reading of the status
   * or a gesture begun meanwhile (a change made here) keeps it. A reading that fails keeps it too: the question asked
   * once more loses nothing.
   */
  async recheck(code: string): Promise<void> {
    if (!this.behind.has(code)) return;
    const reading = this.reading;
    try {
      const link = await this.deps.links.get(code);
      const live = link === null ? null : await this.deps.api.projectByCode(code);
      const behind = link !== null && live?.id === link.projectId
        && (await this.deps.api.project(link.projectId)).structureVersion !== link.structureVersion;
      if (!behind && reading === this.reading) this.lift(code);
    } catch {
      // The flag stays.
    }
  }

  private raise(code: string): void {
    if (!this.behind.has(code)) this.behind.set(code, trackFileBehind(code));
  }

  private lift(code: string): void {
    this.behind.get(code)?.();
    this.behind.delete(code);
  }

  /** The file of a code brought up to date, reloaded or unlinked here: the flag lifted, the other tabs told (second reading of FIAB-02). */
  private caughtUp(code: string): void {
    this.lift(code);
    this.peers.tell(code);
  }

  /** The screen left the project of the gesture or of the dialog shown: the dialog closed, what it held forgotten, the answers of its turn shown no more. */
  private drop(screen: string | null): void {
    this.turn += 1;
    this.subject = { project: null, link: null, screen, turn: this.turn };
    this.pending = null;
    this.opening = null;
    this.retry = null;
    if (sharingStore.getState().dialog !== null) closeSharing();
  }

  /** The link of a project: the one the page holds when it follows that project, else the one kept for its code, if it is its own. */
  private async linkOf(project: SharedProject): Promise<Link | null> {
    const shown = this.state.getState();
    if (shown.project?.id === project.id) return shown.link !== null && shown.link.projectId === project.id ? shown.link : null;
    const kept = await this.deps.links.get(project.code);
    return kept !== null && kept.projectId === project.id ? kept : null;
  }

  /** Whether the project of a gesture is the one shown, modified: the refusals then offer « Save as… ». */
  private changedHere(subject: Subject): boolean {
    const { project, modified } = this.state.getState();
    return subject.project !== null && project?.id === subject.project.id && modified;
  }

  /** A gesture of the menu, of a key or of a button of a page: a new turn, on the project given and its link now. */
  private begin(project: SharedProject | null, gesture: (subject: Subject) => Promise<void>): Promise<void> {
    return this.guarded(async () => {
      this.turn += 1;
      const subject: Subject = { project, link: null, screen: this.state.getState().project?.id ?? null, turn: this.turn };
      this.subject = subject;
      this.pending = null;
      this.opening = null;
      this.retry = null;
      if (project === null) return subject;
      const held = { ...subject, link: await this.linkOf(project) };
      if (this.subject === subject) this.subject = held;
      return held;
    }, gesture);
  }

  /**
   * A button of the dialog shown: on the project the dialog was opened for, while its link is still the one the dialog
   * spoke of; a link moved meanwhile (another tab, another gesture) closes the dialog, says so and does nothing.
   */
  private fromDialog(gesture: (subject: Subject) => Promise<void>): Promise<void> {
    return this.guarded(() => Promise.resolve(this.subject), async (subject) => {
      if (await this.linkHeld(subject)) return gesture(subject);
      this.linkMoved(subject);
      return undefined;
    });
  }

  /** The link of the project of a dialog moved since it opened: the dialog closed, what it held forgotten, the person told. */
  private linkMoved(subject: Subject): void {
    this.drop(subject.screen);
    this.ui.notify(t('sharing.link_moved', { code: subject.project?.code ?? '' }), 'error');
  }

  /** Whether the link kept for the project of a dialog is still the one it was opened on: same project, same file, same exchange. */
  private async linkHeld(subject: Subject): Promise<boolean> {
    const { project, link } = subject;
    if (project === null || link === null) return true;
    const kept = await this.deps.links.get(project.code);
    return kept !== null && kept.projectId === link.projectId && kept.fileName === link.fileName && kept.contentSha256 === link.contentSha256
      && kept.exchangedAt === link.exchangedAt;
  }

  /** A gesture run as one (Ctrl+S ignored meanwhile); a failure of the host shown with its message and that nothing was written. */
  private guarded(start: () => Promise<Subject>, gesture: (subject: Subject) => Promise<void>): Promise<void> {
    return runSharing(async () => {
      // A reading of the status begun before the gesture would write what the gesture changes: it writes nothing (minor 7).
      this.reading += 1;
      let subject = this.subject;
      try {
        subject = await start();
        await gesture(subject);
      } catch (error) {
        this.show(subject, { kind: 'host_refused', message: messageOf(error), offerSaveAs: this.changedHere(subject) });
      }
    });
  }

  /** A dialog of a gesture, shown while the screen is still the one of its turn; else the person is told the gesture did not go to its end. */
  private show(subject: Subject, dialog: SharingDialog): void {
    if (subject.turn === this.turn) showSharing(dialog);
    else if (subject.project === null) this.ui.notify(t('sharing.screen_changed_none'), 'error');
    else this.ui.notify(t('sharing.screen_changed', { code: subject.project.code }), 'error');
  }

  private showRefusal(subject: Subject, refusal: Refusal, code: string, localChanged: boolean): void {
    this.show(subject, refusal.kind === 'refuse_languages'
      ? { kind: 'refuse_languages', languages: refusal.languages, offerSaveAs: localChanged }
      : { kind: 'other_project', fileCode: refusal.fileCode, code, offerSaveAs: localChanged });
  }

  /** The subject of a dialog moved to the project of a file opened, with its link; kept as the one of the dialog while its turn lasts. */
  private async ofFile(subject: Subject, pending: PendingReplacement, link?: Link): Promise<Subject> {
    const { name } = await this.deps.api.project(pending.projectId);
    const project: SharedProject = { id: pending.projectId, code: pending.code, name };
    const moved: Subject = { ...subject, project, link: link ?? (await this.linkOf(project)) };
    if (subject.turn === this.turn) this.subject = moved;
    return moved;
  }

  private async saveAsOf(subject: Subject): Promise<void> {
    const { project } = subject;
    if (project === null) return;
    await this.afterSaveAs(await saveAs(this.deps, project), { ...subject, project });
  }

  /** The reload of a subject: the replacement already read shown again, else the file of its link read and previewed. */
  private async reloadOf(subject: Subject): Promise<void> {
    if (this.pending !== null) return this.showPending(subject, this.pending, undefined);
    if (subject.link === null) return undefined;
    return this.afterReload(await reload(this.deps, subject.link), subject, subject.link);
  }

  private async unlinkOf(subject: Subject): Promise<void> {
    const { project } = subject;
    if (project === null) return;
    const result = subject.link === null ? null : await unlink(this.deps, project.code);
    this.caughtUp(project.code);
    closeSharing();
    if (result?.kind === 'unlinked') this.ui.notify(t('sharing.unlinked', { file: result.fileName }), 'success');
    await this.refresh();
  }

  /**
   * A save done, or nothing to save (`linkKept` null): said, the flag of its project lifted (its file has its version), the
   * status read again; said with the code of its project when the screen shows another one since (`here` false, R4).
   */
  private async saved(fileName: string, formNotInFile: boolean, linkKept: boolean | null, code: string, here: boolean): Promise<void> {
    this.caughtUp(code);
    if (linkKept === null) this.ui.notify(here ? t('sharing.nothing_to_save', { file: fileName }) : t('sharing.nothing_to_save_not_shown', { code, file: fileName }));
    else this.ui.notify(here ? t('sharing.saved', { file: fileName }) : t('sharing.saved_not_shown', { code, file: fileName }), 'success');
    if (formNotInFile) this.ui.notify(t('sharing.form_not_in_file'));
    if (linkKept === false) this.ui.notify(t('sharing.link_not_kept', { file: fileName }), 'error');
    await this.refresh();
  }

  private async afterSave(result: SaveResult, subject: Subject & { readonly project: SharedProject; readonly link: Link }): Promise<void> {
    const { link, project } = subject;
    switch (result.kind) {
      case 'saved':
        return this.saved(result.fileName, result.formNotInFile, result.linkKept, link.code, subject.turn === this.turn);
      case 'nothing':
        return this.saved(result.fileName, result.formNotInFile, null, link.code, subject.turn === this.turn);
      case 'offer_reload':
        this.show(subject, { kind: 'changed_elsewhere', fileName: result.fileName });
        return;
      case 'conflict':
        this.show(subject, { kind: 'conflict', fileName: result.fileName });
        return;
      case 'refuse_languages':
      case 'other_project':
        this.showRefusal(subject, result, link.code, result.localChanged);
        return;
      case 'busy_other_tab':
        this.show(subject, { kind: 'busy_other_tab' });
        return;
      case 'ask_permission':
        this.retry = () => this.save(project);
        this.show(subject, { kind: 'permission', fileName: result.fileName });
        return;
      case 'reloaded_elsewhere':
        this.ui.notify(t('sharing.reloaded_elsewhere'), 'error');
        return;
      case 'writes_not_sent':
        this.ui.notify(t('sharing.writes_not_sent'), 'error');
        return;
      case 'not_linked':
        this.ui.notify(t('app.autosaved'));
        return this.refresh();
      case 'fault':
        this.show(subject, { kind: 'fault', fault: result.fault });
        return;
    }
  }

  /** The outcome of « Save as… »: done, the dialog it was asked from is closed with what it held (its project has a new file now). */
  private async afterSaveAs(result: SaveAsResult, subject: Subject & { readonly project: SharedProject }): Promise<void> {
    if (result.kind === 'saved') {
      const here = subject.turn === this.turn;
      if (here) this.drop(subject.screen);
      await this.saved(result.fileName, result.formNotInFile, result.linkKept, subject.project.code, here);
    }
    else if (result.kind === 'busy_other_tab') this.show(subject, { kind: 'busy_other_tab' });
    else if (result.kind === 'writes_not_sent') this.ui.notify(t('sharing.writes_not_sent'), 'error');
    else if (result.kind === 'fault') this.show(subject, { kind: 'fault', fault: result.fault });
  }

  private async afterOpen(result: OpenResult, subject: Subject): Promise<void> {
    switch (result.kind) {
      case 'cancelled':
        return undefined;
      case 'refuse_languages':
        this.show(subject, { kind: 'refuse_languages', languages: result.languages, offerSaveAs: false });
        return;
      case 'import_and_link':
        this.opening = { read: result.read, preview: result.preview };
        this.show(subject, { kind: 'open', fileName: result.read.handle.name, preview: result.preview });
        return;
      case 'open':
        this.ui.openMap(result.rootMapId);
        return;
      case 'reload':
        return this.showPending(await this.ofFile(subject, result.pending), result.pending, undefined);
      case 'conflict': {
        const conflict = await this.ofFile(subject, result.pending, result.link);
        this.pending = result.pending;
        this.show(conflict, { kind: 'conflict', fileName: result.link.fileName });
        return;
      }
      case 'ask_link_and_replace':
        return this.showPending(await this.ofFile(subject, result.pending), result.pending, result.otherFile);
      case 'restore_or_erase_first':
        this.show(subject, { kind: 'in_trash', code: result.code });
        return;
      case 'fault':
        this.show(subject, { kind: 'fault', fault: result.fault });
        return;
    }
  }

  /** The preview of a replacement read: the reload (`otherFile` undefined), or « Link and replace » for a project not linked to this file. */
  private async showPending(subject: Subject, replacement: PendingReplacement, otherFile: string | null | undefined): Promise<void> {
    this.pending = replacement;
    const days = await this.ui.retentionDays().catch(() => DEFAULT_RETENTION_DAYS);
    const { preview, read } = replacement;
    this.show(subject, otherFile === undefined
      ? { kind: 'reload', fileName: read.handle.name, preview, retentionDays: days }
      : { kind: 'link_replace', code: replacement.code, otherFile, preview, retentionDays: days });
  }

  private async afterReload(result: ReloadResult, subject: Subject, link: Link): Promise<void> {
    if (result.kind === 'preview') return this.showPending(subject, result.pending, undefined);
    if (result.kind === 'refuse_languages' || result.kind === 'other_project') {
      this.showRefusal(subject, result, link.code, result.localChanged);
      return;
    }
    if (result.kind === 'ask_permission') {
      const { project } = subject;
      this.retry = project === null ? null : () => this.reload(project);
      this.show(subject, { kind: 'permission', fileName: result.fileName });
      return;
    }
    this.show(subject, { kind: 'fault', fault: result.fault });
  }

  /** The replacement shown by its preview, done with the same bytes: the new project opened at its root map, the link moved to it. */
  private async confirmReplacement(subject: Subject): Promise<void> {
    const replacement = this.pending;
    if (replacement === null) return;
    const result = await replaceFromFile(this.deps, replacement);
    if (result.kind !== 'reloaded') {
      this.showRefusal(subject, result, replacement.code, this.changedHere(subject));
      return;
    }
    this.pending = null;
    this.caughtUp(replacement.code);
    closeSharing();
    this.ui.notify(t('sharing.reloaded', { file: result.fileName }), 'success');
    if (!result.linkKept) this.ui.notify(t('sharing.link_not_kept', { file: result.fileName }), 'error');
    this.ui.openMap(result.rootMapId);
  }

  /** The opening shown by its preview, done: the project imported under its code, linked, opened at its root map. */
  private async confirmOpen(subject: Subject): Promise<void> {
    const chosen = this.opening;
    if (chosen === null) return;
    const result = await importAndLink(this.deps, chosen.read, chosen.preview);
    if (result.kind !== 'linked') {
      this.showRefusal(subject, result, chosen.preview.packageCode, false);
      return;
    }
    this.opening = null;
    closeSharing();
    this.ui.notify(t('sharing.linked', { file: result.fileName }), 'success');
    if (!result.linkKept) this.ui.notify(t('sharing.link_not_kept', { file: result.fileName }), 'error');
    this.ui.openMap(result.rootMapId);
  }
}
