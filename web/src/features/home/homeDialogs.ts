// homeDialogs.ts
// « Ouvrir un fichier » and « Décrire un processus » of the home page, which read the formats of the files and the assistant: files of their own, read once the home page is shown (F-26).

import { onDemand } from '../../shared/ui/onDemand.tsx';

export const OPEN_FILE = onDemand(() => import('../project/files/OpenPmapDialog.tsx').then((module) => module.OpenPmapDialog), { title: 'files.open_title', testId: 'open-pmap', wide: true });
export const DESCRIBE = onDemand(() => import('../assistant/panel/DescribeDialog.tsx').then((module) => module.DescribeDialog), { title: 'assistant.panel.describe_title', testId: 'describe-dialog', wide: true });

/** Reads the files of both dialogs, once: the first click opens them at once. */
export const readHomeDialogs = (): Promise<void> => Promise.all([OPEN_FILE.read(), DESCRIBE.read()]).then(() => undefined);
