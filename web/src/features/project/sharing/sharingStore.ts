// sharingStore.ts
// The dialog of the shared file shown (ADR 129 points 5 to 12) and whether a gesture of it is running: written by the gestures of the shared file, read by SharingDialogs; nothing here calls the host.

import { createStore } from 'zustand/vanilla';
import type { FileFault, FilePreview } from './model.ts';

/** A fault of the browser that a dialog says; `changed` is never one: it gives the conflict. */
type ShownFault = Exclude<FileFault, 'changed'>;

/** What the dialog of the shared file shows; `offerSaveAs` when the project changed and « Save as » keeps its version. */
export type SharingDialog =
  /** « Save » found both the file and the project changed: save as, reload, or cancel. */
  | { readonly kind: 'conflict'; readonly fileName: string }
  /** « Link to a file » found a file that differs from the project: the same three choices. */
  | { readonly kind: 'differs'; readonly fileName: string }
  /** « Save » found only the file changed: reload, or cancel. */
  | { readonly kind: 'changed_elsewhere'; readonly fileName: string }
  /** The preview of a reload, before the project is replaced by the file. */
  | { readonly kind: 'reload'; readonly fileName: string; readonly preview: FilePreview; readonly retentionDays: number }
  /** The preview of a file whose code is free, before it is imported and linked. */
  | { readonly kind: 'open'; readonly fileName: string; readonly preview: FilePreview }
  /** A project of that code exists here, not linked to this file (`otherFile`: the file it is linked to, if any). */
  | { readonly kind: 'link_replace'; readonly code: string; readonly otherFile: string | null; readonly preview: FilePreview; readonly retentionDays: number }
  /** The file holds languages this installation does not keep: refused, whatever the gesture. */
  | { readonly kind: 'refuse_languages'; readonly languages: readonly string[]; readonly offerSaveAs: boolean }
  /** The file holds another project than the one linked. */
  | { readonly kind: 'other_project'; readonly fileCode: string; readonly code: string; readonly offerSaveAs: boolean }
  /** A project of that code is in the trash. */
  | { readonly kind: 'in_trash'; readonly code: string }
  /** Another tab is saving the same project. */
  | { readonly kind: 'busy_other_tab' }
  /** A failure of the browser on the file; « not found » offers « Save as » and « Unlink ». */
  | { readonly kind: 'fault'; readonly fault: ShownFault }
  /** The host refused the file (a package cut short, too recent…): its message, already in the language of the interface. */
  | { readonly kind: 'host_refused'; readonly message: string; readonly offerSaveAs: boolean }
  /** The browser must ask the person again, within a click (it refuses a request made outside a recent gesture). */
  | { readonly kind: 'permission'; readonly fileName: string };

interface SharingState {
  readonly dialog: SharingDialog | null;
  /** A gesture of a dialog runs: its buttons wait, and a Ctrl+S is ignored (ADR 129 point 15). */
  readonly busy: boolean;
}

export const sharingStore = createStore<SharingState>()(() => ({ dialog: null, busy: false }));

/** Shows a dialog of the shared file, in the place of the one shown; a gesture that runs keeps running (review, minor 4). */
export function showSharing(dialog: SharingDialog): void {
  sharingStore.setState({ dialog });
}

/** Closes the dialog shown; a gesture that runs keeps running, and Ctrl+S keeps waiting for it (review, minor 4). */
export function closeSharing(): void {
  sharingStore.setState({ dialog: null });
}

/** Runs a gesture of a dialog: busy until it ends, even when it fails; the dialog stays as the gesture leaves it. */
export async function runSharing(gesture: () => Promise<void>): Promise<void> {
  if (sharingStore.getState().busy) return;
  sharingStore.setState({ busy: true });
  try {
    await gesture();
  } finally {
    sharingStore.setState({ busy: false });
  }
}
