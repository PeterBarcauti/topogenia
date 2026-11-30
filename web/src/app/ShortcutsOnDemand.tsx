// ShortcutsOnDemand.tsx
// The sheet of the keyboard shortcuts as a file of its own (F-26): it reads the commands of the map, so it is read after the page is shown, never with it; asked for before it is read, its dialog shows « Chargement… », and a file that cannot be read says the application does not answer.

import { onDemand } from '../shared/ui/onDemand.tsx';

const SHEET = onDemand(() => import('./ShortcutsDialog.tsx').then((module) => module.ShortcutsDialog), { title: 'shortcuts.title', testId: 'shortcuts', wide: true });

/** Reads the file of the sheet once; the dialog asked for meanwhile is drawn again when it is there. */
export const readSheet = SHEET.read;

/** The dialog of the shortcuts: the sheet itself once its file is read, drawn at once from then on (the key ? on the first press too). */
export const ShortcutsSheet = SHEET.Dialog;
